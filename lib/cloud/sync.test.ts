/**
 * Prüft Operationen und Abgleich ohne Server: dieselben Regeln wie die Datenbank, kein
 * Flackern bei eigenen Änderungen, richtige Summen bei gleichzeitigen Änderungen.
 * Läuft ohne App und ohne Test-Framework: npm test
 */
import assert from 'node:assert/strict';
import type { Movement, Order, Product } from '../types';
import { MAX_MOVEMENTS, applyActivityData, applyOp, enqueue } from './ops';
import {
  type Activity,
  EMPTY_SHOP_DATA,
  type Op,
  type OpBody,
  type ProductPatch,
  type ShopData,
} from './protocol';
import { applyActivities, applySnapshot, dropOps, markSent, rebase } from './syncCore';

let n = 0;
const ok = (name: string, fn: () => void) => {
  fn();
  n += 1;
  console.log(`  ✓ ${name}`);
};

let clock = Date.parse('2026-10-08T10:00:00.000Z');
const tick = () => {
  clock += 1000;
  return new Date(clock).toISOString();
};
let opCounter = 0;
const op = (body: OpBody, at = tick()): Op => {
  opCounter += 1;
  const result: Op = { opId: `op${opCounter}`, v: 1, clientAt: at, ...body };
  return result;
};
const product = (id: string, stock: number, extra: Partial<Product> = {}): Product => ({
  id,
  name: id,
  category: 'softdrinks',
  unit: 'Flasche',
  stock,
  minStock: 4,
  parLevel: 24,
  packSize: 24,
  purchasePrice: 0.89,
  salesPrice: 1.8,
  deposit: 0.25,
  supplier: 'Metro',
  createdAt: '2026-10-01T00:00:00.000Z',
  updatedAt: '2026-10-01T00:00:00.000Z',
  ...extra,
});
const withProducts = (...products: Product[]): ShopData => ({ ...EMPTY_SHOP_DATA, products });
const stockOf = (data: ShopData, id = 'cola') => data.products.find((p) => p.id === id)?.stock;

/** Was der Server für eine Bestandsänderung zurückschickt. */
const serverStock = (
  seq: number,
  base: ShopData,
  productId: string,
  delta: number,
  opId?: string,
  reason: Movement['reason'] = 'verkauf',
): Activity => {
  const current = base.products.find((p) => p.id === productId);
  assert.ok(current);
  const after = Math.max(current.stock + delta, 0);
  const at = tick();
  return {
    seq,
    opId,
    actorName: 'Server',
    kind: 'stock.adjust',
    summary: {},
    createdAt: at,
    data: {
      upsert: {
        products: [{ ...current, stock: after, updatedAt: at }],
        movements: [
          {
            id: `srv${seq}`,
            productId,
            productName: current.name,
            delta: after - current.stock,
            before: current.stock,
            after,
            reason,
            createdAt: at,
          },
        ],
      },
    },
  };
};

console.log('Operationen');

ok('Verkauf −1 bucht Bestand, Buchung und Tagessumme', () => {
  const next = applyOp(
    withProducts(product('cola', 10)),
    op({ kind: 'stock.adjust', productId: 'cola', delta: -1, reason: 'verkauf', movementId: 'm1' }),
  );
  assert.equal(stockOf(next), 9);
  assert.equal(next.movements[0]?.id, 'm1');
  assert.equal(next.movements[0]?.before, 10);
  const day = Object.values(next.daily)[0];
  assert.equal(day?.cola?.sold, 1);
});

ok('Bestand bleibt bei 0 stehen, ohne leere Buchung', () => {
  const data = withProducts(product('cola', 0));
  const next = applyOp(
    data,
    op({ kind: 'stock.adjust', productId: 'cola', delta: -1, reason: 'verkauf', movementId: 'm' }),
  );
  assert.equal(next, data);
});

ok('Dieselbe Operation ergibt immer dasselbe (keine Uhr, kein Zufall)', () => {
  const data = withProducts(product('cola', 10));
  const o = op({
    kind: 'stock.set',
    productId: 'cola',
    value: 3,
    reason: 'korrektur',
    movementId: 'm',
  });
  assert.deepEqual(applyOp(data, o), applyOp(data, o));
});

ok('Produkt anlegen mit Bestand: Anlage-Buchung, zählt nicht als Verkauf/Lieferung', () => {
  const next = applyOp(
    EMPTY_SHOP_DATA,
    op({
      kind: 'product.create',
      product: product('neu', 12, { supplier: 'Selgros' }),
      movementId: 'm',
    }),
  );
  assert.equal(stockOf(next, 'neu'), 12);
  assert.equal(next.movements[0]?.reason, 'anlage');
  assert.deepEqual(next.daily, {});
  assert.equal(next.suppliers[0]?.name, 'Selgros');
});

