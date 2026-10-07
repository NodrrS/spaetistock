/**
 * Schreibt die Build-Angaben als Quelltext nach lib/buildConfig.ts: Kontakt auf dem
 * Sperrbildschirm, Build-Zeitpunkt, Playground-Schalter.
 *
 * Laufzeit und Paket stehen NICHT mehr im Build – die kommen aus dem Lizenzcode des Kunden
 * (scripts/lizenz.ts). Ein Build ist für alle Kunden derselbe.
 *
 * Warum eine generierte Datei statt process.env.EXPO_PUBLIC_* im Code: Metro cached die
 * Transformation pro Datei-Inhalt. Ändert sich nur die Umgebungsvariable, liefert der
 * Build den ALTEN eingebackenen Wert aus (nachgestellt und bestätigt). Eine generierte
 * Quelldatei ändert den Inhalt und invalidiert den Cache zuverlässig.
 *
 *   EXPO_PUBLIC_CONTACT="Nodirbek, 0170 1234567" npm run build:pwa   # Kontakt setzen (bleibt)
 *   npm run build:pwa                                                # Kontakt wie zuletzt
 */
import { readFileSync, writeFileSync } from 'node:fs';

const DEFAULT_CONTACT = 'Nodirbek';
const TARGET = new URL('../lib/buildConfig.ts', import.meta.url);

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

// Der Kontakt bleibt beim letzten Wert, bis man ihn ausdrücklich ändert. Sonst würde ein
// schlichter Build die Telefonnummer vom Sperrbildschirm löschen.
const contact = (
  process.env.EXPO_PUBLIC_CONTACT ??
  readString('CONTACT') ??
  DEFAULT_CONTACT
).trim();
if (contact.length === 0) {
  console.error('set-build: EXPO_PUBLIC_CONTACT darf nicht leer sein.');
  process.exit(1);
}

// Nur scripts/deploy-playground.mjs setzt das – bleibt bewusst NICHT hängen.
const playground = process.env.EXPO_PUBLIC_PLAYGROUND === '1';

// Jeder Build bekommt seinen Zeitstempel: scripts/verify-build.mjs prüft damit, dass wirklich
// dieser Build in dist/ liegt, und die App nutzt ihn als untere Schranke für die Geräteuhr.
const builtAt = new Date().toISOString();

writeFileSync(
  TARGET,
  `// Generiert von scripts/set-build.mjs – nicht von Hand bearbeiten.
// Kontakt setzen: EXPO_PUBLIC_CONTACT="Nodirbek, 0170 …" npm run build:pwa (bleibt danach so)
export const CONTACT = '${contact.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}';
export const BUILT_AT = '${builtAt}';
// Playground-Build (spaetistock.pages.dev): läuft ohne Lizenzcode und schaltet
// Entwicklerhilfen wie den Demo-Verlauf frei.
export const PLAYGROUND = ${playground};
`,
);
console.log(
  `set-build: Kontakt "${contact}", Build ${builtAt}${playground ? ', PLAYGROUND' : ''}.`,
);
