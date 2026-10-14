import { type CellObject, utils, type WorkBook, type WorkSheet, write } from 'xlsx';
import { buildComparisons } from './pricing';
import { APP_NAME } from './brand';
import {
  CATEGORIES,
  CATEGORY_LABELS,
  type Category,
  type Movement,
  MOVEMENT_REASON_LABELS,
  type Order,
  type Product,
  reorderQuantity,
  stockLevel,
  type SupplierPrice,
} from './types';

export const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export type ReportInput = {
  storeName: string;
  exportedAt: Date;
  products: Product[];
  movements: Movement[];
  orders: Order[];
  supplierPrices: SupplierPrice[];
};

type Cell = string | number | Date | null;
type Format = 'text' | 'int' | 'money' | 'percent' | 'date';

const MONEY = '#,##0.00 "€"';
const PERCENT = '0.0 "%"';
const DATE = 'DD.MM.YYYY HH:MM';

function isCellObject(value: unknown): value is CellObject {
  return typeof value === 'object' && value !== null && 't' in value;
}

function cellAt(sheet: WorkSheet, address: string): CellObject | undefined {
  const value: unknown = sheet[address];
  return isCellObject(value) ? value : undefined;
}

function applyFormat(cell: CellObject, format: Format): void {
  if (format === 'money') cell.z = MONEY;
  else if (format === 'percent') cell.z = PERCENT;
  else if (format === 'int') cell.z = '0';
  else if (format === 'date') cell.z = DATE;
}

function makeSheet(
  header: string[],
  rows: Cell[][],
  formats: Format[],
  widths: number[],
): WorkSheet {
  const sheet = utils.aoa_to_sheet([header, ...rows], { cellDates: true });
  sheet['!cols'] = widths.map((wch) => ({ wch }));

  if (rows.length > 0) {
    sheet['!autofilter'] = {
      ref: utils.encode_range({
        s: { r: 0, c: 0 },
        e: { r: rows.length, c: header.length - 1 },
      }),
    };
  }

  for (let row = 1; row <= rows.length; row += 1) {
    for (let column = 0; column < header.length; column += 1) {
      const cell = cellAt(sheet, utils.encode_cell({ r: row, c: column }));
      if (cell) applyFormat(cell, formats[column] ?? 'text');
    }
  }

  return sheet;
}

type ProductStats = {
  sold: number;
  delivered: number;
  shrink: number;
  countDiff: number;
  corrections: number;
};

function emptyStats(): ProductStats {
  return { sold: 0, delivered: 0, shrink: 0, countDiff: 0, corrections: 0 };
}

function collectStats(movements: Movement[]): Map<string, ProductStats> {
  const stats = new Map<string, ProductStats>();

  for (const movement of movements) {
    const current = stats.get(movement.productId) ?? emptyStats();
    if (movement.reason === 'verkauf') current.sold += Math.max(-movement.delta, 0);
    else if (movement.reason === 'lieferung') current.delivered += Math.max(movement.delta, 0);
    else if (movement.reason === 'schwund') current.shrink += Math.max(-movement.delta, 0);
    else if (movement.reason === 'zaehlung') current.countDiff += movement.delta;
    else if (movement.reason === 'korrektur') current.corrections += movement.delta;
    stats.set(movement.productId, current);
  }

  return stats;
}

