import { useState } from 'react';
import { type BarcodeScanningResult, CameraView, useCameraPermissions } from 'expo-camera';
import { useRouter } from 'expo-router';
import { Camera } from 'lucide-react-native';
import { Button, Typography, useThemeColor } from 'heroui-native';
import { View } from 'react-native';
import { EmptyState } from '@/components/spaeti/EmptyState';
import { hapticSuccess, hapticWarning } from '@/lib/haptics';
import { useInventoryStore } from '@/lib/store';

export default function ScanScreen() {
  const router = useRouter();
  const [permission, requestPermission] = useCameraPermissions();
  const products = useInventoryStore((state) => state.products);
  const [unknown, setUnknown] = useState<string | null>(null);
  const [locked, setLocked] = useState(false);
  const [muted] = useThemeColor(['muted']);

  const handleScan = ({ data }: BarcodeScanningResult) => {
    if (locked) return;
    setLocked(true);
    const product = products.find((item) => item.barcode === data);
    if (product) {
      hapticSuccess();
      router.replace({ pathname: '/produkt/[id]', params: { id: product.id } });
      return;
    }
    hapticWarning();
    setUnknown(data);
  };

  if (!permission) {
    return <View className="bg-background flex-1" />;
  }

  if (!permission.granted) {
    return (
      <View className="bg-background flex-1 justify-center">
        <EmptyState
          title="Kamera freigeben"
          description="Für das Scannen von Barcodes braucht die App Zugriff auf die Kamera."
          icon={<Camera color={muted} size={26} />}
          actionLabel="Zugriff erlauben"
          onAction={() => void requestPermission()}
        />
      </View>
    );
  }

  return (
    <View className="bg-background flex-1">
      <CameraView
        style={{ flex: 1 }}
        facing="back"
        barcodeScannerSettings={{
          barcodeTypes: [
            'qr',
            'ean13',
            'ean8',
            'upc_a',
            'upc_e',
            'code128',
            'code39',
            'datamatrix',
          ],
        }}
        onBarcodeScanned={handleScan}
      />

      <View className="gap-3 p-4">
        {unknown ? (
          <>
            <Typography type="body-sm">
              {`Barcode ${unknown} ist noch keinem Produkt zugeordnet.`}
            </Typography>
            <View className="flex-row gap-3">
              <Button
                variant="secondary"
                className="flex-1"
                onPress={() => {
                  setUnknown(null);
                  setLocked(false);
                }}
              >
                <Button.Label>Weiter scannen</Button.Label>
              </Button>
              <Button
                className="flex-1"
                onPress={() =>
                  router.replace({ pathname: '/produkt/neu', params: { barcode: unknown } })
                }
              >
                <Button.Label>Anlegen</Button.Label>
              </Button>
            </View>
          </>
        ) : (
          <Typography type="body-sm" className="text-muted text-center">
            Barcode in den Rahmen halten – bekannte Artikel öffnen sich automatisch.
          </Typography>
        )}
      </View>
    </View>
  );
}
