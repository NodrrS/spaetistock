import nacl from 'tweetnacl';

/**
 * Lizenzcodes: signierter Klartext, offline prüfbar.
 *
 * Ein Code ist `<base64url(Nutzdaten)>.<base64url(Signatur)>`. Die Nutzdaten sind lesbar
 * (`v1;Späti Kreuzberg;2026-10-09;2026-10-02;PT`), die Ed25519-Signatur darüber stammt vom
 * privaten Schlüssel in scripts/keys/ – der liegt nur auf dem Rechner, der Codes ausstellt.
 * Die App kennt nur den öffentlichen Schlüssel (lib/licensePublicKey.ts) und kann damit
 * jeden Code prüfen, aber keinen erzeugen. Ein Code lässt sich also weitergeben, aber nicht
 * fälschen oder verlängern.
 *
 * Diese Datei ist bewusst frei von React Native, damit scripts/lizenz.ts und die Tests sie
 * unter Node benutzen können.
 */

export type LicenseKind = 'test' | 'abo';

export type License = {
  /** Laden oder Kunde, wie im Code hinterlegt – steht in den Einstellungen. */
  kunde: string;
  /** Letzter gültiger Tag (YYYY-MM-DD, Ortszeit, bis Tagesende). */
  endsAt: string;
  /** Ausstellungstag (YYYY-MM-DD) – untere Schranke für die Plausibilität der Geräteuhr. */
  issuedAt: string;
  premium: boolean;
  /** Kostenlos: die App zeigt keine Preise. */
  free: boolean;
  kind: LicenseKind;
};

export type VerifyResult =
  | { ok: true; license: License }
  | { ok: false; reason: 'format' | 'signature' | 'payload' };

const VERSION = 'v1';
const SEPARATOR = ';';
/** Ed25519-Signatur: 64 Bytes = 86 Zeichen base64url ohne Padding. */
const SIGNATURE_CHARS = 86;
/** Längster Kundenname im Code – länger passt in keine Einstellungszeile. */
export const MAX_KUNDE_LENGTH = 40;

const DAY_MS = 24 * 60 * 60 * 1000;

// ---- UTF-8 und base64url ohne TextEncoder/atob/Buffer – die gibt es nicht überall ----

function utf8Encode(text: string): Uint8Array {
  const bytes: number[] = [];
  for (let index = 0; index < text.length; index += 1) {
    let code = text.charCodeAt(index);
    if (code >= 0xd800 && code <= 0xdbff && index + 1 < text.length) {
      const low = text.charCodeAt(index + 1);
      if (low >= 0xdc00 && low <= 0xdfff) {
        code = 0x10000 + ((code - 0xd800) << 10) + (low - 0xdc00);
        index += 1;
      }
    }
    if (code < 0x80) bytes.push(code);
    else if (code < 0x800) bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    else if (code < 0x10000)
      bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    else
      bytes.push(
        0xf0 | (code >> 18),
        0x80 | ((code >> 12) & 0x3f),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f),
      );
  }
  return Uint8Array.from(bytes);
}

function utf8Decode(bytes: Uint8Array): string | null {
  let text = '';
  let index = 0;
  while (index < bytes.length) {
    const first = bytes[index] ?? 0;
    let code: number;
    let extra: number;
    if (first < 0x80) {
      code = first;
      extra = 0;
    } else if ((first & 0xe0) === 0xc0) {
      code = first & 0x1f;
      extra = 1;
    } else if ((first & 0xf0) === 0xe0) {
      code = first & 0x0f;
      extra = 2;
    } else if ((first & 0xf8) === 0xf0) {
      code = first & 0x07;
      extra = 3;
    } else {
      return null;
    }
    if (index + extra >= bytes.length) return null;
    for (let offset = 1; offset <= extra; offset += 1) {
      const next = bytes[index + offset] ?? 0;
      if ((next & 0xc0) !== 0x80) return null;
      code = (code << 6) | (next & 0x3f);
    }
    index += extra + 1;
    if (code > 0xffff) {
      code -= 0x10000;
      text += String.fromCharCode(0xd800 + (code >> 10), 0xdc00 + (code & 0x3ff));
    } else {
      text += String.fromCharCode(code);
    }
  }
  return text;
}

