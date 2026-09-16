import { barcodeSvgMarkup, type EncodedBarcode, formatBarcodeDigits } from './barcode';

export type LabelLayoutKey = 'a4-24' | 'a4-40' | 'a4-65';

export type LabelLayout = {
  key: LabelLayoutKey;
  label: string;
  hint: string;
  columns: number;
  rows: number;
  widthMm: number;
  heightMm: number;
  marginTopMm: number;
  marginLeftMm: number;
  nameSizePt: number;
  priceSizePt: number;
  codeHeightMm: number;
};

export const LABEL_LAYOUTS: Record<LabelLayoutKey, LabelLayout> = {
  'a4-24': {
    key: 'a4-24',
    label: '24 pro Bogen',
    hint: '70 × 37 mm, z. B. Avery L7159',
    columns: 3,
    rows: 8,
    widthMm: 70,
    heightMm: 37,
    marginTopMm: 0,
    marginLeftMm: 0,
    nameSizePt: 9,
    priceSizePt: 11,
    codeHeightMm: 13,
  },
  'a4-40': {
    key: 'a4-40',
    label: '40 pro Bogen',
    hint: '48,5 × 25,4 mm, z. B. Avery L7654',
    columns: 4,
    rows: 10,
    widthMm: 48.5,
    heightMm: 25.4,
    marginTopMm: 21.5,
    marginLeftMm: 8,
    nameSizePt: 7,
    priceSizePt: 8.5,
    codeHeightMm: 9,
  },
  'a4-65': {
    key: 'a4-65',
    label: '65 pro Bogen',
    hint: '38 × 21,2 mm, z. B. Avery L7651',
    columns: 5,
    rows: 13,
    widthMm: 38,
    heightMm: 21.2,
    marginTopMm: 10.7,
    marginLeftMm: 4.7,
    nameSizePt: 6,
    priceSizePt: 7,
    codeHeightMm: 7.5,
  },
};

export type LabelItem = {
  name: string;
  priceText: string;
  depositText?: string;
  supplier?: string;
  encoded: EncodedBarcode;
  copies: number;
};

export type LabelOptions = {
  storeName: string;
  showPrice: boolean;
  showSupplier: boolean;
  showCutLines: boolean;
};

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function labelMarkup(item: LabelItem, layout: LabelLayout, options: LabelOptions): string {
  const meta = [options.showPrice ? item.priceText : '', item.depositText]
    .filter((part) => part && part.length > 0)
    .join(' · ');

  const supplier = options.showSupplier && item.supplier ? item.supplier : '';

  return `<div class="label">
    <div class="name">${escapeHtml(item.name)}</div>
    ${meta ? `<div class="meta">${escapeHtml(meta)}</div>` : ''}
    <div class="code">${barcodeSvgMarkup(item.encoded, 40)}</div>
    <div class="digits">${escapeHtml(formatBarcodeDigits(item.encoded))}</div>
    ${supplier ? `<div class="supplier">${escapeHtml(supplier)}</div>` : ''}
  </div>`;
}

/** Ein Etikett pro Kopie, damit die Reihenfolge dem Regal folgt. */
export function expandLabels(items: LabelItem[]): LabelItem[] {
  const expanded: LabelItem[] = [];
  for (const item of items) {
    for (let copy = 0; copy < Math.max(item.copies, 1); copy += 1) expanded.push(item);
  }
  return expanded;
}

export function sheetCount(labelCount: number, layout: LabelLayout): number {
  const perSheet = layout.columns * layout.rows;
  return Math.ceil(labelCount / perSheet);
}

/** Druckfertiger A4-Etikettenbogen als HTML. */
export function buildLabelSheetHtml(
  items: LabelItem[],
  layout: LabelLayout,
  options: LabelOptions,
): string {
  const labels = expandLabels(items);
  const perSheet = layout.columns * layout.rows;
  const pages: LabelItem[][] = [];

  for (let index = 0; index < labels.length; index += perSheet) {
    pages.push(labels.slice(index, index + perSheet));
  }

  const body = pages
    .map(
      (page) =>
        `<section class="sheet">${page
          .map((item) => labelMarkup(item, layout, options))
          .join('')}</section>`,
    )
    .join('');

  return `<!DOCTYPE html>
<html lang="de">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Etiketten – ${escapeHtml(options.storeName)}</title>
<style>
  @page { size: A4 portrait; margin: 0; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; background: #fff; }
  body {
    font-family: -apple-system, BlinkMacSystemFont, 'Helvetica Neue', Helvetica, Arial, sans-serif;
    color: #000;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .sheet {
    width: 210mm;
    min-height: 297mm;
    padding-top: ${layout.marginTopMm}mm;
    padding-left: ${layout.marginLeftMm}mm;
    display: grid;
    grid-template-columns: repeat(${layout.columns}, ${layout.widthMm}mm);
    grid-auto-rows: ${layout.heightMm}mm;
    justify-content: start;
    align-content: start;
    page-break-after: always;
    break-after: page;
  }
  .sheet:last-child { page-break-after: auto; break-after: auto; }
  .label {
    width: ${layout.widthMm}mm;
    height: ${layout.heightMm}mm;
    padding: 1.5mm 2mm;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 0.6mm;
    overflow: hidden;
    text-align: center;
    ${options.showCutLines ? 'outline: 0.2mm dashed #bbb; outline-offset: -0.1mm;' : ''}
  }
  .name {
    font-size: ${layout.nameSizePt}pt;
    font-weight: 600;
    line-height: 1.15;
    max-height: ${layout.nameSizePt * 2.6}pt;
    overflow: hidden;
  }
  .meta { font-size: ${layout.priceSizePt}pt; font-weight: 700; }
  .code { width: 100%; height: ${layout.codeHeightMm}mm; }
  .code svg { display: block; width: 100%; height: 100%; }
  .digits {
    font-size: ${Math.max(layout.nameSizePt - 2, 5)}pt;
    letter-spacing: 0.4mm;
    font-variant-numeric: tabular-nums;
  }
  .supplier { font-size: ${Math.max(layout.nameSizePt - 2.5, 4.5)}pt; color: #555; }
</style>
</head>
<body>${body}</body>
</html>`;
}
