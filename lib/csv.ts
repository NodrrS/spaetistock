/**
 * Minimaler CSV-Helfer: Excel-freundlicher Export (Semikolon + BOM) und
 * toleranter Import (Semikolon, Komma oder Tab, Anführungszeichen, CRLF).
 */

const BOM = '\ufeff';

function escapeCell(value: string, delimiter: string): string {
  const needsQuotes =
    value.includes(delimiter) ||
    value.includes('"') ||
    value.includes('\n') ||
    value.includes('\r');
  const escaped = value.replace(/"/g, '""');
  return needsQuotes ? `"${escaped}"` : escaped;
}

export function toCsv(rows: string[][], delimiter = ';'): string {
  const body = rows
    .map((row) => row.map((cell) => escapeCell(cell ?? '', delimiter)).join(delimiter))
    .join('\r\n');
  return `${BOM}${body}\r\n`;
}

function detectDelimiter(text: string): string {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? '';
  const counts: { delimiter: string; count: number }[] = [
    { delimiter: ';', count: (firstLine.match(/;/g) ?? []).length },
    { delimiter: ',', count: (firstLine.match(/,/g) ?? []).length },
    { delimiter: '\t', count: (firstLine.match(/\t/g) ?? []).length },
  ];
  const best = counts.reduce((a, b) => (b.count > a.count ? b : a));
  return best.count > 0 ? best.delimiter : ';';
}

/** Parst CSV-Text in Zeilen/Zellen. Leere Zeilen werden übersprungen. */
export function parseCsv(input: string, forcedDelimiter?: string): string[][] {
  const text = input.startsWith(BOM) ? input.slice(1) : input;
  const delimiter = forcedDelimiter ?? detectDelimiter(text);

  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;

  const pushCell = () => {
    row.push(cell.trim());
    cell = '';
  };

  const pushRow = () => {
    pushCell();
    if (row.some((value) => value.length > 0)) rows.push(row);
    row = [];
  };

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];

    if (quoted) {
      if (char === '"') {
        if (text[index + 1] === '"') {
          cell += '"';
          index += 1;
        } else {
          quoted = false;
        }
      } else {
        cell += char;
      }
      continue;
    }

    if (char === '"') {
      quoted = true;
      continue;
    }
    if (char === delimiter) {
      pushCell();
      continue;
    }
    if (char === '\r') continue;
    if (char === '\n') {
      pushRow();
      continue;
    }
    cell += char;
  }

  if (cell.length > 0 || row.length > 0) pushRow();

  return rows;
}
