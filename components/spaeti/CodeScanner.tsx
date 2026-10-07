import { useEffect, useRef } from 'react';
import { type BarcodeScanningResult, CameraView, useCameraPermissions } from 'expo-camera';
import { Camera } from 'lucide-react-native';
import { Typography, useThemeColor } from 'heroui-native';
import { View } from 'react-native';
import { EmptyState } from '@/components/spaeti/EmptyState';
import type { CodeScannerProps } from './CodeScanner.web';

export type { CodeScannerProps } from './CodeScanner.web';

/** Kamera mit Code-Erkennung für die native App (expo-camera). Gegenstück zur Browser-Variante. */
export function CodeScanner({ onCode, paused = false, only, hint }: CodeScannerProps) {
  const [permission, requestPermission] = useCameraPermissions();
  const [muted] = useThemeColor(['muted']);
  const pausedRef = useRef(paused);

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  if (!permission) return <View style={{ aspectRatio: 3 / 4 }} />;

  if (!permission.granted) {
    return (
      <EmptyState
        title="Kamera freigeben"
        description="Zum Scannen braucht die App Zugriff auf die Kamera."
        icon={<Camera color={muted} size={26} />}
        actionLabel="Zugriff erlauben"
        onAction={() => void requestPermission()}
      />
    );
  }

  const handleScan = ({ data }: BarcodeScanningResult) => {
    if (pausedRef.current) return;
    pausedRef.current = true;
    onCode(data.trim());
  };

  return (
    <View className="gap-3">
      <View className="overflow-hidden rounded-2xl bg-black" style={{ aspectRatio: 3 / 4 }}>
        <CameraView
          style={{ flex: 1 }}
          facing="back"
          barcodeScannerSettings={{
            barcodeTypes:
              only === 'qr'
                ? ['qr']
                : ['qr', 'ean13', 'ean8', 'upc_a', 'upc_e', 'code128', 'code39', 'datamatrix'],
          }}
          onBarcodeScanned={handleScan}
        />
      </View>
      <Typography type="body-sm" className="text-muted text-center">
        {hint ?? 'Code in den Rahmen halten.'}
      </Typography>
    </View>
  );
}