const B64URL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const B64URL_LOOKUP = new Map<string, number>();
for (let index = 0; index < B64URL.length; index += 1)
  B64URL_LOOKUP.set(B64URL[index] ?? '', index);

export function toBase64Url(bytes: Uint8Array): string {
  let out = '';
  for (let index = 0; index < bytes.length; index += 3) {
    const a = bytes[index] ?? 0;
    const b = bytes[index + 1];
    const c = bytes[index + 2];
    const chunk = (a << 16) | ((b ?? 0) << 8) | (c ?? 0);
    out += B64URL[(chunk >> 18) & 63] ?? '';
    out += B64URL[(chunk >> 12) & 63] ?? '';
    if (b !== undefined) out += B64URL[(chunk >> 6) & 63] ?? '';
    if (c !== undefined) out += B64URL[chunk & 63] ?? '';
  }
  return out;
}

export function fromBase64Url(text: string): Uint8Array | null {
  if (text.length % 4 === 1) return null;
  const bytes: number[] = [];
  for (let index = 0; index < text.length; index += 4) {
    const values: number[] = [];
    for (let offset = 0; offset < 4 && index + offset < text.length; offset += 1) {
      const value = B64URL_LOOKUP.get(text[index + offset] ?? '');
      if (value === undefined) return null;
      values.push(value);
    }
    const chunk =
      ((values[0] ?? 0) << 18) |
      ((values[1] ?? 0) << 12) |
      ((values[2] ?? 0) << 6) |
      (values[3] ?? 0);
    bytes.push((chunk >> 16) & 0xff);
    if (values.length > 2) bytes.push((chunk >> 8) & 0xff);
    if (values.length > 3) bytes.push(chunk & 0xff);
  }
  return Uint8Array.from(bytes);
}

export function publicKeyFromBase64(text: string): Uint8Array | null {
  const bytes = fromBase64Url(text.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''));
  return bytes && bytes.length === nacl.sign.publicKeyLength ? bytes : null;
}

// ---- Datum ----

export function isCalendarDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  );
}

/** YYYY-MM-DD in Ortszeit – ein Code, der heute ausgestellt wird, gilt ab heute. */
export function localDateKey(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

function localDate(key: string): Date {
  const [year, month, day] = key.split('-').map(Number);
  return new Date(year ?? 1970, (month ?? 1) - 1, day ?? 1);
}

function startOfDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

/** Ende der Gültigkeit: Ortszeit, Ende des letzten Tages. */
export function licenseEnd(license: License): Date {
  const date = localDate(license.endsAt);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 23, 59, 59, 999);
}

/** Beginn der Gültigkeit: Ortszeit, Anfang des Ausstellungstags. */
export function licenseStart(license: License): Date {
  return localDate(license.issuedAt);
}

/** Kalendertage bis zum Ende: 0 = heute ist der letzte Tag, 1 = morgen. */
export function licenseDaysLeft(license: License, now: Date = new Date()): number {
  const diff = Math.round((startOfDay(licenseEnd(license)) - startOfDay(now)) / DAY_MS);
  return diff > 0 ? diff : 0;
}

export function isExpired(license: License, now: Date = new Date()): boolean {
  return now.getTime() > licenseEnd(license).getTime();
}

/** „Testphase“ oder „Lizenz“ – so heißt die Laufzeit in allen Texten. */
export function kindLabel(license: License): string {
  return license.kind === 'test' ? 'Testphase' : 'Lizenz';
}

/**
 * Hinweistext für die letzten Tage, sonst null. Eine Testphase ist kurz, da reicht der
 * Hinweis ab 3 Tagen; ein Abo warnt wie bisher 7 Tage vorher.
 */
export function licenseWarning(license: License, now: Date = new Date()): string | null {
  if (isExpired(license, now)) return null;
  const days = licenseDaysLeft(license, now);
  if (days > (license.kind === 'test' ? 3 : 7)) return null;
  const label = kindLabel(license);
  const date = licenseEnd(license).toLocaleDateString('de-DE');
  if (days === 0) return `${label} endet heute (${date}). Danach ist die App gesperrt.`;
  if (days === 1) return `${label} endet morgen (${date}). Danach ist die App gesperrt.`;
  return `${label} endet in ${days} Tagen (${date}). Danach ist die App gesperrt.`;
}

