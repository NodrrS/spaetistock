/**
 * Schreibt Enddatum und Kontakt der Testphase als Quelltext nach lib/trialConfig.ts.
 *
 * Warum nicht direkt process.env.EXPO_PUBLIC_* im Code lesen: Metro cached die
 * Transformation pro Datei-Inhalt. Ändert sich nur die Umgebungsvariable, liefert der
 * Build den ALTEN eingebackenen Wert aus – ein Verlängerungs-Build wäre dann beim Kunden
 * weiterhin gesperrt (nachgestellt und bestätigt). Eine generierte Quelldatei ändert den
 * Inhalt und invalidiert den Cache zuverlässig.
 *
 * Standard-Verlängerung: OHNE EXPO_PUBLIC_TRIAL_ENDS_AT läuft die Testphase ab HEUTE
 * EXPO_PUBLIC_TRIAL_DAYS Tage (Default 30). Das ist bewusst so: eine Verlängerung ist
 * dadurch immer nur ein festes, kurzes Fenster ab dem Tag der Zahlung – nie aus Versehen
 * "für immer" oder für ein halbes Jahr, weil ein Datum falsch eingetippt wurde. Ein
 * festes Kalenderdatum bleibt über EXPO_PUBLIC_TRIAL_ENDS_AT weiterhin möglich, für
 * Sonderfälle (z. B. ein Startdatum, das nicht mit dem Build-Tag zusammenfällt).
 */
import { readFileSync, writeFileSync } from 'node:fs';

const DEFAULT_TRIAL_DAYS = 30;
const DEFAULT_CONTACT = 'Nodirbek';
const TARGET = new URL('../lib/trialConfig.ts', import.meta.url);

function isoDateInDays(days) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

let endsAt;
if (process.env.EXPO_PUBLIC_TRIAL_ENDS_AT) {
  endsAt = process.env.EXPO_PUBLIC_TRIAL_ENDS_AT.trim();
} else {
  const daysRaw = (process.env.EXPO_PUBLIC_TRIAL_DAYS ?? String(DEFAULT_TRIAL_DAYS)).trim();
  const days = Number(daysRaw);
  if (!Number.isInteger(days) || days < 1 || days > 3650) {
    console.error(
      `set-trial: EXPO_PUBLIC_TRIAL_DAYS muss eine ganze Zahl 1–3650 sein, war: "${daysRaw}"`,
    );
    process.exit(1);
  }
  endsAt = isoDateInDays(days);
}
let current = '';
try {
  current = readFileSync(TARGET, 'utf8');
} catch {
  // Datei existiert noch nicht.
}

/** Liest einen String-Wert aus der bestehenden Datei, inklusive maskierter Anführungszeichen. */
function readString(name) {
  const raw = new RegExp(`${name} = '((?:\\\\.|[^'\\\\])*)'`).exec(current)?.[1];
  return raw?.replace(/\\(.)/g, '$1');
}

const currentEndsAt = readString('TRIAL_ENDS_AT');
const currentContact = readString('CONTACT');
const currentPlayground = /PLAYGROUND = (true|false)/.exec(current)?.[1];
const currentPremium = /PREMIUM = (true|false)/.exec(current)?.[1];
const currentFree = /FREE = (true|false)/.exec(current)?.[1];

// Kontakt und Paket bleiben beim letzten Wert, bis man sie ausdrücklich ändert. Sonst würde
// ein schlichtes `npm run renew` die Telefonnummer löschen – und einen zahlenden
// Premium-Kunden still auf Basis zurückstufen.
const contact = (process.env.EXPO_PUBLIC_CONTACT ?? currentContact ?? DEFAULT_CONTACT).trim();

const premiumEnv = process.env.EXPO_PUBLIC_PREMIUM;
if (premiumEnv !== undefined && premiumEnv !== '0' && premiumEnv !== '1') {
  console.error(
    `set-trial: EXPO_PUBLIC_PREMIUM muss 1 (an) oder 0 (aus) sein, war: "${premiumEnv}"`,
  );
  process.exit(1);
}
const premium = premiumEnv === undefined ? currentPremium === 'true' : premiumEnv === '1';

// Kostenlos (Nachbar, Pilot): blendet in der App die Preise aus. Bleibt ebenfalls hängen.
const freeEnv = process.env.EXPO_PUBLIC_FREE;
if (freeEnv !== undefined && freeEnv !== '0' && freeEnv !== '1') {
  console.error(`set-trial: EXPO_PUBLIC_FREE muss 1 (an) oder 0 (aus) sein, war: "${freeEnv}"`);
  process.exit(1);
}
const free = freeEnv === undefined ? currentFree === 'true' : freeEnv === '1';
const planText = `${premium ? 'Premium' : 'Basis'}${free ? ' (kostenlos)' : ''}`;

// Nur scripts/deploy-playground.mjs setzt das – bleibt bewusst NICHT hängen.
const playground = process.env.EXPO_PUBLIC_PLAYGROUND === '1';

if (!/^\d{4}-\d{2}-\d{2}$/.test(endsAt)) {
  console.error(`set-trial: EXPO_PUBLIC_TRIAL_ENDS_AT muss YYYY-MM-DD sein, war: "${endsAt}"`);
  process.exit(1);
}

const parsed = new Date(`${endsAt}T12:00:00Z`);
if (Number.isNaN(parsed.getTime()) || !parsed.toISOString().startsWith(endsAt)) {
  console.error(`set-trial: "${endsAt}" ist kein gültiges Kalenderdatum.`);
  process.exit(1);
}
if (contact.length === 0) {
  console.error('set-trial: EXPO_PUBLIC_CONTACT darf nicht leer sein.');
  process.exit(1);
}

if (
  currentEndsAt === endsAt &&
  currentContact === contact &&
  currentPlayground === String(playground) &&
  currentPremium === String(premium) &&
  currentFree === String(free)
) {
  console.log(`set-trial: unverändert (Testphase bis ${endsAt}, Paket ${planText}).`);
  process.exit(0);
}

// BUILT_AT dient nur als untere Schranke für die Plausibilität der Geräteuhr und wird
// deshalb nur mitgeschrieben, wenn sich ohnehin etwas ändert.
const builtAt = new Date().toISOString();
writeFileSync(
  TARGET,
  `// Generiert von scripts/set-trial.mjs – nicht von Hand bearbeiten.
// Verlängern (30 Tage ab heute): npm run renew
// Festes Datum setzen:           EXPO_PUBLIC_TRIAL_ENDS_AT=YYYY-MM-DD npm run build:pwa
// Premium an/aus:                EXPO_PUBLIC_PREMIUM=1 bzw. =0 npm run renew (bleibt danach so)
// Kostenlos an/aus:              EXPO_PUBLIC_FREE=1 bzw. =0 npm run renew (bleibt danach so)
export const TRIAL_ENDS_AT = '${endsAt}';
export const CONTACT = '${contact.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}';
export const BUILT_AT = '${builtAt}';
// Playground-Build (spaetistock.pages.dev): schaltet Entwicklerhilfen wie den Demo-Verlauf frei.
export const PLAYGROUND = ${playground};
// Paket des Kunden: Premium schaltet die Auswertung frei. Tagessummen sammelt jeder Build.
export const PREMIUM = ${premium};
// Kostenlos: Die App zeigt keine Preise, in den Einstellungen steht „kostenlos“.
export const FREE = ${free};
`,
);
console.log(
  `set-trial: Testphase bis ${endsAt}, Kontakt "${contact}", Paket ${planText}` +
    `${playground ? ', PLAYGROUND' : ''}.`,
);
