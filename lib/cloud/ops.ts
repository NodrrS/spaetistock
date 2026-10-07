import { withDaily, withoutProduct } from '../daily';
import type { Movement, MovementReason, Product, Supplier, SupplierPrice } from '../types';
import type { ActivityData, Op, ProductPatch, ShopData } from './protocol';

/**
 * Reine Funktionen über ShopData – keine Uhr, kein Zufall: alles, was eine Operation
 * braucht (IDs, Zeitpunkte), steht in der Operation selbst. Dadurch ergibt dieselbe
 * Operation auf demselben Stand immer dasselbe Ergebnis, und der angezeigte Stand lässt
 * sich jederzeit aus Serverstand + offenen Operationen neu berechnen (syncCore.rebase).
 *
 * Die Regeln spiegeln den Server (supabase/migrations/…_ops.sql): Bestand ≥ 0, Zählung
 * plus spätere Buchungen, Wareneingang nur einmal.
 */

/** So viele Einzelbuchungen hält das Handy; der Server hat alle. */
export const MAX_MOVEMENTS = 400;

/**
 * Trägt Namen in die Lieferantenliste ein: neue kommen dazu, bekannte bekommen ein frisches
 * Datum und behalten ihre Schreibweise. Groß-/Kleinschreibung zählt nicht.
 */
export function withSuppliers(
  current: Supplier[],
  names: (string | undefined)[],
  at: string,
): Supplier[] {
  let next: Supplier[] | null = null;
  for (const raw of names) {
    const name = raw?.trim();
    if (!name) continue;
    next ??= [...current];
    const index = next.findIndex((entry) => entry.name.toLowerCase() === name.toLowerCase());
    if (index < 0) next.push({ name, lastUsedAt: at });
    else next[index] = { name: next[index]?.name ?? name, lastUsedAt: at };
  }
  return next ?? current;
}

function withMovements(data: ShopData, movements: Movement[]): ShopData {
  if (movements.length === 0) return data;
  return {
    ...data,
    movements: [...movements, ...data.movements].slice(0, MAX_MOVEMENTS),
    daily: withDaily(data.daily, movements),
  };
}

function replaceProduct(data: ShopData, product: Product): ShopData {
  return {
    ...data,
    products: data.products.map((item) => (item.id === product.id ? product : item)),
  };
}

function withoutProductData(data: ShopData, productId: string): ShopData {
  if (!data.products.some((product) => product.id === productId)) return data;
  return {
    ...data,
    products: data.products.filter((product) => product.id !== productId),
    movements: data.movements.filter((movement) => movement.productId !== productId),
    supplierPrices: data.supplierPrices.filter((entry) => entry.productId !== productId),
    daily: withoutProduct(data.daily, productId),
  };
}

type StockChange = {
  productId: string;
  mode: 'delta' | 'set';
  value: number;
  reason: MovementReason;
  note?: string;
  movementId: string;
  at: string;
};

/** Der einzige Weg, Bestand zu ändern – wie private.apply_stock auf dem Server. */
function changeStock(data: ShopData, change: StockChange): ShopData {
  const product = data.products.find((item) => item.id === change.productId);
  if (!product) return data;
  const before = product.stock;
  const target = change.mode === 'delta' ? before + change.value : change.value;
  const after = Math.max(Math.round(target), 0);
  if (after === before) return data;

  const movement: Movement = {
    id: change.movementId,
    productId: product.id,
    productName: product.name,
    delta: after - before,
    before,
    after,
    reason: change.reason,
    note: change.note,
    createdAt: change.at,
  };
  return withMovements(replaceProduct(data, { ...product, stock: after, updatedAt: change.at }), [
    movement,
  ]);
}

function patchProduct(product: Product, patch: ProductPatch, at: string): Product {
  const { stock: _ignored, ...rest } = patch as ProductPatch & { stock?: number };
  return { ...product, ...rest, updatedAt: at };
}

