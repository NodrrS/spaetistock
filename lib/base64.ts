const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

const LOOKUP = new Uint8Array(256);
for (let index = 0; index < ALPHABET.length; index += 1) {
  LOOKUP[ALPHABET.charCodeAt(index)] = index;
}

/**
 * Base64 -> Bytes, ohne Abhängigkeit von atob/Buffer.
 * Wird gebraucht, weil Excel-Dateien binär geschrieben werden.
 */
export function base64ToBytes(base64: string): Uint8Array<ArrayBuffer> {
  const clean = base64.replace(/[^A-Za-z0-9+/]/g, '');
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
  const length = Math.floor((clean.length * 3) / 4) - padding;
  const bytes = new Uint8Array(Math.max(length, 0));

  let byteIndex = 0;
  for (let index = 0; index < clean.length; index += 4) {
    const a = LOOKUP[clean.charCodeAt(index)] ?? 0;
    const b = LOOKUP[clean.charCodeAt(index + 1)] ?? 0;
    const c = LOOKUP[clean.charCodeAt(index + 2)] ?? 0;
    const d = LOOKUP[clean.charCodeAt(index + 3)] ?? 0;

    const chunk = (a << 18) | (b << 12) | (c << 6) | d;

    if (byteIndex < bytes.length) bytes[byteIndex++] = (chunk >> 16) & 0xff;
    if (byteIndex < bytes.length) bytes[byteIndex++] = (chunk >> 8) & 0xff;
    if (byteIndex < bytes.length) bytes[byteIndex++] = chunk & 0xff;
  }

  return bytes;
}
