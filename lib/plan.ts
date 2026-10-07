import { useLicenseStore } from './license';

/**
 * Pakete. Die Preise stehen nur hier, damit eine Preisänderung eine Zeile ist.
 *
 * Welches Paket ein Kunde hat, steht in seinem Lizenzcode (scripts/lizenz.ts). Die
 * Tagessummen für die Auswertung sammelt die App immer, auch bei Basis: Wer später auf
 * Premium wechselt, sieht sofort die zurückliegenden Wochen.
 */
export const BASIC_PRICE = '15 €';
export const PREMIUM_PRICE = '20 €';

export type Plan = {
  premium: boolean;
  /** Kostenlos: die App zeigt keine Preise, in den Einstellungen steht „kostenlos“. */
  free: boolean;
  label: string;
  /** Was in den Einstellungen hinter dem Paket steht. */
  priceLabel: string;
};

export function usePlan(): Plan {
  const license = useLicenseStore((state) => state.license);
  const premium = license?.premium ?? false;
  const free = license?.free ?? false;
  return {
    premium,
    free,
    label: premium ? 'Premium' : 'Basis',
    priceLabel: free ? 'kostenlos' : `${premium ? PREMIUM_PRICE : BASIC_PRICE} im Monat`,
  };
}