function upsertPrice(prices: SupplierPrice[], price: SupplierPrice): SupplierPrice[] {
  const key = price.supplier.toLowerCase();
  const twin = prices.find(
    (entry) =>
      entry.id !== price.id &&
      entry.productId === price.productId &&
      entry.supplier.toLowerCase() === key,
  );
  if (twin) {
    // Wie auf dem Server: Ein Angebot je Produkt und Lieferant – das bestehende gewinnt.
    return prices
      .filter((entry) => entry.id !== price.id)
      .map((entry) => (entry.id === twin.id ? { ...price, id: twin.id } : entry));
  }
  if (prices.some((entry) => entry.id === price.id)) {
    return prices.map((entry) => (entry.id === price.id ? price : entry));
  }
  return [...prices, price];
}

/** Wendet eine Operation auf einen Stand an. Unbekanntes oder Unpassendes ändert nichts. */
export function applyOp(data: ShopData, op: Op): ShopData {
  const at = op.clientAt;

  switch (op.kind) {
    case 'product.create': {
      if (data.products.some((product) => product.id === op.product.id)) return data;
      const added: ShopData = {
        ...data,
        products: [...data.products, { ...op.product, stock: 0 }],
        suppliers: withSuppliers(data.suppliers, [op.product.supplier], at),
      };
      if (op.product.stock === 0) return added;
      return changeStock(added, {
        productId: op.product.id,
        mode: 'set',
        value: op.product.stock,
        reason: 'anlage',
        movementId: op.movementId ?? `${op.opId}_m`,
        at,
      });
    }

    case 'product.update': {
      const product = data.products.find((item) => item.id === op.id);
      if (!product) return data;
      return {
        ...replaceProduct(data, patchProduct(product, op.patch, at)),
        suppliers: withSuppliers(data.suppliers, [op.patch.supplier], at),
      };
    }

    case 'product.delete':
      return withoutProductData(data, op.id);

    case 'supplier.remember':
      return { ...data, suppliers: withSuppliers(data.suppliers, [op.name], at) };

    case 'supplier.forget': {
      const key = op.name.trim().toLowerCase();
      return {
        ...data,
        suppliers: data.suppliers.filter((entry) => entry.name.toLowerCase() !== key),
      };
    }

    case 'note.create':
      if (data.notes.some((note) => note.id === op.note.id)) return data;
      return { ...data, notes: [op.note, ...data.notes] };

    case 'note.update':
      return {
        ...data,
        notes: data.notes.map((note) =>
          note.id === op.id ? { ...note, ...op.patch, updatedAt: at } : note,
        ),
      };

    case 'note.delete':
      return { ...data, notes: data.notes.filter((note) => note.id !== op.id) };

    case 'price.upsert':
      if (!data.products.some((product) => product.id === op.price.productId)) return data;
      return { ...data, supplierPrices: upsertPrice(data.supplierPrices, op.price) };

    case 'price.delete':
      return {
        ...data,
        supplierPrices: data.supplierPrices.filter((entry) => entry.id !== op.id),
      };

    case 'stock.adjust':
    case 'stock.set':
      return changeStock(data, {
        productId: op.productId,
        mode: op.kind === 'stock.adjust' ? 'delta' : 'set',
        value: op.kind === 'stock.adjust' ? op.delta : op.value,
        reason: op.reason,
        note: op.note,
        movementId: op.movementId,
        at,
      });

    case 'count.finish': {
      let next = data;
      for (const entry of op.entries) {
        const countedAt = entry.countedAt;
        const later = next.movements.filter(
          (movement) => movement.productId === entry.productId && movement.createdAt > countedAt,
        );
        // Eine spätere Zählung desselben Produkts gewinnt.
        if (later.some((movement) => movement.reason === 'zaehlung')) continue;
        const sinceCount = later.reduce((sum, movement) => sum + movement.delta, 0);
        next = changeStock(next, {
          productId: entry.productId,
          mode: 'set',
          value: entry.counted + sinceCount,
          reason: 'zaehlung',
          note: 'Inventur',
          movementId: entry.movementId,
          at: countedAt,
        });
      }
      return next;
    }

    case 'order.create':
      if (data.orders.some((order) => order.id === op.order.id)) return data;
      return { ...data, orders: [op.order, ...data.orders] };

    case 'order.receive': {
      const order = data.orders.find((item) => item.id === op.orderId);
      if (!order || order.status !== 'offen') return data;
      let next: ShopData = {
        ...data,
        orders: data.orders.map((item) =>
          item.id === order.id ? { ...item, status: 'geliefert', receivedAt: at } : item,
        ),
      };
      for (const line of order.lines) {
        if (line.quantity <= 0) continue;
        next = changeStock(next, {
          productId: line.productId,
          mode: 'delta',
          value: line.quantity,
          reason: 'lieferung',
          note: order.supplier,
          movementId: op.movementIds[line.productId] ?? `${op.opId}_${line.productId}`,
          at,
        });
      }
      return next;
    }

    case 'order.delete':
      return { ...data, orders: data.orders.filter((order) => order.id !== op.orderId) };

    case 'shop.rename':
      return { ...data, storeName: op.name.trim() };

    case 'bulk.import': {
      let next = data;
      for (const { product, movementId } of op.creates) {
        if (next.products.some((item) => item.id === product.id)) continue;
        if (op.label === 'demo') {
          next = { ...next, products: [...next.products, product] };
          continue;
        }
        next = { ...next, products: [...next.products, { ...product, stock: 0 }] };
        next = changeStock(next, {
          productId: product.id,
          mode: 'set',
          value: product.stock,
          reason: 'import',
          note: 'Import',
          movementId: movementId ?? `${op.opId}_${product.id}`,
          at,
        });
      }
      for (const { id, patch } of op.patches) {
        const product = next.products.find((item) => item.id === id);
        if (product) next = replaceProduct(next, patchProduct(product, patch, at));
      }
      for (const set of op.stockSets) {
        next = changeStock(next, {
          productId: set.productId,
          mode: 'set',
          value: set.value,
          reason: 'import',
          note: 'Import',
          movementId: set.movementId,
          at,
        });
      }
      let prices = next.supplierPrices;
      for (const price of op.prices) {
        const exists = prices.some(
          (entry) =>
            entry.id === price.id ||
            (entry.productId === price.productId &&
              entry.supplier.toLowerCase() === price.supplier.toLowerCase()),
        );
        if (!exists) prices = [...prices, price];
      }
      return {
        ...next,
        supplierPrices: prices,
        suppliers: withSuppliers(next.suppliers, op.suppliers, at),
      };
    }

    case 'daily.replace':
      return { ...data, daily: op.daily };

    default:
      return data;
  }
}

