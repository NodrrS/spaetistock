import { REALTIME_SUBSCRIBE_STATES, type RealtimeChannel } from '@supabase/supabase-js';
import { AppState, Platform } from 'react-native';
import { create } from 'zustand';
import { useDevicePrefs } from '../devicePrefs';
import { nowIso } from '../ids';
import { registerSyncKick, useInventoryStore } from '../store';
import { isQuietRejection, messageFor } from './errors';
import { notify } from './notices';
import type { Activity, ApplyOpsResponse, Snapshot } from './protocol';
import { useSession } from './session';
import { callRpc, errorCode, isNetworkError, supabase } from './supabase';
import { applyActivities, applySnapshot, dropOps, markSent } from './syncCore';

/**
 * Der Abgleich mit dem Server. Grundregel: Die Wahrheit kommt immer über das Protokoll
 * (activity) – Realtime ist nur der schnelle Weg dorthin. Fehlt eine Zeile, wird per Abfrage
 * nachgeholt; ist zu viel passiert, wird der ganze Stand neu geladen.
 *
 *   flush     – Outbox an apply_ops schicken (entprellt, immer nur einer gleichzeitig)
 *   catchUp   – fehlende Protokollzeilen nachladen
 *   resync    – kompletten Stand laden (shop_snapshot)
 *
 * Alles, was den Stand verändert, läuft nacheinander durch eine Warteschlange.
 */

export type SyncStatus = {
  /** Server zuletzt erreichbar. */
  online: boolean;
  /** Gerade wird gesendet oder geladen. */
  busy: boolean;
  /** Erster Stand nach dem Anmelden ist da. */
  loaded: boolean;
  lastSyncAt: string | null;
};

export const useSyncStatus = create<SyncStatus>(() => ({
  online: true,
  busy: false,
  loaded: false,
  lastSyncAt: null,
}));

type ActivityListener = (rows: Activity[]) => void;
const activityListeners = new Set<ActivityListener>();

/** Meldet übernommene Protokollzeilen anderer Geräte (für Einblendungen). */
export function onRemoteActivity(listener: ActivityListener): () => void {
  activityListeners.add(listener);
  return () => {
    activityListeners.delete(listener);
  };
}

const BATCH_SIZE = 100;
const CATCH_UP_LIMIT = 500;
const FLUSH_DELAY_MS = 300;
const POLL_MS = 60_000;
const MAX_BACKOFF_MS = 30_000;

let shopId: string | null = null;
let channel: RealtimeChannel | null = null;
let flushTimer: ReturnType<typeof setTimeout> | null = null;
let pollTimer: ReturnType<typeof setInterval> | null = null;
let backoffMs = 0;
let flushing = false;
let flushAgain = false;
let detach: (() => void)[] = [];

// Eine Warteschlange für alles, was base/outbox/cursor verändert.
let queue: Promise<unknown> = Promise.resolve();
function serial<T>(task: () => Promise<T>): Promise<T> {
  const run = queue.then(task, task);
  queue = run.catch(() => undefined);
  return run;
}

function store() {
  return useInventoryStore.getState();
}

function setOnline(online: boolean) {
  if (useSyncStatus.getState().online !== online) useSyncStatus.setState({ online });
}

