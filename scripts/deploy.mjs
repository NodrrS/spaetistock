/**
 * Kunden-Deploy: lädt den fertigen Build aus dist/ auf die Kundenprojekte.
 *
 * Seit den Lizenzcodes ist ein Build für alle Kunden derselbe: Laufzeit und Paket stecken
 * im Code, den jeder Kunde in seiner App eingibt. Deshalb kann derselbe dist/ auf mehrere
 * Cloudflare-Pages-Projekte gehen. Brudi Späti (brudispaeti) ist ausgenommen, siehe TARGETS.
 *
 * Zwei Sperren gegen die Fehler, die hier wirklich passieren können:
 * - nur vom Git-Branch main: Neue Funktionen entstehen auf anderen Branches und gehen
 *   auf den Playground (npm run deploy:playground). Ein Kunden-Deploy von dort würde
 *   halbfertige Arbeit ausliefern;
 * - fester Pages-Branch main: wrangler nimmt sonst den aktuellen Git-Branch, und ein
 *   Deploy landet still in einer Vorschau statt in Produktion.
 *
 * Danach wird geprüft, ob die feste Adresse wirklich das neue Bundle liefert (per fetch –
 * das führt kein JavaScript aus und zählt nicht in der Web-Analytics-Statistik).
 *
 *   npm run build:pwa                        # bauen
 *   npm run deploy                           # auf alle Kundenprojekte hochladen
 *   DEPLOY_PROJECT=spaetistock-app npm run deploy # nur auf eines
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

/**
 * Beim ersten Deploy auf ein neues Projekt fragt wrangler, ob es angelegt werden soll.
 *
 * brudispaeti steht bewusst NICHT hier: Brudi Späti ist kostenlos ohne Testphase und hat
 * keinen Lizenzcode. Ein Lizenzcode-Build würde die Brüder auf „Lizenzcode eingeben“
 * sperren. Bis zur Konten-Version wird Brudi nur vom Git-Branch brudi-kostenlos deployt
 * (Worktree ../spaetistock-brudi, dort EXPO_PUBLIC_TRIAL_ENDS_AT=2027-12-31 npm run build:pwa,
 * dann npx wrangler pages deploy dist --project-name brudispaeti --branch main).
 */
const TARGETS = [
  { project: 'spaetistock-app', branch: 'main', role: 'Kunden (allgemeine Adresse)' },
];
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

  if (/PLAYGROUND = true/.test(readFileSync('lib/buildConfig.ts', 'utf8'))) {
    throw new Error(
      'lib/buildConfig.ts steht auf PLAYGROUND – das ist kein Kunden-Build. Neu bauen: npm run build:pwa',
    );
  }

  // Dieselbe Prüfung wie nach dem Build: stammt dist/ wirklich aus diesem Build und enthält
  // es den Lizenzschlüssel? Fängt einen veralteten oder fremden Build ab.
  run('node', ['scripts/verify-build.mjs']);

  const bundle = /entry-[a-f0-9]+\.js/.exec(readFileSync('dist/index.html', 'utf8'))?.[0];
  if (!bundle)
    throw new Error('dist/index.html verweist auf kein Bundle – erst "npm run build:pwa".');

  const only = process.env.DEPLOY_PROJECT;
  const targets = only ? TARGETS.filter((target) => target.project === only) : TARGETS;
  if (targets.length === 0) {
    throw new Error(
      `DEPLOY_PROJECT="${only}" kennt dieses Skript nicht. Bekannt: ${TARGETS.map((t) => t.project).join(', ')}`,
    );
  }

  for (const { project, branch, role } of targets) {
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
  console.log(
    '\ndeploy: fertig. Jede Installation braucht einen Lizenzcode: npm run lizenz -- --kunde "…"',
  );
} catch (error) {
  console.error(`\ndeploy: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}
