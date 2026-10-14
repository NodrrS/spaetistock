/**
 * Sicherheitsnetz nach dem Build: bricht ab, wenn das ausgelieferte Bundle nicht aus diesem
 * Build stammt (Zeitstempel aus lib/buildConfig.ts) oder nicht auf das Supabase-Projekt aus
 * lib/buildConfig.ts zeigt. Fängt einen veralteten Metro-Cache ab, der sonst einen alten
 * Stand beim Kunden landen ließe.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const config = readFileSync(new URL('../lib/buildConfig.ts', import.meta.url), 'utf8');
const builtAt = /BUILT_AT = '([^']+)'/.exec(config)?.[1];
const playground = /PLAYGROUND = true/.test(config);
const supabaseUrl = /SUPABASE_URL = '([^']+)'/.exec(config)?.[1];

if (!builtAt) {
  console.error('verify-build: lib/buildConfig.ts enthält kein BUILT_AT.');
  process.exit(1);
}
if (!supabaseUrl) {
  console.error('verify-build: lib/buildConfig.ts enthält keine SUPABASE_URL – npm run set-build');
  process.exit(1);
}
// Ein Build gegen die lokale Entwicklungsumgebung darf nie zu Kunden: Die Handys würden
// versuchen, ihren eigenen 127.0.0.1 zu erreichen. Nur für lokale Tests: VERIFY_ALLOW_LOCAL=1.
if (
  /^http:\/\/(127\.0\.0\.1|localhost)/.test(supabaseUrl) &&
  process.env.VERIFY_ALLOW_LOCAL !== '1'
) {
  console.error(
    `verify-build: lib/buildConfig.ts zeigt auf die lokale Datenbank (${supabaseUrl}). ` +
      'Zurück auf das Projekt: EXPO_PUBLIC_SUPABASE_URL=https://msphtufpfucgcyclbnnn.supabase.co ' +
      'EXPO_PUBLIC_SUPABASE_KEY=sb_publishable_… npm run set-build',
  );
  process.exit(1);
}

const outDir = process.env.VERIFY_DIR ?? 'dist';
const dir = new URL(`../${outDir}/_expo/static/js/web/`, import.meta.url);
let bundles = [];
try {
  bundles = readdirSync(dir).filter((name) => name.endsWith('.js'));
} catch {
  console.error(`verify-build: ${outDir}/_expo/static/js/web fehlt – wurde exportiert?`);
  process.exit(1);
}

const sources = bundles.map((name) => readFileSync(join(dir.pathname, name), 'utf8'));
const hasBuild = sources.some((source) => source.includes(`'${builtAt}'`));
const hasProject = sources.some((source) => source.includes(`'${supabaseUrl}'`));

if (!hasBuild || !hasProject) {
  console.error(
    `verify-build: ${!hasBuild ? `Build-Zeitstempel ${builtAt}` : `die Supabase-Adresse ${supabaseUrl}`} steckt NICHT im Bundle. ` +
      'Vermutlich ein veralteter Metro-Cache – noch einmal mit "expo export -p web --clear" bauen.',
  );
  process.exit(1);
}

// Cloudflare Pages lädt Ordner namens node_modules nicht hoch (siehe fix-asset-paths.mjs).
if (sources.some((source) => source.includes('/assets/node_modules/'))) {
  console.error(
    'verify-build: Das Bundle verweist auf /assets/node_modules/ – die Schriften kämen nicht an. ' +
      `node scripts/fix-asset-paths.mjs ${outDir} fehlt im Build.`,
  );
  process.exit(1);
}

console.log(
  `verify-build: ok, Build vom ${builtAt}, ${supabaseUrl}${playground ? ' (PLAYGROUND)' : ''}.`,
);
