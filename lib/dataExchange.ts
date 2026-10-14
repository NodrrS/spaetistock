import { z } from 'zod';
import { APP_NAME } from './brand';
import { parseCsv, toCsv } from './csv';
import type { DailyStats } from './daily';
import {
  CATEGORIES,
  CATEGORY_LABELS,
  type Category,
  type CountSession,
  type Movement,
  MOVEMENT_REASON_LABELS,
  MOVEMENT_REASONS,
  type Note,
  type Order,
  type Product,
  type Supplier,
  type SupplierPrice,
  type Unit,
  UNITS,
} from './types';

/* ------------------------------------------------------------------ Zahlen */

function num(value: number, decimals = 2): string {
  return value.toFixed(decimals).replace('.', ',');
}

function parseDecimal(input: string): number | undefined {
  const cleaned = input.replace(/[^\d,.-]/g, '').trim();
  if (cleaned.length === 0) return undefined;
  // "1.234,56" -> "1234.56", "1234.56" bleibt gültig
  const normalized =
    cleaned.includes(',') && cleaned.includes('.')
      ? cleaned.replace(/\./g, '').replace(',', '.')
      : cleaned.replace(',', '.');
  const value = Number.parseFloat(normalized);
  return Number.isFinite(value) ? value : undefined;
}

function parseCount(input: string): number | undefined {
  const value = parseDecimal(input);
  return value === undefined ? undefined : Math.max(Math.round(value), 0);
}

/* ------------------------------------------------------------- Spalten-Map */

const PRODUCT_HEADER = [
  'ID',
  'Name',
  'Kategorie',
  'Einheit',
  'Barcode',
  'Bestand',
  'Meldebestand',
  'Sollbestand',
  'Gebinde',
  'EK',
  'VK',
  'Pfand',
  'Lieferant',
] as const;

type Field =
  | 'id'
  | 'name'
  | 'category'
  | 'unit'
  | 'barcode'
  | 'stock'
  | 'minStock'
  | 'parLevel'
  | 'packSize'
  | 'purchasePrice'
  | 'salesPrice'
  | 'deposit'
  | 'supplier';

function normalizeHeader(value: string): string {
  return value
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]/g, '');
}

const HEADER_ALIASES: Record<string, Field> = {
  id: 'id',
  artikelid: 'id',
  name: 'name',
  produkt: 'name',
  artikel: 'name',
  bezeichnung: 'name',
  kategorie: 'category',
  category: 'category',
  einheit: 'unit',
  unit: 'unit',
  barcode: 'barcode',
  ean: 'barcode',
  gtin: 'barcode',
  bestand: 'stock',
  istbestand: 'stock',
  menge: 'stock',
  stock: 'stock',
  meldebestand: 'minStock',
  minbestand: 'minStock',
  min: 'minStock',
  sollbestand: 'parLevel',
  soll: 'parLevel',
  zielbestand: 'parLevel',
  gebinde: 'packSize',
  gebindegroesse: 'packSize',
  vpe: 'packSize',
  packsize: 'packSize',
  ek: 'purchasePrice',
  ekpreis: 'purchasePrice',
  einkaufspreis: 'purchasePrice',
  vk: 'salesPrice',
  vkpreis: 'salesPrice',
  verkaufspreis: 'salesPrice',
  preis: 'salesPrice',
  pfand: 'deposit',
  deposit: 'deposit',
  lieferant: 'supplier',
  supplier: 'supplier',
};

const CATEGORY_BY_LABEL = new Map<string, Category>([
  ...CATEGORIES.map((key) => [key, key] as const),
  ...CATEGORIES.map((key) => [normalizeHeader(CATEGORY_LABELS[key]), key] as const),
]);

const UNIT_BY_LABEL = new Map<string, Unit>(
  UNITS.map((unit) => [normalizeHeader(unit), unit] as const),
);

/* ---------------------------------------------------------------- Export */

export function buildProductsCsv(products: Product[]): string {
  const rows: string[][] = [[...PRODUCT_HEADER]];
  for (const product of products) {
    rows.push([
      product.id,
      product.name,
      CATEGORY_LABELS[product.category],
      product.unit,
      product.barcode ?? '',
      String(product.stock),
      String(product.minStock),
      String(product.parLevel),
      String(product.packSize),
      num(product.purchasePrice),
      num(product.salesPrice),
      num(product.deposit),
      product.supplier,
    ]);
  }
  return toCsv(rows);
}

