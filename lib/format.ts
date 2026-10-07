import type { OrderUnitMode, Unit } from './types';

const currency = new Intl.NumberFormat('de-DE', {
  style: 'currency',
  currency: 'EUR',
});

const dateTime = new Intl.DateTimeFormat('de-DE', {
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
});

const dateOnly = new Intl.DateTimeFormat('de-DE', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});

export function formatEuro(value: number): string {
  return currency.format(Number.isFinite(value) ? value : 0);
}

export function formatDateTime(iso: string): string {
  return dateTime.format(new Date(iso));
}

export function formatDate(iso: string): string {
  return dateOnly.format(new Date(iso));
}

/** Uhrzeit, und wenn nicht von heute, das Datum dazu: „14:02“ bzw. „7.10., 14:02“. */
export function formatTime(iso: string): string {
  const date = new Date(iso);
  const time = date.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
  if (date.toDateString() === new Date().toDateString()) return time;
  return `${date.toLocaleDateString('de-DE', { day: 'numeric', month: 'numeric' })}, ${time}`;
}

export function formatDelta(delta: number): string {
  return delta > 0 ? `+${delta}` : `${delta}`;
}

export function formatRelative(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const minutes = Math.round(diff / 60000);
  if (minutes < 1) return 'gerade eben';
  if (minutes < 60) return `vor ${minutes} Min.`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `vor ${hours} Std.`;
  const days = Math.round(hours / 24);
  if (days === 1) return 'gestern';
  if (days < 7) return `vor ${days} Tagen`;
  return formatDate(iso);
}

export function parseNumber(input: string): number {
  const value = Number.parseFloat(input.replace(',', '.').trim());
  return Number.isFinite(value) ? value : 0;
}

export function parseInteger(input: string): number {
  const value = Number.parseInt(input.replace(/[^\d-]/g, ''), 10);
  return Number.isFinite(value) ? value : 0;
}

const UNIT_PLURALS: Record<Unit, string> = {
  Flasche: 'Flaschen',
  Dose: 'Dosen',
  Packung: 'Packungen',
  Stück: 'Stück',
  Tüte: 'Tüten',
};

/** Menge mit Einheit, z. B. „20 Flaschen". */
export function formatUnits(count: number, unit: Unit): string {
  return `${count} ${count === 1 ? unit : UNIT_PLURALS[unit]}`;
}

/** Positionen einer Bestellung, z. B. „1 Position" / „5 Positionen". */
export function formatPositions(count: number): string {
  return `${count} ${count === 1 ? 'Position' : 'Positionen'}`;
}

/** Bestellmenge je nach Modus als Gebinde oder als Stückzahl. */
export function formatOrderQuantity(
  quantity: number,
  packSize: number,
  unit: Unit,
  mode: OrderUnitMode,
): string {
  if (mode === 'stueck' || packSize <= 1) return formatUnits(quantity, unit);

  const packs = Math.floor(quantity / packSize);
  const rest = quantity - packs * packSize;
  if (packs === 0) return formatUnits(rest, unit);

  const packText = `${packs} Gebinde`;
  return rest === 0 ? packText : `${packText} + ${formatUnits(rest, unit)}`;
}

/** Wie formatOrderQuantity, im Gebinde-Modus zusätzlich mit der Stückzahl. */
export function formatOrderQuantityLong(
  quantity: number,
  packSize: number,
  unit: Unit,
  mode: OrderUnitMode,
): string {
  const short = formatOrderQuantity(quantity, packSize, unit, mode);
  const pieces = formatUnits(quantity, unit);
  return short === pieces ? short : `${short} (${pieces})`;
}
