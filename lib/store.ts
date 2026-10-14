import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { DEMO_PRODUCTS, DEMO_SUPPLIER_PRICES, SUPPLIERS } from './catalog';
import { MAX_MOVEMENTS, applyOp, enqueue } from './cloud/ops';
import { notify } from './cloud/notices';
import {
  type Activity,
  type CountEntry,
  EMPTY_SHOP_DATA,
  type Op,
  type OpBody,
  type ProductPatch,
  type ShopData,
} from './cloud/protocol';
import { messageFor } from './cloud/errors';
import { callRpc } from './cloud/supabase';
import { type SyncState, rebase } from './cloud/syncCore';
import type { DailyStats } from './daily';
import { demoHistory } from './demoHistory';
import { findMatchIndex, type ImportRow, type ParsedBackup } from './dataExchange';
import { createId, nowIso } from './ids';
import { canWrite } from './plan';
import { roundPrice } from './pricing';
import {
  type CountScope,
  type CountSession,
  type Movement,
  type MovementReason,
  type Note,
  type Order,
  type OrderLine,
  type Product,
  type ProductDraft,
  reorderQuantity,
  type Supplier,
  type SupplierPrice,
  type SupplierPriceDraft,
  unitPriceOf,
} from './types';

/**
 * Die Daten des Ladens auf diesem Gerät.
 *
 * Seit den Konten gilt: base ist der bestätigte Stand vom Server, outbox die eigenen
 * Änderungen, die noch unterwegs sind. Die Bildschirme lesen den sichtbaren Stand
 * (products, movements, …) = base + outbox – sie merken davon nichts. Jede Aktion legt eine
 * Operation in die Outbox (dispatch), der Sync-Motor (lib/cloud/sync.ts) schickt sie los.
 *
 * Namen und Rückgabewerte der Aktionen sind dieselben wie vor den Konten.
 */

type Settings = {
  storeName: string;
  /** Früher „Inhaber / Team“. Wird nicht mehr gepflegt – das Team steht jetzt in Supabase. */
  ownerName: string;
};

/** 'all' übernimmt alle Spalten der Datei, 'stock' nur den Bestand. */
export type ImportMode = 'all' | 'stock';

export type ImportOptions = {
  mode: ImportMode;
  createNew: boolean;
};

export type ImportSummary = {
  created: number;
  updated: number;
  stockChanged: number;
  skipped: number;
};

/** So viele Einträge der Aktivitätsliste hält das Gerät. */
const FEED_LIMIT = 100;

