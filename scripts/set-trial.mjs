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
const contact = (process.env.EXPO_PUBLIC_CONTACT ?? DEFAULT_CONTACT).trim();
// Nur scripts/deploy-playground.mjs setzt das. Kunden-Builds sind immer false.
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

let current = '';
try {
  current = readFileSync(TARGET, 'utf8');
} catch {
  // Datei existiert noch nicht.
}

const currentEndsAt = /TRIAL_ENDS_AT = '([^']*)'/.exec(current)?.[1];
const currentContact = /CONTACT = '([^']*)'/.exec(current)?.[1];
const currentPlayground = /PLAYGROUND = (true|false)/.exec(current)?.[1];

if (
  currentEndsAt === endsAt &&
  currentContact === contact &&
  currentPlayground === String(playground)
) {
  console.log(`set-trial: unverändert (Testphase bis ${endsAt}).`);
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
export const TRIAL_ENDS_AT = '${endsAt}';
export const CONTACT = '${contact.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}';
export const BUILT_AT = '${builtAt}';
// Playground-Build (spaetistock.pages.dev): schaltet Entwicklerhilfen wie den Demo-Verlauf frei.
export const PLAYGROUND = ${playground};
`,
);
console.log(
  `set-trial: Testphase bis ${endsAt}, Kontakt "${contact}"${playground ? ', PLAYGROUND' : ''}.`,
);
