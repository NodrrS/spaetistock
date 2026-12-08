/**
 * Fehlercodes des Servers (raise exception '…' in supabase/migrations) und von Supabase Auth
 * als deutsche Sätze für Hinweise und Formulare.
 */
import { PREMIUM_MEMBER_LIMIT } from '../planRules';

const MESSAGES: Record<string, string> = {
  // Team und Einladung
  invite_invalid: 'Diesen Code gibt es nicht (mehr). Bitte einen neuen Code beim Inhaber holen.',
  invite_expired: 'Der Code ist abgelaufen. Bitte einen neuen Code beim Inhaber holen.',
  invite_used: 'Der Code wurde schon benutzt. Bitte einen neuen Code beim Inhaber holen.',
  team_full: `Kein Mitarbeiter-Platz frei. Free ist nur für den Inhaber, mit Premium sind bis zu ${PREMIUM_MEMBER_LIMIT} Mitarbeiter möglich.`,
  already_member: 'Dieses Gerät gehört schon zu einem Laden.',
  name_required: 'Bitte einen Namen eingeben.',
  owner_only: 'Das darf nur der Inhaber.',
  owner_account_required: 'Einen Laden kann nur ein Inhaber-Konto mit E-Mail anlegen.',
  member_gone: 'Dieses Mitglied ist nicht mehr im Team.',
  not_member: 'Dieses Gerät gehört nicht (mehr) zum Laden.',
  not_signed_in: 'Bitte zuerst anmelden.',
  over_limit:
    'Das Paket des Ladens lässt dieses Konto gerade nicht buchen – es kann nur noch lesen. Bitte den Inhaber fragen.',
  confirm_name_mismatch: 'Der Name stimmt nicht mit dem Laden überein.',
  confirmation_required:
    'Bitte zuerst die E-Mail bestätigen. (Sollte nicht vorkommen – bitte beim Betreiber melden.)',
  // Operationen
  product_gone: 'Das Produkt wurde inzwischen gelöscht.',
  note_gone: 'Die Notiz wurde inzwischen gelöscht.',
  price_gone: 'Das Angebot wurde inzwischen gelöscht.',
  order_gone: 'Die Bestellung wurde inzwischen gelöscht.',
  already_received: 'Die Lieferung wurde schon gebucht.',
  duplicate_product: 'Das Produkt gibt es schon.',
  update_required: 'Bitte die App einmal schließen und neu öffnen, um sie zu aktualisieren.',
  // Supabase Auth
  'Invalid login credentials': 'E-Mail oder Passwort stimmt nicht.',
  'User already registered': 'Für diese E-Mail gibt es schon ein Konto – bitte anmelden.',
  'Anonymous sign-ins are disabled':
    'Beitreten ist gerade nicht möglich. Bitte beim Betreiber melden.',
  'Email not confirmed': 'Bitte zuerst die E-Mail mit dem Code bestätigen.',
  'Token has expired or is invalid':
    'Der Code stimmt nicht oder ist abgelaufen. Bitte neu anfordern.',
};

export function messageFor(code: string): string {
  if (MESSAGES[code]) return MESSAGES[code];
  if (/password should be at least/i.test(code)) {
    return 'Das Passwort ist zu kurz – mindestens 8 Zeichen.';
  }
  if (/unable to validate email|invalid format|email address .* is invalid/i.test(code)) {
    return 'Die E-Mail-Adresse sieht nicht richtig aus.';
  }
  if (/captcha/i.test(code)) {
    return 'Die Sicherheitsprüfung hat nicht geklappt. Bitte kurz warten und noch einmal tippen.';
  }
  if (/email address not authorized|error sending/i.test(code)) {
    return 'Die E-Mail konnte nicht verschickt werden. Bitte beim Betreiber melden – er hilft beim Zurücksetzen.';
  }
  if (/only request this after|security purposes/i.test(code)) {
    return 'Bitte eine Minute warten, dann kann ein neuer Code geschickt werden.';
  }
  if (/rate limit|too many/i.test(code)) {
    return 'Zu viele Versuche. Bitte kurz warten und dann noch einmal.';
  }
  if (/failed to fetch|network|load failed/i.test(code)) {
    return 'Keine Verbindung zum Server. Bitte Internet prüfen.';
  }
  return 'Das hat nicht geklappt. Bitte noch einmal versuchen.';
}

/** Ablehnungen, die nichts kaputtmachen und keinen Hinweis brauchen. */
export function isQuietRejection(code: string, kind: string): boolean {
  if (code === 'product_gone' && kind === 'product.delete') return true;
  if (code === 'note_gone' && (kind === 'note.delete' || kind === 'note.update')) return true;
  if (code === 'price_gone' && kind === 'price.delete') return true;
  if (code === 'order_gone' && kind === 'order.delete') return true;
  return false;
}
