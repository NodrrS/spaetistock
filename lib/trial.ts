import AsyncStorage from '@react-native-async-storage/async-storage';
import { BUILT_AT, CONTACT, TRIAL_ENDS_AT } from './trialConfig';

/**
 * Harte Testphase. Das Enddatum steht als Quelltext in lib/trialConfig.ts und wird beim
 * Build aus EXPO_PUBLIC_TRIAL_ENDS_AT erzeugt (scripts/set-trial.mjs). Nach Ablauf zeigt
 * die App nur noch den Sperrbildschirm; der Datenexport bleibt dort möglich.
 *
 * Verlängern heißt: neuer Build mit späterem Datum. Das MUSS eine bereits gesperrte
 * Installation wieder freischalten. Deshalb wird hier bewusst kein "abgelaufen"-Flag
 * gespeichert, und der gemerkte Zeitstempel hängt am Enddatum des jeweiligen Builds:
 * kommt ein Build mit anderem Enddatum, beginnt die Zählung von vorn.
 */

export { CONTACT, TRIAL_ENDS_AT };

const DAY_MS = 24 * 60 * 60 * 1000;
const CLOCK_KEY = 'spaetistock-trial-clock';
/** Weiter als das kann keine echte Uhr vom Build-Zeitpunkt entfernt sein. */
const MAX_AHEAD_OF_BUILD_MS = 3650 * DAY_MS;

function startOfDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

/** Ende der Testphase: konfiguriertes Datum, lokale Zeit, Ende des Tages. */
export function trialEnd(): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(TRIAL_ENDS_AT.trim());
  // Kein gültiges Datum: lieber offen lassen als einen Kunden fälschlich aussperren.
  if (!match) return new Date(8640000000000000);
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 23, 59, 59, 999);
}

function buildTime(): number {
  const parsed = Date.parse(BUILT_AT);
  return Number.isFinite(parsed) ? parsed : 0;
}

/** Kalendertage bis zum Enddatum: 0 = heute ist der letzte Tag, 1 = morgen. */
export function trialDaysLeft(now: Date = new Date()): number {
  const diff = Math.round((startOfDay(trialEnd()) - startOfDay(now)) / DAY_MS);
  return diff > 0 ? diff : 0;
}

/** Hinweistext für die letzten Tage der Testphase, sonst null. */
export function trialWarning(now: Date = new Date(), withinDays = 7): string | null {
  if (now.getTime() > trialEnd().getTime()) return null;
  const days = trialDaysLeft(now);
  if (days > withinDays) return null;
  const date = trialEnd().toLocaleDateString('de-DE');
  if (days === 0) return `Testphase endet heute (${date}). Danach ist die App gesperrt.`;
  if (days === 1) return `Testphase endet morgen (${date}). Danach ist die App gesperrt.`;
  return `Testphase endet in ${days} Tagen (${date}). Danach ist die App gesperrt.`;
}

/** 'clock' = die Geräteuhr ist unplausibel, nicht die Testphase abgelaufen. */
export type TrialStatus = 'active' | 'expired' | 'clock';

/** Gemerkter Zeitstempel – nur gültig für das Enddatum des laufenden Builds. */
async function readLatestSeen(): Promise<number> {
  try {
    const raw = await AsyncStorage.getItem(CLOCK_KEY);
    if (!raw) return 0;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return 0;
    // Anderes Enddatum = anderer Build: Zählung beginnt von vorn, damit eine
    // Verlängerung eine gesperrte Installation zuverlässig wieder freischaltet.
    if (!('endsAt' in parsed) || parsed.endsAt !== TRIAL_ENDS_AT) return 0;
    const value = 'latestSeen' in parsed ? parsed.latestSeen : undefined;
    return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0;
  } catch {
    return 0;
  }
}

/**
 * Prüft die Testphase. Gemerkt wird nur der späteste je gesehene Zeitpunkt, begrenzt auf
 * einen Tag nach dem Ende – ein Zurückstellen der Geräteuhr bringt also nichts. Eine
 * offensichtlich falsch gehende Uhr (vor dem Build oder Jahrzehnte danach) führt zu
 * 'clock' und wird nicht gespeichert, damit sie die App nicht dauerhaft blockiert.
 */
export async function evaluateTrial(now: Date = new Date()): Promise<TrialStatus> {
  const endMs = trialEnd().getTime();
  const nowMs = now.getTime();
  const builtMs = buildTime();

  if (builtMs > 0 && (nowMs < builtMs - DAY_MS || nowMs > builtMs + MAX_AHEAD_OF_BUILD_MS)) {
    return 'clock';
  }

  const stored = await readLatestSeen();
  const seen = Math.min(Math.max(stored, nowMs), endMs + DAY_MS);

  if (seen !== stored) {
    try {
      await AsyncStorage.setItem(
        CLOCK_KEY,
        JSON.stringify({ endsAt: TRIAL_ENDS_AT, latestSeen: seen }),
      );
    } catch {
      // Best effort: ohne Speicher zählt allein die aktuelle Uhrzeit.
    }
  }

  return nowMs > endMs || seen > endMs ? 'expired' : 'active';
}