function stockSheet(products: Product[]): WorkSheet {
  const rows: Cell[][] = products.map((product) => {
    const margin = product.salesPrice - product.purchasePrice;
    const marginPercent = product.salesPrice > 0 ? (margin / product.salesPrice) * 100 : 0;
    const level = stockLevel(product);
    return [
      product.name,
      CATEGORY_LABELS[product.category],
      product.unit,
      product.barcode ?? '',
      product.supplier,
      product.stock,
      product.minStock,
      product.parLevel,
      product.packSize,
      product.purchasePrice,
      product.salesPrice,
      product.deposit,
      product.stock * product.purchasePrice,
      product.stock * product.salesPrice,
      margin,
      marginPercent,
      level === 'leer' ? 'leer' : level === 'niedrig' ? 'niedrig' : 'ok',
      reorderQuantity(product),
      new Date(product.updatedAt),
    ];
  });

  return makeSheet(
    [
      'Produkt',
      'Kategorie',
      'Einheit',
      'Barcode',
      'Lieferant',
      'Bestand',
      'Meldebestand',
      'Sollbestand',
      'Gebinde',
      'EK',
      'VK',
      'Pfand',
      'Warenwert EK',
      'Warenwert VK',
      'Marge/Stück',
      'Marge %',
      'Status',
      'Nachbestellen',
      'Zuletzt geändert',
    ],
    rows,
    [
      'text',
      'text',
      'text',
      'text',
      'text',
      'int',
      'int',
      'int',
      'int',
      'money',
      'money',
      'money',
      'money',
      'money',
      'money',
      'percent',
      'text',
      'int',
      'date',
    ],
    [30, 12, 10, 15, 18, 9, 13, 12, 9, 10, 10, 8, 13, 13, 12, 9, 9, 13, 18],
  );
}

function movementSheet(movements: Movement[], products: Product[]): WorkSheet {
  const byId = new Map(products.map((product) => [product.id, product]));

  const rows: Cell[][] = movements.map((movement) => {
    const product = byId.get(movement.productId);
    const salesPrice = product?.salesPrice ?? 0;
    const purchasePrice = product?.purchasePrice ?? 0;
    const isSale = movement.reason === 'verkauf';
    return [
      new Date(movement.createdAt),
      movement.productName,
      product ? CATEGORY_LABELS[product.category] : '',
      MOVEMENT_REASON_LABELS[movement.reason],
      movement.delta,
      movement.before,
      movement.after,
      isSale ? Math.max(-movement.delta, 0) * salesPrice : 0,
      isSale ? Math.max(-movement.delta, 0) * (salesPrice - purchasePrice) : 0,
      movement.note ?? '',
    ];
  });

  return makeSheet(
    [
      'Datum',
      'Produkt',
      'Kategorie',
      'Grund',
      'Veränderung',
      'Vorher',
      'Nachher',
      'Umsatz VK',
      'Rohertrag',
      'Notiz',
    ],
    rows,
    ['date', 'text', 'text', 'text', 'int', 'int', 'int', 'money', 'money', 'text'],
    [18, 30, 12, 12, 12, 9, 9, 12, 12, 24],
  );
}

function salesSheet(products: Product[], movements: Movement[]): WorkSheet {
  const stats = collectStats(movements);

  const rows: Cell[][] = products.map((product) => {
    const stat = stats.get(product.id) ?? emptyStats();
    const revenue = stat.sold * product.salesPrice;
    const profit = stat.sold * (product.salesPrice - product.purchasePrice);
    return [
      product.name,
      CATEGORY_LABELS[product.category],
      product.supplier,
      stat.sold,
      revenue,
      profit,
      stat.delivered,
      stat.shrink,
      stat.shrink * product.purchasePrice,
      stat.countDiff,
      stat.corrections,
      product.stock,
      stat.sold > 0 ? product.stock / stat.sold : 0,
    ];
  });

  rows.sort((a, b) => Number(b[4] ?? 0) - Number(a[4] ?? 0));

  return makeSheet(
    [
      'Produkt',
      'Kategorie',
      'Lieferant',
      'Verkauft (Stück)',
      'Umsatz VK',
      'Rohertrag',
      'Wareneingang',
      'Schwund',
      'Schwund EK',
      'Zähldifferenz',
      'Korrekturen',
      'Bestand jetzt',
      'Reichweite (Faktor)',
    ],
    rows,
    [
      'text',
      'text',
      'text',
      'int',
      'money',
      'money',
      'int',
      'int',
      'money',
      'int',
      'int',
      'int',
      'text',
    ],
    [30, 12, 18, 15, 13, 12, 14, 10, 12, 14, 12, 13, 18],
  );
}

