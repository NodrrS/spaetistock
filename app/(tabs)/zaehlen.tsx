import { useMemo, useState } from 'react';
import { FlashList } from '@shopify/flash-list';
import { Check, ClipboardCheck, X } from 'lucide-react-native';
import { Button, Chip, Typography, useThemeColor } from 'heroui-native';
import { View } from 'react-native';
import { ConfirmDialog, InfoBanner } from '@/components/spaeti/ConfirmDialog';
import { EmptyState } from '@/components/spaeti/EmptyState';
import { QuantityStepper } from '@/components/spaeti/QuantityStepper';
import { StatTile } from '@/components/spaeti/StatTile';
import { formatDelta, formatRelative } from '@/lib/format';
import { hapticSuccess } from '@/lib/haptics';
import { useInventoryStore } from '@/lib/store';
import { CATEGORIES, CATEGORY_LABELS, type CountScope, type Product } from '@/lib/types';

type RowFilter = 'offen' | 'abweichung' | 'alle';

function Separator() {
  return <View className="h-2" />;
}

export default function ZaehlenScreen() {
  const products = useInventoryStore((state) => state.products);
  const count = useInventoryStore((state) => state.count);
  const startCount = useInventoryStore((state) => state.startCount);
  const setCountEntry = useInventoryStore((state) => state.setCountEntry);
  const clearCountEntry = useInventoryStore((state) => state.clearCountEntry);
  const finishCount = useInventoryStore((state) => state.finishCount);
  const discardCount = useInventoryStore((state) => state.discardCount);

  const [scope, setScope] = useState<CountScope>('alle');
  const [filter, setFilter] = useState<RowFilter>('offen');
  const [finishOpen, setFinishOpen] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);
  const [result, setResult] = useState<string | null>(null);

  const [muted, danger, success] = useThemeColor(['muted', 'danger', 'success']);

  const scopeProducts = useMemo(() => {
    const activeScope = count?.scope ?? scope;
    const list =
      activeScope === 'alle'
        ? products
        : products.filter((product) => product.category === activeScope);
    return [...list].sort((a, b) => a.name.localeCompare(b.name, 'de'));
  }, [products, count?.scope, scope]);

  const entries = useMemo(() => count?.entries ?? {}, [count?.entries]);

  const summary = useMemo(() => {
    let counted = 0;
    let deviations = 0;
    let deltaUnits = 0;
    for (const product of scopeProducts) {
      const value = entries[product.id];
      if (value === undefined) continue;
      counted += 1;
      if (value !== product.stock) {
        deviations += 1;
        deltaUnits += value - product.stock;
      }
    }
    return { counted, deviations, deltaUnits, total: scopeProducts.length };
  }, [scopeProducts, entries]);

  const rows = useMemo(() => {
    if (filter === 'alle') return scopeProducts;
    if (filter === 'offen') {
      return scopeProducts.filter((product) => entries[product.id] === undefined);
    }
    return scopeProducts.filter((product) => {
      const value = entries[product.id];
      return value !== undefined && value !== product.stock;
    });
  }, [scopeProducts, entries, filter]);

  if (products.length === 0) {
    return (
      <View className="bg-background flex-1 justify-center">
        <EmptyState
          title="Nichts zu zählen"
          description="Lege zuerst Produkte im Bestand an, dann kannst du eine Inventur starten."
          icon={<ClipboardCheck color={muted} size={26} />}
        />
      </View>
    );
  }

  if (!count) {
    return (
      <View className="bg-background flex-1 gap-5 p-4">
        {result ? <InfoBanner message={result} /> : null}

        <View className="bg-surface border-border gap-2 rounded-2xl border p-4">
          <Typography type="h5">Inventur starten</Typography>
          <Typography type="body-sm" className="text-muted">
            Zähle Regal für Regal. Deine Eingaben werden laufend gespeichert – du kannst die App
            zwischendurch schließen und später weiterzählen.
          </Typography>
        </View>

        <View className="gap-3">
          <Typography type="body-sm" className="text-muted">
            Bereich wählen
          </Typography>
          <View className="flex-row flex-wrap gap-2">
            <Chip
              size="md"
              variant={scope === 'alle' ? 'primary' : 'secondary'}
              color={scope === 'alle' ? 'accent' : 'default'}
              onPress={() => setScope('alle')}
            >
              <Chip.Label>{`Alles ${products.length}`}</Chip.Label>
            </Chip>
            {CATEGORIES.map((category) => {
              const total = products.filter((product) => product.category === category).length;
              if (total === 0) return null;
              return (
                <Chip
                  key={category}
                  size="md"
                  variant={scope === category ? 'primary' : 'secondary'}
                  color={scope === category ? 'accent' : 'default'}
                  onPress={() => setScope(category)}
                >
                  <Chip.Label>{`${CATEGORY_LABELS[category]} ${total}`}</Chip.Label>
                </Chip>
              );
            })}
          </View>
        </View>

        <Button
          size="lg"
          onPress={() => {
            setResult(null);
            startCount(scope);
          }}
        >
          <Button.Label>{`Zählung starten (${scopeProducts.length} Produkte)`}</Button.Label>
        </Button>
      </View>
    );
  }

  const header = (
    <View className="gap-4 pb-3">
      <View className="flex-row gap-3">
        <StatTile label="Gezählt" value={`${summary.counted}/${summary.total}`} />
        <StatTile
          label="Abweichungen"
          value={String(summary.deviations)}
          tone={summary.deviations > 0 ? 'warning' : 'success'}
        />
        <StatTile
          label="Differenz"
          value={formatDelta(summary.deltaUnits)}
          hint="Einheiten"
          tone={summary.deltaUnits < 0 ? 'danger' : 'default'}
        />
      </View>

      <Typography type="body-xs" className="text-muted">
        {`Bereich: ${
          count.scope === 'alle' ? 'Alles' : CATEGORY_LABELS[count.scope]
        } · gestartet ${formatRelative(count.startedAt)}`}
      </Typography>

      <View className="flex-row gap-2">
        {(['offen', 'abweichung', 'alle'] as RowFilter[]).map((option) => (
          <Chip
            key={option}
            size="sm"
            variant={filter === option ? 'primary' : 'secondary'}
            color={filter === option ? 'accent' : 'default'}
            onPress={() => setFilter(option)}
          >
            <Chip.Label>
              {option === 'offen' ? 'Offen' : option === 'abweichung' ? 'Abweichung' : 'Alle'}
            </Chip.Label>
          </Chip>
        ))}
      </View>
    </View>
  );

  const renderItem = ({ item }: { item: Product }) => {
    const value = entries[item.id];
    const diff = value === undefined ? 0 : value - item.stock;

    return (
      <View className="bg-surface border-border gap-3 rounded-2xl border p-3">
        <View className="flex-row items-center gap-2">
          <Typography type="body" numberOfLines={1} className="flex-1 font-semibold">
            {item.name}
          </Typography>
          <Typography type="body-xs" className="text-muted">
            {`Soll ${item.stock}`}
          </Typography>
          {value !== undefined ? (
            diff === 0 ? (
              <Check color={success} size={16} />
            ) : (
              <Chip variant="soft" color={diff < 0 ? 'danger' : 'warning'} size="sm">
                <Chip.Label>{formatDelta(diff)}</Chip.Label>
              </Chip>
            )
          ) : null}
        </View>

        <View className="flex-row items-center gap-2">
          <QuantityStepper value={value ?? 0} onChange={(next) => setCountEntry(item.id, next)} />
          <Button size="sm" variant="tertiary" onPress={() => setCountEntry(item.id, item.stock)}>
            <Button.Label>Soll ok</Button.Label>
          </Button>
          {value !== undefined ? (
            <Button
              isIconOnly
              size="sm"
              variant="ghost"
              accessibilityLabel="Eingabe löschen"
              onPress={() => clearCountEntry(item.id)}
            >
              <X color={danger} size={16} />
            </Button>
          ) : null}
        </View>
      </View>
    );
  };

  return (
    <View className="bg-background flex-1">
      <FlashList
        data={rows}
        renderItem={renderItem}
        keyExtractor={(item) => item.id}
        ItemSeparatorComponent={Separator}
        ListHeaderComponent={header}
        contentContainerStyle={{ padding: 16, paddingBottom: 120 }}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={
          <EmptyState
            title={filter === 'offen' ? 'Alles gezählt' : 'Keine Abweichungen'}
            description="Wechsle den Filter oder buche die Zählung auf den Bestand."
            icon={<Check color={success} size={26} />}
          />
        }
      />

      <View className="border-border bg-background flex-row gap-3 border-t p-4">
        <Button variant="ghost" className="flex-1" onPress={() => setDiscardOpen(true)}>
          <Button.Label>Verwerfen</Button.Label>
        </Button>
        <Button className="flex-1" onPress={() => setFinishOpen(true)}>
          <Button.Label>Buchen</Button.Label>
        </Button>
      </View>

      <ConfirmDialog
        isOpen={finishOpen}
        onOpenChange={setFinishOpen}
        title="Zählung buchen"
        description={`${summary.counted} gezählte Produkte werden übernommen, ${summary.deviations} davon mit Abweichung. Nicht gezählte Produkte bleiben unverändert.`}
        confirmLabel="Buchen"
        onConfirm={() => {
          const changed = finishCount();
          hapticSuccess();
          setResult(
            changed === 0
              ? 'Zählung gebucht – keine Abweichungen gefunden.'
              : `Zählung gebucht – ${changed} Bestände korrigiert.`,
          );
          setFilter('offen');
        }}
      />

      <ConfirmDialog
        isOpen={discardOpen}
        onOpenChange={setDiscardOpen}
        title="Zählung verwerfen"
        description="Alle Eingaben dieser Zählung werden gelöscht. Der Bestand bleibt wie er ist."
        confirmLabel="Verwerfen"
        destructive
        onConfirm={() => {
          discardCount();
          setResult(null);
        }}
      />
    </View>
  );
}
