import { MOVEMENT_REASON_LABELS, MOVEMENT_REASONS } from '../types';
import type { Activity } from './protocol';

/**
 * Deutsche Sätze für eine Zeile des Änderungsprotokolls: „Ali · Cola 0,5 −1 (Verkauf)“.
 * Der Server liefert nur strukturierte Angaben (summary), damit spätere Push-Nachrichten
 * dieselben Texte bauen können.
 */
export type ActivityText = {
  /** Wer – für die Einblendung die Überschrift. */
  actor: string;
  /** Was – ein kurzer Satz ohne Namen. */
  text: string;
  /** Optional: eine Zeile mehr (Bestand jetzt, betroffene Produkte). */
  detail?: string;
};

function str(value: unknown): string {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return '';
}

function num(value: unknown): number {
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function signed(value: number): string {
  return value > 0 ? `+${value}` : value < 0 ? `−${Math.abs(value)}` : '±0';
}

function positions(count: number): string {
  return count === 1 ? '1 Position' : `${count} Positionen`;
}

function reasonLabel(reason: unknown): string {
  const key = str(reason);
  const match = MOVEMENT_REASONS.find((entry) => entry === key);
  return match ? MOVEMENT_REASON_LABELS[match] : 'Änderung';
}

function noteLabel(summary: Record<string, unknown>): string {
  const title = str(summary.title).trim();
  if (title) return `„${title}“`;
  const body = str(summary.body).split('\n')[0]?.trim() ?? '';
  return body ? `„${body.length > 40 ? `${body.slice(0, 40)}…` : body}“` : 'eine Notiz';
}

/** Eigene Einträge in der Du-Form: „Du hast …“ statt „Bilal hat …“. */
export function describeOwnActivity(activity: Activity): ActivityText {
  const text = describeActivity(activity);
  return {
    ...text,
    actor: 'Du',
    text: text.text.replace(/^hat /, 'hast ').replace(/^ist /, 'bist '),
  };
}

export function describeActivity(activity: Activity): ActivityText {
  const actor = activity.actorName || 'Jemand';
  const s = activity.summary ?? {};

  switch (activity.kind) {
    case 'stock.adjust':
    case 'stock.set': {
      const after = s.after === undefined || s.after === null ? null : num(s.after);
      return {
        actor,
        text: `${str(s.name)} ${signed(num(s.delta))} (${reasonLabel(s.reason)})`,
        detail: after === null ? undefined : `Bestand jetzt ${after}`,
      };
    }
    case 'count.finish': {
      const changed = num(s.changed);
      const items = Array.isArray(s.items)
        ? s.items
            .map((item: unknown) =>
              typeof item === 'object' && item !== null && 'name' in item && 'delta' in item
                ? `${str(item.name)} ${signed(num(item.delta))}`
                : '',
            )
            .filter(Boolean)
            .join(', ')
        : '';
      return {
        actor,
        text:
          changed === 0
            ? 'hat gezählt – alles stimmte'
            : changed === 1
              ? 'hat gezählt: 1 Bestand korrigiert'
              : `hat gezählt: ${changed} Bestände korrigiert`,
        detail: items || undefined,
      };
    }
    case 'order.create':
      return {
        actor,
        text: `hat bei ${str(s.supplier)} bestellt (${positions(num(s.positions))})`,
      };
    case 'order.receive':
      return { actor, text: `hat die Lieferung von ${str(s.supplier)} gebucht` };
    case 'order.delete':
      return { actor, text: `hat eine Bestellung bei ${str(s.supplier)} gelöscht` };
    case 'product.create':
      return { actor, text: `hat ${str(s.name)} angelegt` };
    case 'product.update':
      return { actor, text: `hat ${str(s.name)} geändert` };
    case 'product.delete':
      return { actor, text: `hat ${str(s.name)} gelöscht` };
    case 'note.create':
      return { actor, text: `hat ${noteLabel(s)} notiert` };
    case 'note.update':
      return { actor, text: `hat die Notiz ${noteLabel(s)} geändert` };
    case 'note.delete':
      return { actor, text: `hat die Notiz ${noteLabel(s)} gelöscht` };
    case 'price.upsert':
      return {
        actor,
        text: `hat den Preis für ${str(s.productName)} bei ${str(s.supplier)} eingetragen`,
      };
    case 'price.delete':
      return {
        actor,
        text: `hat das Angebot für ${str(s.productName)} bei ${str(s.supplier)} gelöscht`,
      };
    case 'shop.rename':
      return { actor, text: `hat den Laden in „${str(s.name)}“ umbenannt` };
    case 'shop.created':
      return { actor, text: `hat den Laden „${str(s.name)}“ angelegt` };
    case 'bulk.import':
      if (str(s.label) === 'demo') return { actor, text: 'hat das Demo-Sortiment ergänzt' };
      return {
        actor,
        text: `hat eine Liste importiert (${num(s.created)} neu, ${num(s.updated)} geändert)`,
      };
    case 'member.joined':
      return { actor: str(s.name) || actor, text: 'ist dem Team beigetreten' };
    case 'member.left':
      return { actor: str(s.name) || actor, text: 'hat das Team verlassen' };
    case 'member.removed':
      return { actor, text: `hat ${str(s.name)} aus dem Team entfernt` };
    case 'member.renamed':
      return { actor, text: `heißt jetzt ${str(s.name)}` };
    case 'backup.restored':
      return { actor, text: 'hat eine Sicherung eingespielt' };
    case 'shop.reset':
      return { actor, text: 'hat alle Daten des Ladens gelöscht' };
    default:
      return { actor, text: 'hat etwas geändert' };
  }
}
