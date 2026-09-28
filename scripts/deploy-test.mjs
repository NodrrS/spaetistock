/**
 * Test-Deploy: baut die App in dist-test/ und legt sie auf ein eigenes Pages-Projekt.
 *
 * Warum ein eigenes Verzeichnis: dist/ ist immer der Kunden-Build. Läge ein Test-Build
 * dort, reichte ein falscher `wrangler pages deploy dist`, und der Kunde bekäme eine
 * App mit Test-Ablaufdatum – also praktisch gratis. dist/ wird hier nie angefasst.
 *
 * Warum ein eigenes Projekt: eigene Adresse = eigener Speicher, eigener Service Worker,
 * und die Web Analytics des Kunden-Projekts zählen die eigenen Testbesuche nicht mit.
 *
 * lib/trialConfig.ts wird für den Test-Build umgeschrieben und danach immer wieder
 * hergestellt, auch wenn etwas schiefgeht.
 *
 *   npm run deploy:test                              # 365 Tage Testphase
 *   EXPO_PUBLIC_TRIAL_ENDS_AT=2026-01-01 npm run deploy:test   # Sperrbildschirm testen
 *   TEST_BUILD_ONLY=1 npm run deploy:test            # nur bauen, nicht hochladen
 */
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const { generateSW } = require('workbox-build');
const baseConfig = require('../workbox-config.js');

const PROJECT = process.env.TEST_PROJECT ?? 'spaetistock';
/**
 * Produktions-Branch des Test-Projekts. Ohne --branch nimmt wrangler den aktuellen
 * Git-Branch (main) – bei spaetistock ist Produktion aber "production", der Deploy
 * landete dann still in einer Vorschau statt unter spaetistock.pages.dev.
 */
const BRANCH = process.env.TEST_BRANCH ?? 'production';
/** Projekte, auf denen echte Kunden sitzen – dorthin geht nie ein Test-Build. */
const CUSTOMER_PROJECTS = ['brudispaeti'];
const OUT = 'dist-test';
const LABEL = 'Späti TEST';

if (CUSTOMER_PROJECTS.includes(PROJECT)) {
  console.error(`deploy-test: "${PROJECT}" ist ein Kundenprojekt – Abbruch.`);
  process.exit(1);
}

const run = (cmd, args, env = {}) =>
  execFileSync(cmd, args, { stdio: 'inherit', env: { ...process.env, ...env } });

const trialConfigUrl = new URL('../lib/trialConfig.ts', import.meta.url);
const originalTrialConfig = readFileSync(trialConfigUrl, 'utf8');

/**
 * Prüft, ob die feste Adresse wirklich den eben gebauten Stand ausliefert. Ein Deploy
 * kann "erfolgreich" sein und trotzdem nur in einer Vorschau landen.
 */
async function verifyLive(url, localHtml) {
  const bundle = /entry-[a-f0-9]+\.js/.exec(localHtml)?.[0];
  for (let attempt = 1; attempt <= 6; attempt += 1) {
    const html = await fetch(url, { cache: 'no-store' }).then((res) => res.text());
    if (bundle && html.includes(bundle) && html.includes(`<title>${LABEL}</title>`)) {
      console.log(`deploy-test: live unter ${url} – Prüfung ok.`);
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 5000));
  }
  throw new Error(
    `${url} liefert nicht den neuen Build aus (${bundle}). Landete der Deploy in einer ` +
      `Vorschau? Produktions-Branch des Projekts prüfen und TEST_BRANCH setzen.`,
  );
}

try {
  const trialEnv = process.env.EXPO_PUBLIC_TRIAL_ENDS_AT
    ? {}
    : { EXPO_PUBLIC_TRIAL_DAYS: process.env.EXPO_PUBLIC_TRIAL_DAYS ?? '365' };
  run('node', ['scripts/set-trial.mjs'], {
    ...trialEnv,
    EXPO_PUBLIC_CONTACT: 'Testumgebung',
  });
  const expected = /TRIAL_ENDS_AT = '([\d-]+)'/.exec(readFileSync(trialConfigUrl, 'utf8'))?.[1];

  run('npx', ['expo', 'export', '-p', 'web', '--output-dir', OUT]);

  // Auf dem Handy von der Kunden-App unterscheidbar machen: Name unter dem Icon
  // (Android: manifest.json, iOS: apple-mobile-web-app-title) und Browser-Tab.
  const manifestPath = join(OUT, 'manifest.json');
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  writeFileSync(
    manifestPath,
    `${JSON.stringify({ ...manifest, name: LABEL, short_name: LABEL }, null, 2)}\n`,
  );
  const htmlPath = join(OUT, 'index.html');
  writeFileSync(
    htmlPath,
    readFileSync(htmlPath, 'utf8')
      .replace(/<title>[^<]*<\/title>/, `<title>${LABEL}</title>`)
      .replace(
        '<meta name="apple-mobile-web-app-capable"',
        `<meta name="apple-mobile-web-app-title" content="${LABEL}" />\n    <meta name="apple-mobile-web-app-capable"`,
      ),
  );

  // Service Worker erst nach dem Umbenennen, sonst stimmen die Revisionen nicht.
  const { count, size } = await generateSW({
    ...baseConfig,
    globDirectory: `${OUT}/`,
    swDest: `${OUT}/sw.js`,
  });
  console.log(`deploy-test: Service Worker mit ${count} Dateien (${(size / 1e6).toFixed(2)} MB).`);

  const bundleDir = join(OUT, '_expo/static/js/web');
  const hit = readdirSync(bundleDir)
    .filter((name) => name.endsWith('.js'))
    .some((name) => readFileSync(join(bundleDir, name), 'utf8').includes(`'${expected}'`));
  if (!hit) throw new Error(`Enddatum ${expected} steckt nicht im Test-Bundle.`);
  console.log(`deploy-test: ok, Testphase der Testumgebung endet ${expected}.`);

  if (process.env.TEST_BUILD_ONLY) {
    console.log(`deploy-test: nur gebaut (${OUT}/), nichts hochgeladen.`);
  } else {
    run('npx', [
      'wrangler',
      'pages',
      'deploy',
      OUT,
      '--project-name',
      PROJECT,
      '--branch',
      BRANCH,
      '--commit-dirty=true',
    ]);
    await verifyLive(`https://${PROJECT}.pages.dev/`, readFileSync(htmlPath, 'utf8'));
  }
} finally {
  writeFileSync(trialConfigUrl, originalTrialConfig);
  console.log('deploy-test: lib/trialConfig.ts wiederhergestellt (Kunden-Einstellung).');
}
