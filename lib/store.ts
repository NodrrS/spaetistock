import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { DEMO_PRODUCTS, DEMO_SUPPLIER_PRICES } from './catalog';
import { findMatchIndex, type ImportRow, type ParsedBackup } from './dataExchange';
import { roundPrice } from './pricing';
import {
  type CountScope,
  type CountSession,
  type Movement,
  type MovementReason,
  type Order,
  type OrderLine,
  type OrderUnitMode,
  type Product,
  type ProductDraft,
  reorderQuantity,
  type SupplierPrice,
  type SupplierPriceDraft,
  unitPriceOf,
} from './types';

const MAX_MOVEMENTS = 400;

function createId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

function materialize(draft: ProductDraft): Product {
  const now = new Date().toISOString();
  return { ...draft, id: createId('p'), createdAt: now, updatedAt: now };
}

type Settings = {
  storeName: string;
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

type State = {
  hydrated: boolean;
  settings: Settings;
  products: Product[];
  movements: Movement[];
  orders: Order[];
  count: CountSession | null;
  supplierPrices: SupplierPrice[];
  /** Ob Bestellmengen in Gebinden oder in Stück angegeben werden. */
  orderUnitMode: OrderUnitMode;

  setSettings: (patch: Partial<Settings>) => void;
  setOrderUnitMode: (mode: OrderUnitMode) => void;

  addProduct: (draft: ProductDraft) => Product;
  updateProduct: (id: string, patch: Partial<ProductDraft>) => void;
  deleteProduct: (id: string) => void;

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

  createOrder: (supplier: string, lines: OrderLine[]) => void;
  receiveOrder: (orderId: string) => void;
  deleteOrder: (orderId: string) => void;

  seedDemoData: () => void;
  applyProductImport: (rows: ImportRow[], options: ImportOptions) => ImportSummary;
  restoreBackup: (backup: ParsedBackup) => void;
  resetAll: () => void;
};

function withMovement(state: State, movement: Movement): Movement[] {
  return [movement, ...state.movements].slice(0, MAX_MOVEMENTS);
}

export const useInventoryStore = create<State>()(
  persist(
    (set, get) => ({
      hydrated: false,
      settings: { storeName: 'Späti Kreuzberg', ownerName: '' },
      products: [],
      movements: [],
      orders: [],
      count: null,
      supplierPrices: [],
      orderUnitMode: 'gebinde',

      setSettings: (patch) => set((state) => ({ settings: { ...state.settings, ...patch } })),

      setOrderUnitMode: (mode) => set({ orderUnitMode: mode }),

      addProduct: (draft) => {
        const product = materialize(draft);
        set((state) => ({
          products: [...state.products, product],
          movements:
            product.stock !== 0
              ? withMovement(state, {
                  id: createId('m'),
                  productId: product.id,
                  productName: product.name,
                  delta: product.stock,
                  before: 0,
                  after: product.stock,
                  reason: 'anlage',
                  createdAt: new Date().toISOString(),
                })
              : state.movements,
        }));
        return product;
      },

      updateProduct: (id, patch) =>
        set((state) => ({
          products: state.products.map((product) =>
            product.id === id
              ? { ...product, ...patch, updatedAt: new Date().toISOString() }
              : product,
          ),
        })),

      deleteProduct: (id) =>
        set((state) => {
          const nextCount = state.count
            ? {
                ...state.count,
                entries: Object.fromEntries(
                  Object.entries(state.count.entries).filter(([key]) => key !== id),
                ),
              }
            : null;
          return {
            products: state.products.filter((product) => product.id !== id),
            movements: state.movements.filter((movement) => movement.productId !== id),
            supplierPrices: state.supplierPrices.filter((entry) => entry.productId !== id),
            count: nextCount,
          };
        }),

      upsertSupplierPrice: (draft, id) =>
        set((state) => {
          const updatedAt = new Date().toISOString();
          const packSize = Math.max(Math.round(draft.packSize), 1);
          const packPrice = Math.max(draft.packPrice, 0);
          const supplier = draft.supplier.trim() === '' ? 'Sonstige' : draft.supplier.trim();
          const note = draft.note?.trim() === '' ? undefined : draft.note?.trim();
          const value = { ...draft, supplier, packSize, packPrice, note, updatedAt };

          if (id) {
            return {
              supplierPrices: state.supplierPrices.map((entry) =>
                entry.id === id ? { ...entry, ...value } : entry,
              ),
            };
          }

          const existing = state.supplierPrices.find(
            (entry) =>
              entry.productId === draft.productId &&
              entry.supplier.toLowerCase() === supplier.toLowerCase(),
          );

          if (existing) {
            return {
              supplierPrices: state.supplierPrices.map((entry) =>
                entry.id === existing.id ? { ...entry, ...value } : entry,
              ),
            };
          }

          return {
            supplierPrices: [...state.supplierPrices, { ...value, id: createId('sp') }],
          };
        }),

      deleteSupplierPrice: (id) =>
        set((state) => ({
          supplierPrices: state.supplierPrices.filter((entry) => entry.id !== id),
        })),

      applySupplierPrice: (priceId) =>
        set((state) => {
          const offer = state.supplierPrices.find((entry) => entry.id === priceId);
          if (!offer) return {};
          const now = new Date().toISOString();
          return {
            products: state.products.map((product) =>
              product.id === offer.productId
                ? {
                    ...product,
                    supplier: offer.supplier,
                    purchasePrice: roundPrice(unitPriceOf(offer)),
                    packSize: Math.max(offer.packSize, 1),
                    updatedAt: now,
                  }
                : product,
            ),
          };
        }),

      setBarcode: (productId, barcode) =>
        set((state) => ({
          products: state.products.map((product) =>
            product.id === productId
              ? { ...product, barcode, updatedAt: new Date().toISOString() }
              : product,
          ),
        })),

      adjustStock: (id, delta, reason, note) => {
        const product = get().products.find((item) => item.id === id);
        if (!product || delta === 0) return;
        get().setStock(id, Math.max(product.stock + delta, 0), reason, note);
      },

      setStock: (id, value, reason, note) =>
        set((state) => {
          const product = state.products.find((item) => item.id === id);
          if (!product) return {};
          const next = Math.max(Math.round(value), 0);
          if (next === product.stock) return {};
          const movement: Movement = {
            id: createId('m'),
            productId: product.id,
            productName: product.name,
            delta: next - product.stock,
            before: product.stock,
            after: next,
            reason,
            note,
            createdAt: new Date().toISOString(),
          };
          return {
            products: state.products.map((item) =>
              item.id === id ? { ...item, stock: next, updatedAt: movement.createdAt } : item,
            ),
            movements: withMovement(state, movement),
          };
        }),

      startCount: (scope) =>
        set({
          count: {
            id: createId('c'),
            scope,
            startedAt: new Date().toISOString(),
            entries: {},
          },
        }),

      setCountEntry: (productId, value) =>
        set((state) =>
          state.count
            ? {
                count: {
                  ...state.count,
                  entries: { ...state.count.entries, [productId]: Math.max(Math.round(value), 0) },
                },
              }
            : {},
        ),

      clearCountEntry: (productId) =>
        set((state) => {
          if (!state.count) return {};
          const entries = { ...state.count.entries };
          delete entries[productId];
          return { count: { ...state.count, entries } };
        }),

      finishCount: () => {
        const session = get().count;
        if (!session) return 0;
        const createdAt = new Date().toISOString();
        let changed = 0;

        set((state) => {
          const movements: Movement[] = [];
          const products = state.products.map((product) => {
            const counted = session.entries[product.id];
            if (counted === undefined || counted === product.stock) return product;
            changed += 1;
            movements.push({
              id: createId('m'),
              productId: product.id,
              productName: product.name,
              delta: counted - product.stock,
              before: product.stock,
              after: counted,
              reason: 'zaehlung',
              note: 'Inventur',
              createdAt,
            });
            return { ...product, stock: counted, updatedAt: createdAt };
          });

          return {
            products,
            movements: [...movements, ...state.movements].slice(0, MAX_MOVEMENTS),
            count: null,
          };
        });

        return changed;
      },

      discardCount: () => set({ count: null }),

      createOrder: (supplier, lines) => {
        if (lines.length === 0) return;
        set((state) => ({
          orders: [
            {
              id: createId('o'),
              supplier,
              createdAt: new Date().toISOString(),
              status: 'offen',
              lines,
            },
            ...state.orders,
          ],
        }));
      },

      receiveOrder: (orderId) =>
        set((state) => {
          const order = state.orders.find((item) => item.id === orderId);
          if (!order || order.status === 'geliefert') return {};
          const createdAt = new Date().toISOString();
          const movements: Movement[] = [];

          const products = state.products.map((product) => {
            const line = order.lines.find((item) => item.productId === product.id);
            if (!line || line.quantity <= 0) return product;
            const after = product.stock + line.quantity;
            movements.push({
              id: createId('m'),
              productId: product.id,
              productName: product.name,
              delta: line.quantity,
              before: product.stock,
              after,
              reason: 'lieferung',
              note: order.supplier,
              createdAt,
            });
            return { ...product, stock: after, updatedAt: createdAt };
          });

          return {
            products,
            movements: [...movements, ...state.movements].slice(0, MAX_MOVEMENTS),
            orders: state.orders.map((item) =>
              item.id === orderId ? { ...item, status: 'geliefert', receivedAt: createdAt } : item,
            ),
          };
        }),

      deleteOrder: (orderId) =>
        set((state) => ({ orders: state.orders.filter((order) => order.id !== orderId) })),

      seedDemoData: () =>
        set((state) => {
          const existing = new Set(state.products.map((product) => product.name));
          const additions = DEMO_PRODUCTS.filter((draft) => !existing.has(draft.name)).map(
            materialize,
          );
          const now = new Date().toISOString();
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

          return {
            products: [...state.products, ...additions],
            supplierPrices: [...state.supplierPrices, ...prices],
          };
        }),

      resetAll: () =>
        set({ products: [], movements: [], orders: [], count: null, supplierPrices: [] }),

      applyProductImport: (rows, options) => {
        const summary: ImportSummary = { created: 0, updated: 0, stockChanged: 0, skipped: 0 };
        if (rows.length === 0) return summary;

        set((state) => {
          const products = [...state.products];
          const movements: Movement[] = [];
          const now = new Date().toISOString();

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
              summary.created += 1;
              if (product.stock !== 0) {
                summary.stockChanged += 1;
                movements.push({
                  id: createId('m'),
                  productId: product.id,
                  productName: product.name,
                  delta: product.stock,
                  before: 0,
                  after: product.stock,
                  reason: 'import',
                  note: 'Import',
                  createdAt: now,
                });
              }
              continue;
            }

            const product = products[index];
            if (!product) continue;

            const patch: Partial<Product> = {};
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
              if (row.supplier && row.supplier !== product.supplier) patch.supplier = row.supplier;
            }

            const nextStock = row.stock ?? product.stock;
            const stockChanged = nextStock !== product.stock;
            const fieldsChanged = Object.keys(patch).length > 0;

            if (!stockChanged && !fieldsChanged) {
              summary.skipped += 1;
              continue;
            }

            products[index] = { ...product, ...patch, stock: nextStock, updatedAt: now };
            summary.updated += 1;

            if (stockChanged) {
              summary.stockChanged += 1;
              movements.push({
                id: createId('m'),
                productId: product.id,
                productName: product.name,
                delta: nextStock - product.stock,
                before: product.stock,
                after: nextStock,
                reason: 'import',
                note: 'Import',
                createdAt: now,
              });
            }
          }

          return {
            products,
            movements: [...movements, ...state.movements].slice(0, MAX_MOVEMENTS),
          };
        });

        return summary;
      },

      restoreBackup: (backup) =>
        set((state) => ({
          settings: {
            storeName: backup.settings.storeName || state.settings.storeName,
            ownerName: backup.settings.ownerName,
          },
          products: backup.products,
          movements: backup.movements.slice(0, MAX_MOVEMENTS),
          orders: backup.orders,
          supplierPrices: backup.supplierPrices,
          count: null,
        })),
    }),
    {
      name: 'spaeti-inventar',
      version: 2,
      storage: createJSONStorage(() => AsyncStorage),
      migrate: (persisted, version) => {
        const state = (persisted ?? {}) as Partial<State>;
        if (version < 2) {
          return { ...state, supplierPrices: state.supplierPrices ?? [] };
        }
        return state;
      },
      partialize: (state) => ({
        settings: state.settings,
        products: state.products,
        movements: state.movements,
        orders: state.orders,
        count: state.count,
        supplierPrices: state.supplierPrices,
        orderUnitMode: state.orderUnitMode,
      }),
    },
  ),
);

function setHydrated() {
  useInventoryStore.setState({ hydrated: true });
}

useInventoryStore.persist.onFinishHydration(setHydrated);
if (useInventoryStore.persist.hasHydrated()) setHydrated();

export function selectProductById(id: string | undefined) {
  return (state: State): Product | undefined =>
    id ? state.products.find((product) => product.id === id) : undefined;
}

export function selectProductByBarcode(barcode: string) {
  return (state: State): Product | undefined =>
    state.products.find((product) => product.barcode === barcode);
}

export function lowStockProducts(products: Product[]): Product[] {
  return products.filter((product) => product.stock <= product.minStock);
}

export function reorderLines(products: Product[]): OrderLine[] {
  return products
    .map((product) => ({
      productId: product.id,
      name: product.name,
      unit: product.unit,
      packSize: product.packSize,
      quantity: reorderQuantity(product),
      purchasePrice: product.purchasePrice,
    }))
    .filter((line) => line.quantity > 0);
}
