/**
 * Prüft Ausstellen und Prüfen von Lizenzcodes – ohne App, ohne Test-Framework: npm test
 */
import assert from 'node:assert/strict';
import nacl from 'tweetnacl';
import {
  decodeLicensePayload,
  encodeLicensePayload,
  extractLicenseCodes,
  fromBase64Url,
  isCalendarDate,
  type License,
  licenseDaysLeft,
  licenseEnd,
  licenseWarning,
  signLicense,
  toBase64Url,
  verifyLicenseCode,
} from './licenseKey';

let n = 0;
const ok = (name: string, fn: () => void) => {
  fn();
  n += 1;
  console.log(`  ✓ ${name}`);
};

const pair = nacl.sign.keyPair.fromSeed(Uint8Array.from({ length: 32 }, (_, i) => i + 1));
const other = nacl.sign.keyPair.fromSeed(Uint8Array.from({ length: 32 }, (_, i) => 99 - i));

const license: License = {
  kunde: 'Späti Kreuzberg & Söhne',
  endsAt: '2026-10-09',
  issuedAt: '2026-10-02',
  premium: true,
  free: false,
  kind: 'test',
};

console.log('base64url');
ok('Bytes jeder Länge kommen unverändert zurück', () => {
  for (const length of [0, 1, 2, 3, 4, 5, 31, 32, 64]) {
    const bytes = Uint8Array.from({ length }, (_, i) => (i * 37 + 11) % 256);
    const text = toBase64Url(bytes);
    assert.match(text, /^[A-Za-z0-9_-]*$/);
    assert.deepEqual(Array.from(fromBase64Url(text) ?? []), Array.from(bytes));
  }
});
ok('Fremde Zeichen und unmögliche Längen werden abgelehnt', () => {
  assert.equal(fromBase64Url('ab+c'), null);
  assert.equal(fromBase64Url('abcde'), null);
});

console.log('Nutzdaten');
ok('Nutzdaten sind lesbar und kommen unverändert zurück', () => {
  const payload = encodeLicensePayload(license);
  assert.equal(payload, 'v1;Späti Kreuzberg & Söhne;2026-10-09;2026-10-02;PT');
  assert.deepEqual(decodeLicensePayload(payload), license);
});
ok('Basis, Abo und kostenlos werden unterschieden', () => {
  const abo = decodeLicensePayload('v1;Kiosk;2026-11-01;2026-10-02;F');
  assert.deepEqual(abo, {
    kunde: 'Kiosk',
    endsAt: '2026-11-01',
    issuedAt: '2026-10-02',
    premium: false,
    free: true,
    kind: 'abo',
  });
});
ok('Kaputte Nutzdaten werden abgelehnt', () => {
  assert.equal(decodeLicensePayload('v2;Kiosk;2026-11-01;2026-10-02;P'), null);
  assert.equal(decodeLicensePayload('v1;;2026-11-01;2026-10-02;P'), null);
  assert.equal(decodeLicensePayload('v1;Kiosk;2026-13-01;2026-10-02;P'), null);
  assert.equal(decodeLicensePayload('v1;Kiosk;2026-11-01;2026-10-02;X'), null);
  assert.equal(decodeLicensePayload('v1;Kiosk;2026-11-01;2026-10-02'), null);
});
ok('Kalenderdaten werden geprüft', () => {
  assert.equal(isCalendarDate('2028-02-29'), true);
  assert.equal(isCalendarDate('2027-02-29'), false);
  assert.equal(isCalendarDate('2026-1-1'), false);
});