export function buildTemplateCsv(): string {
  return toCsv([
    [...PRODUCT_HEADER],
    [
      '',
      'Sternburg Export 0,5 l',
      'Bier',
      'Flasche',
      '4014086101015',
      '34',
      '24',
      '80',
      '20',
      '0,45',
      '1,20',
      '0,08',
      'Getränke Hoffmann',
    ],
    [
      '',
      'Club Mate 0,5 l',
      'Softdrinks',
      'Flasche',
      '',
      '12',
      '12',
      '48',
      '20',
      '0,85',
      '2,00',
      '0,15',
      'Metro',
    ],
  ]);
}

export function buildMovementsCsv(movements: Movement[]): string {
  const rows: string[][] = [
    ['Datum', 'Produkt', 'Grund', 'Veraenderung', 'Vorher', 'Nachher', 'Notiz'],
  ];
  for (const movement of movements) {
    rows.push([
      movement.createdAt,
      movement.productName,
      MOVEMENT_REASON_LABELS[movement.reason],
      String(movement.delta),
      String(movement.before),
      String(movement.after),
      movement.note ?? '',
    ]);
  }
  return toCsv(rows);
}

/* ---------------------------------------------------------------- Import */

export type ImportRow = {
  line: number;
  id?: string;
  name: string;
  barcode?: string;
  category?: Category;
  unit?: Unit;
  stock?: number;
  minStock?: number;
  parLevel?: number;
  packSize?: number;
  purchasePrice?: number;
  salesPrice?: number;
  deposit?: number;
  supplier?: string;
};

export type ImportIssue = { line: number; message: string };

export type ProductsCsvParseResult = {
  rows: ImportRow[];
  issues: ImportIssue[];
  /** Spalten, die in der Datei gefunden wurden. */
  fields: Field[];
  /** true, wenn die Datei keine verwertbare Kopfzeile hat. */
  invalidHeader: boolean;
};

export function parseProductsCsv(text: string): ProductsCsvParseResult {
  const table = parseCsv(text);
  if (table.length === 0) {
    return {
      rows: [],
      issues: [{ line: 1, message: 'Datei ist leer.' }],
      fields: [],
      invalidHeader: true,
    };
  }

  const header = table[0] ?? [];
  const mapping = header.map((cell) => HEADER_ALIASES[normalizeHeader(cell)]);
  const fields = mapping.filter((field): field is Field => field !== undefined);

  if (!fields.includes('name')) {
    return {
      rows: [],
      issues: [
        {
          line: 1,
          message:
            'Kopfzeile ohne Spalte "Name". Erwartet: Name;Bestand;… (Vorlage herunterladen).',
        },
      ],
      fields,
      invalidHeader: true,
    };
  }

  const rows: ImportRow[] = [];
  const issues: ImportIssue[] = [];
  const seen = new Set<string>();

  for (let index = 1; index < table.length; index += 1) {
    const line = index + 1;
    const cells = table[index] ?? [];
    const get = (field: Field): string => {
      const column = mapping.indexOf(field);
      return column >= 0 ? (cells[column] ?? '').trim() : '';
    };

    const name = get('name');
    if (name.length === 0) {
      issues.push({ line, message: 'Zeile ohne Namen übersprungen.' });
      continue;
    }

    const key = name.toLowerCase().replace(/\s+/g, ' ');
    if (seen.has(key)) {
      issues.push({ line, message: `"${name}" kommt mehrfach vor – nur die erste Zeile zählt.` });
      continue;
    }
    seen.add(key);

    const row: ImportRow = { line, name };

    const id = get('id');
    if (id.length > 0) row.id = id;

    const barcode = get('barcode').replace(/\s/g, '');
    if (barcode.length > 0) row.barcode = barcode;

    const supplier = get('supplier');
    if (supplier.length > 0) row.supplier = supplier;

    const categoryCell = get('category');
    if (categoryCell.length > 0) {
      const category = CATEGORY_BY_LABEL.get(normalizeHeader(categoryCell));
      if (category) {
        row.category = category;
      } else {
        issues.push({
          line,
          message: `Kategorie "${categoryCell}" unbekannt – bleibt unverändert.`,
        });
      }
    }

    const unitCell = get('unit');
    if (unitCell.length > 0) {
      const unit = UNIT_BY_LABEL.get(normalizeHeader(unitCell));
      if (unit) {
        row.unit = unit;
      } else {
        issues.push({ line, message: `Einheit "${unitCell}" unbekannt – bleibt unverändert.` });
      }
    }

    const stock = parseCount(get('stock'));
    if (stock !== undefined) row.stock = stock;
    const minStock = parseCount(get('minStock'));
    if (minStock !== undefined) row.minStock = minStock;
    const parLevel = parseCount(get('parLevel'));
    if (parLevel !== undefined) row.parLevel = parLevel;
    const packSize = parseCount(get('packSize'));
    if (packSize !== undefined) row.packSize = Math.max(packSize, 1);

    const purchasePrice = parseDecimal(get('purchasePrice'));
    if (purchasePrice !== undefined) row.purchasePrice = Math.max(purchasePrice, 0);
    const salesPrice = parseDecimal(get('salesPrice'));
    if (salesPrice !== undefined) row.salesPrice = Math.max(salesPrice, 0);
    const deposit = parseDecimal(get('deposit'));
    if (deposit !== undefined) row.deposit = Math.max(deposit, 0);

    rows.push(row);
  }

  return { rows, issues, fields, invalidHeader: false };
}

