import { type ReactNode, useEffect, useState } from 'react';
import { Clock, KeyRound, Lock } from 'lucide-react-native';
import { Button, Typography, useThemeColor } from 'heroui-native';
import { AppState, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { InfoBanner } from '@/components/spaeti/ConfirmDialog';
import { LicenseEntry } from '@/components/spaeti/LicenseEntry';
import { buildBackupJson, exportFileName } from '@/lib/dataExchange';
import { saveTextFile } from '@/lib/fileTransfer';
import { hapticSuccess, hapticWarning } from '@/lib/haptics';
import { CONTACT, useLicenseStore } from '@/lib/license';
import { kindLabel, licenseEnd } from '@/lib/licenseKey';
import { useInventoryStore } from '@/lib/store';

const RECHECK_MS = 60 * 60 * 1000;

type Note = { text: string; tone: 'success' | 'warning' };

function LockScreen({
  icon,
  title,
  description,
  entry,
}: {
  icon: ReactNode;
  title: string;
  description: string;
  /** Eingabefeld für einen (neuen) Code zeigen. */
  entry: boolean;
}) {
  const insets = useSafeAreaInsets();
  const hydrated = useInventoryStore((state) => state.hydrated);
  const hasData = useInventoryStore((state) => state.products.length > 0);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note | null>(null);

  const exportBackup = async () => {
    setBusy(true);
    setNote(null);
    try {
      const state = useInventoryStore.getState();
      const fileName = exportFileName(state.settings.storeName, 'sicherung');
      await saveTextFile(
        fileName,
        buildBackupJson({
          exportedAt: new Date().toISOString(),
          storeName: state.settings.storeName,
          settings: state.settings,
          products: state.products,
          movements: state.movements,
          orders: state.orders,
          supplierPrices: state.supplierPrices,
          suppliers: state.suppliers,
          notes: state.notes,
          daily: state.daily,
          count: state.count,
        }),
        'application/json',
      );
      hapticSuccess();
      setNote({
        text: `${fileName} wurde erstellt. Falls nichts ankommt, prüfe die Downloads bzw. erlaube den Download für diese Seite.`,
        tone: 'success',
      });
    } catch {
      hapticWarning();
      setNote({
        text: 'Die Sicherung konnte nicht erstellt werden. Bitte nochmal versuchen.',
        tone: 'warning',
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView
      className="bg-background flex-1"
      contentContainerClassName="flex-grow justify-center gap-6 px-6 py-8"
      contentContainerStyle={{ paddingTop: insets.top + 32, paddingBottom: insets.bottom + 32 }}
      keyboardShouldPersistTaps="handled"
    >
      <View className="items-center gap-3">
        <View className="bg-accent-soft size-16 items-center justify-center rounded-full">
          {icon}
        </View>
        <Typography type="h4" className="text-center">
          {title}
        </Typography>
        <Typography type="body" className="text-muted text-center">
          {description}
        </Typography>
      </View>

      {entry ? (
        <View className="bg-surface border-border gap-3 rounded-2xl border p-4">
          <LicenseEntry />
        </View>
      ) : null}

      {hasData || !hydrated ? (
        <View className="bg-surface border-border gap-3 rounded-2xl border p-4">
          <Typography type="body-sm" className="font-semibold">
            Deine Daten gehören dir
          </Typography>
          <Typography type="body-xs" className="text-muted">
            Bestand, Verlauf, Bestellungen und Lieferantenpreise bleiben auf diesem Gerät
            gespeichert. Du kannst jederzeit eine komplette Sicherung als Datei mitnehmen.
          </Typography>
          <Button variant="secondary" isDisabled={busy} onPress={() => void exportBackup()}>
            <Button.Label>
              {hydrated ? 'Komplette Sicherung exportieren (JSON)' : 'Daten werden geladen …'}
            </Button.Label>
          </Button>
          {note ? <InfoBanner message={note.text} tone={note.tone} /> : null}
        </View>
      ) : null}
    </ScrollView>
  );
}

/** Zeigt die App nur mit gültiger Lizenz; sonst den passenden Sperrbildschirm. */
export function LicenseGate({ children }: { children: ReactNode }) {
  const status = useLicenseStore((state) => state.status);
  const license = useLicenseStore((state) => state.license);
  const refresh = useLicenseStore((state) => state.refresh);
  const [muted] = useThemeColor(['muted']);

  useEffect(() => {
    void refresh();
    // Die App bleibt im Laden oft tagelang offen: beim Zurückkehren und stündlich neu prüfen.
    const interval = setInterval(() => void refresh(), RECHECK_MS);
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refresh();
    });
    return () => {
      clearInterval(interval);
      subscription.remove();
    };
  }, [refresh]);

  if (status === 'checking') return null;

  if (status === 'clock') {
    return (
      <LockScreen
        icon={<Clock color={muted} size={28} />}
        title="Datum prüfen"
        description={`Die Uhr dieses Geräts steht auf dem ${new Date().toLocaleDateString(
          'de-DE',
        )} und kann nicht stimmen. Bitte stelle Datum und Uhrzeit richtig ein, dann startet die App wieder.`}
        entry={false}
      />
    );
  }

  if (status === 'none') {
    return (
      <LockScreen
        icon={<KeyRound color={muted} size={28} />}
        title="Lizenzcode eingeben"
        description={`SpätiStock braucht einmalig einen Lizenzcode. Den bekommst du von ${CONTACT} per WhatsApp – Code kopieren, hier einfügen, fertig.`}
        entry
      />
    );
  }

  if (status === 'expired' && license) {
    const date = licenseEnd(license).toLocaleDateString('de-DE');
    return (
      <LockScreen
        icon={<Lock color={muted} size={28} />}
        title={license.kind === 'test' ? 'Testphase beendet' : 'Lizenz abgelaufen'}
        description={`Die ${kindLabel(license)} von SpätiStock ist am ${date} abgelaufen. Deine Daten sind noch da. Für die weitere Nutzung bekommst du von ${CONTACT} einen neuen Code.`}
        entry
      />
    );
  }

  return children;
}
