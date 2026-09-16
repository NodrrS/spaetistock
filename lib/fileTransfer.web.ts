import { base64ToBytes } from './base64';
import type { PickedFile, SaveResult } from './fileTransfer.types';

export type { PickedFile, SaveResult } from './fileTransfer.types';

function download(blob: Blob, fileName: string): SaveResult {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.rel = 'noopener';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  return 'downloaded';
}

/** Löst im Browser einen normalen Download aus. */
export function saveTextFile(
  fileName: string,
  content: string,
  mimeType: string,
): Promise<SaveResult> {
  const blob = new Blob([content], { type: `${mimeType};charset=utf-8` });
  return Promise.resolve(download(blob, fileName));
}

/** Binärer Download (Excel) aus einem Base64-String. */
export function saveBinaryFile(
  fileName: string,
  base64: string,
  mimeType: string,
): Promise<SaveResult> {
  const bytes = base64ToBytes(base64);
  const blob = new Blob([bytes], { type: mimeType });
  return Promise.resolve(download(blob, fileName));
}

/** Öffnet den Datei-Dialog des Browsers und liest die Datei als Text. */
export function pickTextFile(): Promise<PickedFile | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.csv,.json,.txt,text/csv,application/json,text/plain';
    input.style.display = 'none';

    const cleanup = () => {
      input.remove();
    };

    input.addEventListener('change', () => {
      const file = input.files?.[0];
      if (!file) {
        cleanup();
        resolve(null);
        return;
      }
      void file
        .text()
        .then((text) => {
          cleanup();
          resolve({ name: file.name, text });
        })
        .catch(() => {
          cleanup();
          resolve(null);
        });
    });

    input.addEventListener('cancel', () => {
      cleanup();
      resolve(null);
    });

    document.body.appendChild(input);
    input.click();
  });
}
