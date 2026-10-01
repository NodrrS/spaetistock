/**
 * Kunden-Deploy: lädt den fertigen Build aus dist/ auf brudispaeti.pages.dev.
 *
 * Zwei Sperren gegen die Fehler, die hier wirklich passieren können:
 * - nur vom Git-Branch main: Neue Funktionen entstehen auf anderen Branches und gehen
 *   auf den Playground (npm run deploy:playground). Ein Kunden-Deploy von dort würde
 *   halbfertige Arbeit ausliefern;
 * - fester Pages-Branch main: wrangler nimmt sonst den aktuellen Git-Branch, und ein
 *   Deploy landet still in einer Vorschau statt in Produktion.
 *
 * Danach wird geprüft, ob die feste Adresse wirklich das neue Bundle liefert (per fetch –
 * das führt kein JavaScript aus und zählt nicht in seiner Web-Analytics-Statistik).
 *
 *   npm run renew     # bauen, Testphase 30 Tage ab heute
 *   npm run deploy    # hochladen zum Kunden
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const TARGETS = [{ project: 'brudispaeti', branch: 'main', role: 'Kunde' }];
const RELEASE_BRANCH = 'main';

const run = (cmd, args) => execFileSync(cmd, args, { stdio: 'inherit' });

async function verifyLive(url, bundle) {
  for (let attempt = 1; attempt <= 6; attempt += 1) {
    const html = await fetch(url, { cache: 'no-store' }).then((res) => res.text());
    if (html.includes(bundle)) return;
    await new Promise((resolve) => setTimeout(resolve, 5000));
  }
  throw new Error(`${url} liefert nicht ${bundle} aus – landete der Deploy in einer Vorschau?`);
}

try {
  const gitBranch = execFileSync('git', ['branch', '--show-current'], { encoding: 'utf8' }).trim();
  if (gitBranch !== RELEASE_BRANCH) {
    throw new Error(
      `Kunden-Deploys nur vom Branch ${RELEASE_BRANCH} – du bist auf "${gitBranch || 'keinem Branch'}". ` +
        `Neues gehört auf den Playground: npm run deploy:playground`,
    );
  }

  if (/PLAYGROUND = true/.test(readFileSync('lib/trialConfig.ts', 'utf8'))) {
    throw new Error(
      'lib/trialConfig.ts steht auf PLAYGROUND – das ist kein Kunden-Build. Neu bauen: npm run renew',
    );
  }

  // Das Paket steht im Build; vor dem Hochladen sichtbar machen, damit ein falsches nicht
  // unbemerkt beim Kunden landet.
  const config = readFileSync('lib/trialConfig.ts', 'utf8');
  const premium = /PREMIUM = true/.test(config);
  const free = /FREE = true/.test(config);
  console.log(
    `deploy: Paket ${premium ? 'PREMIUM (mit Auswertung)' : 'BASIS (ohne Auswertung)'}` +
      (free ? ', KOSTENLOS' : ''),
  );

  // Dieselbe Prüfung wie nach dem Build: steckt das Enddatum aus lib/trialConfig.ts
  // wirklich in dist/? Fängt einen veralteten oder fremden Build ab.
  run('node', ['scripts/verify-build.mjs']);

  const bundle = /entry-[a-f0-9]+\.js/.exec(readFileSync('dist/index.html', 'utf8'))?.[0];
  if (!bundle) throw new Error('dist/index.html verweist auf kein Bundle – erst "npm run renew".');

  for (const { project, branch, role } of TARGETS) {
    console.log(`\ndeploy: ${role} → ${project} (Branch ${branch})`);
    run('npx', [
      'wrangler',
      'pages',
      'deploy',
      'dist',
      '--project-name',
      project,
      '--branch',
      branch,
      '--commit-dirty=true',
    ]);
    await verifyLive(`https://${project}.pages.dev/`, bundle);
    console.log(
      `deploy: ${role} live unter https://${project}.pages.dev – Prüfung ok (${bundle}).`,
    );
  }
} catch (error) {
  console.error(`\ndeploy: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}
