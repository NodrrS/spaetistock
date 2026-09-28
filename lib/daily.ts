import type { Movement } from './types';

/**
 * Tagessummen je Produkt – das Gedächtnis für Auswertungen.
 *
 * Der Buchungsverlauf hält nur die letzten 400 Einzelbuchungen und reicht damit wenige
 * Wochen. Tagessummen sind klein genug, um unbegrenzt zu wachsen: grob 150 KB im Jahr
 * bei einem vollen Sortiment.
 *
 * Alle Werte sind Stückzahlen ≥ 0, Nullwerte werden weggelassen. Zu- und Abgänge werden
 * getrennt gezählt statt verrechnet: Das schnelle „−“ in der Bestandsliste bucht als
 * Korrektur und ist im Alltag der häufigste Verkauf, das „+“ oft eine nicht gebuchte
 * Lieferung. Verrechnet ergäbe das Unsinn.
 */
export type DayStat = {
  /** Verkauf über den Knopf „Verkauf −1“ */
  sold?: number;
  /** Korrektur nach unten – meist ein Verkauf über das schnelle „−“ */
  minus?: number;
  /** gebuchter Schwund */
  shrink?: number;
  /** Inventur fand weniger als erwartet – ungebuchter Verkauf oder Verlust */
  countLoss?: number;
  /** gebuchte Lieferung */
  delivered?: number;
  /** Korrektur nach oben – oft eine nicht gebuchte Lieferung */
  plus?: number;
  /** Inventur fand mehr als erwartet */
  countGain?: number;
};

/** Tag (YYYY-MM-DD, Ortszeit) → Produkt-ID → Summe */
export type DailyStats = Record<string, Record<string, DayStat>>;

/** Kalendertag in Ortszeit: Ein Verkauf um 0:30 gehört zum neuen Tag, nicht zum UTC-Vortag. */
export function dayKey(value: Date | string): string {
  const date = typeof value === 'string' ? new Date(value) : value;
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

/** Tag aus einem Schlüssel, Ortszeit Mitternacht. */
export function parseDayKey(key: string): Date {
  const [year, month, day] = key.split('-').map(Number);
  return new Date(year ?? 1970, (month ?? 1) - 1, day ?? 1);
}

/** Kalendertage zwischen zwei Schlüsseln; gerundet, damit die Zeitumstellung nicht stört. */
export function daysBetween(fromKey: string, toKey: string): number {
  return Math.round((parseDayKey(toKey).getTime() - parseDayKey(fromKey).getTime()) / 86_400_000);
}

export function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

/** In welches Feld eine Buchung fällt; null = zählt nicht (Anlage, Import = Anfangsbestand). */
function fieldOf(movement: Movement): keyof DayStat | null {
  const { reason, delta } = movement;
  if (delta === 0 || reason === 'anlage' || reason === 'import') return null;
  if (delta < 0) {
    if (reason === 'verkauf') return 'sold';
    if (reason === 'schwund') return 'shrink';
    if (reason === 'zaehlung') return 'countLoss';
    return 'minus';
  }
  if (reason === 'lieferung') return 'delivered';
  if (reason === 'zaehlung') return 'countGain';
  return 'plus';
}

/** Nimmt Buchungen in die Tagessummen auf. Ohne zählende Buchung bleibt das Objekt dasselbe. */
export function withDaily(daily: DailyStats, movements: Movement[]): DailyStats {
  let next: DailyStats | null = null;
  for (const movement of movements) {
    const field = fieldOf(movement);
    if (!field) continue;
    next ??= { ...daily };
    const key = dayKey(movement.createdAt);
    const day = { ...next[key] };
    const stat = { ...day[movement.productId] };
    stat[field] = (stat[field] ?? 0) + Math.abs(movement.delta);
    day[movement.productId] = stat;
    next[key] = day;
  }
  return next ?? daily;
}

/** Entfernt ein Produkt aus allen Tagen – so wie seine Buchungen beim Löschen verschwinden. */
export function withoutProduct(daily: DailyStats, productId: string): DailyStats {
  const next: DailyStats = {};
  for (const [key, day] of Object.entries(daily)) {
    if (!(productId in day)) {
      next[key] = day;
      continue;
    }
    const rest = { ...day };
    delete rest[productId];
    if (Object.keys(rest).length > 0) next[key] = rest;
  }
  return next;
}

/** Alles, was das Regal verlassen hat: verkauft, verloren oder ungeklärt. */
export function outflowOf(stat: DayStat): number {
  return (stat.sold ?? 0) + (stat.minus ?? 0) + (stat.shrink ?? 0) + (stat.countLoss ?? 0);
}

/**
 * Geschätzter Verkauf: alle Abgänge ohne gebuchten Schwund. Die ungeklärte
 * Inventur-Differenz zählt mit – wer nicht jeden Verkauf tippt, dessen Verkäufe tauchen
 * genau dort auf. Ein Teil davon kann trotzdem Verlust sein, deshalb „geschätzt“.
 */
export function estimatedSalesOf(stat: DayStat): number {
  return outflowOf(stat) - (stat.shrink ?? 0);
}
