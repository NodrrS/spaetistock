import { useEffect, useRef, useState } from 'react';
import { BrowserMultiFormatReader, type IScannerControls } from '@zxing/browser';
import { BarcodeFormat, DecodeHintType } from '@zxing/library';
import { Camera } from 'lucide-react-native';
import { Typography } from 'heroui-native';
import { View } from 'react-native';

type CameraState = 'starting' | 'scanning' | 'denied' | 'unsupported' | 'error';

const ALL_FORMATS = [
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

export type CodeScannerProps = {
  /** Gelesener Code. Danach pausiert der Scanner, bis `paused` wieder false wird. */
  onCode: (text: string) => void;
  /** Solange true, werden keine weiteren Codes gemeldet (z. B. während eine Meldung steht). */
  paused?: boolean;
  /** Nur QR-Codes (Einladung) oder alle Barcodes (Produkte). */
  only?: 'qr';
  /** Text unter dem Bild, solange die Kamera läuft. */
  hint?: string;
};

/**
 * Kamera mit Code-Erkennung im Browser (ZXing, rein in JavaScript, läuft auch offline).
 * Kann die Kamera nicht starten, steht darunter, warum – der Aufrufer bietet dann eine
 * Eingabe von Hand an.
 */
export function CodeScanner({ onCode, paused = false, only, hint }: CodeScannerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const pausedRef = useRef(paused);
  const onCodeRef = useRef(onCode);
  // Einmal beim Mount entschieden, damit der Reader nicht bei jedem Statuswechsel neu startet.
  const supported = useRef(cameraSupported()).current;
  const [camera, setCamera] = useState<CameraState>(supported ? 'starting' : 'unsupported');

  useEffect(() => {
    pausedRef.current = paused;
    onCodeRef.current = onCode;
  }, [paused, onCode]);

  useEffect(() => {
    if (!supported) return undefined;
    const video = videoRef.current;
    if (!video) return undefined;

    const hints = new Map<DecodeHintType, unknown>();
    hints.set(
      DecodeHintType.POSSIBLE_FORMATS,
      only === 'qr' ? [BarcodeFormat.QR_CODE] : ALL_FORMATS,
    );
    hints.set(DecodeHintType.TRY_HARDER, true);
    const reader = new BrowserMultiFormatReader(hints, { delayBetweenScanAttempts: 250 });

    let controls: IScannerControls | null = null;
    let cancelled = false;

    reader
      .decodeFromConstraints(
        { audio: false, video: { facingMode: { ideal: 'environment' } } },
        video,
        (result) => {
          if (!result || pausedRef.current) return;
          const text = result.getText().trim();
          if (text.length === 0) return;
          pausedRef.current = true;
          onCodeRef.current(text);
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
  }, [supported, only]);

  const cameraHint =
    camera === 'denied'
      ? 'Kamerazugriff wurde abgelehnt. Erlaube ihn in den Browser-Einstellungen für diese Seite oder gib den Code unten ein.'
      : camera === 'unsupported'
        ? 'Auf diesem Gerät steht keine Kamera zur Verfügung. Gib den Code unten ein.'
        : camera === 'error'
          ? 'Die Kamera konnte nicht gestartet werden. Gib den Code unten ein.'
          : camera === 'starting'
            ? 'Kamera wird gestartet …'
            : (hint ?? 'QR-Code oder Barcode in den Rahmen halten.');

  return (
    <View className="gap-3">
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
    </View>
  );
}
