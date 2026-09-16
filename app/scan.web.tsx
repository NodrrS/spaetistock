import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'expo-router';
import { BrowserMultiFormatReader, type IScannerControls } from '@zxing/browser';
import { BarcodeFormat, DecodeHintType } from '@zxing/library';
import { Camera, ScanLine } from 'lucide-react-native';
import { Button, SearchField, Typography, useThemeColor } from 'heroui-native';
import { ScrollView, View } from 'react-native';
import { EmptyState } from '@/components/spaeti/EmptyState';
import { ProductRow } from '@/components/spaeti/ProductRow';
import { useInventoryStore } from '@/lib/store';

type CameraState = 'starting' | 'scanning' | 'denied' | 'unsupported' | 'error';

const FORMATS = [
  BarcodeFormat.QR_CODE,
  BarcodeFormat.EAN_13,
  BarcodeFormat.EAN_8,
  BarcodeFormat.UPC_A,
  BarcodeFormat.UPC_E,
  BarcodeFormat.CODE_128,
  BarcodeFormat.CODE_39,
  BarcodeFormat.DATA_MATRIX,
];

function cameraSupported(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    typeof navigator.mediaDevices?.getUserMedia === 'function' &&
    (typeof window === 'undefined' || window.isSecureContext)
  );
}

/**
 * Browser-Variante des Scanners: liest QR-Codes und EAN-Barcodes über die
 * Handykamera (ZXing, rein in JavaScript, läuft auch offline). Darunter bleibt
 * die manuelle Eingabe als Ausweg, wenn keine Kamera verfügbar ist.
 */
export default function ScanWebScreen() {
  const router = useRouter();
  const products = useInventoryStore((state) => state.products);
  const [muted] = useThemeColor(['muted']);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const lockedRef = useRef(false);
  // Einmal beim Mount entschieden, damit der Reader nicht bei jedem Statuswechsel neu startet.
  const supported = useRef(cameraSupported()).current;
  const [camera, setCamera] = useState<CameraState>(supported ? 'starting' : 'unsupported');
  const [unknown, setUnknown] = useState<string | null>(null);
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (!supported) return undefined;
    const video = videoRef.current;
    if (!video) return undefined;

    const hints = new Map<DecodeHintType, unknown>();
    hints.set(DecodeHintType.POSSIBLE_FORMATS, FORMATS);
    hints.set(DecodeHintType.TRY_HARDER, true);
    const reader = new BrowserMultiFormatReader(hints, { delayBetweenScanAttempts: 250 });

    let controls: IScannerControls | null = null;
    let cancelled = false;

    reader
      .decodeFromConstraints(
        { audio: false, video: { facingMode: { ideal: 'environment' } } },
        video,
        (result) => {
          if (!result || lockedRef.current) return;
          const text = result.getText().trim();
          if (text.length === 0) return;
          lockedRef.current = true;

          const product = useInventoryStore
            .getState()
            .products.find((item) => item.barcode === text);
          if (product) {
            router.replace({ pathname: '/produkt/[id]', params: { id: product.id } });
            return;
          }
          setUnknown(text);
        },
      )
      .then((started) => {
        if (cancelled) {
          started.stop();
          return;
        }
        controls = started;
        setCamera('scanning');
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        const name = error instanceof Error ? error.name : '';
        setCamera(
          name === 'NotAllowedError' || name === 'SecurityError'
            ? 'denied'
            : name === 'NotFoundError' || name === 'OverconstrainedError'
              ? 'unsupported'
              : 'error',
        );
      });

    return () => {
      cancelled = true;
      controls?.stop();
    };
  }, [supported, router]);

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
    lockedRef.current = false;
  };

  const cameraHint =
    camera === 'denied'
      ? 'Kamerazugriff wurde abgelehnt. Erlaube ihn in den Browser-Einstellungen für diese Seite oder gib den Code unten ein.'
      : camera === 'unsupported'
        ? 'Auf diesem Gerät steht keine Kamera zur Verfügung. Gib den Code unten ein.'
        : camera === 'error'
          ? 'Die Kamera konnte nicht gestartet werden. Gib den Code unten ein.'
          : camera === 'starting'
            ? 'Kamera wird gestartet …'
            : 'QR-Code oder Barcode in den Rahmen halten.';

  return (
    <View className="bg-background flex-1">
      <ScrollView contentContainerClassName="gap-4 p-4 pb-8" keyboardShouldPersistTaps="handled">
        <View className="overflow-hidden rounded-2xl bg-black" style={{ aspectRatio: 3 / 4 }}>
          {camera === 'unsupported' ? (
            <View className="flex-1 items-center justify-center">
              <Camera color="#ffffff" size={32} />
            </View>
          ) : (
            <video
              ref={videoRef}
              muted
              autoPlay
              playsInline
              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
            />
          )}
        </View>

        <Typography type="body-sm" className="text-muted text-center">
          {cameraHint}
        </Typography>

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
