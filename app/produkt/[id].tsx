import { useMemo, useState } from 'react';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import {
  Minus,
  NotebookPen,
  PackagePlus,
  Pencil,
  Printer,
  ShoppingBag,
  Trash2,
  TriangleAlert,
  Wand2,
} from 'lucide-react-native';
import { Button, Chip, Typography, useThemeColor } from 'heroui-native';
import { ScrollView, View } from 'react-native';
import { BarcodeView } from '@/components/spaeti/BarcodeView';
import { ConfirmDialog } from '@/components/spaeti/ConfirmDialog';
import { EmptyState } from '@/components/spaeti/EmptyState';
import { HeaderBackButton } from '@/components/spaeti/HeaderBackButton';
import { ProductForm } from '@/components/spaeti/ProductForm';
import { QuantityStepper } from '@/components/spaeti/QuantityStepper';
import { StockPill } from '@/components/spaeti/StockPill';
import { SupplierPriceSection } from '@/components/spaeti/SupplierPriceSection';
import { encodeEan, nextInternalBarcode } from '@/lib/barcode';
import { formatDateTime, formatDelta, formatEuro } from '@/lib/format';
import { hapticSuccess, hapticTap } from '@/lib/haptics';
import { useSession } from '@/lib/cloud/session';
import { productNoteDraft } from '@/lib/notes';
import { selectProductById, useInventoryStore } from '@/lib/store';
import { goBackOrReplace } from '@/lib/navigation';
import { CATEGORY_LABELS, MOVEMENT_REASON_LABELS, reorderQuantity } from '@/lib/types';

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <View className="flex-row items-center gap-3">
      <Typography type="body-sm" className="text-muted flex-1">
        {label}
      </Typography>
      <Typography type="body-sm" className="font-medium">
        {value}
      </Typography>
    </View>
  );
}

