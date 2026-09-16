import { type Product, reorderQuantity, type SupplierPrice, unitPriceOf } from './types';

export type PriceOffer = {
  entry: SupplierPrice;
  unitPrice: number;
  isBest: boolean;
  /** Aufschlag gegenüber dem günstigsten Angebot, pro Einheit */
  extraPerUnit: number;
};

export type PriceComparison = {
  product: Product;
  /** Günstigstes Angebot zuerst */
  offers: PriceOffer[];
  best: PriceOffer | null;
  /** Ersparnis pro Einheit gegenüber dem hinterlegten EK */
  savingPerUnit: number;
  /** Menge, die bei einer typischen Nachbestellung gekauft wird */
  refillUnits: number;
  /** Ersparnis, wenn die nächste Nachbestellung beim Bestpreis läuft */
  savingPerRefill: number;
  /** Spanne zwischen teuerstem und günstigstem Angebot, pro Einheit */
  spreadPerUnit: number;
};

/** Menge einer typischen Nachbestellung: offener Bedarf, sonst Auffüllung bis Sollbestand. */
export function refillUnits(product: Product, packSize: number): number {
  const open = reorderQuantity(product);
  if (open > 0) return open;
  const target = Math.max(product.parLevel - product.minStock, product.packSize, 1);
  const pack = Math.max(packSize, 1);
  return Math.ceil(target / pack) * pack;
}

export function comparePrices(product: Product, entries: SupplierPrice[]): PriceComparison {
  const sorted = entries
    .map((entry) => ({ entry, unitPrice: unitPriceOf(entry) }))
    .sort((a, b) => a.unitPrice - b.unitPrice);

  const cheapest = sorted[0];
  const priciest = sorted[sorted.length - 1];

  const offers: PriceOffer[] = sorted.map((item, index) => ({
    entry: item.entry,
    unitPrice: item.unitPrice,
    isBest: index === 0 && sorted.length > 0,
    extraPerUnit: cheapest ? item.unitPrice - cheapest.unitPrice : 0,
  }));

  const best = offers[0] ?? null;
  const savingPerUnit = best ? Math.max(product.purchasePrice - best.unitPrice, 0) : 0;
  const units = refillUnits(product, best?.entry.packSize ?? product.packSize);

  return {
    product,
    offers,
    best,
    savingPerUnit,
    refillUnits: units,
    savingPerRefill: savingPerUnit * units,
    spreadPerUnit: cheapest && priciest ? priciest.unitPrice - cheapest.unitPrice : 0,
  };
}

/** Vergleich für alle Produkte mit hinterlegten Preisen, größtes Sparpotenzial zuerst. */
export function buildComparisons(
  products: Product[],
  supplierPrices: SupplierPrice[],
): PriceComparison[] {
  const byProduct = new Map<string, SupplierPrice[]>();
  for (const entry of supplierPrices) {
    const list = byProduct.get(entry.productId);
    if (list) list.push(entry);
    else byProduct.set(entry.productId, [entry]);
  }

  return products
    .filter((product) => (byProduct.get(product.id)?.length ?? 0) > 0)
    .map((product) => comparePrices(product, byProduct.get(product.id) ?? []))
    .sort((a, b) => b.savingPerRefill - a.savingPerRefill || b.spreadPerUnit - a.spreadPerUnit);
}

export type SupplierWin = {
  supplier: string;
  /** Anzahl Produkte, bei denen dieser Lieferant der günstigste ist */
  wins: number;
  offers: number;
};

/** Wie oft ist welcher Lieferant der günstigste? */
export function supplierWins(comparisons: PriceComparison[]): SupplierWin[] {
  const stats = new Map<string, SupplierWin>();

  for (const comparison of comparisons) {
    for (const offer of comparison.offers) {
      const key = offer.entry.supplier;
      const current = stats.get(key) ?? { supplier: key, wins: 0, offers: 0 };
      current.offers += 1;
      if (offer.isBest && comparison.offers.length > 1) current.wins += 1;
      stats.set(key, current);
    }
  }

  return [...stats.values()].sort((a, b) => b.wins - a.wins || b.offers - a.offers);
}

/** Cent-genauer Stückpreis für die Übernahme in den EK des Produkts. */
export function roundPrice(value: number): number {
  return Math.round(value * 10000) / 10000;
}
