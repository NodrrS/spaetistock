/**
 * EAN-13 / EAN-8 Kodierung für Etiketten.
 * Bewusst nur EAN, weil Handscanner und die Kamera-Erkennung der App darauf ausgelegt sind.
 */

const LEFT_ODD = [
  '0001101',
  '0011001',
  '0010011',
  '0111101',
  '0100011',
  '0110001',
  '0101111',
  '0111011',
  '0110111',
  '0001011',
];

const LEFT_EVEN = [
  '0100111',
  '0110011',
  '0011011',
  '0100001',
  '0011101',
  '0111001',
  '0000101',
  '0010001',
  '0001001',
  '0010111',
];

const RIGHT = [
  '1110010',
  '1100110',
  '1101100',
  '1000010',
  '1011100',
  '1001110',
  '1010000',
  '1000100',
  '1001000',
  '1110100',
];

/** Parität der Ziffern 2–7, gesteuert von der ersten Ziffer. */
const PARITY = [
  'AAAAAA',
  'AABABB',
  'AABBAB',
  'AABBBA',
  'ABAABB',
  'ABBAAB',
  'ABBBAA',
  'ABABAB',
  'ABABBA',
  'ABBABA',
];

const GUARD = '101';
const CENTER = '01010';

export type BarcodeSymbology = 'ean13' | 'ean8';

export type EncodedBarcode = {
  symbology: BarcodeSymbology;
  /** Vollständiger Code inklusive Prüfziffer */
  value: string;
  /** Modulmuster, '1' = Balken, '0' = Lücke */
  modules: string;
};

export function digitsOnly(raw: string): string {
  return raw.replace(/\D/g, '');
}

function digitAt(value: string, index: number): number {
  return value.charCodeAt(index) - 48;
}

export function ean13CheckDigit(first12: string): number {
  let sum = 0;
  for (let index = 0; index < 12; index += 1) {
    sum += digitAt(first12, index) * (index % 2 === 0 ? 1 : 3);
  }
  return (10 - (sum % 10)) % 10;
}

export function ean8CheckDigit(first7: string): number {
  let sum = 0;
  for (let index = 0; index < 7; index += 1) {
    sum += digitAt(first7, index) * (index % 2 === 0 ? 3 : 1);
  }
  return (10 - (sum % 10)) % 10;
}

function isValidEan13(value: string): boolean {
  return value.length === 13 && ean13CheckDigit(value.slice(0, 12)) === digitAt(value, 12);
}

function isValidEan8(value: string): boolean {
  return value.length === 8 && ean8CheckDigit(value.slice(0, 7)) === digitAt(value, 7);
}

/**
 * Bringt eine eingegebene Nummer auf einen druckbaren EAN.
 * 13 Stellen: muss gültig sein. 12 Stellen: UPC-A (führende Null) oder Prüfziffer wird ergänzt.
 * 8 Stellen: EAN-8. 7 Stellen: Prüfziffer wird ergänzt.
 */
export function normalizeToEan(raw: string): string | null {
  const digits = digitsOnly(raw);

  if (digits.length === 13) return isValidEan13(digits) ? digits : null;

  if (digits.length === 12) {
    const asUpc = `0${digits}`;
    if (isValidEan13(asUpc)) return asUpc;
    return `${digits}${ean13CheckDigit(digits)}`;
  }

  if (digits.length === 8) return isValidEan8(digits) ? digits : null;
  if (digits.length === 7) return `${digits}${ean8CheckDigit(digits)}`;

  return null;
}

export function encodeEan(raw: string): EncodedBarcode | null {
  const value = normalizeToEan(raw);
  if (!value) return null;

  if (value.length === 13) {
    const parity = PARITY[digitAt(value, 0)] ?? PARITY[0] ?? '';
    let modules = GUARD;

    for (let index = 1; index <= 6; index += 1) {
      const digit = digitAt(value, index);
      const table = parity[index - 1] === 'A' ? LEFT_ODD : LEFT_EVEN;
      modules += table[digit] ?? '';
    }

    modules += CENTER;

    for (let index = 7; index <= 12; index += 1) {
      modules += RIGHT[digitAt(value, index)] ?? '';
    }

    return { symbology: 'ean13', value, modules: modules + GUARD };
  }

  let modules = GUARD;
  for (let index = 0; index < 4; index += 1) {
    modules += LEFT_ODD[digitAt(value, index)] ?? '';
  }
  modules += CENTER;
  for (let index = 4; index < 8; index += 1) {
    modules += RIGHT[digitAt(value, index)] ?? '';
  }

  return { symbology: 'ean8', value, modules: modules + GUARD };
}

/**
 * Interner EAN-13 für Produkte ohne Herstellerbarcode.
 * Präfix 2 ist für den Eigenbedarf im Laden reserviert. Danach zwei Ziffern Slot des
 * Teammitglieds (Inhaber 00): So vergeben zwei Handys nie denselben Code, auch offline.
 * Slot 00 ergibt genau die Codes von früher (2 + elfstelliger Zähler).
 */
export function nextInternalBarcode(taken: Iterable<string>, slot = 0): string {
  const used = new Set<string>();
  for (const code of taken) used.add(digitsOnly(code));
  const prefix = `2${String(Math.min(Math.max(Math.trunc(slot), 0), 99)).padStart(2, '0')}`;

  for (let counter = 1; counter < 999999999; counter += 1) {
    const data = `${prefix}${String(counter).padStart(9, '0')}`;
    const code = `${data}${ean13CheckDigit(data)}`;
    if (!used.has(code)) return code;
  }

  const fallback = `2${String(Date.now()).slice(-11)}`;
  return `${fallback}${ean13CheckDigit(fallback)}`;
}

export type BarRun = { start: number; width: number };

/** Zusammenhängende Balken als Start/Breite in Modulen. */
export function barRuns(modules: string): BarRun[] {
  const runs: BarRun[] = [];
  let index = 0;

  while (index < modules.length) {
    if (modules[index] === '1') {
      const start = index;
      while (index < modules.length && modules[index] === '1') index += 1;
      runs.push({ start, width: index - start });
      continue;
    }
    index += 1;
  }

  return runs;
}

/** Lesbare Gruppierung der Ziffern unter dem Code. */
export function formatBarcodeDigits(encoded: EncodedBarcode): string {
  const { value } = encoded;
  if (encoded.symbology === 'ean13') {
    return `${value.slice(0, 1)} ${value.slice(1, 7)} ${value.slice(7)}`;
  }
  return `${value.slice(0, 4)} ${value.slice(4)}`;
}

/** SVG-Markup für den Etikettendruck; Größe steuert das umgebende HTML. */
export function barcodeSvgMarkup(encoded: EncodedBarcode, barHeight = 40): string {
  const total = encoded.modules.length;
  const rects = barRuns(encoded.modules)
    .map(
      (run) =>
        `<rect x="${run.start}" y="0" width="${run.width}" height="${barHeight}" fill="#000"/>`,
    )
    .join('');

  return `<svg viewBox="0 0 ${total} ${barHeight}" preserveAspectRatio="none" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg">${rects}</svg>`;
}
