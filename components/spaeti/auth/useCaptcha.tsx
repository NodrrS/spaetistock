import { type ReactNode, useState } from 'react';
import { Captcha, CAPTCHA_ENABLED } from './Captcha';

export type CaptchaState = {
  /** Das Widget – meist unsichtbar, ins Formular setzen. */
  node: ReactNode;
  /** Token für Supabase (captchaToken); undefined, wenn kein CAPTCHA eingerichtet ist. */
  token: string | undefined;
  /** Darf abgeschickt werden? */
  ready: boolean;
  /** Nach jedem Versuch aufrufen – ein Token gilt nur einmal. */
  reset: () => void;
};

export function useCaptcha(action: string): CaptchaState {
  const [token, setToken] = useState<string | null>(null);
  const [resetKey, setResetKey] = useState(0);

  return {
    node: CAPTCHA_ENABLED ? (
      <Captcha action={action} onToken={setToken} resetKey={resetKey} />
    ) : null,
    token: token ?? undefined,
    ready: !CAPTCHA_ENABLED || token !== null,
    reset: () => {
      setToken(null);
      setResetKey((key) => key + 1);
    },
  };
}
