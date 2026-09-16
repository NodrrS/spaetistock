/** Ergebnis des System-Teilen-Menüs. */
export type ShareResult = 'shared' | 'dismissed' | 'unavailable';

export type TextShare = {
  shareText: (text: string, title: string) => Promise<ShareResult>;
};
