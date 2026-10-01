import { addDays, type DailyStats, type DayStat, dayKey } from './daily';
import type { Product } from './types';

/** Kleiner Zufallsgenerator mit festem Startwert: gleiche Eingabe, gleiches Bild. */
function mulberry32(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

/** Fr/Sa verkauft ein Späti deutlich mehr, So etwas weniger. */
const WEEKDAY_FACTOR = [0.8, 0.9, 0.9, 1, 1.1, 1.6, 1.5];

/**
 * Erfundener Verlauf für den Playground, damit das Dashboard etwas zeigt, bevor echte
 * Daten da sind. Nur für Playground-Builds gedacht – in echten Daten hätte er nichts
 * verloren. Das Verhalten ist dem eines Spätis nachempfunden: meist das schnelle „−“,
 * seltener „Verkauf −1“, alle zwei Wochen eine Inventur mit ungeklärter Differenz,
 * einmal pro Woche Lieferung.
 */
export function demoHistory(products: Product[], days = 60, today: Date = new Date()): DailyStats {
  const random = mulberry32(20_260_928);
  const daily: DailyStats = {};

  // Jedes Produkt bekommt eine Ziel-Reichweite von 4–29 Tagen und daraus seinen Tagesabsatz.
  // Hinge der Absatz nur am Sollbestand, wäre bei niedrigem Demo-Bestand alles „bald leer“ –
  // so zeigt die Demo die Mischung eines echten Ladens: ein paar knapp, die meisten entspannt.
  const bases = products.map((product) => {
    const targetDays = 4 + Math.floor(random() * 26);
    return Math.max(product.stock, product.parLevel * 0.3, 1) / targetDays;
  });

  for (let offset = days - 1; offset >= 0; offset -= 1) {
    const date = addDays(today, -offset);
    const key = dayKey(date);
    const factor = WEEKDAY_FACTOR[(date.getDay() + 6) % 7] ?? 1;
    const day: Record<string, DayStat> = {};

    for (const [index, product] of products.entries()) {
      const base = bases[index] ?? 1;
      const demand = Math.round(base * factor * (0.6 + random() * 0.8));
      const stat: DayStat = {};

      const sold = Math.round(demand * 0.25);
      if (sold > 0) stat.sold = sold;
      if (demand - sold > 0) stat.minus = demand - sold;
      if (random() < 0.04) stat.shrink = 1;
      if (offset % 14 === 0) {
        const loss = Math.round(base * 1.5 * random());
        if (loss > 0) stat.countLoss = loss;
      }
      // Jeder Lieferant hat seinen festen Liefertag, verteilt über die Woche.
      if ((date.getDay() + index) % 7 === 3) {
        const pack = Math.max(product.packSize, 1);
        stat.delivered = Math.ceil((base * 7) / pack) * pack;
      }

      if (Object.keys(stat).length > 0) day[product.id] = stat;
    }

    if (Object.keys(day).length > 0) daily[key] = day;
  }

  return daily;
}