function text(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Zeile aus Realtime oder PostgREST (snake_case) bzw. apply_ops (camelCase) im Format der App. */
function toActivity(row: Record<string, unknown>): Activity {
  const createdAt = text(row.created_at) ?? text(row.createdAt);
  return {
    seq: Number(row.seq),
    opId: text(row.op_id) ?? text(row.opId),
    deviceId: text(row.device_id) ?? text(row.deviceId),
    memberId: text(row.member_id) ?? text(row.memberId),
    actorName: text(row.actor_name) ?? text(row.actorName) ?? '',
    kind: text(row.kind) ?? '',
    entity: text(row.entity),
    entityId: text(row.entity_id) ?? text(row.entityId),
    summary: isRecord(row.summary) ? row.summary : {},
    data: isRecord(row.data) ? row.data : null,
    resync: row.resync === true,
    feed: row.feed !== false,
    createdAt: createdAt ? new Date(createdAt).toISOString() : nowIso(),
  };
}

// ---------------------------------------------------------------------------------------
// Übernehmen
// ---------------------------------------------------------------------------------------

async function applyRows(rows: Activity[]): Promise<void> {
  if (rows.length === 0) return;
  const state = store();
  const result = applyActivities(
    { base: state.base, outbox: state.outbox, cursor: state.cursor },
    rows,
  );
  state.setSyncState(result.state);
  state.addFeed(result.applied);
  if (result.shop) useSession.getState().updateShop(result.shop);
  if (result.members.length > 0) useSession.getState().updateMembers(result.members);

  const deviceId = useDevicePrefs.getState().deviceId;
  const remote = result.applied.filter((row) => row.deviceId !== deviceId && row.feed !== false);
  if (remote.length > 0) for (const listener of activityListeners) listener(remote);

  useSyncStatus.setState({ lastSyncAt: nowIso() });
  if (result.needsSnapshot) await resyncNow();
  else if (result.needsCatchUp) await catchUpNow();
}

async function catchUpNow(): Promise<void> {
  if (!shopId) return;
  const cursor = store().cursor;
  const { data, error } = await supabase
    .from('activity')
    .select('*')
    .eq('shop_id', shopId)
    .gt('seq', cursor)
    .order('seq')
    .limit(CATCH_UP_LIMIT);
  if (error) {
    setOnline(!isNetworkError(error));
    return;
  }
  setOnline(true);
  const rows = (data ?? []).filter(isRecord).map(toActivity);
  if (rows.length === 0) return;
  // Älteres ist schon aus dem Protokoll gelöscht oder zu viel nachzuholen: ganz neu laden.
  if (rows[0]?.seq !== cursor + 1) {
    await resyncNow();
    return;
  }
  await applyRows(rows);
  if (rows.length === CATCH_UP_LIMIT) await catchUpNow();
}

async function resyncNow(): Promise<void> {
  if (!shopId) return;
  useSyncStatus.setState({ busy: true });
  try {
    const pending = store().outbox.map((op) => op.opId);
    let snapshot: Snapshot;
    try {
      snapshot = await callRpc<Snapshot>('shop_snapshot', { p_shop: shopId, p_pending: pending });
    } catch (error) {
      if (errorCode(error) === 'not_member') useSession.getState().markRemoved();
      setOnline(!isNetworkError(error));
      return;
    }
    setOnline(true);
    const state = store();
    state.setSyncState(applySnapshot(snapshot, state.outbox));
    state.setFeed(snapshot.feed, snapshot.me.lastSeenSeq);
    const session = useSession.getState();
    session.updateShop(snapshot.shop);
    useSession.setState({ members: snapshot.members });
    session.setMe(snapshot.me);
    useSyncStatus.setState({ loaded: true, lastSyncAt: nowIso() });
  } finally {
    useSyncStatus.setState({ busy: false });
  }
}

// ---------------------------------------------------------------------------------------
// Senden
// ---------------------------------------------------------------------------------------

function scheduleRetry() {
  backoffMs = Math.min(backoffMs ? backoffMs * 2 : 2000, MAX_BACKOFF_MS);
  if (flushTimer) clearTimeout(flushTimer);
  flushTimer = setTimeout(() => {
    flushTimer = null;
    void flush();
  }, backoffMs);
}

async function flushOnce(): Promise<boolean> {
  if (!shopId) return false;
  const state = store();
  if (state.outbox.length === 0) return false;

  const batch = state.outbox.slice(0, BATCH_SIZE);
  const sentAt = nowIso();
  const ids = batch.map((op) => op.opId);
  state.setSyncState({
    base: state.base,
    outbox: markSent(state.outbox, ids, sentAt),
    cursor: state.cursor,
  });
  const payload = batch.map(({ sentAt: _sentAt, ...op }) => op);

  let response: ApplyOpsResponse;
  try {
    response = await callRpc<ApplyOpsResponse>('apply_ops', {
      p_shop: shopId,
      p_ops: payload,
      p_sent_at: sentAt,
      p_device: useDevicePrefs.getState().deviceId,
      p_after: state.cursor,
    });
  } catch (error) {
    const code = errorCode(error);
    if (isNetworkError(error)) {
      setOnline(false);
      scheduleRetry();
      return false;
    }
    setOnline(true);
    if (code === 'not_member') {
      useSession.getState().markRemoved();
      return false;
    }
    if (code === 'over_limit') {
      // Dieses Gerät darf nicht mehr schreiben: die Änderungen sind nicht zu retten.
      const current = store();
      current.setSyncState(
        dropOps({ base: current.base, outbox: current.outbox, cursor: current.cursor }, ids),
      );
      notify({ title: messageFor('over_limit'), tone: 'warning' });
      void useSession.getState().refresh();
      return false;
    }
    scheduleRetry();
    return false;
  }

  setOnline(true);
  backoffMs = 0;
  const rejected = response.results.filter((result) => result.status === 'rejected');
  if (rejected.length > 0) {
    const current = store();
    current.setSyncState(
      dropOps(
        { base: current.base, outbox: current.outbox, cursor: current.cursor },
        rejected.map((result) => result.opId),
      ),
    );
    for (const result of rejected) {
      if (result.status !== 'rejected') continue;
      const op = batch.find((entry) => entry.opId === result.opId);
      if (op && isQuietRejection(result.error, op.kind)) continue;
      notify({ title: messageFor(result.error), tone: 'warning' });
    }
  }

  await applyRows(response.activity);

  // Angenommen, aber die Zeile kam (noch) nicht mit: nachholen.
  const cursor = store().cursor;
  if (response.results.some((result) => result.status !== 'rejected' && result.seq > cursor)) {
    await catchUpNow();
  }
  return store().outbox.some((op) => !op.sentAt);
}

async function flush(): Promise<void> {
  if (flushing) {
    flushAgain = true;
    return;
  }
  flushing = true;
  useSyncStatus.setState({ busy: true });
  try {
    let more = true;
    while (more) {
      flushAgain = false;
      more = (await serial(flushOnce)) || flushAgain;
    }
  } catch {
    scheduleRetry();
  } finally {
    flushing = false;
    useSyncStatus.setState({ busy: false });
  }
}

/** Stößt das Senden an – entprellt, damit schnelles Tippen eine Anfrage wird. */
export function kick(): void {
  if (!shopId) return;
  if (flushTimer) clearTimeout(flushTimer);
  flushTimer = setTimeout(() => {
    flushTimer = null;
    void flush();
  }, FLUSH_DELAY_MS);
}

registerSyncKick(kick);

export function catchUp(): Promise<void> {
  return serial(catchUpNow);
}

export function resync(): Promise<void> {
  return serial(resyncNow);
}

// ---------------------------------------------------------------------------------------
// Start und Stopp
// ---------------------------------------------------------------------------------------

function subscribe(id: string) {
  channel = supabase
    .channel(`shop:${id}`)
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'activity', filter: `shop_id=eq.${id}` },
      (payload) => {
        // Zu große Zeilen schneidet Realtime ab und meldet errors – dann per Abfrage holen.
        const raw: unknown = payload.new;
        if (payload.errors?.length || !isRecord(raw) || raw.seq === undefined) {
          void catchUp();
          return;
        }
        const row = toActivity(raw);
        void serial(async () => {
          const cursor = store().cursor;
          if (row.seq <= cursor) return;
          if (row.seq === cursor + 1 && !row.resync) await applyRows([row]);
          else if (row.resync) await resyncNow();
          else await catchUpNow();
        });
      },
    )
    .subscribe((status) => {
      // Nach jedem (Wieder-)Verbinden: was in der Zwischenzeit passiert ist, nachholen.
      if (status === REALTIME_SUBSCRIBE_STATES.SUBSCRIBED) void catchUp();
    });
}