export default function ProduktDetailScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const product = useInventoryStore(selectProductById(id));
  const products = useInventoryStore((state) => state.products);
  const movements = useInventoryStore((state) => state.movements);
  const setStock = useInventoryStore((state) => state.setStock);
  const adjustStock = useInventoryStore((state) => state.adjustStock);
  const barcodeSlot = useSession((state) => state.me?.slot ?? 0);
  const updateProduct = useInventoryStore((state) => state.updateProduct);
  const deleteProduct = useInventoryStore((state) => state.deleteProduct);
  const addNote = useInventoryStore((state) => state.addNote);
  const setBarcode = useInventoryStore((state) => state.setBarcode);

  const [editing, setEditing] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [muted, danger, foreground] = useThemeColor(['muted', 'danger', 'foreground']);

  const history = useMemo(
    () => movements.filter((movement) => movement.productId === id).slice(0, 8),
    [movements, id],
  );

  const encoded = useMemo(
    () => (product?.barcode ? encodeEan(product.barcode) : null),
    [product?.barcode],
  );

  if (!product) {
    return (
      <View className="bg-background flex-1 justify-center">
        <Stack.Screen
          options={{
            title: 'Produkt',
            headerLeft: () => <HeaderBackButton variant="back" fallback="/" />,
          }}
        />
        <EmptyState
          title="Produkt nicht gefunden"
          description="Es wurde vermutlich gelöscht."
          actionLabel="Zurück zum Bestand"
          onAction={() => goBackOrReplace('/')}
        />
      </View>
    );
  }

  const suggestion = reorderQuantity(product);
  const margin = product.salesPrice - product.purchasePrice;
  const marginPercent = product.salesPrice > 0 ? (margin / product.salesPrice) * 100 : 0;

  if (editing) {
    return (
      <View className="bg-background flex-1">
        <Stack.Screen
          options={{
            title: 'Bearbeiten',
            // Schließt hier nur das Bearbeiten-Formular, statt den ganzen Bildschirm zu verlassen.
            headerLeft: () => (
              <HeaderBackButton variant="close" onPress={() => setEditing(false)} />
            ),
          }}
        />
        <ProductForm
          initial={product}
          submitLabel="Speichern"
          onCancel={() => setEditing(false)}
          onSubmit={(draft) => {
            const { stock: nextStock, ...rest } = draft;
            updateProduct(product.id, rest);
            if (nextStock !== product.stock) {
              setStock(product.id, nextStock, 'korrektur', 'Bearbeitung');
            }
            setEditing(false);
          }}
        />
      </View>
    );
  }

  return (
    <View className="bg-background flex-1">
      <Stack.Screen
        options={{
          title: product.name,
          // Explizit setzen statt auf die Root-Vorgabe zu verlassen: Stack.Screen-Optionen
          // werden nur flach gemerged, ein vorher gesetztes headerLeft (aus dem
          // Bearbeiten-Modus oben) bliebe sonst hängen, wenn man den Editiermodus verlässt.
          headerLeft: () => <HeaderBackButton variant="back" fallback="/" />,
        }}
      />
      <ScrollView contentContainerClassName="gap-5 p-4 pb-16">
        <View className="bg-surface border-border gap-4 rounded-2xl border p-4">
          <View className="flex-row items-center gap-3">
            <View className="flex-1 gap-1">
              <Typography type="h4">{product.name}</Typography>
              <Typography type="body-xs" className="text-muted">
                {`${CATEGORY_LABELS[product.category]} · ${product.unit} · ${product.supplier}`}
              </Typography>
            </View>
            <StockPill product={product} size="md" />
          </View>

          <View className="flex-row items-center gap-3">
            <QuantityStepper
              value={product.stock}
              onChange={(next) => setStock(product.id, next, 'korrektur')}
              onStep={(delta) => adjustStock(product.id, delta, 'korrektur')}
            />
            <Typography type="body-xs" className="text-muted flex-1">
              Bestand direkt korrigieren
            </Typography>
          </View>

          <View className="flex-row flex-wrap gap-2">
            <Button
              size="sm"
              variant="secondary"
              onPress={() => {
                hapticTap();
                adjustStock(product.id, -1, 'verkauf');
              }}
            >
              <ShoppingBag color={foreground} size={16} />
              <Button.Label>Verkauf −1</Button.Label>
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onPress={() => {
                hapticTap();
                adjustStock(product.id, product.packSize, 'lieferung');
              }}
            >
              <PackagePlus color={foreground} size={16} />
              <Button.Label>{`+${product.packSize} Lieferung`}</Button.Label>
            </Button>
            <Button
              size="sm"
              variant="tertiary"
              onPress={() => {
                hapticTap();
                adjustStock(product.id, -1, 'schwund');
              }}
            >
              <Minus color={foreground} size={16} />
              <Button.Label>Schwund</Button.Label>
            </Button>
            <Button
              size="sm"
              variant="tertiary"
              onPress={() => {
                hapticTap();
                const note = addNote(productNoteDraft(product));
                router.push({ pathname: '/notiz/[id]', params: { id: note.id } });
              }}
            >
              <NotebookPen color={foreground} size={16} />
              <Button.Label>Notiz</Button.Label>
            </Button>
          </View>

          {suggestion > 0 ? (
            <View className="bg-warning-soft flex-row items-center gap-2 rounded-xl p-3">
              <TriangleAlert color={muted} size={16} />
              <Typography type="body-xs" className="flex-1">
                {`Nachbestellen empfohlen: ${suggestion} ${product.unit} bis Sollbestand ${product.parLevel}.`}
              </Typography>
            </View>
          ) : null}
        </View>

        <View className="bg-surface border-border gap-3 rounded-2xl border p-4">
          <Typography type="h5">Preise</Typography>
          <InfoRow label="Einkauf" value={formatEuro(product.purchasePrice)} />
          <InfoRow label="Verkauf" value={formatEuro(product.salesPrice)} />
          <InfoRow label="Pfand" value={formatEuro(product.deposit)} />
          <InfoRow label="Marge" value={`${formatEuro(margin)} · ${marginPercent.toFixed(0)} %`} />
          <InfoRow label="Warenwert" value={formatEuro(product.stock * product.purchasePrice)} />
        </View>

        <View className="bg-surface border-border gap-3 rounded-2xl border p-4">
          <Typography type="h5">Nachschub</Typography>
          <InfoRow label="Meldebestand" value={String(product.minStock)} />
          <InfoRow label="Sollbestand" value={String(product.parLevel)} />
          <InfoRow label="Gebinde" value={`${product.packSize} ${product.unit}`} />
          <InfoRow label="Barcode" value={product.barcode ?? '—'} />
          <InfoRow label="Zuletzt geändert" value={formatDateTime(product.updatedAt)} />
        </View>

        <SupplierPriceSection product={product} />

        <View className="bg-surface border-border gap-3 rounded-2xl border p-4">
          <Typography type="h5">Barcode & Etikett</Typography>

          {encoded ? (
            <>
              <BarcodeView encoded={encoded} />
              <Typography type="body-xs" className="text-muted">
                {encoded.symbology === 'ean13' ? 'EAN-13' : 'EAN-8'}
                {product.barcode && product.barcode.startsWith('2')
                  ? ' · intern erzeugt (Präfix 2)'
                  : ''}
              </Typography>
            </>
          ) : (
            <Typography type="body-sm" className="text-muted">
              {product.barcode
                ? `„${product.barcode}“ ist kein druckbarer EAN. Erzeuge einen internen Barcode für das Regal-Etikett.`
                : 'Kein Barcode hinterlegt. Für Etiketten erzeugt die App einen internen EAN-13.'}
            </Typography>
          )}

          <View className="flex-row flex-wrap gap-2">
            {encoded ? null : (
              <Button
                size="sm"
                variant="secondary"
                onPress={() => {
                  const taken = products
                    .map((item) => item.barcode ?? '')
                    .filter((code) => code.length > 0);
                  setBarcode(product.id, nextInternalBarcode(taken, barcodeSlot));
                  hapticSuccess();
                }}
              >
                <Wand2 color={foreground} size={16} />
                <Button.Label>Barcode erzeugen</Button.Label>
              </Button>
            )}
            <Button
              size="sm"
              variant="secondary"
              onPress={() => router.push({ pathname: '/etiketten', params: { id: product.id } })}
            >
              <Printer color={foreground} size={16} />
              <Button.Label>Etikett drucken</Button.Label>
            </Button>
          </View>
        </View>

        <View className="gap-3">
          <Typography type="h5">Letzte Buchungen</Typography>
          {history.length === 0 ? (
            <Typography type="body-sm" className="text-muted">
              Noch keine Bewegungen für dieses Produkt.
            </Typography>
          ) : (
            history.map((movement) => (
              <View
                key={movement.id}
                className="bg-surface border-border flex-row items-center gap-3 rounded-2xl border p-3"
              >
                <View className="flex-1 gap-0.5">
                  <Typography type="body-sm" className="font-medium">
                    {MOVEMENT_REASON_LABELS[movement.reason]}
                  </Typography>
                  <Typography type="body-xs" className="text-muted">
                    {formatDateTime(movement.createdAt)}
                  </Typography>
                </View>
                <Chip variant="soft" color={movement.delta < 0 ? 'danger' : 'success'} size="sm">
                  <Chip.Label>{formatDelta(movement.delta)}</Chip.Label>
                </Chip>
              </View>
            ))
          )}
        </View>

        <View className="flex-row gap-3">
          <Button variant="secondary" className="flex-1" onPress={() => setEditing(true)}>
            <Pencil color={foreground} size={16} />
            <Button.Label>Bearbeiten</Button.Label>
          </Button>
          <Button
            isIconOnly
            variant="ghost"
            accessibilityLabel="Produkt löschen"
            onPress={() => setDeleteOpen(true)}
          >
            <Trash2 color={danger} size={18} />
          </Button>
        </View>
      </ScrollView>

      <ConfirmDialog
        isOpen={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="Produkt löschen"
        description={`${product.name} wird mit allen Buchungen entfernt.`}
        confirmLabel="Löschen"
        destructive
        onConfirm={() => {
          deleteProduct(product.id);
          goBackOrReplace('/');
        }}
      />
    </View>
  );
}
