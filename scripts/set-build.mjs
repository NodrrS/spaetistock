/**
 * Schreibt die Build-Angaben als Quelltext nach lib/buildConfig.ts: Kontakt, Build-Zeitpunkt,
 * Playground-Schalter und die Supabase-Adresse samt öffentlichem Schlüssel.
 *
 * Paket und Laufzeit stehen NICHT im Build, sondern beim Laden in Supabase (shops.premium_until).
 * Ein Build ist für alle Kunden derselbe.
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
// Projekt "spaetistock" (Frankfurt). Der Publishable Key ist zum Ausliefern gedacht: Was ein
// Handy damit darf, regeln RLS und die Datenbankfunktionen – nie hier einen Secret Key eintragen.
const DEFAULT_SUPABASE_URL = 'https://msphtufpfucgcyclbnnn.supabase.co';
const DEFAULT_SUPABASE_KEY = 'sb_publishable_-ewWzd7CEtp8BPuyjaeOTg_3gS2t7bD';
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

// Wie der Kontakt bleibt auch das Projekt beim letzten Wert, bis man es ausdrücklich ändert.
const supabaseUrl = (
  process.env.EXPO_PUBLIC_SUPABASE_URL ??
  readString('SUPABASE_URL') ??
  DEFAULT_SUPABASE_URL
).trim();
const supabaseKey = (
  process.env.EXPO_PUBLIC_SUPABASE_KEY ??
  readString('SUPABASE_KEY') ??
  DEFAULT_SUPABASE_KEY
).trim();
// Erlaubt: das Cloud-Projekt oder die lokale Entwicklungsumgebung (npx supabase start).
if (
  !/^(https:\/\/[a-z0-9-]+\.supabase\.co|http:\/\/(127\.0\.0\.1|localhost):\d+)$/.test(supabaseUrl)
) {
  console.error(`set-build: EXPO_PUBLIC_SUPABASE_URL sieht falsch aus: "${supabaseUrl}"`);
  process.exit(1);
}
// Nur öffentliche Schlüssel ins Bundle: Publishable Key oder alter anon-JWT – nie service_role.
function isPublicKey(key) {
  if (key.startsWith('sb_publishable_')) return true;
  if (!key.startsWith('eyJ')) return false;
  try {
    const payload = JSON.parse(Buffer.from(key.split('.')[1] ?? '', 'base64url').toString('utf8'));
    return payload.role === 'anon';
  } catch {
    return false;
  }
}
if (!isPublicKey(supabaseKey)) {
  console.error(
    'set-build: EXPO_PUBLIC_SUPABASE_KEY muss ein Publishable Key (sb_publishable_…) oder der anon-Schlüssel sein.',
  );
  process.exit(1);
}

// Cloudflare Turnstile (Schutz vor Bot-Registrierungen). Der Sitekey ist öffentlich; das Secret
// liegt nur in Supabase Auth. Leer = ohne Prüfung (nur sinnvoll, solange Supabase sie auch
// nicht verlangt). Lokal: Testschlüssel 1x00000000000000000000AA (lässt immer durch).
const turnstileSitekey = (
  process.env.EXPO_PUBLIC_TURNSTILE_SITEKEY ??
  readString('TURNSTILE_SITEKEY') ??
  ''
).trim();
if (turnstileSitekey && !/^[0-9]x[0-9A-Za-z_-]{10,}$/.test(turnstileSitekey)) {
  console.error(`set-build: EXPO_PUBLIC_TURNSTILE_SITEKEY sieht falsch aus: "${turnstileSitekey}"`);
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
// Playground-Build (spaetistock.pages.dev): schaltet Entwicklerhilfen wie den Demo-Verlauf frei.
export const PLAYGROUND = ${playground};
// Supabase-Projekt. Ändern: EXPO_PUBLIC_SUPABASE_URL=… EXPO_PUBLIC_SUPABASE_KEY=… npm run build:pwa
export const SUPABASE_URL = '${supabaseUrl}';
export const SUPABASE_KEY = '${supabaseKey}';
// Turnstile-Sitekey (öffentlich). Ändern: EXPO_PUBLIC_TURNSTILE_SITEKEY=… npm run build:pwa
export const TURNSTILE_SITEKEY = '${turnstileSitekey}';
`,
);
console.log(
  `set-build: Kontakt "${contact}", Build ${builtAt}, ${supabaseUrl}, Turnstile ${turnstileSitekey ? turnstileSitekey.slice(0, 8) + '…' : 'aus'}${playground ? ', PLAYGROUND' : ''}.`,
);
