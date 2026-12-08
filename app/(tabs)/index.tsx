import { useMemo, useState } from 'react';
import { FlashList } from '@shopify/flash-list';
import { useRouter } from 'expo-router';
import { AlertTriangle, Package, Plus, ScanLine, Wallet } from 'lucide-react-native';
import { Button, Chip, SearchField, Typography, useThemeColor } from 'heroui-native';
import { View } from 'react-native';
import { CategoryFilter } from '@/components/spaeti/CategoryFilter';
import { EmptyState } from '@/components/spaeti/EmptyState';
import { ProductRow } from '@/components/spaeti/ProductRow';
import { StatTile } from '@/components/spaeti/StatTile';
import { InfoBanner } from '@/components/spaeti/ConfirmDialog';
import { useCanWrite, usePlan } from '@/lib/plan';
import { formatEuro } from '@/lib/format';
import { useInventoryStore } from '@/lib/store';
import { type Category, CATEGORIES, type Product, stockLevel } from '@/lib/types';

const severity: Record<ReturnType<typeof stockLevel>, number> = { leer: 0, niedrig: 1, ok: 2 };

function Separator() {
  return <View className="h-2" />;
}

export default function BestandScreen() {
  const router = useRouter();
  const products = useInventoryStore((state) => state.products);
  const adjustStock = useInventoryStore((state) => state.adjustStock);
  const seedDemoData = useInventoryStore((state) => state.seedDemoData);

  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<Category | 'alle'>('alle');
  const [onlyLow, setOnlyLow] = useState(false);
  const [sort, setSort] = useState<'kritisch' | 'name'>('kritisch');

  const [accentForeground, warning] = useThemeColor(['accent-foreground', 'warning']);
  const [muted] = useThemeColor(['muted']);

  const counts = useMemo(() => {
    const result: Partial<Record<Category | 'alle', number>> = { alle: products.length };
    for (const key of CATEGORIES) {
      result[key] = products.filter((product) => product.category === key).length;
    }
    return result;
  }, [products]);

  const stats = useMemo(() => {
    const low = products.filter((product) => stockLevel(product) !== 'ok').length;
    const empty = products.filter((product) => product.stock <= 0).length;
    const value = products.reduce((sum, product) => sum + product.stock * product.purchasePrice, 0);
    return { low, empty, value };
  }, [products]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const list = products.filter((product) => {
      if (category !== 'alle' && product.category !== category) return false;
      if (onlyLow && stockLevel(product) === 'ok') return false;
      if (needle.length === 0) return true;
      return (
        product.name.toLowerCase().includes(needle) ||
        product.supplier.toLowerCase().includes(needle) ||
        (product.barcode ?? '').includes(needle)
      );
    });

    return [...list].sort((a, b) => {
      if (sort === 'kritisch') {
        const diff = severity[stockLevel(a)] - severity[stockLevel(b)];
        if (diff !== 0) return diff;
      }
      return a.name.localeCompare(b.name, 'de');
    });
  }, [products, category, onlyLow, query, sort]);

  const canWrite = useCanWrite();
  const { memberLimit } = usePlan();
  const openAnalytics = () => router.push('/auswertung');

  const header = (
    <View className="gap-4 pb-3">
      {canWrite ? null : (
        <InfoBanner
          tone="warning"
          message={
            memberLimit === 0
              ? 'Nur lesen: Im Free-Paket bucht nur der Inhaber. Bitte den Inhaber fragen.'
              : 'Nur lesen: Das Team ist größer als das Paket erlaubt. Bitte den Inhaber fragen.'
          }
        />
      )}
      <View className="flex-row items-center gap-2">
        <View className="flex-1">
          <SearchField value={query} onChange={setQuery}>
            <SearchField.Group>
              <SearchField.SearchIcon />
              <SearchField.Input placeholder="Produkt, Lieferant oder Barcode" />
              <SearchField.ClearButton />
            </SearchField.Group>
          </SearchField>
        </View>
        <Button
          isIconOnly
          size="md"
          variant="secondary"
          accessibilityLabel="Barcode scannen"
          onPress={() => router.push('/scan')}
        >
          <ScanLine color={muted} size={20} />
        </Button>
      </View>

      <View className="flex-row gap-3">
        <StatTile
          label="Produkte"
          onPress={openAnalytics}
          accessibilityLabel="Produkte – Auswertung öffnen"
          value={String(products.length)}
          icon={<Package color={muted} size={14} />}
        />
        <StatTile
          label="Nachordern"
          onPress={openAnalytics}
          accessibilityLabel="Nachordern – Auswertung öffnen"
          value={String(stats.low)}
          hint={stats.empty > 0 ? `${stats.empty} leer` : 'alles da'}
          tone={stats.low > 0 ? 'warning' : 'success'}
          icon={<AlertTriangle color={warning} size={14} />}
        />
        <StatTile
          label="Warenwert"
          onPress={openAnalytics}
          accessibilityLabel="Warenwert – Auswertung öffnen"
          value={formatEuro(stats.value)}
          hint="Einkauf"
          icon={<Wallet color={muted} size={14} />}
        />
      </View>

      <View className="-mx-4">
        <CategoryFilter value={category} onChange={setCategory} counts={counts} />
      </View>

      <View className="flex-row items-center gap-2">
        <Chip
          size="sm"
          variant={onlyLow ? 'primary' : 'secondary'}
          color={onlyLow ? 'warning' : 'default'}
          onPress={() => setOnlyLow((value) => !value)}
        >
          <Chip.Label>Nur knapp</Chip.Label>
        </Chip>
        <Chip
          size="sm"
          variant="secondary"
          onPress={() => setSort((value) => (value === 'kritisch' ? 'name' : 'kritisch'))}
        >
          <Chip.Label>{sort === 'kritisch' ? 'Knapp zuerst' : 'A–Z'}</Chip.Label>
        </Chip>
        <Typography type="body-xs" className="text-muted ml-auto">
          {filtered.length} Treffer
        </Typography>
      </View>
    </View>
  );

  const renderItem = ({ item }: { item: Product }) => (
    <ProductRow
      product={item}
      onPress={() => router.push({ pathname: '/produkt/[id]', params: { id: item.id } })}
      onAdjust={(delta) => adjustStock(item.id, delta, 'korrektur')}
    />
  );

  return (
    <View className="bg-background flex-1">
      <FlashList
        data={filtered}
        renderItem={renderItem}
        keyExtractor={(item) => item.id}
        ItemSeparatorComponent={Separator}
        ListHeaderComponent={header}
        contentContainerStyle={{ padding: 16, paddingBottom: 112 }}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={
          products.length === 0 ? (
            <EmptyState
              title="Noch kein Sortiment"
              description="Lade das Berliner Späti-Demosortiment oder lege dein erstes Produkt an."
              icon={<Package color={muted} size={26} />}
              actionLabel="Demo-Sortiment laden"
              onAction={seedDemoData}
            />
          ) : (
            <EmptyState
              title="Keine Treffer"
              description="Andere Kategorie wählen oder Suche zurücksetzen."
              icon={<Package color={muted} size={26} />}
            />
          )
        }
      />

      <Button
        size="lg"
        className="absolute right-4 bottom-5"
        onPress={() => router.push('/produkt/neu')}
      >
        <Plus color={accentForeground} size={18} />
        <Button.Label>Produkt</Button.Label>
      </Button>
    </View>
  );
}