function categorySheet(products: Product[], movements: Movement[]): WorkSheet {
  const stats = collectStats(movements);

  const rows: Cell[][] = CATEGORIES.map((category: Category) => {
    const items = products.filter((product) => product.category === category);
    let purchaseValue = 0;
    let salesValue = 0;
    let sold = 0;
    let revenue = 0;
    let profit = 0;

    for (const product of items) {
      const stat = stats.get(product.id) ?? emptyStats();
      purchaseValue += product.stock * product.purchasePrice;
      salesValue += product.stock * product.salesPrice;
      sold += stat.sold;
      revenue += stat.sold * product.salesPrice;
      profit += stat.sold * (product.salesPrice - product.purchasePrice);
    }

    return [
      CATEGORY_LABELS[category],
      items.length,
      items.reduce((sum, product) => sum + product.stock, 0),
      purchaseValue,
      salesValue,
      sold,
      revenue,
      profit,
      revenue > 0 ? (profit / revenue) * 100 : 0,
    ];
  }).filter((row) => Number(row[1] ?? 0) > 0);

  return makeSheet(
    [
      'Kategorie',
      'Produkte',
      'Bestand (Stück)',
      'Warenwert EK',
      'Warenwert VK',
      'Verkauft (Stück)',
      'Umsatz VK',
      'Rohertrag',
      'Rohertrag %',
    ],
    rows,
    ['text', 'int', 'int', 'money', 'money', 'int', 'money', 'money', 'percent'],
    [16, 10, 15, 13, 13, 15, 13, 12, 13],
  );
}

function priceSheet(products: Product[], supplierPrices: SupplierPrice[]): WorkSheet {
  const comparisons = buildComparisons(products, supplierPrices);
  const rows: Cell[][] = [];

  for (const comparison of comparisons) {
    for (const offer of comparison.offers) {
      rows.push([
        comparison.product.name,
        offer.entry.supplier,
        offer.entry.packSize,
        offer.entry.packPrice,
        offer.unitPrice,
        offer.isBest ? 'ja' : '',
        offer.extraPerUnit,
        comparison.product.purchasePrice,
        comparison.product.purchasePrice - offer.unitPrice,
        offer.entry.note ?? '',
        new Date(offer.entry.updatedAt),
      ]);
    }
  }

  return makeSheet(
    [
      'Produkt',
      'Lieferant',
      'Gebinde',
      'Gebindepreis',
      'Stückpreis',
      'Bestpreis',
      'Aufschlag/Stück',
      'Aktueller EK',
      'Ersparnis/Stück',
      'Notiz',
      'Stand',
    ],
    rows,
    ['text', 'text', 'int', 'money', 'money', 'text', 'money', 'money', 'money', 'text', 'date'],
    [30, 20, 9, 14, 12, 10, 15, 13, 15, 24, 18],
  );
}

function orderSheet(orders: Order[]): WorkSheet {
  const rows: Cell[][] = [];

  for (const order of orders) {
    for (const line of order.lines) {
      rows.push([
        new Date(order.createdAt),
        order.supplier,
        order.status === 'offen' ? 'offen' : 'geliefert',
        order.receivedAt ? new Date(order.receivedAt) : '',
        line.name,
        line.quantity,
        line.packSize,
        line.purchasePrice,
        line.quantity * line.purchasePrice,
      ]);
    }
  }

  return makeSheet(
    [
      'Bestellt am',
      'Lieferant',
      'Status',
      'Geliefert am',
      'Produkt',
      'Menge',
      'Gebinde',
      'EK',
      'Summe EK',
    ],
    rows,
    ['date', 'text', 'text', 'date', 'text', 'int', 'int', 'money', 'money'],
    [18, 20, 12, 18, 30, 9, 9, 10, 12],
  );
}