function upsertById<T extends { id: string }>(list: T[], items: T[] | undefined, prepend: boolean) {
  if (!items || items.length === 0) return list;
  let next = list;
  const fresh: T[] = [];
  for (const item of items) {
    if (next.some((entry) => entry.id === item.id)) {
      next = next.map((entry) => (entry.id === item.id ? item : entry));
    } else {
      fresh.push(item);
    }
  }
  if (fresh.length === 0) return next;
  return prepend ? [...fresh, ...next] : [...next, ...fresh];
}

/** Übernimmt die geänderten Zeilen einer Protokollzeile in den Serverstand. */
export function applyActivityData(data: ShopData, change: ActivityData | null | undefined): ShopData {
  if (!change) return data;
  let next = data;
  const { upsert, remove } = change;

  if (remove) {
    for (const id of remove.products ?? []) next = withoutProductData(next, id);
    if (remove.orders?.length) {
      const ids = new Set(remove.orders);
      next = { ...next, orders: next.orders.filter((order) => !ids.has(order.id)) };
    }
    if (remove.supplierPrices?.length) {
      const ids = new Set(remove.supplierPrices);
      next = {
        ...next,
        supplierPrices: next.supplierPrices.filter((entry) => !ids.has(entry.id)),
      };
    }
    if (remove.notes?.length) {
      const ids = new Set(remove.notes);
      next = { ...next, notes: next.notes.filter((note) => !ids.has(note.id)) };
    }
    if (remove.suppliers?.length) {
      const keys = new Set(remove.suppliers.map((name) => name.trim().toLowerCase()));
      next = {
        ...next,
        suppliers: next.suppliers.filter((entry) => !keys.has(entry.name.toLowerCase())),
      };
    }
  }

  if (upsert) {
    next = {
      ...next,
      products: upsertById(next.products, upsert.products, false),
      orders: upsertById(next.orders, upsert.orders, true),
      supplierPrices: upsertById(next.supplierPrices, upsert.supplierPrices, false),
      notes: upsertById(next.notes, upsert.notes, true),
    };
    if (upsert.movements?.length) {
      const known = new Set(next.movements.map((movement) => movement.id));
      next = withMovements(
        next,
        upsert.movements.filter((movement) => !known.has(movement.id)),
      );
    }
    if (upsert.suppliers?.length) {
      let suppliers = next.suppliers;
      for (const supplier of upsert.suppliers) {
        const key = supplier.name.toLowerCase();
        suppliers = suppliers.some((entry) => entry.name.toLowerCase() === key)
          ? suppliers.map((entry) => (entry.name.toLowerCase() === key ? supplier : entry))
          : [...suppliers, supplier];
      }
      next = { ...next, suppliers };
    }
  }

  if (change.shop) next = { ...next, storeName: change.shop.name };
  return next;
}

