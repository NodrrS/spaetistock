import { useMemo } from 'react';
import { useRouter } from 'expo-router';
import { ChartNoAxesColumn, Lock, PackageCheck, TriangleAlert } from 'lucide-react-native';
import { Chip, PressableFeedback, Typography, useThemeColor } from 'heroui-native';
import { ScrollView, View } from 'react-native';
import { EmptyState } from '@/components/spaeti/EmptyState';
import { type Coverage, coverage, MIN_BASIS_DAYS, runningLow } from '@/lib/analytics';
import { formatUnits } from '@/lib/format';
import { CONTACT } from '@/lib/buildConfig';
import { PREMIUM_PRICE, usePlan } from '@/lib/plan';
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

/**
 * Was ein Free-Laden sieht. Bewusst mit einer echten Zahl aus seinen Daten: „3 Produkte
 * werden bald leer“ ist ein besseres Argument als jede Funktionsliste.
 */
function PremiumTeaser({ soon }: { soon: number }) {
  const [accent] = useThemeColor(['accent']);
  return (
    <ScrollView className="bg-background flex-1" contentContainerClassName="gap-4 p-4 pb-16">
      <View className="bg-surface border-border items-center gap-3 rounded-2xl border p-6">
        <View className="bg-accent-soft size-14 items-center justify-center rounded-full">
          <Lock color={accent} size={24} />
        </View>
        <Typography type="h5" className="text-center">
          Die Auswertung gehört zu Premium
        </Typography>
        {soon > 0 ? (
          <Typography type="body" className="text-center font-semibold">
            {soon === 1
              ? `In den nächsten ${LOOKAHEAD_DAYS} Tagen wird 1 Produkt leer.`
              : `In den nächsten ${LOOKAHEAD_DAYS} Tagen werden ${soon} Produkte leer.`}
          </Typography>
        ) : null}
        <Typography type="body-sm" className="text-muted text-center">
          Premium zeigt dir welche – und für jedes Produkt, wie viele Tage der Bestand noch reicht,
          berechnet aus deinem echten Abgang.
        </Typography>
      </View>
      <View className="bg-surface border-border gap-2 rounded-2xl border p-4">
        <Typography type="body-sm">
          Deine Daten werden schon jetzt gesammelt. Beim Freischalten siehst du sofort die letzten
          Wochen, nicht erst ab diesem Tag.
        </Typography>
        <Typography type="body-sm" className="text-muted">
          {`Premium kostet ${PREMIUM_PRICE} im Monat und bringt bis zu drei Mitarbeiter-Konten mit. Zum Freischalten melde dich bei ${CONTACT}.`}
        </Typography>
      </View>
    </ScrollView>
  );
}

export default function AuswertungScreen() {
  const router = useRouter();
  const products = useInventoryStore((state) => state.products);
  const daily = useInventoryStore((state) => state.daily);
  const [muted, warning, success] = useThemeColor(['muted', 'warning', 'success']);
  const { premium, trialUntil } = usePlan();

  const result = useMemo(() => coverage(daily, products), [daily, products]);
  const low = useMemo(() => runningLow(result, LOOKAHEAD_DAYS), [result]);

  if (!premium) {
    // Nur Produkte, die noch etwas haben – leere zeigt schon die Kachel „Nachordern“.
    return <PremiumTeaser soon={low.filter((item) => item.product.stock > 0).length} />;
  }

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
      {trialUntil ? (
        <Typography type="body-xs" className="font-semibold">
          {`Testversion bis ${new Date(trialUntil).toLocaleDateString('de-DE')} – danach gehört die Auswertung zu Premium (${PREMIUM_PRICE} im Monat).`}
        </Typography>
      ) : null}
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
