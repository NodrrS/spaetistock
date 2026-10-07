import { MAX_MOVEMENTS, applyActivityData, applyOp } from './ops';
import type { Activity, MemberInfo, Op, ShopData, ShopInfo, Snapshot } from './protocol';

/**
 * Abgleich als reine Funktionen. Zustand eines Handys:
 *
 *   base    – der bestätigte Serverstand bis einschließlich cursor (activity.seq)
 *   outbox  – eigene Operationen, die der Server noch nicht bestätigt hat
 *   sichtbar = rebase(base, outbox)
 *
 * Eine Operation verlässt die Outbox genau in dem Schritt, in dem ihre Protokollzeile
 * (gleiche opId) in base übernommen wird. Dadurch springt nichts: Der sichtbare Bestand ist
 * vorher base + Operation und danach der neue base, der dieselbe Änderung schon enthält.
 */
export type SyncState = {
  base: ShopData;
  outbox: Op[];
  cursor: number;
};

/** Was nach dem Übernehmen von Protokollzeilen außerhalb des Datenstands zu tun ist. */
export type ApplyResult = {
  state: SyncState;
  /** Lücke im Protokoll: fehlende Zeilen per Abfrage nachholen. */
  needsCatchUp: boolean;
  /** Großer Umbau (Import, Sicherung): ganzen Stand neu laden. */
  needsSnapshot: boolean;
  /** Übernommene Zeilen in Reihenfolge – für Einblendungen und die Aktivitätsliste. */
  applied: Activity[];
  /** Neuere Angaben zum Laden bzw. zu Mitgliedern, falls dabei. */
  shop?: ShopInfo;
  members: MemberInfo[];
};

export function rebase(base: ShopData, outbox: Op[]): ShopData {
  let visible = base;
  for (const op of outbox) visible = applyOp(visible, op);
  return visible;
}

/**
 * Übernimmt Protokollzeilen (aus Realtime, Nachholen oder der Antwort von apply_ops) in der
 * Reihenfolge ihrer Nummern. Bereits bekannte Zeilen werden übersprungen; bei einer Lücke
 * oder einem Umbau hört die Übernahme dort auf.
 */
export function applyActivities(state: SyncState, rows: Activity[]): ApplyResult {
  const sorted = [...rows].sort((a, b) => a.seq - b.seq);
  let { base, outbox, cursor } = state;
  const applied: Activity[] = [];
  const members: MemberInfo[] = [];
  let shop: ShopInfo | undefined;
  let needsCatchUp = false;
  let needsSnapshot = false;

  for (const row of sorted) {
    if (row.seq <= cursor) continue;
    if (row.seq !== cursor + 1) {
      needsCatchUp = true;
      break;
    }
    if (row.resync) {
      needsSnapshot = true;
      break;
    }
    base = applyActivityData(base, row.data);
    if (row.data?.shop) shop = row.data.shop;
    if (row.data?.members) members.push(...row.data.members);
    if (row.opId) outbox = outbox.filter((op) => op.opId !== row.opId);
    cursor = row.seq;
    applied.push(row);
  }

  return {
    state: { base, outbox, cursor },
    needsCatchUp,
    needsSnapshot,
    applied,
    shop,
    members,
  };
}

/** Nimmt Operationen aus der Outbox, die der Server abgelehnt hat. */
export function dropOps(state: SyncState, opIds: string[]): SyncState {
  if (opIds.length === 0) return state;
  const ids = new Set(opIds);
  return { ...state, outbox: state.outbox.filter((op) => !ids.has(op.opId)) };
}

/** Markiert Operationen als unterwegs – in sie wird danach nichts mehr hineingemischt. */
export function markSent(outbox: Op[], opIds: string[], sentAt: string): Op[] {
  const ids = new Set(opIds);
  return outbox.map((op) => (ids.has(op.opId) && !op.sentAt ? { ...op, sentAt } : op));
}

/** Kompletter Stand vom Server: neuer base, Outbox ohne die schon angekommenen Operationen. */
export function applySnapshot(snapshot: Snapshot, outbox: Op[]): SyncState {
  const applied = new Set(snapshot.appliedOps);
  return {
    base: {
      storeName: snapshot.shop.name,
      products: snapshot.products,
      movements: snapshot.movements.slice(0, MAX_MOVEMENTS),
      orders: snapshot.orders,
      supplierPrices: snapshot.supplierPrices,
      suppliers: snapshot.suppliers,
      notes: snapshot.notes,
      daily: snapshot.daily,
    },
    outbox: outbox.filter((op) => !applied.has(op.opId)),
    cursor: snapshot.seq,
  };
}