ok('Produkt bearbeiten ändert nie den Bestand', () => {
  // Auch wenn ein Aufrufer versehentlich stock mitschickt.
  const patch: ProductPatch & { stock?: number } = { name: 'Cola 1l', stock: 99 };
  const next = applyOp(
    withProducts(product('cola', 10)),
    op({ kind: 'product.update', id: 'cola', patch }),
  );
  assert.equal(next.products[0]?.name, 'Cola 1l');
  assert.equal(stockOf(next), 10);
});

ok('Produkt löschen entfernt Buchungen, Angebote und Tagessummen', () => {
  let data = withProducts(product('cola', 10), product('wasser', 5));
  data = applyOp(
    data,
    op({ kind: 'stock.adjust', productId: 'cola', delta: -1, reason: 'verkauf', movementId: 'm1' }),
  );
  data = applyOp(
    data,
    op({
      kind: 'price.upsert',
      price: {
        id: 'sp1',
        productId: 'cola',
        supplier: 'Metro',
        packPrice: 20,
        packSize: 24,
        updatedAt: '',
      },
    }),
  );
  const next = applyOp(data, op({ kind: 'product.delete', id: 'cola' }));
  assert.deepEqual(
    next.products.map((p) => p.id),
    ['wasser'],
  );
  assert.equal(next.movements.length, 0);
  assert.equal(next.supplierPrices.length, 0);
  assert.deepEqual(next.daily, {});
});

ok('Ein Angebot je Produkt und Lieferant (Groß-/Kleinschreibung egal)', () => {
  let data = withProducts(product('cola', 1));
  const price = { productId: 'cola', packSize: 24, updatedAt: '' };
  data = applyOp(
    data,
    op({ kind: 'price.upsert', price: { ...price, id: 'a', supplier: 'Metro', packPrice: 20 } }),
  );
  data = applyOp(
    data,
    op({ kind: 'price.upsert', price: { ...price, id: 'b', supplier: 'metro', packPrice: 18 } }),
  );
  assert.equal(data.supplierPrices.length, 1);
  assert.equal(data.supplierPrices[0]?.id, 'a');
  assert.equal(data.supplierPrices[0]?.packPrice, 18);
});

ok('Zählung: gezählter Wert plus alles, was danach passiert ist', () => {
  let data = withProducts(product('cola', 10));
  const countedAt = tick();
  // Nach dem Zählen verkauft jemand zwei Flaschen.
  data = applyOp(
    data,
    op({ kind: 'stock.adjust', productId: 'cola', delta: -2, reason: 'verkauf', movementId: 'm1' }),
  );
  data = applyOp(
    data,
    op({
      kind: 'count.finish',
      entries: [{ productId: 'cola', counted: 20, countedAt, movementId: 'mz' }],
    }),
  );
  assert.equal(stockOf(data), 18);
});

ok('Zählung: eine spätere Zählung desselben Produkts gewinnt', () => {
  let data = withProducts(product('cola', 10));
  const early = tick();
  const late = tick();
  data = applyOp(
    data,
    op({
      kind: 'count.finish',
      entries: [{ productId: 'cola', counted: 30, countedAt: late, movementId: 'z2' }],
    }),
  );
  data = applyOp(
    data,
    op({
      kind: 'count.finish',
      entries: [{ productId: 'cola', counted: 5, countedAt: early, movementId: 'z1' }],
    }),
  );
  assert.equal(stockOf(data), 30);
});

const order = (): Order => ({
  id: 'o1',
  supplier: 'Metro',
  createdAt: tick(),
  status: 'offen',
  lines: [
    {
      productId: 'cola',
      name: 'cola',
      unit: 'Flasche',
      packSize: 24,
      quantity: 24,
      purchasePrice: 0.89,
    },
  ],
});

ok('Wareneingang bucht einmal, ein zweites Mal ändert nichts', () => {
  let data = applyOp(
    withProducts(product('cola', 2)),
    op({ kind: 'order.create', order: order() }),
  );
  data = applyOp(data, op({ kind: 'order.receive', orderId: 'o1', movementIds: { cola: 'ml' } }));
  assert.equal(stockOf(data), 26);
  assert.equal(data.orders[0]?.status, 'geliefert');
  const again = applyOp(
    data,
    op({ kind: 'order.receive', orderId: 'o1', movementIds: { cola: 'ml2' } }),
  );
  assert.equal(again, data);
});