function summarySheet(input: ReportInput): WorkSheet {
  const { products, movements, orders, supplierPrices } = input;
  const stats = collectStats(movements);

  let purchaseValue = 0;
  let salesValue = 0;
  let depositValue = 0;
  let revenue = 0;
  let profit = 0;
  let shrinkValue = 0;

  for (const product of products) {
    const stat = stats.get(product.id) ?? emptyStats();
    purchaseValue += product.stock * product.purchasePrice;
    salesValue += product.stock * product.salesPrice;
    depositValue += product.stock * product.deposit;
    revenue += stat.sold * product.salesPrice;
    profit += stat.sold * (product.salesPrice - product.purchasePrice);
    shrinkValue += stat.shrink * product.purchasePrice;
  }

  const comparisons = buildComparisons(products, supplierPrices);
  const savings = comparisons.reduce((sum, item) => sum + item.savingPerRefill, 0);
  const dates = movements.map((movement) => new Date(movement.createdAt).getTime());

  const rows: Cell[][] = [
    ['Laden', input.storeName],
    ['Export', input.exportedAt],
    ['Produkte', products.length],
    ['Davon nachbestellen', products.filter((product) => stockLevel(product) !== 'ok').length],
    ['Bestand (Stück)', products.reduce((sum, product) => sum + product.stock, 0)],
    ['Warenwert EK', purchaseValue],
    ['Warenwert VK', salesValue],
    ['Pfandwert', depositValue],
    ['Umsatz laut Verlauf', revenue],
    ['Rohertrag laut Verlauf', profit],
    ['Schwund zum EK', shrinkValue],
    ['Buchungen im Verlauf', movements.length],
    [
      'Zeitraum Verlauf',
      dates.length > 0
        ? `${new Date(Math.min(...dates)).toLocaleDateString('de-DE')} – ${new Date(
            Math.max(...dates),
          ).toLocaleDateString('de-DE')}`
        : 'keine Buchungen',
    ],
    ['Bestellungen', orders.length],
    ['Offene Bestellungen', orders.filter((order) => order.status === 'offen').length],
    ['Erfasste Lieferantenpreise', supplierPrices.length],
    ['Sparpotenzial pro Nachbestellung', savings],
  ];

  const sheet = utils.aoa_to_sheet([['Kennzahl', 'Wert'], ...rows], { cellDates: true });
  sheet['!cols'] = [{ wch: 32 }, { wch: 26 }];

  const moneyRows = new Set(['Warenwert EK', 'Warenwert VK', 'Pfandwert', 'Schwund zum EK']);
  moneyRows.add('Umsatz laut Verlauf');
  moneyRows.add('Rohertrag laut Verlauf');
  moneyRows.add('Sparpotenzial pro Nachbestellung');

  rows.forEach((row, index) => {
    const cell = cellAt(sheet, utils.encode_cell({ r: index + 1, c: 1 }));
    if (!cell) return;
    const label = String(row[0] ?? '');
    if (moneyRows.has(label)) applyFormat(cell, 'money');
    else if (label === 'Export') applyFormat(cell, 'date');
  });

  return sheet;
}

/** Kompletter Bericht als Excel-Arbeitsmappe, Base64-kodiert. */
export function buildReportXlsxBase64(input: ReportInput): string {
  const workbook: WorkBook = utils.book_new();
  workbook.Props = {
    Title: `${APP_NAME} Bericht – ${input.storeName}`,
    Author: input.storeName,
    CreatedDate: input.exportedAt,
  };

  utils.book_append_sheet(workbook, summarySheet(input), 'Übersicht');
  utils.book_append_sheet(workbook, stockSheet(input.products), 'Bestand');
  utils.book_append_sheet(workbook, salesSheet(input.products, input.movements), 'Auswertung');
  utils.book_append_sheet(workbook, categorySheet(input.products, input.movements), 'Kategorien');
  utils.book_append_sheet(workbook, movementSheet(input.movements, input.products), 'Bewegungen');
  utils.book_append_sheet(
    workbook,
    priceSheet(input.products, input.supplierPrices),
    'Lieferantenpreise',
  );
  utils.book_append_sheet(workbook, orderSheet(input.orders), 'Bestellungen');

  return write(workbook, { bookType: 'xlsx', type: 'base64', compression: true });
}

/** Nur die Lieferantenpreise als eigene Arbeitsmappe. */
export function buildPriceXlsxBase64(
  storeName: string,
  products: Product[],
  supplierPrices: SupplierPrice[],
): string {
  const workbook: WorkBook = utils.book_new();
  workbook.Props = { Title: `Lieferantenpreise – ${storeName}`, Author: storeName };
  utils.book_append_sheet(workbook, priceSheet(products, supplierPrices), 'Lieferantenpreise');
  return write(workbook, { bookType: 'xlsx', type: 'base64', compression: true });
}
