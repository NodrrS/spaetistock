import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { BUILT_AT, CONTACT, PLAYGROUND } from './buildConfig';
import {
  extractLicenseCodes,
  isExpired,
  type License,
  licenseEnd,
  licenseStart,
  localDateKey,
  publicKeyFromBase64,
  verifyLicenseCode,
} from './licenseKey';
import { LICENSE_PUBLIC_KEY } from './licensePublicKey';

/**
 * Lizenz der laufenden Installation.
 *
 * Der Code steht im Speicher des Geräts; ohne gültigen Code zeigt die App nur den
 * Sperrbildschirm mit Eingabefeld (components/spaeti/LicenseGate.tsx). Der Playground-Build
 * braucht keinen Code: er läuft ein Jahr ab Build als kostenloses Premium.
 *
 * Verlängern heißt: neuer Code mit späterem Datum, eingegeben in den Einstellungen oder auf
 * dem Sperrbildschirm. Das MUSS eine gesperrte Installation wieder freischalten. Deshalb wird
 * kein "abgelaufen"-Flag gespeichert, und der gemerkte Zeitstempel hängt am jeweiligen Code:
 * kommt ein Code mit anderem Enddatum, beginnt die Zählung von vorn.
 */

export { CONTACT };
export type { License };

const CODE_KEY = 'spaetistock-lizenz';
const CLOCK_KEY = 'spaetistock-lizenz-uhr';
const DAY_MS = 24 * 60 * 60 * 1000;
const PLAYGROUND_DAYS = 365;
/** Weiter als das kann keine echte Uhr vom Build-Zeitpunkt entfernt sein. */
const MAX_AHEAD_OF_BUILD_MS = 3650 * DAY_MS;

const PUBLIC_KEY = publicKeyFromBase64(LICENSE_PUBLIC_KEY);

/** 'clock' = die Geräteuhr ist unplausibel, nicht die Lizenz abgelaufen. */
export type LicenseStatus = 'checking' | 'none' | 'active' | 'expired' | 'clock';

export type ApplyResult = { ok: true; license: License } | { ok: false; message: string };

function buildTime(): number {
  const parsed = Date.parse(BUILT_AT);
  return Number.isFinite(parsed) ? parsed : 0;
}

function playgroundLicense(): License {
  const built = new Date(buildTime() || Date.now());
  const end = new Date(built.getFullYear(), built.getMonth(), built.getDate() + PLAYGROUND_DAYS);
  return {
    kunde: 'Playground',
    endsAt: localDateKey(end),
    issuedAt: localDateKey(built),
    premium: true,
    free: true,
    kind: 'abo',
  };
}

function verify(code: string): License | null {
  if (!PUBLIC_KEY) return null;
  const result = verifyLicenseCode(code, PUBLIC_KEY);
  return result.ok ? result.license : null;
}

/** Gespeicherter Code, falls gültig signiert – egal ob abgelaufen. */
async function readStoredLicense(): Promise<{ code: string; license: License } | null> {
  try {
    const code = await AsyncStorage.getItem(CODE_KEY);
    if (!code) return null;
    const license = verify(code);
    return license ? { code, license } : null;
  } catch {
    return null;
  }
}

/** Gemerkter Zeitstempel – nur gültig für genau diese Lizenz (Kunde + Enddatum). */
function clockScope(license: License): string {
  return `${license.kunde}|${license.endsAt}`;
}

async function readLatestSeen(license: License): Promise<number> {
  try {
    const raw = await AsyncStorage.getItem(CLOCK_KEY);
    if (!raw) return 0;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return 0;
    if (!('scope' in parsed) || parsed.scope !== clockScope(license)) return 0;
    const value = 'latestSeen' in parsed ? parsed.latestSeen : undefined;
    return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0;
  } catch {
    return 0;
  }
}