type State = {
  hydrated: boolean;

  // Sichtbarer Stand (base + outbox) – das, was die Bildschirme lesen.
  settings: Settings;
  products: Product[];
  movements: Movement[];
  orders: Order[];
  supplierPrices: SupplierPrice[];
  suppliers: Supplier[];
  notes: Note[];
  daily: DailyStats;

  // Abgleich
  shopId: string | null;
  base: ShopData;
  outbox: Op[];
  cursor: number;
  /** Letzte Einträge der Aktivitätsliste (ohne Daten), neueste zuletzt. */
  feed: Activity[];
  /** Bis hierhin hat dieses Mitglied die Aktivitätsliste gesehen. */
  lastSeenSeq: number;

  /** Angefangene Inventur – bleibt auf diesem Gerät, bis sie abgeschlossen wird. */
  count: CountSession | null;

  setSettings: (patch: Partial<Settings>) => void;

  addProduct: (draft: ProductDraft) => Product;
  updateProduct: (id: string, patch: Partial<ProductDraft>) => void;
  deleteProduct: (id: string) => void;

  rememberSupplier: (name: string) => void;
  forgetSupplier: (name: string) => void;

  addNote: (draft: { title: string; body: string }) => Note;
  updateNote: (id: string, patch: { title?: string; body?: string }) => void;
  deleteNote: (id: string) => void;

  upsertSupplierPrice: (draft: SupplierPriceDraft, id?: string) => void;
  deleteSupplierPrice: (id: string) => void;
  /** Übernimmt Lieferant, Stückpreis und Gebinde des Angebots in das Produkt. */
  applySupplierPrice: (priceId: string) => void;
  /** Setzt einen erzeugten Barcode, ohne den Rest des Produkts zu berühren. */
  setBarcode: (productId: string, barcode: string) => void;

  adjustStock: (id: string, delta: number, reason: MovementReason, note?: string) => void;
  setStock: (id: string, value: number, reason: MovementReason, note?: string) => void;

  startCount: (scope: CountScope) => void;
  setCountEntry: (productId: string, value: number) => void;
  clearCountEntry: (productId: string) => void;
  finishCount: () => number;
  discardCount: () => void;

  createOrder: (supplier: string, lines: OrderLine[]) => Order | null;
  receiveOrder: (orderId: string) => void;
  deleteOrder: (orderId: string) => void;

  seedDemoData: () => void;
  /** Nur Playground: erfundener 60-Tage-Verlauf, damit das Dashboard etwas zeigt. */
  seedDemoHistory: () => void;
  applyProductImport: (rows: ImportRow[], options: ImportOptions) => ImportSummary;
  /** Nur Inhaber, nur mit Internet: ersetzt die Daten des Ladens. */
  restoreBackup: (backup: ParsedBackup) => Promise<void>;
  /** Nur Inhaber, nur mit Internet: löscht die Daten des Ladens (das Team bleibt). */
  resetAll: () => Promise<void>;

  // Für den Sync-Motor
  setSyncState: (state: SyncState) => void;
  /** Wechselt auf einen (anderen) Laden: alter Stand weg, Neustart bei cursor 0. */
  resetForShop: (shopId: string) => void;
  addFeed: (rows: Activity[]) => void;
  setFeed: (rows: Activity[], lastSeenSeq: number) => void;
  markFeedSeen: (seq: number) => void;
};

/** Wird vom Sync-Motor gesetzt; stößt das Senden der Outbox an. */
let kickSync: () => void = () => {};
export function registerSyncKick(kick: () => void): void {
  kickSync = kick;
}

/** Der sichtbare Stand aus base + outbox, in der Form, die die Bildschirme lesen. */
function visibleFrom(base: ShopData, outbox: Op[]) {
  const data = rebase(base, outbox);
  return {
    settings: { storeName: data.storeName, ownerName: '' },
    products: data.products,
    movements: data.movements,
    orders: data.orders,
    supplierPrices: data.supplierPrices,
    suppliers: data.suppliers,
    notes: data.notes,
    daily: data.daily,
  };
}

/** Der sichtbare Stand als ShopData (für Berechnungen vor dem Absenden). */
function visibleData(state: State): ShopData {
  return {
    storeName: state.settings.storeName,
    products: state.products,
    movements: state.movements,
    orders: state.orders,
    supplierPrices: state.supplierPrices,
    suppliers: state.suppliers,
    notes: state.notes,
    daily: state.daily,
  };
}

function materialize(draft: ProductDraft): Product {
  const now = nowIso();
  return { ...draft, id: createId('p'), createdAt: now, updatedAt: now };
}

function withoutStock<T extends { stock?: number }>(patch: T): Omit<T, 'stock'> {
  const { stock: _stock, ...rest } = patch;
  return rest;
}

