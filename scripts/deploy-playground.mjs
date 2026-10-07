/**
 * Playground-Deploy: baut den aktuellen Code in dist-playground/ und legt ihn auf
 * spaetistock.pages.dev – dort entstehen neue Funktionen, bevor der Kunde sie bekommt.
 *
 * Getrennt vom Kunden in allem, was schiefgehen kann:
 * - eigenes Build-Verzeichnis: dist/ ist immer der Kunden-Build und wird nie angefasst,
 *   ein falscher Upload kann also keine Playground-Version zum Kunden bringen;
 * - läuft ohne Lizenzcode (kostenloses Premium, ein Jahr ab Build), damit der Playground
 *   beim Entwickeln und bei Demos nicht sperrt – ein eingegebener Code gilt trotzdem,
 *   so lassen sich Basis-Ansicht und Sperrbildschirm mit echten Codes testen;
 * - eigener Name auf dem Handy ("Späti TEST"), nicht mit der Kunden-App zu verwechseln;
 * - eigene Adresse, also eigener Speicher und eigene Web-Analytics-Statistik.
 *
 * lib/buildConfig.ts wird für den Build umgeschrieben und danach immer wiederhergestellt.
 *
 *   npm run deploy:playground                          # bauen und hochladen
 *   PLAYGROUND_BUILD_ONLY=1 npm run deploy:playground  # nur bauen
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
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

const buildConfigUrl = new URL('../lib/buildConfig.ts', import.meta.url);
const originalBuildConfig = readFileSync(buildConfigUrl, 'utf8');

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
  run('node', ['scripts/set-build.mjs'], {
    EXPO_PUBLIC_CONTACT: 'Playground',
    EXPO_PUBLIC_PLAYGROUND: '1',
  });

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

  // Dieselbe Prüfung wie beim Kunden-Build, nur auf dist-playground/.
  run('node', ['scripts/verify-build.mjs'], { VERIFY_DIR: OUT });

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
  writeFileSync(buildConfigUrl, originalBuildConfig);
  console.log('deploy-playground: lib/buildConfig.ts wiederhergestellt (Kunden-Einstellung).');
}
