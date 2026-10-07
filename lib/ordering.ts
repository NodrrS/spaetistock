import type { Order } from './types';

/**
 * Was schon bestellt, aber noch nicht geliefert ist („unterwegs“). Damit zwei Leute nicht
 * dasselbe bestellen: Der Vorschlag zieht diese Mengen ab, bis der Wareneingang gebucht ist.
 *
 * Offene Bestellungen, die älter als zwei Wochen sind, zählen nicht mehr – die sind
 * vermutlich vergessen worden und sollen den Vorschlag nicht dauerhaft blockieren.
 */
export const ON_ORDER_MAX_DAYS = 14;

const DAY_MS = 24 * 60 * 60 * 1000;

export function onOrderByProduct(orders: Order[], now: number = Date.now()): Map<string, number> {
  const cutoff = now - ON_ORDER_MAX_DAYS * DAY_MS;
  const result = new Map<string, number>();
  for (const order of orders) {
    if (order.status !== 'offen') continue;
    if (Date.parse(order.createdAt) < cutoff) continue;
    for (const line of order.lines) {
      if (line.quantity <= 0) continue;
      result.set(line.productId, (result.get(line.productId) ?? 0) + line.quantity);
    }
  }
  return result;
}

/** Die jüngste offene Bestellung je Lieferant – für „bestellt von Ali, 14:02“. */
export function latestOpenOrderBySupplier(orders: Order[]): Map<string, Order> {
  const result = new Map<string, Order>();
  for (const order of orders) {
    if (order.status !== 'offen') continue;
    const known = result.get(order.supplier);
    if (!known || known.createdAt < order.createdAt) result.set(order.supplier, order);
  }
  return result;
}
