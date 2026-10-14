import AsyncStorage from '@react-native-async-storage/async-storage';
import { SUPPLIERS } from '../catalog';
import { withDaily } from '../daily';
import { buildBackupJson, type ParsedBackup, parseBackupJson } from '../dataExchange';
import { nowIso } from '../ids';
import type {
  CountSession,
  Movement,
  Note,
  Order,
  Product,
  Supplier,
  SupplierPrice,
} from '../types';
import { withSuppliers } from './ops';

/**
 * Daten aus der Zeit vor den Konten: Sie liegen unter dem alten Speicherschlüssel auf genau
 * einem Handy. Dieses Modul liest sie nur – es schreibt den alten Schlüssel nie. So bleibt
 * der alte Stand als Rückweg erhalten, egal was beim Hochladen passiert.
 */
export const LEGACY_KEY = 'spaeti-inventar';
/** Kopie vor dem ersten Hochladen, falls der alte Schlüssel je verloren ginge. */
export const LEGACY_SAFETY_KEY = 'spaeti-sicherung-vor-cloud';

type LegacyState = {
  settings?: { storeName?: string; ownerName?: string };
  products?: Product[];
  movements?: Movement[];
  orders?: Order[];
  count?: CountSession | null;
  supplierPrices?: SupplierPrice[];
  suppliers?: Supplier[];
  notes?: Note[];
  daily?: ParsedBackup['daily'];
};

export type LegacyData = {
  backup: ParsedBackup;
  /** Dieselben Daten als Sicherungsdatei (zum Teilen oder Aufheben). */
  json: string;
  storeName: string;
  products: number;
  movements: number;
  /** Eine angefangene Zählung – wird ins neue Gerät übernommen, nicht hochgeladen. */
  count: CountSession | null;
};

/** Die alten Speicherstufen (früher migrate in lib/store.ts), damit auch alte Geräte gehen. */
function upgrade(state: LegacyState, version: number): LegacyState {
  let next = state;
  if (version < 2) next = { ...next, supplierPrices: next.supplierPrices ?? [] };
  if (version < 3) {
    const at = nowIso();
    next = {
      ...next,
      notes: next.notes ?? [],
      suppliers: withSuppliers(
        SUPPLIERS.map((name) => ({ name, lastUsedAt: at })),
        (next.products ?? []).map((product) => product.supplier),
        at,
      ),
    };
  }
  if (version < 4) next = { ...next, daily: withDaily({}, next.movements ?? []) };
  return next;
}

export async function readLegacyData(): Promise<LegacyData | null> {
  let raw: string | null = null;
  try {
    raw = await AsyncStorage.getItem(LEGACY_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof parsed !== 'object' || parsed === null) return null;
  // Was hier liegt, hat die App selbst geschrieben (zustand persist: {state, version}).
  // Geprüft wird am Ende über parseBackupJson – kaputte Daten werden dort abgelehnt.
  const saved = parsed as { state?: LegacyState; version?: number };
  const state = upgrade(saved.state ?? {}, saved.version ?? 0);
  const products = state.products ?? [];
  const notes = state.notes ?? [];
  const orders = state.orders ?? [];
  // Eine frische Installation ohne eigene Einträge ist nichts, was man übernehmen müsste.
  if (products.length === 0 && notes.length === 0 && orders.length === 0) return null;

  const storeName = state.settings?.storeName?.trim() ?? '';
  const json = buildBackupJson({
    exportedAt: nowIso(),
    storeName,
    settings: { storeName, ownerName: state.settings?.ownerName ?? '' },
    products,
    movements: state.movements ?? [],
    orders,
    supplierPrices: state.supplierPrices ?? [],
    suppliers: state.suppliers ?? [],
    notes,
    daily: state.daily ?? {},
    count: state.count ?? null,
  });
  const { data } = parseBackupJson(json);
  if (!data) return null;

  return {
    backup: data,
    json,
    storeName,
    products: data.products.length,
    movements: data.movements.length,
    count: state.count ?? null,
  };
}

/** Legt einmalig eine Kopie der alten Daten unter einem zweiten Schlüssel ab. */
export async function keepSafetyCopy(json: string): Promise<void> {
  try {
    const existing = await AsyncStorage.getItem(LEGACY_SAFETY_KEY);
    if (!existing) await AsyncStorage.setItem(LEGACY_SAFETY_KEY, json);
  } catch {
    // Best effort – der alte Schlüssel selbst bleibt ohnehin unangetastet.
  }
}
