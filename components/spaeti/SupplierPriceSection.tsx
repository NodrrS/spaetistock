import { useMemo, useState } from 'react';
import { Check, Pencil, Plus, Trash2 } from 'lucide-react-native';
import { Button, Chip, Typography, useThemeColor } from 'heroui-native';
import { View } from 'react-native';
import { ConfirmDialog } from './ConfirmDialog';
import { SupplierPriceForm } from './SupplierPriceForm';
import { formatEuro } from '@/lib/format';
import { hapticSuccess } from '@/lib/haptics';
import { comparePrices } from '@/lib/pricing';
import { useInventoryStore } from '@/lib/store';
import type { Product } from '@/lib/types';

type Props = {
  product: Product;
};

export function SupplierPriceSection({ product }: Props) {
  const supplierPrices = useInventoryStore((state) => state.supplierPrices);
  const deleteSupplierPrice = useInventoryStore((state) => state.deleteSupplierPrice);
  const applySupplierPrice = useInventoryStore((state) => state.applySupplierPrice);

  const [formOpen, setFormOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [success, foreground, muted, danger] = useThemeColor([
    'success',
    'foreground',
    'muted',
    'danger',
  ]);

  const entries = useMemo(
    () => supplierPrices.filter((entry) => entry.productId === product.id),
    [supplierPrices, product.id],
  );

  const comparison = useMemo(() => comparePrices(product, entries), [product, entries]);
  const editing = entries.find((entry) => entry.id === editId);

  return (
    <View className="bg-surface border-border gap-3 rounded-2xl border p-4">
      <View className="flex-row items-center gap-3">
        <Typography type="h5" className="flex-1">
          Lieferantenpreise
        </Typography>
        {entries.length > 0 ? (
          <Chip size="sm" variant="soft" color="default">
            <Chip.Label>{`${entries.length} Angebote`}</Chip.Label>
          </Chip>
        ) : null}
      </View>

      {entries.length === 0 && !formOpen ? (
        <Typography type="body-sm" className="text-muted">
          Noch keine Preise erfasst. Trag den Gebindepreis pro Lieferant ein, dann rechnet die App
          den Stückpreis und zeigt den günstigsten Anbieter.
        </Typography>
      ) : null}

      {comparison.offers.map((offer) => (
        <View
          key={offer.entry.id}
          className={`gap-2 rounded-2xl border p-3 ${
            offer.isBest && comparison.offers.length > 1
              ? 'border-success-soft bg-success-soft'
              : 'border-border'
          }`}
        >
          <View className="flex-row items-center gap-2">
            <Typography type="body" numberOfLines={1} className="flex-1 font-semibold">
              {offer.entry.supplier}
            </Typography>
            {offer.isBest && comparison.offers.length > 1 ? (
              <Chip size="sm" variant="primary" color="success">
                <Chip.Label>Bestpreis</Chip.Label>
              </Chip>
            ) : null}
          </View>

          <Typography type="body-sm">
            {`${formatEuro(offer.unitPrice)} pro ${product.unit} · ${formatEuro(offer.entry.packPrice)} für ${offer.entry.packSize} ${product.unit}`}
          </Typography>

          {offer.extraPerUnit > 0 ? (
            <Typography type="body-xs" className="text-muted">
              {`${formatEuro(offer.extraPerUnit)} teurer pro ${product.unit} als der Bestpreis`}
            </Typography>
          ) : null}

          {offer.entry.note ? (
            <Typography type="body-xs" className="text-muted">
              {offer.entry.note}
            </Typography>
          ) : null}

          <View className="flex-row flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="secondary"
              onPress={() => {
                applySupplierPrice(offer.entry.id);
                hapticSuccess();
              }}
            >
              <Check color={foreground} size={16} />
              <Button.Label>Als EK übernehmen</Button.Label>
            </Button>
            <Button
              isIconOnly
              size="sm"
              variant="ghost"
              accessibilityLabel={`${offer.entry.supplier}: Preis bearbeiten`}
              onPress={() => {
                setEditId(offer.entry.id);
                setFormOpen(false);
              }}
            >
              <Pencil color={muted} size={16} />
            </Button>
            <Button
              isIconOnly
              size="sm"
              variant="ghost"
              accessibilityLabel={`${offer.entry.supplier}: Preis löschen`}
              onPress={() => setDeleteId(offer.entry.id)}
            >
              <Trash2 color={danger} size={16} />
            </Button>
          </View>
        </View>
      ))}

      {comparison.offers.length > 1 && comparison.savingPerUnit > 0 ? (
        <View className="bg-success-soft gap-1 rounded-xl p-3">
          <Typography type="body-sm" className="font-semibold">
            {`Sparpotenzial: ${formatEuro(comparison.savingPerRefill)} pro Nachbestellung`}
          </Typography>
          <Typography type="body-xs">
            {`${formatEuro(comparison.savingPerUnit)} pro ${product.unit} günstiger als der hinterlegte EK (${formatEuro(product.purchasePrice)}), gerechnet auf ${comparison.refillUnits} ${product.unit}.`}
          </Typography>
        </View>
      ) : null}

      {editing ? (
        <SupplierPriceForm
          productId={product.id}
          unit={product.unit}
          defaultPackSize={product.packSize}
          initial={editing}
          onDone={() => setEditId(null)}
        />
      ) : formOpen ? (
        <SupplierPriceForm
          productId={product.id}
          unit={product.unit}
          defaultPackSize={product.packSize}
          onDone={() => setFormOpen(false)}
        />
      ) : (
        <Button variant="secondary" onPress={() => setFormOpen(true)}>
          <Plus color={success} size={18} />
          <Button.Label>Preis erfassen</Button.Label>
        </Button>
      )}

      <ConfirmDialog
        isOpen={deleteId !== null}
        onOpenChange={(value) => {
          if (!value) setDeleteId(null);
        }}
        title="Preis löschen"
        description="Das Angebot dieses Lieferanten wird entfernt. Bestand und EK bleiben unverändert."
        confirmLabel="Löschen"
        destructive
        onConfirm={() => {
          if (deleteId) deleteSupplierPrice(deleteId);
          setDeleteId(null);
        }}
      />
    </View>
  );
}