export const useInventoryStore = create<State>()(
  persist(
    (set, get) => {
      /**
       * Legt eine Operation in die Outbox und zeigt sie sofort an. false, wenn dieses Gerät
       * gerade nicht schreiben darf (Team größer als Paket, nicht angemeldet).
       */
      const dispatch = (body: OpBody): boolean => {
        if (!canWrite()) {
          notify({ title: messageFor('over_limit'), tone: 'warning' });
          return false;
        }
        const op = { ...body, opId: createId('op'), v: 1, clientAt: nowIso() } as Op;
        const { base, outbox } = get();
        const next = enqueue(outbox, op);
        set({ outbox: next, ...visibleFrom(base, next) });
        kickSync();
        return true;
      };

      return {
        hydrated: false,
        ...visibleFrom(EMPTY_SHOP_DATA, []),
        shopId: null,
        base: EMPTY_SHOP_DATA,
        outbox: [],
        cursor: 0,
        feed: [],
        lastSeenSeq: 0,
        count: null,

        setSettings: (patch) => {
          const name = patch.storeName?.trim();
          if (name && name !== get().settings.storeName) dispatch({ kind: 'shop.rename', name });
        },

        addProduct: (draft) => {
          const product = materialize(draft);
          dispatch({
            kind: 'product.create',
            product,
            movementId: product.stock !== 0 ? createId('m') : undefined,
          });
          return product;
        },

        updateProduct: (id, patch) => {
          const rest: ProductPatch = withoutStock(patch);
          if (Object.keys(rest).length === 0) return;
          dispatch({ kind: 'product.update', id, patch: rest });
        },

        deleteProduct: (id) => {
          if (!dispatch({ kind: 'product.delete', id })) return;
          const count = get().count;
          if (count && id in count.entries) {
            const entries = { ...count.entries };
            delete entries[id];
            set({ count: { ...count, entries } });
          }
        },

        rememberSupplier: (name) => {
          if (name.trim()) dispatch({ kind: 'supplier.remember', name: name.trim() });
        },

        forgetSupplier: (name) => {
          if (name.trim()) dispatch({ kind: 'supplier.forget', name: name.trim() });
        },

        addNote: (draft) => {
          const now = nowIso();
          const note: Note = {
            id: createId('n'),
            title: draft.title,
            body: draft.body,
            createdAt: now,
            updatedAt: now,
          };
          dispatch({ kind: 'note.create', note });
          return note;
        },

        updateNote: (id, patch) => {
          dispatch({ kind: 'note.update', id, patch });
        },

        deleteNote: (id) => {
          dispatch({ kind: 'note.delete', id });
        },

        upsertSupplierPrice: (draft, id) => {
          const packSize = Math.max(Math.round(draft.packSize), 1);
          const packPrice = Math.max(draft.packPrice, 0);
          const supplier = draft.supplier.trim() === '' ? 'Sonstige' : draft.supplier.trim();
          const note = draft.note?.trim() === '' ? undefined : draft.note?.trim();
          // Ohne ID: ein vorhandenes Angebot desselben Lieferanten wird aktualisiert.
          const existing = id
            ? undefined
            : get().supplierPrices.find(
                (entry) =>
                  entry.productId === draft.productId &&
                  entry.supplier.toLowerCase() === supplier.toLowerCase(),
              );
          const price: SupplierPrice = {
            ...draft,
            id: id ?? existing?.id ?? createId('sp'),
            supplier,
            packSize,
            packPrice,
            note,
            updatedAt: nowIso(),
          };
          dispatch({ kind: 'price.upsert', price });
        },

        deleteSupplierPrice: (id) => {
          dispatch({ kind: 'price.delete', id });
        },

        applySupplierPrice: (priceId) => {
          const offer = get().supplierPrices.find((entry) => entry.id === priceId);
          if (!offer) return;
          dispatch({
            kind: 'product.update',
            id: offer.productId,
            patch: {
              supplier: offer.supplier,
              purchasePrice: roundPrice(unitPriceOf(offer)),
              packSize: Math.max(offer.packSize, 1),
            },
          });
        },

        setBarcode: (productId, barcode) => {
          dispatch({ kind: 'product.update', id: productId, patch: { barcode } });
        },

        adjustStock: (id, delta, reason, note) => {
          const product = get().products.find((item) => item.id === id);
          if (!product || delta === 0) return;
          dispatch({
            kind: 'stock.adjust',
            productId: id,
            delta: Math.round(delta),
            reason,
            note,
            movementId: createId('m'),
          });
        },

        setStock: (id, value, reason, note) => {
          const product = get().products.find((item) => item.id === id);
          if (!product) return;
          const next = Math.max(Math.round(value), 0);
          if (next === product.stock) return;
          dispatch({
            kind: 'stock.set',
            productId: id,
            value: next,
            reason,
            note,
            movementId: createId('m'),
          });
        },

        startCount: (scope) =>
          set({
            count: { id: createId('c'), scope, startedAt: nowIso(), entries: {}, countedAt: {} },
          }),

        setCountEntry: (productId, value) =>
          set((state) =>
            state.count
              ? {
                  count: {
                    ...state.count,
                    entries: {
                      ...state.count.entries,
                      [productId]: Math.max(Math.round(value), 0),
                    },
                    // Wann gezählt wurde: Verkäufe danach rechnet der Server oben drauf.
                    countedAt: { ...state.count.countedAt, [productId]: nowIso() },
                  },
                }
              : {},
          ),

        clearCountEntry: (productId) =>
          set((state) => {
            if (!state.count) return {};
            const entries = { ...state.count.entries };
            const countedAt = { ...state.count.countedAt };
            delete entries[productId];
            delete countedAt[productId];
            return { count: { ...state.count, entries, countedAt } };
          }),

        finishCount: () => {
          const state = get();
          const session = state.count;
          if (!session) return 0;
          const known = new Set(state.products.map((product) => product.id));
          const entries: CountEntry[] = Object.entries(session.entries)
            .filter(([productId]) => known.has(productId))
            .map(([productId, counted]) => ({
              productId,
              counted,
              countedAt: session.countedAt?.[productId] ?? session.startedAt,
              movementId: createId('m'),
            }));
          if (entries.length === 0) {
            set({ count: null });
            return 0;
          }

          // Wie viele Bestände sich ändern, steht fest, bevor der Server antwortet.
          const before = visibleData(state);
          const preview = applyOp(before, {
            kind: 'count.finish',
            entries,
            opId: 'preview',
            v: 1,
            clientAt: nowIso(),
          });
          const changed = preview.products.filter((product, index) => {
            const old = before.products[index];
            return old !== undefined && old.id === product.id && old.stock !== product.stock;
          }).length;

          if (!dispatch({ kind: 'count.finish', entries })) return 0;
          set({ count: null });
          return changed;
        },

        discardCount: () => set({ count: null }),

        createOrder: (supplier, lines) => {
          if (lines.length === 0) return null;
          const order: Order = {
            id: createId('o'),
            supplier,
            createdAt: nowIso(),
            status: 'offen',
            lines,
          };
          return dispatch({ kind: 'order.create', order }) ? order : null;
        },

        receiveOrder: (orderId) => {
          const order = get().orders.find((item) => item.id === orderId);
          if (!order || order.status === 'geliefert') return;
          const movementIds: Record<string, string> = {};
          for (const line of order.lines) movementIds[line.productId] = createId('m');
          dispatch({ kind: 'order.receive', orderId, movementIds });
        },

        deleteOrder: (orderId) => {
          dispatch({ kind: 'order.delete', orderId });
        },

        seedDemoData: () => {
          const existing = new Set(get().products.map((product) => product.name));
          const additions = DEMO_PRODUCTS.filter((draft) => !existing.has(draft.name)).map(
            materialize,
          );
          if (additions.length === 0) return;
          const now = nowIso();
          const prices: SupplierPrice[] = [];
          for (const product of additions) {
            for (const offer of DEMO_SUPPLIER_PRICES[product.name] ?? []) {
              prices.push({
                id: createId('sp'),
                productId: product.id,
                supplier: offer.supplier,
                packPrice: offer.packPrice,
                packSize: offer.packSize,
                note: offer.note,
                updatedAt: now,
              });
            }
          }
          dispatch({
            kind: 'bulk.import',
            label: 'demo',
            creates: additions.map((product) => ({ product })),
            patches: [],
            stockSets: [],
            prices,
            suppliers: additions.map((product) => product.supplier),
          });
        },

        seedDemoHistory: () => {
          dispatch({ kind: 'daily.replace', daily: demoHistory(get().products) });
        },

        applyProductImport: (rows, options) => {
          const summary: ImportSummary = { created: 0, updated: 0, stockChanged: 0, skipped: 0 };
          if (rows.length === 0) return summary;

          const products = [...get().products];
          const creates: { product: Product; movementId?: string }[] = [];
          const patches: { id: string; patch: ProductPatch }[] = [];
          const stockSets: { productId: string; value: number; movementId: string }[] = [];
          // Nur die tatsächlich importierten Namen, sonst verliert die Liste ihre Reihenfolge.
          const touchedSuppliers: string[] = [];

          for (const row of rows) {
            const index = findMatchIndex(products, row);

            if (index < 0) {
              if (!options.createNew) {
                summary.skipped += 1;
                continue;
              }
              const product = materialize({
                name: row.name,
                category: row.category ?? 'snacks',
                unit: row.unit ?? 'Stück',
                barcode: row.barcode,
                stock: row.stock ?? 0,
                minStock: row.minStock ?? 0,
                parLevel: row.parLevel ?? Math.max((row.minStock ?? 0) * 2, row.stock ?? 0),
                packSize: row.packSize ?? 1,
                purchasePrice: row.purchasePrice ?? 0,
                salesPrice: row.salesPrice ?? 0,
                deposit: row.deposit ?? 0,
                supplier: row.supplier ?? '',
              });
              products.push(product);
              if (product.supplier) touchedSuppliers.push(product.supplier);
              summary.created += 1;
              if (product.stock !== 0) summary.stockChanged += 1;
              creates.push({
                product,
                movementId: product.stock !== 0 ? createId('m') : undefined,
              });
              continue;
            }

            const product = products[index];
            if (!product) continue;

            const patch: ProductPatch = {};
            if (options.mode === 'all') {
              if (row.category && row.category !== product.category) patch.category = row.category;
              if (row.unit && row.unit !== product.unit) patch.unit = row.unit;
              if (row.barcode && row.barcode !== product.barcode) patch.barcode = row.barcode;
              if (row.minStock !== undefined && row.minStock !== product.minStock) {
                patch.minStock = row.minStock;
              }
              if (row.parLevel !== undefined && row.parLevel !== product.parLevel) {
                patch.parLevel = row.parLevel;
              }
              if (row.packSize !== undefined && row.packSize !== product.packSize) {
                patch.packSize = row.packSize;
              }
              if (row.purchasePrice !== undefined && row.purchasePrice !== product.purchasePrice) {
                patch.purchasePrice = row.purchasePrice;
              }
              if (row.salesPrice !== undefined && row.salesPrice !== product.salesPrice) {
                patch.salesPrice = row.salesPrice;
              }
              if (row.deposit !== undefined && row.deposit !== product.deposit) {
                patch.deposit = row.deposit;
              }
              if (row.supplier && row.supplier !== product.supplier) {
                patch.supplier = row.supplier;
                touchedSuppliers.push(row.supplier);
              }
            }

            const nextStock = row.stock ?? product.stock;
            const stockChanged = nextStock !== product.stock;
            const fieldsChanged = Object.keys(patch).length > 0;

            if (!stockChanged && !fieldsChanged) {
              summary.skipped += 1;
              continue;
            }

            products[index] = { ...product, ...patch, stock: nextStock };
            summary.updated += 1;
            if (fieldsChanged) patches.push({ id: product.id, patch });
            if (stockChanged) {
              summary.stockChanged += 1;
              stockSets.push({
                productId: product.id,
                value: nextStock,
                movementId: createId('m'),
              });
            }
          }

          if (creates.length + patches.length + stockSets.length > 0) {
            const sent = dispatch({
              kind: 'bulk.import',
              label: 'import',
              creates,
              patches,
              stockSets,
              prices: [],
              suppliers: touchedSuppliers,
            });
            if (!sent) return { created: 0, updated: 0, stockChanged: 0, skipped: rows.length };
          }
          return summary;
        },

        restoreBackup: async (backup) => {
          const shopId = get().shopId;
          if (!shopId) throw new Error('not_member');
          await callRpc('import_backup', { p_shop: shopId, p_backup: backup });
          kickSync();
        },

        resetAll: async () => {
          const shopId = get().shopId;
          if (!shopId) throw new Error('not_member');
          await callRpc('reset_shop', { p_shop: shopId, p_suppliers: [...SUPPLIERS] });
          set({ count: null });
          kickSync();
        },

        setSyncState: ({ base, outbox, cursor }) =>
          set({ base, outbox, cursor, ...visibleFrom(base, outbox) }),

        resetForShop: (shopId) =>
          set({
            shopId,
            base: EMPTY_SHOP_DATA,
            outbox: [],
            cursor: 0,
            feed: [],
            lastSeenSeq: 0,
            count: null,
            ...visibleFrom(EMPTY_SHOP_DATA, []),
          }),

        addFeed: (rows) => {
          const fresh = rows.filter((row) => row.feed !== false);
          if (fresh.length === 0) return;
          set((state) => {
            const known = new Set(state.feed.map((row) => row.seq));
            const added = fresh
              .filter((row) => !known.has(row.seq))
              .map(({ data: _data, ...row }) => row);
            if (added.length === 0) return {};
            return {
              feed: [...state.feed, ...added].sort((a, b) => a.seq - b.seq).slice(-FEED_LIMIT),
            };
          });
        },

        setFeed: (rows, lastSeenSeq) =>
          set((state) => ({
            feed: rows
              .filter((row) => row.feed !== false)
              .map(({ data: _data, ...row }) => row)
              .sort((a, b) => a.seq - b.seq)
              .slice(-FEED_LIMIT),
            lastSeenSeq: Math.max(lastSeenSeq, state.lastSeenSeq),
          })),

        markFeedSeen: (seq) =>
          set((state) => (seq > state.lastSeenSeq ? { lastSeenSeq: seq } : {})),
      };
    },
    {
      // Neuer Schlüssel: Der alte („spaeti-inventar“) bleibt unangetastet als Rückweg liegen
      // und wird beim ersten Anmelden in den Laden übernommen (lib/cloud/legacy.ts).
      name: 'spaeti-cloud',
      version: 1,
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (state) => ({
        shopId: state.shopId,
        base: { ...state.base, movements: state.base.movements.slice(0, MAX_MOVEMENTS) },
        outbox: state.outbox,
        cursor: state.cursor,
        feed: state.feed,
        lastSeenSeq: state.lastSeenSeq,
        count: state.count,
      }),
      merge: (persisted, current) => {
        const saved = (persisted ?? {}) as Partial<State>;
        const base = { ...EMPTY_SHOP_DATA, ...saved.base };
        const outbox = saved.outbox ?? [];
        return { ...current, ...saved, base, outbox, ...visibleFrom(base, outbox) };
      },
    },
  ),
);