function nameKey(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

/** Findet das passende Produkt: erst ID, dann Barcode, dann Name. */
export function findMatchIndex(products: Product[], row: ImportRow): number {
  if (row.id) {
    const byId = products.findIndex((product) => product.id === row.id);
    if (byId >= 0) return byId;
  }
  if (row.barcode) {
    const byBarcode = products.findIndex((product) => product.barcode === row.barcode);
    if (byBarcode >= 0) return byBarcode;
  }
  const key = nameKey(row.name);
  return products.findIndex((product) => nameKey(product.name) === key);
}

export type ImportPreview = {
  total: number;
  matched: number;
  unmatched: number;
  stockChanges: number;
};

export function previewImport(products: Product[], rows: ImportRow[]): ImportPreview {
  let matched = 0;
  let stockChanges = 0;

  for (const row of rows) {
    const index = findMatchIndex(products, row);
    if (index >= 0) {
      matched += 1;
      const product = products[index];
      if (product && row.stock !== undefined && row.stock !== product.stock) stockChanges += 1;
    } else if (row.stock !== undefined && row.stock > 0) {
      stockChanges += 1;
    }
  }

  return { total: rows.length, matched, unmatched: rows.length - matched, stockChanges };
}

/* ---------------------------------------------------------------- Backup */

// Bleibt beim alten Namen: Sicherungen von früher müssen lesbar bleiben.
export const BACKUP_FORMAT = 'spaetistock-backup';
export const BACKUP_VERSION = 1;

export type BackupPayload = {
  format: typeof BACKUP_FORMAT;
  version: number;
  exportedAt: string;
  storeName: string;
  settings: { storeName: string; ownerName: string };
  products: Product[];
  movements: Movement[];
  orders: Order[];
  supplierPrices: SupplierPrice[];
  suppliers: Supplier[];
  notes: Note[];
  daily: DailyStats;
  count: CountSession | null;
};

const categorySchema = z.enum(CATEGORIES);
const unitSchema = z.enum(UNITS);

const productSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  category: categorySchema,
  unit: unitSchema,
  barcode: z.string().optional(),
  stock: z.number(),
  minStock: z.number(),
  parLevel: z.number(),
  packSize: z.number(),
  purchasePrice: z.number(),
  salesPrice: z.number(),
  deposit: z.number(),
  supplier: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

const movementSchema = z.object({
  id: z.string(),
  productId: z.string(),
  productName: z.string(),
  delta: z.number(),
  before: z.number(),
  after: z.number(),
  reason: z.enum(MOVEMENT_REASONS).catch('korrektur'),
  note: z.string().optional(),
  createdAt: z.string(),
});

const orderSchema = z.object({
  id: z.string(),
  supplier: z.string(),
  createdAt: z.string(),
  receivedAt: z.string().optional(),
  status: z.enum(['offen', 'geliefert']),
  lines: z.array(
    z.object({
      productId: z.string(),
      name: z.string(),
      unit: unitSchema,
      packSize: z.number(),
      quantity: z.number(),
      purchasePrice: z.number(),
    }),
  ),
});

const supplierPriceSchema = z.object({
  id: z.string(),
  productId: z.string(),
  supplier: z.string(),
  packPrice: z.number(),
  packSize: z.number(),
  note: z.string().optional(),
  updatedAt: z.string(),
});

const supplierSchema = z.object({
  name: z.string().min(1),
  lastUsedAt: z.string(),
});

const noteSchema = z.object({
  id: z.string().min(1),
  title: z.string(),
  body: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

const dayStatSchema = z.object({
  sold: z.number().optional(),
  minus: z.number().optional(),
  shrink: z.number().optional(),
  countLoss: z.number().optional(),
  delivered: z.number().optional(),
  plus: z.number().optional(),
  countGain: z.number().optional(),
});

const backupSchema = z.object({
  format: z.literal(BACKUP_FORMAT),
  version: z.number(),
  exportedAt: z.string().optional(),
  settings: z
    .object({ storeName: z.string().optional(), ownerName: z.string().optional() })
    .optional(),
  products: z.array(productSchema),
  movements: z.array(movementSchema).optional(),
  orders: z.array(orderSchema).optional(),
  supplierPrices: z.array(supplierPriceSchema).optional(),
  // Erst ab der Version mit Lieferantenliste und Notizen dabei – ältere
  // Sicherungen müssen weiter einlesbar bleiben.
  suppliers: z.array(supplierSchema).optional(),
  notes: z.array(noteSchema).optional(),
  // Tagessummen erst ab Version mit Dashboard; fehlen sie, werden sie aus den
  // Buchungen der Sicherung nachgebildet.
  daily: z.record(z.string(), z.record(z.string(), dayStatSchema)).optional(),
  count: z
    .object({
      id: z.string(),
      startedAt: z.string(),
      scope: z.string(),
      entries: z.record(z.string(), z.number()),
    })
    .nullish(),
});

export type ParsedBackup = {
  settings: { storeName: string; ownerName: string };
  products: Product[];
  movements: Movement[];
  orders: Order[];
  supplierPrices: SupplierPrice[];
  suppliers: Supplier[];
  notes: Note[];
  /** undefined bei älteren Sicherungen */
  daily?: DailyStats;
  exportedAt?: string;
};

export function buildBackupJson(payload: Omit<BackupPayload, 'format' | 'version'>): string {
  return JSON.stringify({ format: BACKUP_FORMAT, version: BACKUP_VERSION, ...payload }, null, 2);
}

export function parseBackupJson(text: string): { data?: ParsedBackup; error?: string } {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { error: 'Die Datei ist kein gültiges JSON.' };
  }

  const result = backupSchema.safeParse(raw);
  if (!result.success) {
    return { error: `Das ist keine ${APP_NAME}-Sicherung oder die Datei ist beschädigt.` };
  }

  const value = result.data;
  return {
    data: {
      settings: {
        storeName: value.settings?.storeName ?? '',
        ownerName: value.settings?.ownerName ?? '',
      },
      products: value.products,
      movements: (value.movements ?? []) satisfies Movement[],
      orders: value.orders ?? [],
      supplierPrices: value.supplierPrices ?? [],
      suppliers: value.suppliers ?? [],
      notes: value.notes ?? [],
      daily: value.daily,
      exportedAt: value.exportedAt,
    },
  };
}

/* --------------------------------------------------------------- Dateien */

export type ImportKind = 'csv' | 'backup';

export function detectImportKind(fileName: string, text: string): ImportKind {
  const trimmed = text.trimStart();
  if (fileName.toLowerCase().endsWith('.json')) return 'backup';
  if (trimmed.startsWith('{') && trimmed.includes(BACKUP_FORMAT)) return 'backup';
  return 'csv';
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

function stamp(date = new Date()): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}-${pad(
    date.getHours(),
  )}${pad(date.getMinutes())}`;
}

function slug(value: string): string {
  const base = normalizeHeader(value.replace(/\s+/g, '-')).slice(0, 24);
  return base.length > 0 ? base : 'spaeti';
}

export function exportFileName(
  storeName: string,
  kind: 'inventar' | 'verlauf' | 'sicherung' | 'vorlage' | 'bericht' | 'preise',
): string {
  if (kind === 'vorlage') return 'spaetihelp-vorlage.csv';
  const isExcel = kind === 'bericht' || kind === 'preise';
  const extension = kind === 'sicherung' ? 'json' : isExcel ? 'xlsx' : 'csv';
  return `${slug(storeName)}-${kind}-${stamp()}.${extension}`;
}
