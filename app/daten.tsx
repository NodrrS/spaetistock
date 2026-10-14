import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Download,
  FileJson,
  FileSpreadsheet,
  FileText,
  History,
  Table,
  Upload,
} from 'lucide-react-native';
import { Button, Chip, Separator, Switch, Typography, useThemeColor } from 'heroui-native';
import { Platform, ScrollView, View } from 'react-native';
import { ConfirmDialog, InfoBanner } from '@/components/spaeti/ConfirmDialog';
import {
  buildBackupJson,
  buildMovementsCsv,
  buildProductsCsv,
  buildTemplateCsv,
  detectImportKind,
  exportFileName,
  type ImportIssue,
  type ImportRow,
  type ParsedBackup,
  parseBackupJson,
  parseProductsCsv,
  previewImport,
} from '@/lib/dataExchange';
import { buildReportXlsxBase64, XLSX_MIME } from '@/lib/excel';
import { pickTextFile, saveBinaryFile, saveTextFile } from '@/lib/fileTransfer';
import { formatDate } from '@/lib/format';
import { hapticSuccess, hapticWarning } from '@/lib/haptics';
import { messageFor } from '@/lib/cloud/errors';
import { useSession } from '@/lib/cloud/session';
import { type ImportMode, useInventoryStore } from '@/lib/store';

type Pending =
  | { kind: 'csv'; fileName: string; rows: ImportRow[]; issues: ImportIssue[] }
  | { kind: 'backup'; fileName: string; backup: ParsedBackup };

type Note = { text: string; tone: 'success' | 'warning' };

const ACTION_HINT = Platform.OS === 'web' ? 'herunterladen' : 'teilen';

