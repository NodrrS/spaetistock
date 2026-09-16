import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';

/** Öffnet den System-Druckdialog (dort gibt es auch „Als PDF speichern“). */
export async function printHtml(html: string): Promise<void> {
  await Print.printAsync({ html });
}

/** Erzeugt ein PDF und öffnet das Teilen-Menü. */
export async function sharePdf(html: string, fileName: string): Promise<void> {
  const { uri } = await Print.printToFileAsync({ html });
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(uri, {
      mimeType: 'application/pdf',
      UTI: 'com.adobe.pdf',
      dialogTitle: fileName,
    });
  }
}
