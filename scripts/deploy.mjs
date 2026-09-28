/**
 * Kunden-Deploy: lädt den fertigen Build aus dist/ hoch – zuerst zum Kunden, danach
 * byte-gleich auf die Spiegelung spaetistock.pages.dev.
 *
 * Die Spiegelung ist die Adresse, unter der du dir ansiehst, was der Kunde gerade hat,
 * ohne seine Web-Analytics-Zahlen mit eigenen Besuchen zu verfälschen. Weil beide aus
 * demselben dist/ kommen, kann sie nie vor- oder nachlaufen.
 *
 * Der Branch steht fest im Skript: wrangler nimmt sonst den aktuellen Git-Branch, und
 * ein Deploy vom falschen Branch landet still in einer Vorschau statt in Produktion.
 * Nach jedem Upload wird geprüft, ob die feste Adresse wirklich das neue Bundle liefert
 * (per fetch – das führt kein JavaScript aus und zählt nicht als Besuch).
 *
 *   npm run renew     # bauen, Testphase 30 Tage ab heute
 *   npm run deploy    # hochladen: Kunde, dann Spiegelung
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const TARGETS = [
  { project: 'brudispaeti', branch: 'main', role: 'Kunde' },
  { project: 'spaetistock', branch: 'production', role: 'Spiegelung' },
];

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
