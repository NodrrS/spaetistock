/**
 * Sicherheitsnetz nach dem Build: bricht ab, wenn das ausgelieferte Bundle nicht das
 * erwartete Enddatum der Testphase enthält. Verhindert, dass ein Verlängerungs-Build
 * versehentlich mit dem alten Datum beim Kunden landet.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const config = readFileSync(new URL('../lib/trialConfig.ts', import.meta.url), 'utf8');
const expected = /TRIAL_ENDS_AT = '([\d-]+)'/.exec(config)?.[1];

if (!expected) {
  console.error('verify-build: lib/trialConfig.ts enthält kein TRIAL_ENDS_AT.');
  process.exit(1);
}

const dir = new URL('../dist/_expo/static/js/web/', import.meta.url);
let bundles = [];
try {
  bundles = readdirSync(dir).filter((name) => name.endsWith('.js'));
} catch {
  console.error('verify-build: dist/_expo/static/js/web fehlt – wurde exportiert?');
  process.exit(1);
}

const hit = bundles.some((name) =>
  readFileSync(join(dir.pathname, name), 'utf8').includes(`'${expected}'`),
);

if (!hit) {
  console.error(
    `verify-build: Enddatum ${expected} steckt NICHT im Bundle. ` +
      'Vermutlich ein veralteter Metro-Cache – noch einmal mit "expo export -p web --clear" bauen.',
  );
  process.exit(1);
}

console.log(`verify-build: ok, Testphase endet ${expected}.`);