// ---- Nutzdaten ----

export function isValidKunde(kunde: string): boolean {
  if (kunde.length === 0 || kunde.length > MAX_KUNDE_LENGTH || kunde.trim() !== kunde) return false;
  if (kunde.includes(SEPARATOR)) return false;
  for (let index = 0; index < kunde.length; index += 1) {
    const code = kunde.charCodeAt(index);
    if (code < 0x20 || code === 0x7f) return false;
  }
  return true;
}

export function encodeLicensePayload(license: License): string {
  if (!isValidKunde(license.kunde)) throw new Error(`Ungültiger Kundenname: "${license.kunde}"`);
  if (!isCalendarDate(license.endsAt)) throw new Error(`Ungültiges Enddatum: ${license.endsAt}`);
  if (!isCalendarDate(license.issuedAt)) {
    throw new Error(`Ungültiges Ausstellungsdatum: ${license.issuedAt}`);
  }
  const flags = `${license.premium ? 'P' : ''}${license.free ? 'F' : ''}${license.kind === 'test' ? 'T' : ''}`;
  return [VERSION, license.kunde, license.endsAt, license.issuedAt, flags].join(SEPARATOR);
}

export function decodeLicensePayload(payload: string): License | null {
  const parts = payload.split(SEPARATOR);
  if (parts.length !== 5 || parts[0] !== VERSION) return null;
  const [, kunde = '', endsAt = '', issuedAt = '', flags = ''] = parts;
  if (!isValidKunde(kunde)) return null;
  if (!isCalendarDate(endsAt) || !isCalendarDate(issuedAt)) return null;
  if (!/^[PFT]*$/.test(flags)) return null;
  return {
    kunde,
    endsAt,
    issuedAt,
    premium: flags.includes('P'),
    free: flags.includes('F'),
    kind: flags.includes('T') ? 'test' : 'abo',
  };
}

// ---- Code ----

/** Stellt einen Code aus – nur auf dem Rechner mit dem privaten Schlüssel. */
export function signLicense(license: License, secretKey: Uint8Array): string {
  const payload = utf8Encode(encodeLicensePayload(license));
  const signature = nacl.sign.detached(payload, secretKey);
  return `${toBase64Url(payload)}.${toBase64Url(signature)}`;
}

/**
 * Findet Codes auch mitten in einer kopierten WhatsApp-Nachricht. Jeder Code beginnt mit
 * dem base64url von „v1;“ – so endet ein davor klebendes Wort nicht im Code.
 */
const CODE_PREFIX = toBase64Url(utf8Encode(`${VERSION}${SEPARATOR}`));
const CODE_PATTERN = new RegExp(
  `${CODE_PREFIX}[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]{${SIGNATURE_CHARS}}`,
  'g',
);

/**
 * Zieht mögliche Codes aus beliebigem Text, etwa einer ganzen kopierten Nachricht. Erst wie
 * er dasteht, dann ohne Leerraum (ein Zeilenumbruch mitten im Code). Der Aufrufer prüft die
 * Kandidaten der Reihe nach; der erste gültige gewinnt.
 */
export function extractLicenseCodes(text: string): string[] {
  const candidates: string[] = [];
  for (const source of [text, text.replace(/\s+/g, '')]) {
    for (const match of source.matchAll(CODE_PATTERN)) {
      if (!candidates.includes(match[0])) candidates.push(match[0]);
    }
  }
  return candidates;
}

export function verifyLicenseCode(code: string, publicKey: Uint8Array): VerifyResult {
  const [payloadText, signatureText, ...rest] = code.trim().split('.');
  if (!payloadText || !signatureText || rest.length > 0) return { ok: false, reason: 'format' };
  const payload = fromBase64Url(payloadText);
  const signature = fromBase64Url(signatureText);
  if (!payload || !signature || signature.length !== nacl.sign.signatureLength) {
    return { ok: false, reason: 'format' };
  }
  let valid = false;
  try {
    valid = nacl.sign.detached.verify(payload, signature, publicKey);
  } catch {
    valid = false;
  }
  if (!valid) return { ok: false, reason: 'signature' };
  const text = utf8Decode(payload);
  const license = text === null ? null : decodeLicensePayload(text);
  return license ? { ok: true, license } : { ok: false, reason: 'payload' };
}