// ---------------------------------------------------------------------------------------
// Outbox: neue Operationen anhängen und dabei Unnötiges zusammenfassen
// ---------------------------------------------------------------------------------------

function unsent(op: Op | undefined): op is Op {
  return op !== undefined && op.sentAt === undefined;
}

/**
 * Hängt eine Operation an die Outbox. Fasst nur mit der letzten, noch nicht gesendeten
 * Operation zusammen – so bleibt die Reihenfolge aller Operationen erhalten:
 * drei schnelle „+1“ werden ein „+3“, „+1“ und „−1“ heben sich auf, Tippen in einer Notiz
 * wird ein einziges Update.
 */
export function enqueue(outbox: Op[], op: Op): Op[] {
  const last = outbox[outbox.length - 1];
  const head = outbox.slice(0, -1);

  if (unsent(last)) {
    if (
      op.kind === 'stock.adjust' &&
      last.kind === 'stock.adjust' &&
      last.productId === op.productId &&
      last.reason === op.reason &&
      last.note === op.note
    ) {
      const delta = last.delta + op.delta;
      return delta === 0 ? head : [...head, { ...last, delta }];
    }
    if (op.kind === 'stock.set' && last.kind === 'stock.set' && last.productId === op.productId) {
      return [...head, { ...last, value: op.value, reason: op.reason, note: op.note }];
    }
    if (op.kind === 'note.update' && last.kind === 'note.update' && last.id === op.id) {
      return [...head, { ...last, patch: { ...last.patch, ...op.patch }, clientAt: op.clientAt }];
    }
    if (op.kind === 'note.update' && last.kind === 'note.create' && last.note.id === op.id) {
      return [
        ...head,
        { ...last, note: { ...last.note, ...op.patch, updatedAt: op.clientAt } },
      ];
    }
    if (op.kind === 'product.update' && last.kind === 'product.update' && last.id === op.id) {
      return [...head, { ...last, patch: { ...last.patch, ...op.patch }, clientAt: op.clientAt }];
    }
    if (op.kind === 'shop.rename' && last.kind === 'shop.rename') {
      return [...head, { ...last, name: op.name, clientAt: op.clientAt }];
    }
  }

  // Leere Notiz angelegt und gleich wieder verworfen, alles noch nicht gesendet: spurlos.
  if (op.kind === 'note.delete') {
    const related = outbox.filter(
      (entry) =>
        (entry.kind === 'note.create' && entry.note.id === op.id) ||
        (entry.kind === 'note.update' && entry.id === op.id),
    );
    const created = related.some((entry) => entry.kind === 'note.create');
    if (created && related.every((entry) => entry.sentAt === undefined)) {
      return outbox.filter((entry) => !related.includes(entry));
    }
  }

  return [...outbox, op];
}
