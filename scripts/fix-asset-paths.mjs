/**
 * Nach `expo export -p web`: verschiebt dist/assets/node_modules nach dist/assets/vendor und
 * schreibt die Pfade im Bundle um.
 *
 * Expo legt Schriften und Bilder aus Paketen unter assets/node_modules/… ab. Cloudflare Pages
 * lädt Ordner mit diesem Namen aber nicht hoch – die Adresse liefert dann index.html statt der
 * Schrift, und die App fällt still auf die Systemschrift zurück. Auch Workbox nimmt
 * node_modules nicht in den Offline-Speicher.
 *
 *   node scripts/fix-asset-paths.mjs [dist]
 */
import { existsSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const outDir = process.argv[2] ?? 'dist';
const from = join(outDir, 'assets', 'node_modules');
const to = join(outDir, 'assets', 'vendor');

if (!existsSync(from)) {
  console.log(`fix-asset-paths: ${from} gibt es nicht – nichts zu tun.`);
  process.exit(0);
}
if (existsSync(to)) {
  console.error(`fix-asset-paths: ${to} gibt es schon – Abbruch, damit nichts überschrieben wird.`);
  process.exit(1);
}
renameSync(from, to);

/** Alle Text-Dateien des Builds, die auf Assets verweisen können. */
function textFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return textFiles(path);
    return /\.(js|css|html|json)$/.test(entry.name) ? [path] : [];
  });
}

let changed = 0;
for (const file of textFiles(outDir)) {
  const source = readFileSync(file, 'utf8');
  if (!source.includes('/assets/node_modules/')) continue;
  writeFileSync(file, source.replaceAll('/assets/node_modules/', '/assets/vendor/'));
  changed += 1;
}
console.log(`fix-asset-paths: assets/node_modules → assets/vendor, ${changed} Datei(en) angepasst.`);
