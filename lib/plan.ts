import { FREE, PREMIUM } from './trialConfig';

/**
 * Pakete. Die Preise stehen nur hier, damit eine Preisänderung eine Zeile ist.
 *
 * Welches Paket ein Kunde hat, steht in seinem Build (lib/trialConfig.ts, PREMIUM) und
 * wird mit `EXPO_PUBLIC_PREMIUM=1 npm run renew` umgestellt – es bleibt danach so.
 * Die Tagessummen für die Auswertung sammelt jeder Build, auch Basis: Wer später auf
 * Premium wechselt, sieht sofort die zurückliegenden Wochen.
 */
export { FREE, PREMIUM };

export const PLAN_LABEL = PREMIUM ? 'Premium' : 'Basis';
export const BASIC_PRICE = '15 €';
export const PREMIUM_PRICE = '20 €';

/** Was in den Einstellungen hinter dem Paket steht – bei kostenlosen Kunden kein Preis. */
export const PLAN_PRICE_LABEL = FREE
  ? 'kostenlos'
  : `${PREMIUM ? PREMIUM_PRICE : BASIC_PRICE} im Monat`;
