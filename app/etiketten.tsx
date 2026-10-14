import { useMemo, useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { Barcode, Printer, Share2, Wand2 } from 'lucide-react-native';
import {
  Button,
  Chip,
  PressableFeedback,
  SearchField,
  Switch,
  Typography,
  useThemeColor,
} from 'heroui-native';
import { FlatList, Platform, View } from 'react-native';
import { BarcodeView } from '@/components/spaeti/BarcodeView';
import { APP_NAME } from '@/lib/brand';
import { InfoBanner } from '@/components/spaeti/ConfirmDialog';
import { EmptyState } from '@/components/spaeti/EmptyState';
import { QuantityStepper } from '@/components/spaeti/QuantityStepper';
import {
  encodeEan,
  type EncodedBarcode,
  formatBarcodeDigits,
  nextInternalBarcode,
} from '@/lib/barcode';
import { formatEuro } from '@/lib/format';
import { hapticSuccess, hapticTap, hapticWarning } from '@/lib/haptics';
import {
  buildLabelSheetHtml,
  LABEL_LAYOUTS,
  type LabelItem,
  type LabelLayoutKey,
  sheetCount,
} from '@/lib/labels';
import { useSession } from '@/lib/cloud/session';
import { printHtml, sharePdf } from '@/lib/print';
import { useInventoryStore } from '@/lib/store';
import { type Product, stockLevel } from '@/lib/types';

type Note = { text: string; tone: 'success' | 'warning' };

const LAYOUT_KEYS: LabelLayoutKey[] = ['a4-24', 'a4-40', 'a4-65'];

export default function EtikettenScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const products = useInventoryStore((state) => state.products);
  const setBarcode = useInventoryStore((state) => state.setBarcode);
  const barcodeSlot = useSession((state) => state.me?.slot ?? 0);

  const [copies, setCopies] = useState<Record<string, number>>(id ? { [id]: 1 } : {});
  const [query, setQuery] = useState('');
  const [layoutKey, setLayoutKey] = useState<LabelLayoutKey>('a4-24');
  const [showPrice, setShowPrice] = useState(true);
  const [showSupplier, setShowSupplier] = useState(false);
  const [showCutLines, setShowCutLines] = useState(true);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note | null>(null);

  const [muted, accentForeground, foreground] = useThemeColor([
    'muted',
    'accent-foreground',
    'foreground',
  ]);

  const layout = LABEL_LAYOUTS[layoutKey];

  const encodedByProduct = useMemo(() => {
    const map = new Map<string, EncodedBarcode>();
    for (const product of products) {
      const encoded = product.barcode ? encodeEan(product.barcode) : null;
      if (encoded) map.set(product.id, encoded);
    }
    return map;
  }, [products]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (needle.length === 0) return products;
    return products.filter(
      (product) =>
        product.name.toLowerCase().includes(needle) ||
        product.supplier.toLowerCase().includes(needle) ||
        (product.barcode ?? '').includes(needle),
    );
  }, [products, query]);

  const missingBarcodes = useMemo(
    () => products.filter((product) => !encodedByProduct.has(product.id)),
    [products, encodedByProduct],
  );

  const selected = useMemo(
    () =>
      products.filter(
        (product) => (copies[product.id] ?? 0) > 0 && encodedByProduct.has(product.id),
      ),
    [products, copies, encodedByProduct],
  );

  const totalLabels = selected.reduce((sum, product) => sum + (copies[product.id] ?? 0), 0);

  const generateBarcode = (product: Product) => {
    const taken = products.map((item) => item.barcode ?? '').filter((code) => code.length > 0);
    setBarcode(product.id, nextInternalBarcode(taken, barcodeSlot));
    hapticSuccess();
    setNote({
      text: `${product.name}: interner Barcode erzeugt. Er lässt sich sofort scannen.`,
      tone: 'success',
    });
  };

  const generateAllMissing = () => {
    const taken = products.map((item) => item.barcode ?? '').filter((code) => code.length > 0);
    for (const product of missingBarcodes) {
      const code = nextInternalBarcode(taken, barcodeSlot);
      taken.push(code);
      setBarcode(product.id, code);
    }
    hapticSuccess();
    setNote({
      text: `${missingBarcodes.length} interne Barcodes erzeugt.`,
      tone: 'success',
    });
  };

  const toggle = (product: Product) => {
    if (!encodedByProduct.has(product.id)) {
      generateBarcode(product);
      return;
    }
    hapticTap();
    setCopies((current) => {
      const next = { ...current };
      if ((next[product.id] ?? 0) > 0) delete next[product.id];
      else next[product.id] = 1;
      return next;
    });
  };

  const setCopyCount = (productId: string, value: number) => {
    setCopies((current) => {
      const next = { ...current };
      if (value <= 0) delete next[productId];
      else next[productId] = Math.min(value, 200);
      return next;
    });
  };

  const selectMany = (list: Product[]) => {
    hapticTap();
    setCopies((current) => {
      const next = { ...current };
      for (const product of list) {
        if (encodedByProduct.has(product.id) && (next[product.id] ?? 0) === 0) next[product.id] = 1;
      }
      return next;
    });
  };

  const buildHtml = (): string => {
    const items: LabelItem[] = selected.flatMap((product) => {
      const encoded = encodedByProduct.get(product.id);
      if (!encoded) return [];
      return [
        {
          name: product.name,
          priceText: formatEuro(product.salesPrice),
          depositText: product.deposit > 0 ? `+ ${formatEuro(product.deposit)} Pfand` : undefined,
          supplier: product.supplier,
          encoded,
          copies: copies[product.id] ?? 1,
        },
      ];
    });

    return buildLabelSheetHtml(items, layout, {
      storeName: APP_NAME,
      showPrice,
      showSupplier,
      showCutLines,
    });
  };

  const run = async (action: 'print' | 'pdf') => {
    if (totalLabels === 0) return;
    setBusy(true);
    setNote(null);
    try {
      const html = buildHtml();
      if (action === 'print') await printHtml(html);
      else await sharePdf(html, 'etiketten.pdf');
      hapticSuccess();
    } catch (error) {
      hapticWarning();
      setNote({
        text:
          error instanceof Error
            ? error.message
            : 'Der Druck konnte nicht gestartet werden. Bitte nochmal versuchen.',
        tone: 'warning',
      });
    } finally {
      setBusy(false);
    }
  };

  if (products.length === 0) {
    return (
      <View className="bg-background flex-1 justify-center">
        <EmptyState
          icon={<Barcode color={muted} size={24} />}
          title="Keine Produkte vorhanden"
          description="Lege zuerst Produkte an oder lade das Demo-Sortiment, dann kannst du Etiketten drucken."
        />
      </View>
    );
  }

  const previewProduct = selected[0];
  const previewEncoded = previewProduct ? encodedByProduct.get(previewProduct.id) : undefined;

  return (
    <View className="bg-background flex-1">
      <FlatList
        data={filtered}
        keyExtractor={(item) => item.id}
        contentContainerClassName="gap-3 p-4 pb-40"
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={
          <View className="gap-4 pb-1">
            {note ? <InfoBanner message={note.text} tone={note.tone} /> : null}

            <View className="bg-surface border-border gap-3 rounded-2xl border p-4">
              <Typography type="h5">Etikettenformat</Typography>
              <View className="flex-row flex-wrap gap-2">
                {LAYOUT_KEYS.map((key) => (
                  <Chip
                    key={key}
                    size="sm"
                    variant={key === layoutKey ? 'primary' : 'secondary'}
                    color={key === layoutKey ? 'accent' : 'default'}
                    onPress={() => setLayoutKey(key)}
                  >
                    <Chip.Label>{LABEL_LAYOUTS[key].label}</Chip.Label>
                  </Chip>
                ))}
              </View>
              <Typography type="body-xs" className="text-muted">
                {`${layout.hint} · ${layout.columns} × ${layout.rows} auf A4`}
              </Typography>

              <View className="flex-row items-center gap-3">
                <Typography type="body-sm" className="flex-1">
                  Verkaufspreis aufs Etikett
                </Typography>
                <Switch isSelected={showPrice} onSelectedChange={setShowPrice} />
              </View>
              <View className="flex-row items-center gap-3">
                <Typography type="body-sm" className="flex-1">
                  Lieferant aufs Etikett
                </Typography>
                <Switch isSelected={showSupplier} onSelectedChange={setShowSupplier} />
              </View>
              <View className="flex-row items-center gap-3">
                <Typography type="body-sm" className="flex-1">
                  Schnittlinien anzeigen
                </Typography>
                <Switch isSelected={showCutLines} onSelectedChange={setShowCutLines} />
              </View>
            </View>

            {previewProduct && previewEncoded ? (
              <View className="bg-surface border-border items-center gap-2 rounded-2xl border p-4">
                <Typography type="body-xs" className="text-muted">
                  Vorschau
                </Typography>
                <Typography type="body-sm" className="font-semibold">
                  {previewProduct.name}
                </Typography>
                {showPrice ? (
                  <Typography type="body-sm">
                    {`${formatEuro(previewProduct.salesPrice)}${previewProduct.deposit > 0 ? ` · + ${formatEuro(previewProduct.deposit)} Pfand` : ''}`}
                  </Typography>
                ) : null}
                <BarcodeView encoded={previewEncoded} />
              </View>
            ) : null}

            {missingBarcodes.length > 0 ? (
              <View className="bg-warning-soft gap-2 rounded-2xl p-4">
                <Typography type="body-sm" className="font-semibold">
                  {`${missingBarcodes.length} Produkte ohne Barcode`}
                </Typography>
                <Typography type="body-xs">
                  Für Eigenabfüllung oder Ware ohne EAN erzeugt die App einen internen EAN-13
                  (Präfix 2). Der lässt sich anschließend beim Zählen scannen.
                </Typography>
                <Button size="sm" variant="secondary" onPress={generateAllMissing}>
                  <Wand2 color={foreground} size={16} />
                  <Button.Label>Fehlende Barcodes erzeugen</Button.Label>
                </Button>
              </View>
            ) : null}

            <SearchField value={query} onChange={setQuery}>
              <SearchField.Group>
                <SearchField.SearchIcon />
                <SearchField.Input placeholder="Produkt, Lieferant oder Barcode" />
                <SearchField.ClearButton />
              </SearchField.Group>
            </SearchField>

            <View className="flex-row flex-wrap gap-2">
              <Chip size="sm" variant="secondary" onPress={() => selectMany(filtered)}>
                <Chip.Label>{`Gefilterte wählen (${filtered.length})`}</Chip.Label>
              </Chip>
              <Chip
                size="sm"
                variant="secondary"
                onPress={() =>
                  selectMany(products.filter((product) => stockLevel(product) !== 'ok'))
                }
              >
                <Chip.Label>Knappe wählen</Chip.Label>
              </Chip>
              <Chip size="sm" variant="secondary" onPress={() => setCopies({})}>
                <Chip.Label>Auswahl leeren</Chip.Label>
              </Chip>
            </View>
          </View>
        }
        ListEmptyComponent={
          <EmptyState title="Nichts gefunden" description="Andere Suche probieren." />
        }
        renderItem={({ item }) => {
          const encoded = encodedByProduct.get(item.id);
          const count = copies[item.id] ?? 0;

          return (
            <View className="bg-surface border-border flex-row items-center gap-3 rounded-2xl border p-3">
              <PressableFeedback className="flex-1 gap-1" onPress={() => toggle(item)}>
                <Typography type="body" numberOfLines={1} className="font-semibold">
                  {item.name}
                </Typography>
                <Typography type="body-xs" numberOfLines={1} className="text-muted">
                  {encoded
                    ? `${formatBarcodeDigits(encoded)} · ${formatEuro(item.salesPrice)}`
                    : 'kein Barcode – tippen, um einen zu erzeugen'}
                </Typography>
              </PressableFeedback>

              {!encoded ? (
                <Chip
                  size="sm"
                  variant="soft"
                  color="warning"
                  onPress={() => generateBarcode(item)}
                >
                  <Chip.Label>Barcode</Chip.Label>
                </Chip>
              ) : count > 0 ? (
                <QuantityStepper
                  value={count}
                  min={0}
                  max={200}
                  onChange={(value) => setCopyCount(item.id, value)}
                />
              ) : (
                <Chip size="sm" variant="secondary" onPress={() => toggle(item)}>
                  <Chip.Label>wählen</Chip.Label>
                </Chip>
              )}
            </View>
          );
        }}
      />

      <View className="bg-surface border-border pb-safe-offset-4 gap-3 border-t p-4">
        <Typography type="body-xs" className="text-muted">
          {totalLabels > 0
            ? `${totalLabels} Etiketten · ${selected.length} Produkte · ${sheetCount(totalLabels, layout)} Bogen A4`
            : 'Produkte auswählen, dann Anzahl pro Produkt festlegen.'}
        </Typography>
        <View className="flex-row gap-3">
          <Button
            className="flex-1"
            isDisabled={busy || totalLabels === 0}
            onPress={() => void run('print')}
          >
            <Printer color={accentForeground} size={18} />
            <Button.Label>Drucken</Button.Label>
          </Button>
          {Platform.OS === 'web' ? null : (
            <Button
              variant="secondary"
              isDisabled={busy || totalLabels === 0}
              onPress={() => void run('pdf')}
            >
              <Share2 color={foreground} size={18} />
              <Button.Label>PDF teilen</Button.Label>
            </Button>
          )}
        </View>
      </View>
    </View>
  );
}
