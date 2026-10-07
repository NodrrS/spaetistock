export const CATEGORIES = [
  'bier',
  'softdrinks',
  'spirituosen',
  'snacks',
  'suesses',
  'tabak',
  'haushalt',
] as const;

export type Category = (typeof CATEGORIES)[number];

export const CATEGORY_LABELS: Record<Category, string> = {
  bier: 'Bier',
  softdrinks: 'Softdrinks',
  spirituosen: 'Spirituosen',
  snacks: 'Snacks',
  suesses: 'Süßes',
  tabak: 'Tabak',
  haushalt: 'Haushalt',
};

export const UNITS = ['Flasche', 'Dose', 'Packung', 'Stück', 'Tüte'] as const;
export type Unit = (typeof UNITS)[number];

export type Product = {
  id: string;
  name: string;
  category: Category;
  unit: Unit;
  barcode?: string;
  stock: number;
  /** Meldebestand: ab hier nachordern */
  minStock: number;
  /** Sollbestand: bis hier auffüllen */
  parLevel: number;
  /** Einheiten pro Gebinde (Kiste, Karton, Stange) */
  packSize: number;
  purchasePrice: number;
  salesPrice: number;
  deposit: number;
  supplier: string;
  createdAt: string;
  updatedAt: string;
  /** Wer zuletzt geändert hat (vom Server, nur Anzeige). */
  updatedByName?: string;
};

export type ProductDraft = Omit<Product, 'id' | 'createdAt' | 'updatedAt' | 'updatedByName'>;

/**
 * Ein Lieferant als eigener Eintrag statt nur als Freitext am Produkt. Dadurch
 * überlebt ein selbst eingetippter Name das Löschen des letzten Produkts und
 * kann beim nächsten Anlegen als Vorschlag auftauchen.
 */
export type Supplier = {
  name: string;
  /** Zuletzt an einem Produkt verwendet – sortiert die Vorschläge. */
  lastUsedAt: string;
};

/** Freie Notiz, wie im Notizblock neben der Kasse. */
export type Note = {
  id: string;
  title: string;
  body: string;
  createdAt: string;
  updatedAt: string;
  /** Wer zuletzt geändert hat (vom Server, nur Anzeige). */
  updatedByName?: string;
};

/** Erste nicht leere Zeile des Textes, für die Vorschau in der Liste. */
export function notePreview(note: Note): string {
  const line = note.body
    .split('\n')
    .map((value) => value.trim())
    .find((value) => value.length > 0);
  return line ?? '';
}

/** Überschrift für die Liste – bei leerem Titel die erste Textzeile. */
export function noteTitle(note: Note): string {
  const title = note.title.trim();
  if (title.length > 0) return title;
  const preview = notePreview(note);
  return preview.length > 0 ? preview : 'Ohne Titel';
}

/** Ein Angebot eines Lieferanten für ein Produkt: Preis pro Gebinde plus Gebindegröße. */
export type SupplierPrice = {
  id: string;
  productId: string;
  supplier: string;
  /** Preis für ein komplettes Gebinde (Kiste, Karton, Stange) */
  packPrice: number;
  /** Einheiten pro Gebinde bei diesem Lieferanten */
  packSize: number;
  note?: string;
  updatedAt: string;
};

export type SupplierPriceDraft = Omit<SupplierPrice, 'id' | 'updatedAt'>;

/** Stückpreis aus Gebindepreis und Gebindegröße. */
export function unitPriceOf(offer: { packPrice: number; packSize: number }): number {
  const pack = Math.max(offer.packSize, 1);
  const price = offer.packPrice / pack;
  return Number.isFinite(price) ? price : 0;
}

export const MOVEMENT_REASONS = [
  'verkauf',
  'lieferung',
  'zaehlung',
  'schwund',
  'korrektur',
  'anlage',
  'import',
] as const;

export type MovementReason = (typeof MOVEMENT_REASONS)[number];

export const MOVEMENT_REASON_LABELS: Record<MovementReason, string> = {
  verkauf: 'Verkauf',
  lieferung: 'Lieferung',
  zaehlung: 'Zählung',
  schwund: 'Schwund',
  korrektur: 'Korrektur',
  anlage: 'Anlage',
  import: 'Import',
};

export type Movement = {
  id: string;
  productId: string;
  productName: string;
  delta: number;
  before: number;
  after: number;
  reason: MovementReason;
  note?: string;
  createdAt: string;
  /** Wer gebucht hat (vom Server). Ältere Buchungen haben keinen Namen. */
  memberId?: string;
  actorName?: string;
};

export type CountScope = 'alle' | Category;

export type CountSession = {
  id: string;
  startedAt: string;
  scope: CountScope;
  /** productId -> gezählte Menge */
  entries: Record<string, number>;
  /** productId -> wann gezählt (ISO). Verkäufe danach rechnet der Server oben drauf. */
  countedAt?: Record<string, string>;
};

export type OrderLine = {
  productId: string;
  name: string;
  unit: Unit;
  packSize: number;
  /** Menge in Einheiten */
  quantity: number;
  purchasePrice: number;
};

export type Order = {
  id: string;
  supplier: string;
  createdAt: string;
  receivedAt?: string;
  status: 'offen' | 'geliefert';
  lines: OrderLine[];
  createdByName?: string;
  receivedByName?: string;
};

/** Mengenangabe in Bestellungen: ganze Gebinde (Kisten) oder einzelne Einheiten. */
export const ORDER_UNIT_MODES = ['gebinde', 'stueck'] as const;

export type OrderUnitMode = (typeof ORDER_UNIT_MODES)[number];

export const ORDER_UNIT_MODE_LABELS: Record<OrderUnitMode, string> = {
  gebinde: 'Gebinde',
  stueck: 'Stück',
};

/** Ganze Gebinde einer Stückmenge, aufgerundet. */
export function packCount(quantity: number, packSize: number): number {
  const pack = Math.max(packSize, 1);
  return Math.ceil(Math.max(quantity, 0) / pack);
}

/** Stückmenge auf volle Gebinde aufrunden. */
export function roundUpToPack(quantity: number, packSize: number): number {
  return packCount(quantity, packSize) * Math.max(packSize, 1);
}

export type StockLevel = 'leer' | 'niedrig' | 'ok';

export function stockLevel(product: Product): StockLevel {
  if (product.stock <= 0) return 'leer';
  if (product.stock <= product.minStock) return 'niedrig';
  return 'ok';
}

/** Vorschlagsmenge in Einheiten, aufgerundet auf ganze Gebinde. */
export function reorderQuantity(product: Product): number {
  const missing = Math.max(product.parLevel - product.stock, 0);
  if (missing <= 0) return 0;
  return roundUpToPack(missing, product.packSize);
}
