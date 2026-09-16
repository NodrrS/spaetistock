import type { ShareResult } from './shareText.types';

export type { ShareResult } from './shareText.types';

/**
 * Im Browser übernimmt die Web Share API das Teilen – auf dem Handy ist das
 * dieselbe Auswahl wie in einer nativen App (WhatsApp, Telegram …). Am Desktop
 * und ohne https gibt es sie nicht; dann meldet die Funktion 'unavailable',
 * damit der Aufrufer auf die Zwischenablage ausweichen kann.
 */
export async function shareText(text: string, title: string): Promise<ShareResult> {
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') {
    return 'unavailable';
  }

  try {
    await navigator.share({ title, text });
    return 'shared';
  } catch (error) {
    // Bricht der Nutzer das Menü ab, wirft der Browser einen AbortError.
    const name = error instanceof Error ? error.name : '';
    return name === 'AbortError' ? 'dismissed' : 'unavailable';
  }
}
