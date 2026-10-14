import { useCallback, useEffect, useRef, useState } from 'react';
import { Button, Typography } from 'heroui-native';
import { View } from 'react-native';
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

/** Normal kommt das Token nach 1–3 Sekunden; danach ein Hinweis statt eines stumm grauen Knopfs. */
const SLOW_AFTER_MS = 12_000;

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
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [problem, setProblem] = useState<'slow' | 'failed' | null>(null);
  // Erhöhen lädt das Widget neu, wenn schon das Skript nicht kam.
  const [generation, setGeneration] = useState(0);

  useEffect(() => {
    callback.current = onToken;
  }, [onToken]);

  const settle = useCallback((next: 'failed' | null) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    setProblem(next);
  }, []);

  const waitForToken = useCallback(() => {
    settle(null);
    timer.current = setTimeout(() => setProblem('slow'), SLOW_AFTER_MS);
  }, [settle]);

  useEffect(() => {
    let cancelled = false;
    waitForToken();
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
          callback: (token: string) => {
            settle(null);
            callback.current(token);
          },
          'expired-callback': () => {
            waitForToken();
            callback.current(null);
          },
          'error-callback': () => {
            settle('failed');
            callback.current(null);
          },
        });
      })
      .catch(() => {
        if (!cancelled) settle('failed');
        callback.current(null);
      });
    return () => {
      cancelled = true;
      settle(null);
      if (widgetId.current) window.turnstile?.remove(widgetId.current);
      widgetId.current = null;
    };
  }, [action, generation, settle, waitForToken]);

  useEffect(() => {
    if (resetKey === 0 || !widgetId.current) return;
    callback.current(null);
    waitForToken();
    window.turnstile?.reset(widgetId.current);
  }, [resetKey, waitForToken]);

  const retry = () => {
    callback.current(null);
    if (widgetId.current && window.turnstile) {
      waitForToken();
      window.turnstile.reset(widgetId.current);
    } else {
      setGeneration((value) => value + 1);
    }
  };

  return (
    <>
      <div ref={container} style={{ width: '100%' }} />
      {problem ? (
        <View className="items-center gap-1">
          <Typography type="body-xs" className="text-muted text-center">
            {problem === 'slow'
              ? 'Die Sicherheitsprüfung dauert ungewöhnlich lange. Ist das Internet an?'
              : 'Die Sicherheitsprüfung hat nicht geklappt. Ist das Internet an?'}
          </Typography>
          <Button variant="ghost" size="sm" onPress={retry}>
            <Button.Label>Nochmal versuchen</Button.Label>
          </Button>
        </View>
      ) : null}
    </>
  );
}
