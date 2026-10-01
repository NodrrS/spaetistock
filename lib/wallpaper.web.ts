/**
 * Hintergrundbild im Browser wählen. Fotos vom Handy sind schnell mehrere MB groß;
 * der Browserspeicher teilt sich ~5 MB mit dem ganzen Inventar. Deshalb wird das
 * Bild auf Bildschirmgröße verkleinert und als JPEG (~150–300 KB) gespeichert.
 */
const MAX_SIDE = 1280;
const QUALITY = 0.72;

function chooseFile(): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.style.display = 'none';

    const finish = (file: File | null) => {
      input.remove();
      resolve(file);
    };

    input.addEventListener('change', () => finish(input.files?.[0] ?? null));
    input.addEventListener('cancel', () => finish(null));

    document.body.appendChild(input);
    input.click();
  });
}

async function shrink(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Bild konnte nicht verarbeitet werden.');
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL('image/jpeg', QUALITY);
}

/** Öffnet die Fotoauswahl; liefert eine verkleinerte data:-URL oder null bei Abbruch. */
export async function pickWallpaper(): Promise<string | null> {
  const file = await chooseFile();
  return file ? shrink(file) : null;
}
