/**
 * Einladungscodes: 8 Zeichen Crockford-Base32 (0–9, A–Z ohne I, L, O, U), angezeigt als
 * K7QX-M2PD. Beim Eintippen verzeiht die App Tippfehler, die Crockford dafür vorsieht:
 * O → 0, I/L → 1, Kleinbuchstaben, Leer- und Bindestriche. Im QR-Code steckt ein Link
 * (…/beitreten?code=K7QXM2PD), damit auch die normale Handykamera etwas Sinnvolles öffnet.
 */
const VALID = /^[0-9A-HJKMNP-TV-Z]{8}$/;

function normalize(raw: string): string {
  return raw
    .toUpperCase()
    .replace(/[\s-]/g, '')
    .replace(/O/g, '0')
    .replace(/[IL]/g, '1');
}

/** Code aus einer Eingabe oder einem gescannten Link; null, wenn es keiner ist. */
export function parseInviteCode(text: string): string | null {
  const trimmed = text.trim();
  if (trimmed.length === 0) return null;
  let candidate = trimmed;
  const match = /[?&]code=([^&#\s]+)/i.exec(trimmed);
  if (match?.[1]) {
    candidate = decodeURIComponent(match[1]);
  } else if (/^https?:\/\//i.test(trimmed)) {
    return null;
  }
  const code = normalize(candidate);
  return VALID.test(code) ? code : null;
}

/** K7QXM2PD → K7QX-M2PD */
export function formatInviteCode(code: string): string {
  return code.length === 8 ? `${code.slice(0, 4)}-${code.slice(4)}` : code;
}

export function inviteUrl(origin: string, code: string): string {
  return `${origin.replace(/\/$/, '')}/beitreten?code=${code}`;
}
