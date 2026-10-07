/**
 * Lizenzcodes ausstellen – läuft nur hier, nie in der App.
 *
 *   npm run lizenz:init                                        # Schlüsselpaar erzeugen (einmalig)
 *   npm run lizenz -- --kunde "Späti Kreuzberg" --test         # 7 Tage Testphase, Premium
 *   npm run lizenz -- --kunde "Späti Kreuzberg"                # 30 Tage Abo, Premium
 *   npm run lizenz -- --kunde "Späti Kreuzberg" --tage 90 --basis
 *   npm run lizenz -- --kunde "Brudi Späti" --bis 2027-12-31 --kostenlos
 *   npm run lizenz -- --pruefen <code>                         # Code lesen
 *   npm run lizenz -- --liste                                  # alle ausgestellten Codes
 *
 * Der private Schlüssel liegt in scripts/keys/lizenz-privat.key (nicht im Git). Geht er
 * verloren, lassen sich keine neuen Codes mehr für den ausgelieferten Build ausstellen –
 * also sichern (Passwort-Manager). Jeder Code landet zusätzlich in scripts/keys/lizenzen.csv.
 */
import { randomBytes } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import nacl from 'tweetnacl';
import {
  fromBase64Url,
  isCalendarDate,
  isValidKunde,
  type License,
  licenseDaysLeft,
  localDateKey,
  MAX_KUNDE_LENGTH,
  publicKeyFromBase64,
  signLicense,
  toBase64Url,
  verifyLicenseCode,
} from '../lib/licenseKey';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const KEY_DIR = `${ROOT}/scripts/keys`;
const PRIVATE_KEY_FILE = `${KEY_DIR}/lizenz-privat.key`;
const LEDGER_FILE = `${KEY_DIR}/lizenzen.csv`;
const PUBLIC_KEY_FILE = `${ROOT}/lib/licensePublicKey.ts`;

const DEFAULT_TEST_DAYS = 7;
const DEFAULT_ABO_DAYS = 30;

function fail(message: string): never {
  console.error(`lizenz: ${message}`);
  process.exit(1);
}

function readArgs(argv: string[]) {
  const flags = new Set<string>();
  const values = new Map<string, string>();
  const positional: string[] = [];
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index] ?? '';
    if (!arg.startsWith('--')) {
      positional.push(arg);
      continue;
    }
    const name = arg.slice(2);
    const next = argv[index + 1];
    if (['kunde', 'tage', 'bis', 'pruefen'].includes(name)) {
      if (next === undefined || next.startsWith('--')) fail(`--${name} braucht einen Wert.`);
      values.set(name, next);
      index += 1;
    } else {
      flags.add(name);
    }
  }
  return { flags, values, positional };
}

function readPublicKey(): Uint8Array {
  if (!existsSync(PUBLIC_KEY_FILE))
    fail('lib/licensePublicKey.ts fehlt – erst npm run lizenz:init');
  const match = /LICENSE_PUBLIC_KEY = '([A-Za-z0-9_-]+)'/.exec(
    readFileSync(PUBLIC_KEY_FILE, 'utf8'),
  );
  const key = match ? publicKeyFromBase64(match[1] ?? '') : null;
  if (!key) fail('lib/licensePublicKey.ts enthält keinen gültigen Schlüssel.');
  return key;
}

function readSecretKey(): Uint8Array {
  if (!existsSync(PRIVATE_KEY_FILE)) {
    fail(
      `${PRIVATE_KEY_FILE} fehlt – erst npm run lizenz:init (oder die Sicherung zurückspielen).`,
    );
  }
  const secret = fromBase64Url(readFileSync(PRIVATE_KEY_FILE, 'utf8').trim());
  if (!secret || secret.length !== nacl.sign.secretKeyLength) {
    fail('Der private Schlüssel ist beschädigt.');
  }
  // Passt der private zum eingebauten öffentlichen Schlüssel? Sonst prüft die App vergeblich.
  const pair = nacl.sign.keyPair.fromSecretKey(secret);
  const expected = readPublicKey();
  if (toBase64Url(pair.publicKey) !== toBase64Url(expected)) {
    fail('Der private Schlüssel passt nicht zu lib/licensePublicKey.ts.');
  }
  return secret;
}

function init(force: boolean) {
  if (existsSync(PRIVATE_KEY_FILE) && !force) {
    fail(
      `${PRIVATE_KEY_FILE} existiert schon. Ein neues Schlüsselpaar macht ALLE bisherigen Codes ungültig – ` +
        'nur mit --force, und danach die App neu ausliefern.',
    );
  }
  const seed = new Uint8Array(randomBytes(nacl.sign.seedLength));
  const pair = nacl.sign.keyPair.fromSeed(seed);
  mkdirSync(KEY_DIR, { recursive: true });
  writeFileSync(PRIVATE_KEY_FILE, `${toBase64Url(pair.secretKey)}\n`, { mode: 0o600 });
  writeFileSync(
    PUBLIC_KEY_FILE,
    `// Generiert von scripts/lizenz.ts init – nicht von Hand bearbeiten.
// Öffentlicher Schlüssel, mit dem die App Lizenzcodes prüft. Der private Schlüssel liegt in
// scripts/keys/lizenz-privat.key und kommt nie ins Git und nie in einen Build.
export const LICENSE_PUBLIC_KEY = '${toBase64Url(pair.publicKey)}';
`,
  );
  console.log(`lizenz: Schlüsselpaar erzeugt.
  privat:     ${PRIVATE_KEY_FILE}  ← sichern (Passwort-Manager), nie weitergeben
  öffentlich: ${PUBLIC_KEY_FILE}  ← einchecken, steckt im Build`);
}

