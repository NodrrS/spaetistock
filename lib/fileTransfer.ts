import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { base64ToBytes } from './base64';
import type { PickedFile, SaveResult } from './fileTransfer.types';

export type { PickedFile, SaveResult } from './fileTransfer.types';

const UTI_BY_MIME: Record<string, string> = {
  'application/json': 'public.json',
  'text/csv': 'public.comma-separated-values-text',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':
    'org.openxmlformats.spreadsheetml.sheet',
};

async function share(file: File, fileName: string, mimeType: string): Promise<SaveResult> {
  const canShare = await Sharing.isAvailableAsync();
  if (!canShare) return 'saved';

  await Sharing.shareAsync(file.uri, {
    mimeType,
    dialogTitle: fileName,
    UTI: UTI_BY_MIME[mimeType] ?? 'public.data',
  });
  return 'shared';
}

function freshFile(fileName: string): File {
  const file = new File(Paths.cache, fileName);
  if (file.exists) file.delete();
  file.create();
  return file;
}

/** Schreibt die Datei in den Cache und öffnet das Teilen-Menü (Mail, Files, Drive …). */
export async function saveTextFile(
  fileName: string,
  content: string,
  mimeType: string,
): Promise<SaveResult> {
  const file = freshFile(fileName);
  file.write(content);
  return share(file, fileName, mimeType);
}

/** Wie saveTextFile, nur für binäre Dateien (Excel) aus einem Base64-String. */
export async function saveBinaryFile(
  fileName: string,
  base64: string,
  mimeType: string,
): Promise<SaveResult> {
  const file = freshFile(fileName);
  file.write(base64ToBytes(base64));
  return share(file, fileName, mimeType);
}

/** Öffnet die Dateiauswahl und liest die Datei als Text. */
export async function pickTextFile(): Promise<PickedFile | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: ['text/csv', 'text/comma-separated-values', 'text/plain', 'application/json', '*/*'],
    copyToCacheDirectory: true,
    multiple: false,
  });

  if (result.canceled) return null;
  const asset = result.assets[0];
  if (!asset) return null;

  const text = await new File(asset.uri).text();
  return { name: asset.name, text };
}