function setHydrated() {
  useInventoryStore.setState({ hydrated: true });
}

useInventoryStore.persist.onFinishHydration(setHydrated);
if (useInventoryStore.persist.hasHydrated()) setHydrated();

/** Alle Einträge, die Lieferantenvorschläge sortieren: zuletzt benutzte zuerst. */
export function sortedSuppliers(suppliers: Supplier[]): Supplier[] {
  return [...suppliers].sort((a, b) => {
    if (a.lastUsedAt !== b.lastUsedAt) return a.lastUsedAt < b.lastUsedAt ? 1 : -1;
    return a.name.localeCompare(b.name, 'de');
  });
}

export function selectProductById(id: string | undefined) {
  return (state: State): Product | undefined =>
    id ? state.products.find((product) => product.id === id) : undefined;
}

export function selectProductByBarcode(barcode: string) {
  return (state: State): Product | undefined =>
    state.products.find((product) => product.barcode === barcode);
}

/**
 * Produkte am oder unter dem Meldebestand. onOrder: Mengen, die schon bestellt und
 * unterwegs sind (lib/ordering.ts) – sie zählen hier schon zum Bestand.
 */
export function lowStockProducts(
  products: Product[],
  onOrder: ReadonlyMap<string, number> = new Map(),
): Product[] {
  return products.filter(
    (product) => product.stock + (onOrder.get(product.id) ?? 0) <= product.minStock,
  );
}

export function reorderLines(
  products: Product[],
  onOrder: ReadonlyMap<string, number> = new Map(),
): OrderLine[] {
  return products
    .map((product) => ({
      productId: product.id,
      name: product.name,
      unit: product.unit,
      packSize: product.packSize,
      quantity: reorderQuantity({
        ...product,
        stock: product.stock + (onOrder.get(product.id) ?? 0),
      }),
      purchasePrice: product.purchasePrice,
    }))
    .filter((line) => line.quantity > 0);
}