function daysFromNow(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return localDateKey(date);
}

function describe(license: License): string {
  const paket = `${license.premium ? 'Premium' : 'Basis'}${license.free ? ', kostenlos' : ''}`;
  const art = license.kind === 'test' ? 'Testphase' : 'Abo';
  const bis = new Date(`${license.endsAt}T12:00:00`).toLocaleDateString('de-DE');
  return `${license.kunde} · ${art} · ${paket} · bis ${bis} (${licenseDaysLeft(license)} Tage)`;
}

function issue(args: ReturnType<typeof readArgs>) {
  const kunde = args.values.get('kunde');
  if (!kunde) fail('--kunde "Name des Ladens" fehlt.');
  if (!isValidKunde(kunde)) {
    fail(`Kundenname: 1–${MAX_KUNDE_LENGTH} Zeichen, kein Semikolon, kein Leerraum am Rand.`);
  }

  const test = args.flags.has('test');
  let endsAt: string;
  if (args.values.has('bis')) {
    endsAt = args.values.get('bis') ?? '';
    if (!isCalendarDate(endsAt)) fail(`--bis muss YYYY-MM-DD sein, war "${endsAt}".`);
  } else {
    const raw = args.values.get('tage') ?? String(test ? DEFAULT_TEST_DAYS : DEFAULT_ABO_DAYS);
    const days = Number(raw);
    if (!Number.isInteger(days) || days < 1 || days > 3650) {
      fail(`--tage muss eine ganze Zahl 1–3650 sein, war "${raw}".`);
    }
    endsAt = daysFromNow(days);
  }

  const license: License = {
    kunde,
    endsAt,
    issuedAt: localDateKey(new Date()),
    premium: !args.flags.has('basis'),
    free: args.flags.has('kostenlos'),
    kind: test ? 'test' : 'abo',
  };
  const code = signLicense(license, readSecretKey());

  // Gegenprobe mit dem öffentlichen Schlüssel, wie die App es tut.
  const check = verifyLicenseCode(code, readPublicKey());
  if (!check.ok) fail(`Gegenprobe fehlgeschlagen (${check.reason}).`);

  if (!existsSync(LEDGER_FILE)) {
    mkdirSync(KEY_DIR, { recursive: true });
    writeFileSync(LEDGER_FILE, 'ausgestellt;kunde;art;paket;kostenlos;bis;code\n');
  }
  appendFileSync(
    LEDGER_FILE,
    [
      license.issuedAt,
      license.kunde,
      license.kind,
      license.premium ? 'premium' : 'basis',
      license.free ? 'ja' : 'nein',
      license.endsAt,
      code,
    ].join(';') + '\n',
  );

  const bis = new Date(`${license.endsAt}T12:00:00`).toLocaleDateString('de-DE');
  const art = license.kind === 'test' ? `Testphase bis ${bis}` : `gültig bis ${bis}`;
  console.log(`lizenz: ${describe(license)}
notiert in ${LEDGER_FILE}

---- Code ----
${code}

---- Nachricht zum Weiterschicken ----
Hi! Hier ist dein Lizenzcode für SpätiStock (${art}):

${code}

So geht's: Code lang drücken → Kopieren. Dann in SpätiStock auf „Einfügen“ und „Freischalten“ tippen (beim Start der App oder unter Einstellungen → Lizenz).
`);
}

function inspect(code: string) {
  const result = verifyLicenseCode(code, readPublicKey());
  if (!result.ok) fail(`Code ungültig (${result.reason}).`);
  console.log(`lizenz: gültig – ${describe(result.license)}`);
}

function list() {
  if (!existsSync(LEDGER_FILE)) {
    console.log('lizenz: noch keine Codes ausgestellt.');
    return;
  }
  const lines = readFileSync(LEDGER_FILE, 'utf8').trim().split('\n').slice(1);
  const today = localDateKey(new Date());
  for (const line of lines) {
    const [ausgestellt, kunde, art, paket, kostenlos, bis] = line.split(';');
    const status = (bis ?? '') >= today ? 'aktiv' : 'abgelaufen';
    console.log(
      `${(kunde ?? '').padEnd(MAX_KUNDE_LENGTH)} ${art?.padEnd(4)} ${paket?.padEnd(7)} ` +
        `${kostenlos === 'ja' ? 'kostenlos ' : '          '} ${ausgestellt} → ${bis}  ${status}`,
    );
  }
}

const args = readArgs(process.argv.slice(2));
if (args.positional[0] === 'init') init(args.flags.has('force'));
else if (args.values.has('pruefen')) inspect(args.values.get('pruefen') ?? '');
else if (args.flags.has('liste')) list();
else issue(args);