ok('Import: neue Produkte mit Import-Buchung, Demo ohne Buchung', () => {
  const imported = applyOp(
    EMPTY_SHOP_DATA,
    op({
      kind: 'bulk.import',
      label: 'import',
      creates: [{ product: product('a', 5), movementId: 'mi' }],
      patches: [],
      stockSets: [],
      prices: [],
      suppliers: ['Metro'],
    }),
  );
  assert.equal(stockOf(imported, 'a'), 5);
  assert.equal(imported.movements[0]?.reason, 'import');
  const demo = applyOp(
    EMPTY_SHOP_DATA,
    op({
      kind: 'bulk.import',
      label: 'demo',
      creates: [{ product: product('b', 7) }],
      patches: [],
      stockSets: [],
      prices: [],
      suppliers: [],
    }),
  );
  assert.equal(stockOf(demo, 'b'), 7);
  assert.equal(demo.movements.length, 0);
});

console.log('Outbox');

ok('Drei schnelle +1 werden ein +3', () => {
  let outbox: Op[] = [];
  for (let i = 0; i < 3; i += 1) {
    outbox = enqueue(
      outbox,
      op({
        kind: 'stock.adjust',
        productId: 'cola',
        delta: 1,
        reason: 'korrektur',
        movementId: `m${i}`,
      }),
    );
  }
  assert.equal(outbox.length, 1);
  assert.equal(outbox[0]?.kind === 'stock.adjust' && outbox[0].delta, 3);
});

ok('+1 und −1 heben sich auf', () => {
  let outbox: Op[] = [];
  outbox = enqueue(
    outbox,
    op({ kind: 'stock.adjust', productId: 'cola', delta: 1, reason: 'korrektur', movementId: 'a' }),
  );
  outbox = enqueue(
    outbox,
    op({
      kind: 'stock.adjust',
      productId: 'cola',
      delta: -1,
      reason: 'korrektur',
      movementId: 'b',
    }),
  );
  assert.equal(outbox.length, 0);
});

ok('In eine gesendete Operation wird nichts mehr gemischt', () => {
  let outbox: Op[] = [];
  outbox = enqueue(
    outbox,
    op({ kind: 'stock.adjust', productId: 'cola', delta: 1, reason: 'korrektur', movementId: 'a' }),
  );
  outbox = markSent(outbox, [outbox[0]?.opId ?? ''], tick());
  outbox = enqueue(
    outbox,
    op({ kind: 'stock.adjust', productId: 'cola', delta: 1, reason: 'korrektur', movementId: 'b' }),
  );
  assert.equal(outbox.length, 2);
});

ok('Tippen in einer neuen Notiz bleibt eine einzige Anlage', () => {
  let outbox: Op[] = [];
  const note = { id: 'n1', title: '', body: '', createdAt: tick(), updatedAt: tick() };
  outbox = enqueue(outbox, op({ kind: 'note.create', note }));
  outbox = enqueue(outbox, op({ kind: 'note.update', id: 'n1', patch: { body: 'Pf' } }));
  outbox = enqueue(outbox, op({ kind: 'note.update', id: 'n1', patch: { body: 'Pfand abholen' } }));
  assert.equal(outbox.length, 1);
  assert.equal(outbox[0]?.kind === 'note.create' && outbox[0].note.body, 'Pfand abholen');
});

ok('Leere Notiz angelegt und verworfen: spurlos', () => {
  let outbox: Op[] = [];
  const note = { id: 'n1', title: '', body: '', createdAt: tick(), updatedAt: tick() };
  outbox = enqueue(outbox, op({ kind: 'note.create', note }));
  outbox = enqueue(outbox, op({ kind: 'note.delete', id: 'n1' }));
  assert.equal(outbox.length, 0);
});

console.log('Abgleich');

ok('Eigene Änderung: kein Flackern, wenn die Bestätigung kommt', () => {
  const base = withProducts(product('cola', 10));
  let outbox: Op[] = [];
  for (let i = 0; i < 3; i += 1) {
    outbox = enqueue(
      outbox,
      op({
        kind: 'stock.adjust',
        productId: 'cola',
        delta: 1,
        reason: 'korrektur',
        movementId: 'mine',
      }),
    );
  }
  assert.equal(stockOf(rebase(base, outbox)), 13);
  const echo = serverStock(1, base, 'cola', 3, outbox[0]?.opId, 'korrektur');
  const result = applyActivities({ base, outbox, cursor: 0 }, [echo]);
  assert.equal(result.state.outbox.length, 0);
  assert.equal(stockOf(result.state.base), 13);
  assert.equal(stockOf(rebase(result.state.base, result.state.outbox)), 13);
});

ok('Eigenes +1 offen, fremdes −2 kommt an: sichtbar 9', () => {
  const base = withProducts(product('cola', 10));
  const outbox = enqueue(
    [],
    op({
      kind: 'stock.adjust',
      productId: 'cola',
      delta: 1,
      reason: 'korrektur',
      movementId: 'mine',
    }),
  );
  const remote = serverStock(1, base, 'cola', -2);
  const { state, applied } = applyActivities({ base, outbox, cursor: 0 }, [remote]);
  assert.equal(stockOf(state.base), 8);
  assert.equal(stockOf(rebase(state.base, state.outbox)), 9);
  assert.equal(applied.length, 1);
});