function onForeground() {
  void useSession
    .getState()
    .refresh()
    .catch(() => undefined);
  void catchUp();
  kick();
}

function listen() {
  const subscription = AppState.addEventListener('change', (state) => {
    if (state === 'active') onForeground();
  });
  detach.push(() => subscription.remove());

  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    const online = () => {
      setOnline(true);
      onForeground();
    };
    const visible = () => {
      if (document.visibilityState === 'visible') onForeground();
    };
    window.addEventListener('online', online);
    document.addEventListener('visibilitychange', visible);
    detach.push(() => {
      window.removeEventListener('online', online);
      document.removeEventListener('visibilitychange', visible);
    });
  }

  // Die App bleibt im Laden oft stundenlang offen: regelmäßig nachsehen, falls Realtime hängt.
  pollTimer = setInterval(() => {
    if (AppState.currentState === 'active') {
      void catchUp();
      if (store().outbox.length > 0) kick();
    }
  }, POLL_MS);
}

/** Startet den Abgleich für einen Laden (idempotent). */
export function startSync(id: string): void {
  if (shopId === id) {
    void catchUp();
    kick();
    return;
  }
  stopSync();
  shopId = id;

  const state = store();
  if (state.shopId !== id) state.resetForShop(id);
  useSyncStatus.setState({ loaded: store().cursor > 0 });

  subscribe(id);
  listen();
  void (store().cursor === 0 ? resync() : catchUp()).then(() => kick());
}

export function stopSync(): void {
  if (channel) void supabase.removeChannel(channel);
  channel = null;
  if (flushTimer) clearTimeout(flushTimer);
  flushTimer = null;
  if (pollTimer) clearInterval(pollTimer);
  pollTimer = null;
  for (const off of detach) off();
  detach = [];
  shopId = null;
}

/** Aktivitätsliste als gesehen markieren (lokal sofort, auf dem Server im Hintergrund). */
export function markSeen(seq: number): void {
  store().markFeedSeen(seq);
  const me = useSession.getState().me;
  if (me) useSession.getState().setMe({ ...me, lastSeenSeq: Math.max(me.lastSeenSeq, seq) });
  if (shopId) callRpc('mark_seen', { p_shop: shopId, p_seq: seq }).catch(() => undefined);
}