/**
 * Prüft Laufzeit und Uhr. Gemerkt wird nur der späteste je gesehene Zeitpunkt, begrenzt auf
 * einen Tag nach dem Ende – ein Zurückstellen der Geräteuhr bringt also nichts. Eine
 * offensichtlich falsch gehende Uhr (vor Build oder Ausstellung, Jahrzehnte danach) führt zu
 * 'clock' und wird nicht gespeichert, damit sie die App nicht dauerhaft blockiert.
 */
export async function evaluateLicense(
  license: License,
  now: Date = new Date(),
): Promise<Exclude<LicenseStatus, 'checking' | 'none'>> {
  const endMs = licenseEnd(license).getTime();
  const nowMs = now.getTime();
  const builtMs = buildTime();
  const issuedMs = licenseStart(license).getTime();

  if (builtMs > 0 && (nowMs < builtMs - DAY_MS || nowMs > builtMs + MAX_AHEAD_OF_BUILD_MS)) {
    return 'clock';
  }
  if (nowMs < issuedMs - DAY_MS) return 'clock';

  const stored = await readLatestSeen(license);
  const seen = Math.min(Math.max(stored, nowMs), endMs + DAY_MS);

  if (seen !== stored) {
    try {
      await AsyncStorage.setItem(
        CLOCK_KEY,
        JSON.stringify({ scope: clockScope(license), latestSeen: seen }),
      );
    } catch {
      // Best effort: ohne Speicher zählt allein die aktuelle Uhrzeit.
    }
  }

  return nowMs > endMs || seen > endMs ? 'expired' : 'active';
}

type LicenseState = {
  status: LicenseStatus;
  license: License | null;
  /** Lizenz laden und Laufzeit prüfen – beim Start, stündlich, beim Zurückkehren in die App. */
  refresh: () => Promise<void>;
  /** Code aus Eingabe oder Zwischenablage übernehmen; schaltet bei Erfolg sofort frei. */
  apply: (text: string) => Promise<ApplyResult>;
};

export const useLicenseStore = create<LicenseState>()((set) => ({
  status: 'checking',
  license: null,

  refresh: async () => {
    const stored = await readStoredLicense();
    const license = stored?.license ?? (PLAYGROUND ? playgroundLicense() : null);
    if (!license) {
      set({ status: 'none', license: null });
      return;
    }
    let status: LicenseStatus;
    try {
      status = await evaluateLicense(license);
    } catch {
      // Im Zweifel den Laden nicht lahmlegen.
      status = 'active';
    }
    set({ status, license });
  },

  apply: async (text) => {
    const candidates = extractLicenseCodes(text);
    if (candidates.length === 0) {
      return {
        ok: false,
        message:
          'Das sieht nicht nach einem Lizenzcode aus. Kopiere den ganzen Code aus der Nachricht und füge ihn hier ein.',
      };
    }
    let code = '';
    let license: License | null = null;
    for (const candidate of candidates) {
      license = verify(candidate);
      if (license) {
        code = candidate;
        break;
      }
    }
    if (!license) {
      return {
        ok: false,
        message: `Dieser Code ist ungültig. Bitte den Code noch einmal vollständig kopieren oder bei ${CONTACT} nachfragen.`,
      };
    }
    if (isExpired(license)) {
      return {
        ok: false,
        message: `Dieser Code ist am ${licenseEnd(license).toLocaleDateString('de-DE')} abgelaufen. Bitte einen neuen Code bei ${CONTACT} anfordern.`,
      };
    }
    try {
      await AsyncStorage.setItem(CODE_KEY, code);
    } catch {
      return {
        ok: false,
        message:
          'Der Code konnte nicht gespeichert werden. Bitte die App neu starten und nochmal versuchen.',
      };
    }
    let status: LicenseStatus;
    try {
      status = await evaluateLicense(license);
    } catch {
      status = 'active';
    }
    if (status === 'clock') {
      set({ status, license });
      return {
        ok: false,
        message:
          'Der Code ist gespeichert, aber die Uhr dieses Geräts stimmt nicht. Bitte Datum und Uhrzeit prüfen.',
      };
    }
    set({ status, license });
    return { ok: true, license };
  },
}));
