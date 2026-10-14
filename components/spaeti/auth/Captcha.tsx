import type { CaptchaProps } from './Captcha.web';

export type { CaptchaProps } from './Captcha.web';

/**
 * Native Variante: Turnstile gibt es nur im Browser. Die App läuft als PWA; ein nativer Build
 * bräuchte hier eine WebView – solange Supabase CAPTCHA verlangt, scheitert die Anmeldung dort.
 */
export const CAPTCHA_ENABLED: boolean = false;

export function Captcha(_props: CaptchaProps) {
  return null;
}
