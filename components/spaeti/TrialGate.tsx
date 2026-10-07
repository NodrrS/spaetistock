import { type ReactNode, useEffect, useState } from 'react';
import { Clock, Lock } from 'lucide-react-native';
import { Button, Typography, useThemeColor } from 'heroui-native';
import { AppState, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { InfoBanner } from '@/components/spaeti/ConfirmDialog';
import { buildBackupJson, exportFileName } from '@/lib/dataExchange';
import { saveTextFile } from '@/lib/fileTransfer';
import { hapticSuccess, hapticWarning } from '@/lib/haptics';
import { FREE } from '@/lib/plan';
import { useInventoryStore } from '@/lib/store';
import { CONTACT, evaluateTrial, trialEnd, type TrialStatus } from '@/lib/trial';

const RECHECK_MS = 60 * 60 * 1000;

function useTrialStatus(): TrialStatus | 'checking' {
  const [status, setStatus] = useState<TrialStatus | 'checking'>('checking');

  useEffect(() => {
    let active = true;
    const check = () => {
      void evaluateTrial()
        .then((result) => {
          if (active) setStatus(result);
        })
        .catch(() => {
          // Im Zweifel den Laden nicht lahmlegen.
          if (active) setStatus('active');
        });
    };

    check();
    // Die App bleibt im Laden oft tagelang offen: beim Zurückkehren und stündlich neu prüfen.
    const interval = setInterval(check, RECHECK_MS);
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') check();
    });

    return () => {
      active = false;
      clearInterval(interval);
      subscription.remove();
    };
  }, []);

  return status;
}

type Note = { text: string; tone: 'success' | 'warning' };

function LockScreen({
  icon,
  title,
  description,
}: {
  icon: ReactNode;
  title: string;
  description: string;
}) {
  const insets = useSafeAreaInsets();
  const hydrated = useInventoryStore((state) => state.hydrated);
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
    <View
      className="bg-background flex-1 justify-center gap-6 px-6"
      style={{ paddingTop: insets.top, paddingBottom: insets.bottom }}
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

      <View className="bg-surface border-border gap-3 rounded-2xl border p-4">
        <Typography type="body-sm" className="font-semibold">
          Deine Daten gehören dir
        </Typography>
        <Typography type="body-xs" className="text-muted">
          Bestand, Verlauf, Bestellungen und Lieferantenpreise bleiben auf diesem Gerät gespeichert.
          Du kannst jederzeit eine komplette Sicherung als Datei mitnehmen.
        </Typography>
        <Button variant="secondary" isDisabled={busy} onPress={() => void exportBackup()}>
          <Button.Label>
            {hydrated ? 'Komplette Sicherung exportieren (JSON)' : 'Daten werden geladen …'}
          </Button.Label>
        </Button>
        {note ? <InfoBanner message={note.text} tone={note.tone} /> : null}
      </View>
    </View>
  );
}

/** Kostenlose Kunden haben keine Testphase: nie sperren, auch nicht bei falscher Geräteuhr. */
export function TrialGate({ children }: { children: ReactNode }) {
  if (FREE) return children;
  return <TrialCheck>{children}</TrialCheck>;
}

/** Zeigt die App nur während der Testphase; danach den passenden Sperrbildschirm. */
function TrialCheck({ children }: { children: ReactNode }) {
  const status = useTrialStatus();
  const [muted] = useThemeColor(['muted']);

  if (status === 'checking') return null;

  if (status === 'clock') {
    return (
      <LockScreen
        icon={<Clock color={muted} size={28} />}
        title="Datum prüfen"
        description={`Die Uhr dieses Geräts steht auf dem ${new Date().toLocaleDateString(
          'de-DE',
        )} und kann nicht stimmen. Bitte stelle Datum und Uhrzeit richtig ein, dann startet die App wieder.`}
      />
    );
  }

  if (status === 'expired') {
    return (
      <LockScreen
        icon={<Lock color={muted} size={28} />}
        title="Testphase beendet"
        description={`Die Testphase von SpätiStock ist am ${trialEnd().toLocaleDateString(
          'de-DE',
        )} abgelaufen. Für die weitere Nutzung melde dich bei ${CONTACT}.`}
      />
    );
  }

  return children;
}
