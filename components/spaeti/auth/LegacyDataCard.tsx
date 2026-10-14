import { useEffect, useState } from 'react';
import { Button, Typography } from 'heroui-native';
import { InfoBanner } from '@/components/spaeti/ConfirmDialog';
import { APP_NAME } from '@/lib/brand';
import { type LegacyData, readLegacyData } from '@/lib/cloud/legacy';
import { exportFileName } from '@/lib/dataExchange';
import { saveTextFile } from '@/lib/fileTransfer';
import { hapticSuccess, hapticWarning } from '@/lib/haptics';
import { AuthCard } from './AuthShell';

/** Liest die alten Daten dieses Geräts einmal (null = keine vorhanden). */
export function useLegacyData(): { loading: boolean; legacy: LegacyData | null } {
  const [state, setState] = useState<{ loading: boolean; legacy: LegacyData | null }>({
    loading: true,
    legacy: null,
  });
  useEffect(() => {
    let active = true;
    void readLegacyData().then((legacy) => {
      if (active) setState({ loading: false, legacy });
    });
    return () => {
      active = false;
    };
  }, []);
  return state;
}

export function legacySummary(legacy: LegacyData): string {
  const name = legacy.storeName ? `${legacy.storeName}: ` : '';
  return `${name}${legacy.products} Produkte, ${legacy.movements} Buchungen`;
}

/**
 * Hinweis auf Daten aus der Zeit vor den Konten, mit Knopf zum Sichern als Datei.
 * 'member': Die Daten kommen NICHT in den Laden, bleiben aber auf dem Gerät.
 */
export function LegacyDataCard({
  legacy,
  variant,
}: {
  legacy: LegacyData;
  variant: 'welcome' | 'member';
}) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; tone: 'success' | 'warning' } | null>(null);

  const exportFile = async () => {
    setBusy(true);
    setNote(null);
    try {
      const fileName = exportFileName(legacy.storeName || APP_NAME, 'sicherung');
      await saveTextFile(fileName, legacy.json, 'application/json');
      hapticSuccess();
      setNote({ text: `${fileName} wurde erstellt.`, tone: 'success' });
    } catch {
      hapticWarning();
      setNote({ text: 'Die Sicherung konnte nicht erstellt werden.', tone: 'warning' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthCard>
      <Typography type="body-sm" className="font-semibold">
        Auf diesem Gerät gespeichert
      </Typography>
      <Typography type="body-sm">{legacySummary(legacy)}</Typography>
      <Typography type="body-xs" className="text-muted">
        {variant === 'member'
          ? 'Diese Daten kommen nicht in den Laden, sie bleiben aber auf dem Gerät. Wenn es die richtigen Daten des Ladens sind: als Datei sichern und dem Inhaber schicken – er kann sie einspielen.'
          : 'Als Inhaber übernimmst du sie beim Anlegen deines Ladens mit einem Tipp. Sie bleiben zusätzlich auf dem Gerät liegen.'}
      </Typography>
      <Button variant="secondary" isDisabled={busy} onPress={() => void exportFile()}>
        <Button.Label>Als Datei sichern (JSON)</Button.Label>
      </Button>
      {note ? <InfoBanner message={note.text} tone={note.tone} /> : null}
    </AuthCard>
  );
}
