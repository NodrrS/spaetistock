import { useMemo, useState } from 'react';
import { useRouter } from 'expo-router';
import { ChevronRight, Table, Tags } from 'lucide-react-native';
import { Button, Chip, PressableFeedback, Switch, Typography, useThemeColor } from 'heroui-native';
import { FlatList, View } from 'react-native';
import { EmptyState } from '@/components/spaeti/EmptyState';
import { InfoBanner } from '@/components/spaeti/ConfirmDialog';
import { StatTile } from '@/components/spaeti/StatTile';
import { exportFileName } from '@/lib/dataExchange';
import { buildPriceXlsxBase64, XLSX_MIME } from '@/lib/excel';
import { saveBinaryFile } from '@/lib/fileTransfer';
import { formatEuro } from '@/lib/format';
import { hapticSuccess, hapticWarning } from '@/lib/haptics';
import { buildComparisons, type PriceComparison, supplierWins } from '@/lib/pricing';
import { useInventoryStore } from '@/lib/store';

type Note = { text: string; tone: 'success' | 'warning' };

function ComparisonRow({
  comparison,
  onPress,
  chevronColor,
}: {
  comparison: PriceComparison;
  onPress: () => void;
  chevronColor: string;
}) {
  const { product, best, offers, savingPerUnit, savingPerRefill } = comparison;

  return (
    <PressableFeedback
      onPress={onPress}
      className="bg-surface border-border flex-row items-center gap-3 rounded-2xl border p-3"
    >
      <View className="flex-1 gap-1.5">
        <Typography type="body" numberOfLines={1} className="font-semibold">
          {product.name}
        </Typography>
        <Typography type="body-xs" numberOfLines={1} className="text-muted">
          {best
            ? `${best.entry.supplier} · ${formatEuro(best.unitPrice)} pro ${product.unit} · ${offers.length} Angebote`
            : 'keine Angebote'}
        </Typography>
        <Typography type="body-xs" numberOfLines={1} className="text-muted">
          {`Hinterlegter EK: ${formatEuro(product.purchasePrice)} · Lieferant: ${product.supplier}`}
        </Typography>
      </View>

      <View className="items-end gap-1.5">
        {savingPerUnit > 0 ? (
          <Chip size="sm" variant="soft" color="success">
            <Chip.Label>{`− ${formatEuro(savingPerRefill)}`}</Chip.Label>
          </Chip>
        ) : (
          <Chip size="sm" variant="soft" color="default">
            <Chip.Label>bester Preis aktiv</Chip.Label>
          </Chip>
        )}
        <ChevronRight color={chevronColor} size={18} />
      </View>
    </PressableFeedback>
  );
}

export default function PreiseScreen() {
  const router = useRouter();
  const products = useInventoryStore((state) => state.products);
  const supplierPrices = useInventoryStore((state) => state.supplierPrices);
  const settings = useInventoryStore((state) => state.settings);

  const [onlySavings, setOnlySavings] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note | null>(null);
  const [muted, accentForeground] = useThemeColor(['muted', 'accent-foreground']);

  const comparisons = useMemo(
    () => buildComparisons(products, supplierPrices),
    [products, supplierPrices],
  );

  const visible = useMemo(
    () => (onlySavings ? comparisons.filter((item) => item.savingPerRefill > 0) : comparisons),
    [comparisons, onlySavings],
  );

  const wins = useMemo(() => supplierWins(comparisons), [comparisons]);
  const totalSaving = comparisons.reduce((sum, item) => sum + item.savingPerRefill, 0);
  const withAlternative = comparisons.filter((item) => item.offers.length > 1).length;

  const runExport = async () => {
    setBusy(true);
    setNote(null);
    try {
      const fileName = exportFileName(settings.storeName, 'preise');
      const base64 = buildPriceXlsxBase64(settings.storeName, products, supplierPrices);
      await saveBinaryFile(fileName, base64, XLSX_MIME);
      hapticSuccess();
      setNote({ text: `${fileName} bereitgestellt.`, tone: 'success' });
    } catch {
      hapticWarning();
      setNote({ text: 'Die Datei konnte nicht erstellt werden.', tone: 'warning' });
    } finally {
      setBusy(false);
    }
  };

  if (comparisons.length === 0) {
    return (
      <View className="bg-background flex-1 justify-center">
        <EmptyState
          icon={<Tags color={muted} size={24} />}
          title="Noch keine Lieferantenpreise"
          description="Öffne ein Produkt und trag unter „Lieferantenpreise“ den Gebindepreis je Lieferant ein. Die App rechnet den Stückpreis und vergleicht die Anbieter."
          actionLabel="Zum Bestand"
          onAction={() => router.replace('/')}
        />
      </View>
    );
  }

  return (
    <View className="bg-background flex-1">
      <FlatList
        data={visible}
        keyExtractor={(item) => item.product.id}
        contentContainerClassName="gap-3 p-4 pb-16"
        ListHeaderComponent={
          <View className="gap-4 pb-1">
            {note ? <InfoBanner message={note.text} tone={note.tone} /> : null}

            <View className="flex-row gap-3">
              <StatTile label="Angebote" value={String(supplierPrices.length)} />
              <StatTile label="Im Vergleich" value={`${withAlternative} Produkte`} />
              <StatTile
                label="Sparpotenzial"
                value={formatEuro(totalSaving)}
                tone={totalSaving > 0 ? 'success' : 'default'}
                hint="pro Nachbestellung"
              />
            </View>

            {wins.length > 0 ? (
              <View className="bg-surface border-border gap-2 rounded-2xl border p-4">
                <Typography type="body-sm" className="font-semibold">
                  Wer ist am günstigsten?
                </Typography>
                <View className="flex-row flex-wrap gap-2">
                  {wins.map((win) => (
                    <Chip
                      key={win.supplier}
                      size="sm"
                      variant="soft"
                      color={win.wins > 0 ? 'success' : 'default'}
                    >
                      <Chip.Label>{`${win.supplier}: ${win.wins}× Bestpreis (${win.offers} Angebote)`}</Chip.Label>
                    </Chip>
                  ))}
                </View>
              </View>
            ) : null}

            <View className="bg-surface border-border flex-row items-center gap-3 rounded-2xl border p-4">
              <Typography type="body-sm" className="flex-1">
                Nur Produkte mit Sparpotenzial
              </Typography>
              <Switch isSelected={onlySavings} onSelectedChange={setOnlySavings} />
            </View>

            <Button isDisabled={busy} onPress={() => void runExport()}>
              <Table color={accentForeground} size={18} />
              <Button.Label>Preisliste als Excel</Button.Label>
            </Button>
          </View>
        }
        ListEmptyComponent={
          <EmptyState
            title="Kein Sparpotenzial offen"
            description="Bei allen erfassten Produkten ist bereits der günstigste Preis als EK hinterlegt."
          />
        }
        renderItem={({ item }) => (
          <ComparisonRow
            comparison={item}
            chevronColor={muted}
            onPress={() =>
              router.push({ pathname: '/produkt/[id]', params: { id: item.product.id } })
            }
          />
        )}
      />
    </View>
  );
}
