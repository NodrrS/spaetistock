import { useMemo, useState } from 'react';
import { useRouter } from 'expo-router';
import { ScanLine } from 'lucide-react-native';
import { Button, SearchField, Typography, useThemeColor } from 'heroui-native';
import { ScrollView, View } from 'react-native';
import { CodeScanner } from '@/components/spaeti/CodeScanner';
import { EmptyState } from '@/components/spaeti/EmptyState';
import { ProductRow } from '@/components/spaeti/ProductRow';
import { parseInviteCode } from '@/lib/cloud/invite';
import { useSession } from '@/lib/cloud/session';
import { useInventoryStore } from '@/lib/store';

/**
 * Browser-Variante des Scanners: liest QR-Codes und EAN-Barcodes über die
 * Handykamera (ZXing, rein in JavaScript, läuft auch offline). Darunter bleibt
 * die manuelle Eingabe als Ausweg, wenn keine Kamera verfügbar ist.
 */
export default function ScanWebScreen() {
  const router = useRouter();
  const products = useInventoryStore((state) => state.products);
  const shopName = useSession((state) => state.shop?.name);
  const [muted] = useThemeColor(['muted']);

  const [unknown, setUnknown] = useState<string | null>(null);
  const [invite, setInvite] = useState(false);
  const [query, setQuery] = useState('');

  const handleCode = (text: string) => {
    const product = useInventoryStore.getState().products.find((item) => item.barcode === text);
    if (product) {
      router.replace({ pathname: '/produkt/[id]', params: { id: product.id } });
      return;
    }
    // Ein Einladungscode hier heißt: Dieses Gerät ist schon im Laden.
    if (parseInviteCode(text) && /beitreten/.test(text)) {
      setInvite(true);
      return;
    }
    setUnknown(text);
  };

  const matches = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (needle.length === 0) return [];
    return products
      .filter(
        (product) =>
          (product.barcode ?? '').includes(needle) || product.name.toLowerCase().includes(needle),
      )
      .slice(0, 20);
  }, [products, query]);

  const resumeScan = () => {
    setUnknown(null);
    setInvite(false);
  };

  return (
    <View className="bg-background flex-1">
      <ScrollView contentContainerClassName="gap-4 p-4 pb-8" keyboardShouldPersistTaps="handled">
        <CodeScanner onCode={handleCode} paused={unknown !== null || invite} />

        {invite ? (
          <View className="bg-accent-soft gap-3 rounded-2xl p-4">
            <Typography type="body-sm">
              {`Das ist ein Einladungscode. Dieses Gerät gehört schon zu ${shopName ?? 'einem Laden'} – hier gibt es nichts zu tun.`}
            </Typography>
            <Button variant="secondary" onPress={resumeScan}>
              <Button.Label>Weiter scannen</Button.Label>
            </Button>
          </View>
        ) : null}

        {unknown ? (
          <View className="bg-accent-soft gap-3 rounded-2xl p-4">
            <Typography type="body-sm">
              {`Code ${unknown} ist noch keinem Produkt zugeordnet.`}
            </Typography>
            <View className="flex-row gap-3">
              <Button variant="secondary" className="flex-1" onPress={resumeScan}>
                <Button.Label>Weiter scannen</Button.Label>
              </Button>
              <Button
                className="flex-1"
                onPress={() =>
                  router.replace({ pathname: '/produkt/neu', params: { barcode: unknown } })
                }
              >
                <Button.Label>Produkt anlegen</Button.Label>
              </Button>
            </View>
          </View>
        ) : null}

        <SearchField value={query} onChange={setQuery}>
          <SearchField.Group>
            <SearchField.SearchIcon />
            <SearchField.Input placeholder="Oder Nummer / Produktname eingeben" />
            <SearchField.ClearButton />
          </SearchField.Group>
        </SearchField>

        {query.trim().length === 0 ? null : matches.length === 0 ? (
          <EmptyState
            title="Kein Treffer"
            description="Kein Produkt mit dieser Nummer. Du kannst es neu anlegen."
            icon={<ScanLine color={muted} size={26} />}
            actionLabel="Produkt anlegen"
            onAction={() =>
              router.replace({ pathname: '/produkt/neu', params: { barcode: query.trim() } })
            }
          />
        ) : (
          <View className="gap-2">
            {matches.map((product) => (
              <ProductRow
                key={product.id}
                product={product}
                onPress={() =>
                  router.replace({ pathname: '/produkt/[id]', params: { id: product.id } })
                }
              />
            ))}
          </View>
        )}
      </ScrollView>
    </View>
  );
}
