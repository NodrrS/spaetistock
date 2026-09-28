import { useMemo } from 'react';
import { useRouter } from 'expo-router';
import { ChartNoAxesColumn, PackageCheck, TriangleAlert } from 'lucide-react-native';
import { Chip, PressableFeedback, Typography, useThemeColor } from 'heroui-native';
import { ScrollView, View } from 'react-native';
import { EmptyState } from '@/components/spaeti/EmptyState';
import { type Coverage, coverage, MIN_BASIS_DAYS, runningLow } from '@/lib/analytics';
import { formatUnits } from '@/lib/format';
import { useInventoryStore } from '@/lib/store';

/** So weit voraus schaut „Wird bald leer“ – etwa eine Lieferwoche. */
const LOOKAHEAD_DAYS = 7;

function formatPerDay(value: number): string {
  return value.toLocaleString('de-DE', { maximumFractionDigits: 1 });
}

/** Angezeigte Resttage – Text und Farbe hängen beide daran, damit „~2 Tage“ nie mal rot, mal orange ist. */
function shownDays(item: Coverage): number {
  return item.product.stock <= 0 ? 0 : Math.round(item.daysLeft ?? 0);
}

function daysLeftLabel(item: Coverage): string {
  if (item.product.stock <= 0) return 'leer';
  const days = shownDays(item);
  if (days < 1) return 'reicht keinen Tag mehr';
  return days === 1 ? 'reicht noch ~1 Tag' : `reicht noch ~${days} Tage`;
}

export default function AuswertungScreen() {
  const router = useRouter();
  const products = useInventoryStore((state) => state.products);
  const daily = useInventoryStore((state) => state.daily);
  const [muted, warning, success] = useThemeColor(['muted', 'warning', 'success']);

  const result = useMemo(() => coverage(daily, products), [daily, products]);
  const low = useMemo(() => runningLow(result, LOOKAHEAD_DAYS), [result]);

  if (result.basisDays === 0) {
    return (
      <View className="bg-background flex-1 justify-center">
        <EmptyState
          title="Noch keine Daten"
          description="Die Auswertung füllt sich von selbst mit jeder Buchung – Verkauf, Lieferung, das schnelle − in der Liste und jede Inventur."
          icon={<ChartNoAxesColumn color={muted} size={26} />}
        />
      </View>
    );
  }

  return (
    <ScrollView className="bg-background flex-1" contentContainerClassName="gap-4 p-4 pb-16">
      <Typography type="body-xs" className="text-muted">
        {result.basisDays < MIN_BASIS_DAYS
          ? `Datenbasis erst ${result.basisDays} ${result.basisDays === 1 ? 'Tag' : 'Tage'} – die Zahlen werden mit jedem Tag genauer.`
          : `Ø Abgang der letzten ${result.basisDays} Tage – das schnelle −, Verkäufe, Schwund und Inventur-Differenzen zusammen.`}
      </Typography>

      <View className="bg-surface border-border gap-3 rounded-2xl border p-4">
        <View className="flex-row items-center gap-2">
          <TriangleAlert color={warning} size={18} />
          <Typography type="h5" className="flex-1">
            Wird bald leer
          </Typography>
          <Typography type="body-xs" className="text-muted">
            {`nächste ${LOOKAHEAD_DAYS} Tage`}
          </Typography>
        </View>

        {low.length === 0 ? (
          <View className="flex-row items-center gap-2 py-2">
            <PackageCheck color={success} size={18} />
            <Typography type="body-sm" className="text-muted flex-1">
              {`Nichts wird in den nächsten ${LOOKAHEAD_DAYS} Tagen knapp.`}
            </Typography>
          </View>
        ) : (
          low.map((item) => (
            <PressableFeedback
              key={item.product.id}
              accessibilityRole="button"
              onPress={() =>
                router.push({ pathname: '/produkt/[id]', params: { id: item.product.id } })
              }
              className="border-border flex-row items-center gap-3 border-t pt-3"
            >
              <View className="flex-1 gap-0.5">
                <Typography type="body-sm" numberOfLines={1} className="font-medium">
                  {item.product.name}
                </Typography>
                <Typography type="body-xs" className="text-muted">
                  {item.perDay > 0
                    ? `${formatUnits(item.product.stock, item.product.unit)} da · Ø ${formatPerDay(item.perDay)}/Tag`
                    : `${formatUnits(item.product.stock, item.product.unit)} da`}
                </Typography>
              </View>
              <Chip size="sm" variant="soft" color={shownDays(item) <= 2 ? 'danger' : 'warning'}>
                <Chip.Label>{daysLeftLabel(item)}</Chip.Label>
              </Chip>
            </PressableFeedback>
          ))
        )}
      </View>
    </ScrollView>
  );
}
