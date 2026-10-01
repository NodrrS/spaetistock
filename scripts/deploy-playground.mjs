/**
 * Playground-Deploy: baut den aktuellen Code in dist-playground/ und legt ihn auf
 * spaetistock.pages.dev – dort entstehen neue Funktionen, bevor der Kunde sie bekommt.
 *
 * Getrennt vom Kunden in allem, was schiefgehen kann:
 * - eigenes Build-Verzeichnis: dist/ ist immer der Kunden-Build und wird nie angefasst,
 *   ein falscher Upload kann also keine Playground-Version zum Kunden bringen;
 * - eigene Testphase (365 Tage), damit der Playground beim Entwickeln nicht sperrt;
 * - eigener Name auf dem Handy ("Späti TEST"), nicht mit der Kunden-App zu verwechseln;
 * - eigene Adresse, also eigener Speicher und eigene Web-Analytics-Statistik.
 *
 * lib/trialConfig.ts wird für den Build umgeschrieben und danach immer wiederhergestellt.
 *
 *   npm run deploy:playground                                     # 365 Tage
 *   EXPO_PUBLIC_TRIAL_ENDS_AT=2026-01-01 npm run deploy:playground # Sperrbildschirm testen
 *   EXPO_PUBLIC_PREMIUM=0 npm run deploy:playground               # Ansicht eines Basis-Kunden
 *   PLAYGROUND_BUILD_ONLY=1 npm run deploy:playground             # nur bauen
 */
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const { generateSW } = require('workbox-build');
const baseConfig = require('../workbox-config.js');

const PROJECT = process.env.PLAYGROUND_PROJECT ?? 'spaetistock';
/**
 * Produktions-Branch des Playground-Projekts. Ohne --branch nimmt wrangler den aktuellen
 * Git-Branch (main) – bei spaetistock ist Produktion aber "production", der Deploy
 * landete dann still in einer Vorschau statt unter spaetistock.pages.dev.
 */
const BRANCH = process.env.PLAYGROUND_BRANCH ?? 'production';
/** Projekte, auf denen echte Kunden sitzen – dorthin geht nie ein Playground-Build. */
const CUSTOMER_PROJECTS = ['brudispaeti'];
const OUT = 'dist-playground';
const LABEL = 'Späti TEST';

if (CUSTOMER_PROJECTS.includes(PROJECT)) {
  console.error(`deploy-playground: "${PROJECT}" ist ein Kundenprojekt – Abbruch.`);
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
      console.log(`deploy-playground: live unter ${url} – Prüfung ok.`);
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 5000));
  }
  throw new Error(
    `${url} liefert nicht den neuen Build aus (${bundle}). Landete der Deploy in einer ` +
      `Vorschau? Produktions-Branch des Projekts prüfen und PLAYGROUND_BRANCH setzen.`,
  );
}

try {
  const trialEnv = process.env.EXPO_PUBLIC_TRIAL_ENDS_AT
    ? {}
    : { EXPO_PUBLIC_TRIAL_DAYS: process.env.EXPO_PUBLIC_TRIAL_DAYS ?? '365' };
  run('node', ['scripts/set-trial.mjs'], {
    ...trialEnv,
    EXPO_PUBLIC_CONTACT: 'Playground',
    EXPO_PUBLIC_PLAYGROUND: '1',
    // Standard Premium, damit du die Auswertung siehst; =0 zeigt, was ein Basis-Kunde sieht.
    EXPO_PUBLIC_PREMIUM: process.env.EXPO_PUBLIC_PREMIUM ?? '1',
    // Ausdrücklich setzen: Kontakt und Paket bleiben sonst vom letzten Kunden-Build hängen.
    EXPO_PUBLIC_FREE: process.env.EXPO_PUBLIC_FREE ?? '0',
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
  console.log(
    `deploy-playground: Service Worker mit ${count} Dateien (${(size / 1e6).toFixed(2)} MB).`,
  );

  const bundleDir = join(OUT, '_expo/static/js/web');
  const hit = readdirSync(bundleDir)
    .filter((name) => name.endsWith('.js'))
    .some((name) => readFileSync(join(bundleDir, name), 'utf8').includes(`'${expected}'`));
  if (!hit) throw new Error(`Enddatum ${expected} steckt nicht im Playground-Bundle.`);
  console.log(`deploy-playground: ok, Testphase des Playgrounds endet ${expected}.`);

  if (process.env.PLAYGROUND_BUILD_ONLY) {
    console.log(`deploy-playground: nur gebaut (${OUT}/), nichts hochgeladen.`);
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
  console.log('deploy-playground: lib/trialConfig.ts wiederhergestellt (Kunden-Einstellung).');
}
