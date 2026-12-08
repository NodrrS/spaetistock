import { PLAYGROUND } from './buildConfig';
import type { MemberInfo, ShopInfo } from './cloud/protocol';

/**
 * Pakete. Die Preise und Grenzen stehen nur hier, damit eine Änderung eine Zeile ist – und
 * müssen zu private.member_limit() in der Datenbank passen, die das Limit durchsetzt.
 *
 *   Testversion  7 Tage ab Anlage des Ladens, alles wie Premium
 *   Free         kostenlos, nur der Inhaber
 *   Premium      20 € im Monat, Inhaber + 3 Subkonten + Auswertung
 *
 * Welches Paket ein Laden hat, steht in Supabase: shops.trial_until setzt create_shop,
 * shops.premium_until setzt der Betreiber. Die Tagessummen für die Auswertung sammelt die App
 * immer: Wer später auf Premium wechselt, sieht sofort die zurückliegenden Wochen.
 */
export const PREMIUM_PRICE = '20 €';
export const FREE_MEMBER_LIMIT = 0;
export const PREMIUM_MEMBER_LIMIT = 3;

export type Plan = {
  /** Premium-Rechte: bezahlt, Testversion oder Playground. */
  premium: boolean;
  /** Testversion läuft (und kein bezahltes Premium). */
  trial: boolean;
  /** „Premium (kostenlos)“ – die App zeigt dann keinen Preis. */
  complimentary: boolean;
  label: string;
  /** Was in den Einstellungen hinter dem Paket steht. */
  priceLabel: string;
  /** Subkonten (ohne Inhaber), die schreiben dürfen. */
  memberLimit: number;
  /** YYYY-MM-DD, einschließlich – nur bei bezahltem Premium. */
  premiumUntil?: string;
  /** YYYY-MM-DD, einschließlich – nur während der Testversion. */
  trialUntil?: string;
};

/** Heutiges Datum (YYYY-MM-DD) in der Zeitzone des Ladens – wie der Server rechnet. */
export function todayIn(timezone = 'Europe/Berlin', now = new Date()): string {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: timezone }).format(now);
  } catch {
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    return `${now.getFullYear()}-${month}-${day}`;
  }
}

export function planOf(shop: ShopInfo | null, today = todayIn(shop?.timezone)): Plan {
  const paid = Boolean(shop?.premiumUntil && shop.premiumUntil >= today);
  const trial = !paid && Boolean(shop?.trialUntil && shop.trialUntil >= today);
  // Im Playground ist die Auswertung immer offen; das Team-Limit setzt trotzdem der Server.
  const premium = PLAYGROUND || paid || trial;
  const complimentary = paid && Boolean(shop?.complimentary);
  return {
    premium,
    trial,
    complimentary,
    label: trial
      ? 'Testversion'
      : premium
        ? complimentary
          ? 'Premium (kostenlos)'
          : 'Premium'
        : 'Free',
    priceLabel: paid && !complimentary ? `${PREMIUM_PRICE} im Monat` : 'kostenlos',
    memberLimit:
      shop?.memberLimitOverride ?? (paid || trial ? PREMIUM_MEMBER_LIMIT : FREE_MEMBER_LIMIT),
    premiumUntil: paid ? shop?.premiumUntil : undefined,
    trialUntil: trial ? shop?.trialUntil : undefined,
  };
}

/**
 * Wer schreiben darf: der Inhaber immer, Subkonten in Beitrittsreihenfolge bis zum Limit.
 * Spiegel von private.writer() – läuft Premium aus, werden die zuletzt Beigetretenen
 * schreibgeschützt.
 */
export function writerIds(members: MemberInfo[], limit: number): Set<string> {
  const ids = new Set<string>();
  const staff = members
    .filter((member) => !member.removedAt)
    .sort((a, b) =>
      a.joinedAt === b.joinedAt ? a.slot - b.slot : a.joinedAt < b.joinedAt ? -1 : 1,
    );
  let seats = limit;
  for (const member of staff) {
    if (member.role === 'owner') {
      ids.add(member.id);
    } else if (seats > 0) {
      ids.add(member.id);
      seats -= 1;
    }
  }
  return ids;
}
