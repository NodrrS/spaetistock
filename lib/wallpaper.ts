import * as DocumentPicker from 'expo-document-picker';

/**
 * Nativ: Bild-URI direkt übernehmen. Die Kunden-App läuft als PWA
 * (siehe wallpaper.web.ts) – dieser Weg ist nur für Entwicklungs-Builds.
 */
export async function pickWallpaper(): Promise<string | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: 'image/*',
    copyToCacheDirectory: true,
  });
  if (result.canceled) return null;
  return result.assets[0]?.uri ?? null;
}
