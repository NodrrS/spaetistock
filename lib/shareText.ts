import { Share } from 'react-native';
import type { ShareResult } from './shareText.types';

export type { ShareResult } from './shareText.types';

/** Öffnet das Teilen-Menü des Systems (WhatsApp, Telegram, Mail …) mit dem Text. */
export async function shareText(text: string, title: string): Promise<ShareResult> {
  const result = await Share.share({ message: text, title }, { dialogTitle: title });
  return result.action === Share.sharedAction ? 'shared' : 'dismissed';
}
