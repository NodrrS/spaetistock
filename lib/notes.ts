import { formatDateTime, formatOrderQuantity } from './format';
import type { Order, OrderUnitMode, Product } from './types';

/**
 * Vorlagen für „Zu Notizen schicken“. Der Kontext steht oben, darunter bleibt
 * eine Leerzeile – dort tippt der Ladeninhaber weiter, ohne erst aufzuräumen.
 */

export function productNoteDraft(product: Product): { title: string; body: string } {
  const lines = [
    `Lieferant: ${product.supplier || '—'}`,
    `Bestand: ${product.stock} ${product.unit} (Soll ${product.parLevel})`,
  ];
  if (product.barcode) lines.push(`Barcode: ${product.barcode}`);
  return { title: product.name, body: `${lines.join('\n')}\n\n` };
}

export function orderNoteDraft(order: Order, mode: OrderUnitMode): { title: string; body: string } {
  const lines = order.lines.map(
    (line) => `${formatOrderQuantity(line.quantity, line.packSize, line.unit, mode)} ${line.name}`,
  );
  return {
    title: `Bestellung ${order.supplier}`,
    body: `${formatDateTime(order.createdAt)}\n${lines.join('\n')}\n\n`,
  };
}