console.log('Code');
const code = signLicense(license, pair.secretKey);
ok('Signierter Code wird mit dem passenden Schlüssel angenommen', () => {
  assert.match(code, /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{86}$/);
  const result = verifyLicenseCode(code, pair.publicKey);
  assert.equal(result.ok, true);
  if (result.ok) assert.deepEqual(result.license, license);
});
ok('Fremder Schlüssel, geänderte Nutzdaten und geänderte Signatur fallen durch', () => {
  assert.deepEqual(verifyLicenseCode(code, other.publicKey), { ok: false, reason: 'signature' });
  const [payload, signature] = code.split('.');
  const longer = signLicense({ ...license, endsAt: '2030-12-31' }, other.secretKey).split('.')[0];
  assert.deepEqual(verifyLicenseCode(`${longer}.${signature}`, pair.publicKey), {
    ok: false,
    reason: 'signature',
  });
  const flipped = `${signature?.slice(0, -1)}${signature?.endsWith('A') ? 'B' : 'A'}`;
  assert.deepEqual(verifyLicenseCode(`${payload}.${flipped}`, pair.publicKey), {
    ok: false,
    reason: 'signature',
  });
});
ok('Unsinn ist ein Formatfehler, kein Absturz', () => {
  assert.deepEqual(verifyLicenseCode('', pair.publicKey), { ok: false, reason: 'format' });
  assert.deepEqual(verifyLicenseCode('hallo', pair.publicKey), { ok: false, reason: 'format' });
  assert.deepEqual(verifyLicenseCode('a.b.c', pair.publicKey), { ok: false, reason: 'format' });
  assert.deepEqual(verifyLicenseCode('abcd.abcd', pair.publicKey), { ok: false, reason: 'format' });
});
ok('Der Code wird aus einer ganzen Nachricht herausgelesen', () => {
  const message = `Hi! Hier ist dein Lizenzcode für SpätiStock:\n\n${code}\n\nSo geht's: …`;
  assert.deepEqual(extractLicenseCodes(message), [code]);
  assert.deepEqual(extractLicenseCodes(`  ${code}  `), [code]);
  assert.deepEqual(extractLicenseCodes(`Lizenzcode:${code}`), [code]);
  assert.deepEqual(extractLicenseCodes('kein code hier'), []);
});
ok('Ein Zeilenumbruch mitten im Code stört nicht', () => {
  for (const at of [10, 40, 70, 100]) {
    const broken = `Dein Code:\n${code.slice(0, at)}\n${code.slice(at)}\nViel Spaß`;
    assert.ok(extractLicenseCodes(broken).includes(code), `Umbruch bei ${at}`);
  }
});

console.log('Laufzeit (TZ=Europe/Berlin)');
ok('Ende ist das Tagesende des letzten Tags, Ortszeit', () => {
  const end = licenseEnd(license);
  assert.equal(end.getFullYear(), 2026);
  assert.equal(end.getMonth(), 9);
  assert.equal(end.getDate(), 9);
  assert.equal(end.getHours(), 23);
  assert.equal(end.getMinutes(), 59);
});
ok('Resttage zählen den letzten Tag als 0', () => {
  assert.equal(licenseDaysLeft(license, new Date(2026, 9, 2, 8)), 7);
  assert.equal(licenseDaysLeft(license, new Date(2026, 9, 9, 23, 30)), 0);
  assert.equal(licenseDaysLeft(license, new Date(2026, 9, 10, 0, 1)), 0);
});
ok('Testphase warnt ab 3 Tagen, Abo ab 7 Tagen', () => {
  assert.equal(licenseWarning(license, new Date(2026, 9, 2)), null);
  assert.equal(licenseWarning(license, new Date(2026, 9, 5)), null);
  assert.equal(
    licenseWarning(license, new Date(2026, 9, 6)),
    'Testphase endet in 3 Tagen (9.10.2026). Danach ist die App gesperrt.',
  );
  assert.equal(
    licenseWarning(license, new Date(2026, 9, 9, 12)),
    'Testphase endet heute (9.10.2026). Danach ist die App gesperrt.',
  );
  assert.equal(licenseWarning(license, new Date(2026, 9, 10)), null);
  const abo: License = { ...license, kind: 'abo', endsAt: '2026-11-01' };
  assert.equal(licenseWarning(abo, new Date(2026, 9, 24)), null);
  assert.equal(
    licenseWarning(abo, new Date(2026, 9, 25)),
    'Lizenz endet in 7 Tagen (1.11.2026). Danach ist die App gesperrt.',
  );
});

console.log(`\n${n} Prüfungen ok`);