export default function DatenScreen() {
  const settings = useInventoryStore((state) => state.settings);
  const products = useInventoryStore((state) => state.products);
  const movements = useInventoryStore((state) => state.movements);
  const orders = useInventoryStore((state) => state.orders);
  const count = useInventoryStore((state) => state.count);
  const supplierPrices = useInventoryStore((state) => state.supplierPrices);
  const suppliers = useInventoryStore((state) => state.suppliers);
  const notes = useInventoryStore((state) => state.notes);
  const daily = useInventoryStore((state) => state.daily);
  const applyProductImport = useInventoryStore((state) => state.applyProductImport);
  const restoreBackup = useInventoryStore((state) => state.restoreBackup);
  const isOwner = useSession((state) => state.me?.role === 'owner');

  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [mode, setMode] = useState<ImportMode>('all');
  const [createNew, setCreateNew] = useState(true);
  const [restoreOpen, setRestoreOpen] = useState(false);

  const [muted, warning, accentForeground] = useThemeColor([
    'muted',
    'warning',
    'accent-foreground',
  ]);

  const preview = useMemo(
    () => (pending?.kind === 'csv' ? previewImport(products, pending.rows) : null),
    [pending, products],
  );

  const runExport = async (
    kind: 'inventar' | 'verlauf' | 'sicherung' | 'vorlage',
    build: () => string,
  ) => {
    setBusy(true);
    setNote(null);
    try {
      const fileName = exportFileName(settings.storeName, kind);
      const mimeType = kind === 'sicherung' ? 'application/json' : 'text/csv';
      await saveTextFile(fileName, build(), mimeType);
      hapticSuccess();
      setNote({ text: `${fileName} bereitgestellt.`, tone: 'success' });
    } catch {
      hapticWarning();
      setNote({
        text: 'Die Datei konnte nicht erstellt werden. Bitte nochmal versuchen.',
        tone: 'warning',
      });
    } finally {
      setBusy(false);
    }
  };

  const runExcelExport = async () => {
    setBusy(true);
    setNote(null);
    try {
      const fileName = exportFileName(settings.storeName, 'bericht');
      const base64 = buildReportXlsxBase64({
        storeName: settings.storeName,
        exportedAt: new Date(),
        products,
        movements,
        orders,
        supplierPrices,
      });
      await saveBinaryFile(fileName, base64, XLSX_MIME);
      hapticSuccess();
      setNote({ text: `${fileName} bereitgestellt.`, tone: 'success' });
    } catch {
      hapticWarning();
      setNote({
        text: 'Die Excel-Datei konnte nicht erstellt werden. Bitte nochmal versuchen.',
        tone: 'warning',
      });
    } finally {
      setBusy(false);
    }
  };

  const handlePick = async () => {
    setBusy(true);
    setNote(null);
    try {
      const file = await pickTextFile();
      if (!file) return;

      if (detectImportKind(file.name, file.text) === 'backup') {
        const { data, error } = parseBackupJson(file.text);
        if (!data) {
          hapticWarning();
          setNote({ text: error ?? 'Datei konnte nicht gelesen werden.', tone: 'warning' });
          return;
        }
        setPending({ kind: 'backup', fileName: file.name, backup: data });
        return;
      }

      const result = parseProductsCsv(file.text);
      if (result.invalidHeader || result.rows.length === 0) {
        hapticWarning();
        setNote({
          text:
            result.issues[0]?.message ??
            'In der Datei wurden keine Produktzeilen gefunden. Lade die Vorlage herunter und nutze deren Spalten.',
          tone: 'warning',
        });
        return;
      }

      setPending({
        kind: 'csv',
        fileName: file.name,
        rows: result.rows,
        issues: result.issues,
      });
    } catch {
      hapticWarning();
      setNote({ text: 'Die Datei konnte nicht gelesen werden.', tone: 'warning' });
    } finally {
      setBusy(false);
    }
  };

  const handleApplyCsv = () => {
    if (pending?.kind !== 'csv') return;
    const summary = applyProductImport(pending.rows, { mode, createNew });
    setPending(null);
    hapticSuccess();
    setNote({
      text: `${summary.created} neu angelegt · ${summary.updated} aktualisiert · ${summary.stockChanged} Bestandsbuchungen · ${summary.skipped} unverändert.`,
      tone: 'success',
    });
  };

  const handleRestore = async () => {
    if (pending?.kind !== 'backup') return;
    const productCount = pending.backup.products.length;
    setBusy(true);
    try {
      // Ersetzt die Daten des ganzen Ladens – auf allen Handys. Nur Inhaber, nur online.
      await restoreBackup(pending.backup);
      setPending(null);
      hapticSuccess();
      setNote({ text: `Sicherung geladen: ${productCount} Produkte übernommen.`, tone: 'success' });
    } catch (caught) {
      hapticWarning();
      setNote({
        text: messageFor(caught instanceof Error ? caught.message : String(caught)),
        tone: 'warning',
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <View className="bg-background flex-1">
      <ScrollView contentContainerClassName="gap-6 p-4 pb-16">
        {note ? <InfoBanner message={note.text} tone={note.tone} /> : null}

        <View className="bg-surface border-border gap-3 rounded-2xl border p-4">
          <Typography type="h5">Exportieren</Typography>
          <Typography type="body-xs" className="text-muted">
            {`Excel-Bericht für Auswertung und Steuerberatung, CSV für schnelle Listen. Datei ${ACTION_HINT}.`}
          </Typography>

          <Button isDisabled={busy || products.length === 0} onPress={() => void runExcelExport()}>
            <Table color={accentForeground} size={18} />
            <Button.Label>Bericht als Excel (.xlsx)</Button.Label>
          </Button>
          <Typography type="body-xs" className="text-muted">
            Sieben Tabellenblätter: Übersicht, Bestand, Auswertung pro Produkt, Kategorien,
            Bewegungen, Lieferantenpreise, Bestellungen – mit Zahlen- und Datumsformaten.
          </Typography>

          <Separator />

          <Button
            variant="secondary"
            isDisabled={busy || products.length === 0}
            onPress={() => void runExport('inventar', () => buildProductsCsv(products))}
          >
            <FileSpreadsheet color={muted} size={18} />
            <Button.Label>{`Inventarliste als CSV (${products.length})`}</Button.Label>
          </Button>

          <Button
            variant="secondary"
            isDisabled={busy || movements.length === 0}
            onPress={() => void runExport('verlauf', () => buildMovementsCsv(movements))}
          >
            <History color={muted} size={18} />
            <Button.Label>{`Verlauf als CSV (${movements.length})`}</Button.Label>
          </Button>

          <Button
            variant="secondary"
            isDisabled={busy}
            onPress={() =>
              void runExport('sicherung', () =>
                buildBackupJson({
                  exportedAt: new Date().toISOString(),
                  storeName: settings.storeName,
                  settings,
                  products,
                  movements,
                  orders,
                  supplierPrices,
                  suppliers,
                  notes,
                  daily,
                  count,
                }),
              )
            }
          >
            <FileJson color={muted} size={18} />
            <Button.Label>Komplette Sicherung (JSON)</Button.Label>
          </Button>

          <Separator />

          <Button
            variant="ghost"
            isDisabled={busy}
            onPress={() => void runExport('vorlage', buildTemplateCsv)}
          >
            <FileText color={muted} size={18} />
            <Button.Label>Leere Vorlage herunterladen</Button.Label>
          </Button>
        </View>

        <View className="bg-surface border-border gap-3 rounded-2xl border p-4">
          <Typography type="h5">Importieren</Typography>
          <Typography type="body-xs" className="text-muted">
            CSV mit Spalten wie Name, Bestand, EK, VK oder eine Sicherung aus der App (JSON).
            Zuordnung über ID, Barcode oder Name.
          </Typography>

          <Button variant="secondary" isDisabled={busy} onPress={() => void handlePick()}>
            <Upload color={muted} size={18} />
            <Button.Label>Datei auswählen</Button.Label>
          </Button>

          {pending?.kind === 'csv' && preview ? (
            <View className="border-border gap-3 rounded-2xl border p-3">
              <Typography type="body-sm" numberOfLines={1} className="font-semibold">
                {pending.fileName}
              </Typography>
              <Typography type="body-xs" className="text-muted">
                {`${preview.total} Zeilen · ${preview.matched} bekannt · ${preview.unmatched} neu · ${preview.stockChanges} Bestandsänderungen`}
              </Typography>

              <View className="gap-2">
                <Typography type="body-xs" className="text-muted">
                  Was soll übernommen werden?
                </Typography>
                <View className="flex-row flex-wrap gap-2">
                  <Chip
                    size="sm"
                    variant={mode === 'all' ? 'primary' : 'secondary'}
                    color={mode === 'all' ? 'accent' : 'default'}
                    onPress={() => setMode('all')}
                  >
                    <Chip.Label>Alle Spalten</Chip.Label>
                  </Chip>
                  <Chip
                    size="sm"
                    variant={mode === 'stock' ? 'primary' : 'secondary'}
                    color={mode === 'stock' ? 'accent' : 'default'}
                    onPress={() => setMode('stock')}
                  >
                    <Chip.Label>Nur Bestand</Chip.Label>
                  </Chip>
                </View>
              </View>

              <View className="flex-row items-center justify-between gap-3">
                <Typography type="body-sm" className="flex-1">
                  {`Unbekannte Produkte anlegen (${preview.unmatched})`}
                </Typography>
                <Switch isSelected={createNew} onSelectedChange={setCreateNew} />
              </View>

              {pending.issues.length > 0 ? (
                <View className="bg-warning-soft gap-1 rounded-xl p-3">
                  <View className="flex-row items-center gap-2">
                    <AlertTriangle color={warning} size={14} />
                    <Typography type="body-xs" className="font-semibold">
                      {`${pending.issues.length} Hinweise`}
                    </Typography>
                  </View>
                  {pending.issues.slice(0, 4).map((issue) => (
                    <Typography key={`${issue.line}-${issue.message}`} type="body-xs">
                      {`Zeile ${issue.line}: ${issue.message}`}
                    </Typography>
                  ))}
                  {pending.issues.length > 4 ? (
                    <Typography type="body-xs">
                      {`… und ${pending.issues.length - 4} weitere.`}
                    </Typography>
                  ) : null}
                </View>
              ) : null}

              <View className="flex-row gap-2">
                <Button variant="ghost" className="flex-1" onPress={() => setPending(null)}>
                  <Button.Label>Abbrechen</Button.Label>
                </Button>
                <Button className="flex-1" onPress={handleApplyCsv}>
                  <Download color={accentForeground} size={18} />
                  <Button.Label>Übernehmen</Button.Label>
                </Button>
              </View>
            </View>
          ) : null}

          {pending?.kind === 'backup' ? (
            <View className="border-border gap-3 rounded-2xl border p-3">
              <Typography type="body-sm" numberOfLines={1} className="font-semibold">
                {pending.fileName}
              </Typography>
              <Typography type="body-xs" className="text-muted">
                {`Sicherung${pending.backup.exportedAt ? ` vom ${formatDate(pending.backup.exportedAt)}` : ''} · ${pending.backup.products.length} Produkte · ${pending.backup.movements.length} Buchungen · ${pending.backup.orders.length} Bestellungen · ${pending.backup.supplierPrices.length} Lieferantenpreise`}
              </Typography>
              <View className="bg-warning-soft rounded-xl p-3">
                <Typography type="body-xs">
                  Beim Laden werden alle Daten auf diesem Gerät durch die Sicherung ersetzt.
                </Typography>
              </View>
              <View className="flex-row gap-2">
                <Button variant="ghost" className="flex-1" onPress={() => setPending(null)}>
                  <Button.Label>Abbrechen</Button.Label>
                </Button>
                <Button
                  variant="danger"
                  className="flex-1"
                  isDisabled={!isOwner || busy}
                  onPress={() => setRestoreOpen(true)}
                >
                  <Button.Label>{isOwner ? 'Ersetzen' : 'Nur Inhaber'}</Button.Label>
                </Button>
              </View>
            </View>
          ) : null}
        </View>

        <View className="bg-accent-soft gap-2 rounded-2xl p-4">
          <Typography type="body-xs" className="font-semibold">
            Spalten der Inventarliste
          </Typography>
          <Typography type="body-xs">
            ID · Name · Kategorie · Einheit · Barcode · Bestand · Meldebestand · Sollbestand ·
            Gebinde · EK · VK · Pfand · Lieferant
          </Typography>
          <Typography type="body-xs" className="text-muted">
            Nur &quot;Name&quot; ist Pflicht. Fehlende Spalten bleiben unverändert, Preise dürfen
            mit Komma geschrieben werden. Bestandsänderungen aus dem Import landen im Verlauf.
          </Typography>
        </View>
      </ScrollView>

      <ConfirmDialog
        isOpen={restoreOpen}
        onOpenChange={setRestoreOpen}
        title="Sicherung laden"
        description="Produkte, Buchungen und Bestellungen des ganzen Ladens werden durch die Datei ersetzt – auf allen Handys. Das lässt sich nicht rückgängig machen."
        confirmLabel="Ersetzen"
        destructive
        onConfirm={() => void handleRestore()}
      />
    </View>
  );
}
