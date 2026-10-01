import { addDays, type DailyStats, dayKey, daysBetween, outflowOf } from './daily';
import type { Product } from './types';

/** Vier Wochen: lang genug gegen Ausreißer, kurz genug für Saison und neue Produkte. */
export const RATE_WINDOW_DAYS = 28;

/** Unter so vielen Tagen Datenbasis sind die Zahlen noch wacklig – die Oberfläche sagt das. */
export const MIN_BASIS_DAYS = 7;

export type Coverage = {
  product: Product;
  /** Ø Abgang pro Tag im Fenster */
  perDay: number;
  /** Tage, bis der Bestand bei gleichem Abgang leer ist; null = kein Abgang beobachtet */
  daysLeft: number | null;
};

export type CoverageResult = {
  items: Coverage[];
  /** Über wie viele Tage gemittelt wurde; 0 = noch gar keine Daten */
  basisDays: number;
};

/**
 * Reichweite je Produkt: Ø Abgang pro Tag über die letzten 28 Tage – oder seit dem ersten
 * erfassten Tag, wenn die Aufzeichnung jünger ist – und daraus, wie lange der aktuelle
 * Bestand noch reicht.
 *
 * Bekannte Schwäche: Tage, an denen ein Produkt ausverkauft war, drücken den Schnitt,
 * obwohl die Nachfrage da war. Für eine erste Fassung in Kauf genommen.
 */
export function coverage(
  daily: DailyStats,
  products: Product[],
  today: Date = new Date(),
): CoverageResult {
  const todayKey = dayKey(today);
  const windowStartKey = dayKey(addDays(today, -(RATE_WINDOW_DAYS - 1)));
  const recorded = Object.keys(daily)
    .filter((key) => key <= todayKey)
    .sort();
  const firstKey = recorded[0];

  if (!firstKey) {
    return {
      items: products.map((product) => ({ product, perDay: 0, daysLeft: null })),
      basisDays: 0,
    };
  }

  const startKey = firstKey > windowStartKey ? firstKey : windowStartKey;
  const basisDays = daysBetween(startKey, todayKey) + 1;

  const outflow = new Map<string, number>();
  for (const key of recorded) {
    if (key < startKey) continue;
    for (const [productId, stat] of Object.entries(daily[key] ?? {})) {
      outflow.set(productId, (outflow.get(productId) ?? 0) + outflowOf(stat));
    }
  }

  const items = products.map((product) => {
    const perDay = (outflow.get(product.id) ?? 0) / basisDays;
    return { product, perDay, daysLeft: perDay > 0 ? product.stock / perDay : null };
  });

  return { items, basisDays };
}

/** Dringlichkeit für „Wird bald leer“: leere Produkte vor allen anderen, dann nach Tagen. */
function urgency(item: Coverage): number {
  return item.product.stock <= 0 ? -1 : (item.daysLeft ?? Number.POSITIVE_INFINITY);
}

/**
 * „Wird bald leer“: leere Produkte und alle, die in weniger als `withinDays` Tagen leer
 * sind – kürzeste Reichweite zuerst.
 */
export function runningLow(result: CoverageResult, withinDays = 7): Coverage[] {
  return result.items
    .filter((item) => urgency(item) < withinDays)
    .sort((a, b) => urgency(a) - urgency(b));
}
