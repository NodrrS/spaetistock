import type { DailyStats } from '../daily';
import type {
  Movement,
  MovementReason,
  Note,
  Order,
  Product,
  ProductDraft,
  Supplier,
  SupplierPrice,
} from '../types';

/**
 * Was zwischen Handy und Server hin- und hergeht. Spiegel der Datenbankfunktionen in
 * supabase/migrations (apply_ops, shop_snapshot, activity_json).
 */

/** Die Daten eines Ladens, so wie die Bildschirme sie lesen. */
export type ShopData = {
  storeName: string;
  products: Product[];
  movements: Movement[];
  orders: Order[];
  supplierPrices: SupplierPrice[];
  suppliers: Supplier[];
  notes: Note[];
  daily: DailyStats;
};

export const EMPTY_SHOP_DATA: ShopData = {
  storeName: '',
  products: [],
  movements: [],
  orders: [],
  supplierPrices: [],
  suppliers: [],
  notes: [],
  daily: {},
};

export type ProductPatch = Partial<Omit<ProductDraft, 'stock'>>;

export type CountEntry = {
  productId: string;
  counted: number;
  /** Wann dieses Produkt gezählt wurde – Buchungen danach kommen oben drauf. */
  countedAt: string;
  movementId: string;
};

type OpBase = {
  opId: string;
  /** Format der Operation. Ein älterer Server lehnt neuere mit update_required ab. */
  v: 1;
  /** Uhrzeit des Handys beim Auslösen; der Server korrigiert die Abweichung. */
  clientAt: string;
  /** Gesetzt, sobald die Operation unterwegs ist – dann wird nichts mehr hineingemischt. */
  sentAt?: string;
};

export type OpBody =
  | { kind: 'product.create'; product: Product; movementId?: string }
  | { kind: 'product.update'; id: string; patch: ProductPatch }
  | { kind: 'product.delete'; id: string }
  | { kind: 'supplier.remember'; name: string }
  | { kind: 'supplier.forget'; name: string }
  | { kind: 'note.create'; note: Note }
  | { kind: 'note.update'; id: string; patch: { title?: string; body?: string } }
  | { kind: 'note.delete'; id: string }
  | { kind: 'price.upsert'; price: SupplierPrice }
  | { kind: 'price.delete'; id: string }
  | {
      kind: 'stock.adjust';
      productId: string;
      delta: number;
      reason: MovementReason;
      note?: string;
      movementId: string;
    }
  | {
      kind: 'stock.set';
      productId: string;
      value: number;
      reason: MovementReason;
      note?: string;
      movementId: string;
    }
  | { kind: 'count.finish'; entries: CountEntry[] }
  | { kind: 'order.create'; order: Order }
  | { kind: 'order.receive'; orderId: string; movementIds: Record<string, string> }
  | { kind: 'order.delete'; orderId: string }
  | { kind: 'shop.rename'; name: string }
  | {
      kind: 'bulk.import';
      /** 'demo' bringt den Bestand ohne Buchung mit (Demo-Sortiment). */
      label: 'import' | 'demo';
      creates: { product: Product; movementId?: string }[];
      patches: { id: string; patch: ProductPatch }[];
      stockSets: { productId: string; value: number; movementId: string }[];
      prices: SupplierPrice[];
      suppliers: string[];
    }
  | { kind: 'daily.replace'; daily: DailyStats };

export type Op = OpBase & OpBody;
export type OpKind = OpBody['kind'];

export type ShopInfo = {
  id: string;
  name: string;
  timezone: string;
  /** YYYY-MM-DD, einschließlich */
  premiumUntil?: string;
  /** Ende der Testversion, YYYY-MM-DD, einschließlich */
  trialUntil?: string;
  complimentary: boolean;
  memberLimitOverride?: number;
  createdAt: string;
};

export type MemberInfo = {
  id: string;
  role: 'owner' | 'member';
  displayName: string;
  slot: number;
  joinedAt: string;
  removedAt?: string;
};

export type ActivityData = {
  upsert?: {
    products?: Product[];
    movements?: Movement[];
    orders?: Order[];
    supplierPrices?: SupplierPrice[];
    suppliers?: Supplier[];
    notes?: Note[];
  };
  remove?: {
    products?: string[];
    orders?: string[];
    supplierPrices?: string[];
    suppliers?: string[];
    notes?: string[];
  };
  shop?: ShopInfo;
  members?: MemberInfo[];
};

/** Eine Zeile des Änderungsprotokolls (public.activity). */
export type Activity = {
  seq: number;
  opId?: string;
  deviceId?: string;
  memberId?: string;
  actorName: string;
  kind: string;
  entity?: string;
  entityId?: string;
  summary: Record<string, unknown>;
  data?: ActivityData | null;
  resync?: boolean;
  feed?: boolean;
  createdAt: string;
};

export type OpResult =
  | { opId: string; status: 'ok' | 'duplicate'; seq: number }
  | { opId: string; status: 'rejected'; error: string };

export type ApplyOpsResponse = {
  results: OpResult[];
  seq: number;
  activity: Activity[];
};

export type Snapshot = {
  seq: number;
  shop: ShopInfo;
  me: MemberInfo & { lastSeenSeq: number };
  members: MemberInfo[];
  products: Product[];
  movements: Movement[];
  orders: Order[];
  supplierPrices: SupplierPrice[];
  suppliers: Supplier[];
  notes: Note[];
  daily: DailyStats;
  /** Die letzten Einträge der Aktivitätsliste (ohne data). */
  feed: Activity[];
  appliedOps: string[];
};
