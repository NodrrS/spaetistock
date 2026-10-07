/**
 * Sicherheitsnetz nach dem Build: bricht ab, wenn das ausgelieferte Bundle nicht aus diesem
 * Build stammt (Zeitstempel aus lib/buildConfig.ts) oder nicht den öffentlichen
 * Lizenzschlüssel aus lib/licensePublicKey.ts enthält. Fängt einen veralteten Metro-Cache
 * ab, der sonst einen alten Stand beim Kunden landen ließe.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const config = readFileSync(new URL('../lib/buildConfig.ts', import.meta.url), 'utf8');
const builtAt = /BUILT_AT = '([^']+)'/.exec(config)?.[1];
const playground = /PLAYGROUND = true/.test(config);

const keyFile = readFileSync(new URL('../lib/licensePublicKey.ts', import.meta.url), 'utf8');
const publicKey = /LICENSE_PUBLIC_KEY = '([A-Za-z0-9_-]+)'/.exec(keyFile)?.[1];

if (!builtAt) {
  console.error('verify-build: lib/buildConfig.ts enthält kein BUILT_AT.');
  process.exit(1);
}
if (!publicKey) {
  console.error(
    'verify-build: lib/licensePublicKey.ts enthält keinen Schlüssel – npm run lizenz:init',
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
const hasKey = sources.some((source) => source.includes(`'${publicKey}'`));

if (!hasBuild || !hasKey) {
  console.error(
    `verify-build: ${!hasBuild ? `Build-Zeitstempel ${builtAt}` : 'der Lizenzschlüssel'} steckt NICHT im Bundle. ` +
      'Vermutlich ein veralteter Metro-Cache – noch einmal mit "expo export -p web --clear" bauen.',
  );
  process.exit(1);
}

console.log(
  `verify-build: ok, Build vom ${builtAt}, Lizenzschlüssel ${publicKey.slice(0, 8)}…` +
    `${playground ? ' (PLAYGROUND)' : ''}.`,
);
