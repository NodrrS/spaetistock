import { useEffect, useRef } from 'react';
import { TURNSTILE_SITEKEY } from '@/lib/buildConfig';

/**
 * Cloudflare Turnstile – Schutz vor Bot-Registrierungen. Läuft meist unsichtbar; nur wenn
 * Cloudflare unsicher ist, erscheint ein Kästchen zum Antippen. Das Token geht mit der
 * Anmeldung an Supabase Auth, das es bei Cloudflare prüft (Secret liegt nur dort).
 * Ein Token gilt genau einmal: nach jedem Versuch resetKey erhöhen.
 */
type TurnstileApi = {
  render: (element: HTMLElement, options: Record<string, unknown>) => string;
  reset: (widgetId: string) => void;
  remove: (widgetId: string) => void;
};

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

const SCRIPT_URL = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

export const CAPTCHA_ENABLED = TURNSTILE_SITEKEY.length > 0;

let loading: Promise<TurnstileApi> | null = null;

function loadTurnstile(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  loading ??= new Promise<TurnstileApi>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = SCRIPT_URL;
    script.async = true;
    script.addEventListener('load', () => {
      if (window.turnstile) resolve(window.turnstile);
      else reject(new Error('turnstile_missing'));
    });
    script.addEventListener('error', () => {
      loading = null;
      reject(new Error('turnstile_load_failed'));
    });
    document.head.appendChild(script);
  });
  return loading;
}

export type CaptchaProps = {
  /** Wofür das Token gilt (signup, login, recover, join) – steht in Cloudflares Statistik. */
  action: string;
  onToken: (token: string | null) => void;
  /** Erhöhen, um nach einem Versuch ein neues Token zu holen. */
  resetKey: number;
};

export function Captcha({ action, onToken, resetKey }: CaptchaProps) {
  const container = useRef<HTMLDivElement | null>(null);
  const widgetId = useRef<string | null>(null);
  const callback = useRef(onToken);

  useEffect(() => {
    callback.current = onToken;
  }, [onToken]);

  useEffect(() => {
    let cancelled = false;
    void loadTurnstile()
      .then((turnstile) => {
        if (cancelled || !container.current) return;
        widgetId.current = turnstile.render(container.current, {
          sitekey: TURNSTILE_SITEKEY,
          action,
          appearance: 'interaction-only',
          size: 'flexible',
          theme: 'auto',
          language: 'de',
          callback: (token: string) => callback.current(token),
          'expired-callback': () => callback.current(null),
          'error-callback': () => callback.current(null),
        });
      })
      .catch(() => callback.current(null));
    return () => {
      cancelled = true;
      if (widgetId.current) window.turnstile?.remove(widgetId.current);
      widgetId.current = null;
    };
  }, [action]);

  useEffect(() => {
    if (resetKey === 0 || !widgetId.current) return;
    callback.current(null);
    window.turnstile?.reset(widgetId.current);
  }, [resetKey]);

  return <div ref={container} style={{ width: '100%' }} />;
}
