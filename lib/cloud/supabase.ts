import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import { SUPABASE_KEY, SUPABASE_URL } from '../buildConfig';

/**
 * Verbindung zu Supabase. Die Anmeldung liegt im Gerätespeicher (im Browser: localStorage
 * der installierten App) und erneuert sich selbst. Links mit Anmeldedaten werden bewusst
 * nicht ausgewertet: Auf dem iPhone öffnen sie Safari statt der installierten App, deren
 * Speicher getrennt ist – angemeldet wird deshalb immer in der App selbst.
 */
export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: {
    storage: AsyncStorage,
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false,
  },
});

/** Fehlertext aus einer Datenbankfunktion (raise exception 'team_full') oder vom Netz. */
export function errorCode(error: unknown): string {
  if (error instanceof Error) return error.message.trim();
  if (
    error &&
    typeof error === 'object' &&
    'message' in error &&
    typeof error.message === 'string'
  ) {
    return error.message.trim();
  }
  return String(error);
}

/**
 * Ruft eine Datenbankfunktion auf und liefert ihr Ergebnis. Fehler kommen als Error mit dem
 * Code des Servers (z. B. 'team_full') oder dem Netzfehler – messageFor() macht daraus Text.
 */
export async function callRpc<T>(name: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw new Error(errorCode(error));
  // Die Form steht in protocol.ts und folgt den Migrationen in supabase/migrations.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  return data as T;
}

/** Netz weg oder Server nicht erreichbar – im Gegensatz zu einer Ablehnung durch den Server. */
export function isNetworkError(error: unknown): boolean {
  const message = errorCode(error).toLowerCase();
  return (
    message.includes('failed to fetch') ||
    message.includes('network request failed') ||
    message.includes('networkerror') ||
    message.includes('load failed') ||
    message.includes('fetch failed') ||
    message.includes('timeout')
  );
}