ok('Bekannte Zeilen werden übersprungen, eine Lücke löst Nachholen aus', () => {
  const base = withProducts(product('cola', 10));
  const first = serverStock(5, base, 'cola', -1);
  const skipped = applyActivities({ base, outbox: [], cursor: 5 }, [first]);
  assert.equal(skipped.applied.length, 0);
  const gap = applyActivities({ base, outbox: [], cursor: 3 }, [first]);
  assert.equal(gap.needsCatchUp, true);
  assert.equal(gap.state.cursor, 3);
});

ok('Großer Umbau: ganzen Stand neu laden', () => {
  const base = withProducts(product('cola', 10));
  const row: Activity = {
    seq: 1,
    actorName: 'X',
    kind: 'backup.restored',
    summary: {},
    resync: true,
    createdAt: tick(),
  };
  const result = applyActivities({ base, outbox: [], cursor: 0 }, [row]);
  assert.equal(result.needsSnapshot, true);
});

ok('Abgelehnte Operation verschwindet, der sichtbare Stand geht zurück', () => {
  const base = withProducts(product('cola', 10));
  const o = op({
    kind: 'stock.adjust',
    productId: 'cola',
    delta: -1,
    reason: 'verkauf',
    movementId: 'm',
  });
  const state = dropOps({ base, outbox: [o], cursor: 0 }, [o.opId]);
  assert.equal(stockOf(rebase(state.base, state.outbox)), 10);
});

ok('Fremde Lieferung nach meinem offenen Wareneingang: nur einmal gebucht', () => {
  const base = applyOp(
    withProducts(product('cola', 2)),
    op({ kind: 'order.create', order: order() }),
  );
  const mine = op({ kind: 'order.receive', orderId: 'o1', movementIds: { cola: 'mine' } });
  const remoteAt = tick();
  const remote: Activity = {
    seq: 1,
    actorName: 'Bilal',
    kind: 'order.receive',
    summary: {},
    createdAt: remoteAt,
    data: {
      upsert: {
        orders: [{ ...order(), status: 'geliefert', receivedAt: remoteAt }],
        products: [product('cola', 26)],
      },
    },
  };
  const { state } = applyActivities({ base, outbox: [mine], cursor: 0 }, [remote]);
  assert.equal(stockOf(rebase(state.base, state.outbox)), 26);
});

ok('Snapshot: angekommene Operationen raus, offene bleiben', () => {
  const pending = op({
    kind: 'stock.adjust',
    productId: 'cola',
    delta: -1,
    reason: 'verkauf',
    movementId: 'm',
  });
  const done = op({
    kind: 'stock.adjust',
    productId: 'cola',
    delta: -1,
    reason: 'verkauf',
    movementId: 'n',
  });
  const state = applySnapshot(
    {
      seq: 42,
      shop: {
        id: 's',
        name: 'Brudi Späti',
        timezone: 'Europe/Berlin',
        complimentary: false,
        createdAt: '',
      },
      me: { id: 'm', role: 'owner', displayName: 'B', slot: 0, joinedAt: '', lastSeenSeq: 0 },
      members: [],
      products: [product('cola', 10)],
      movements: [],
      orders: [],
      supplierPrices: [],
      suppliers: [],
      notes: [],
      daily: {},
      feed: [],
      appliedOps: [done.opId],
    },
    [pending, done],
  );
  assert.equal(state.cursor, 42);
  assert.deepEqual(
    state.outbox.map((o) => o.opId),
    [pending.opId],
  );
  assert.equal(state.base.storeName, 'Brudi Späti');
});

ok('Protokoll: Löschen vor Einfügen, Buchungen nicht doppelt, höchstens 400', () => {
  let data = withProducts(product('cola', 10));
  const movement: Movement = {
    id: 'x',
    productId: 'cola',
    productName: 'cola',
    delta: -1,
    before: 10,
    after: 9,
    reason: 'verkauf',
    createdAt: tick(),
  };
  data = applyActivityData(data, { upsert: { movements: [movement] } });
  data = applyActivityData(data, { upsert: { movements: [movement] } });
  assert.equal(data.movements.length, 1);
  const many = Array.from({ length: MAX_MOVEMENTS + 10 }, (_, i) => ({ ...movement, id: `x${i}` }));
  data = applyActivityData(data, { upsert: { movements: many } });
  assert.equal(data.movements.length, MAX_MOVEMENTS);
});

console.log(`\n${n} Prüfungen bestanden.`);
