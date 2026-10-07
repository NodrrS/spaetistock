import { useMemo } from 'react';
import { QRCodeDecoderErrorCorrectionLevel, QRCodeEncoder } from '@zxing/library';
import { View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';

/** Ruhezone um den Code in Modulen – ohne sie lesen manche Kameras schlecht. */
const QUIET = 4;

/** Pfad aller dunklen Module, ein Rechteck je Modul. */
function qrPath(text: string): { size: number; d: string } {
  const matrix = QRCodeEncoder.encode(text, QRCodeDecoderErrorCorrectionLevel.M).getMatrix();
  const width = matrix.getWidth();
  let d = '';
  for (let y = 0; y < width; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (matrix.get(x, y) === 1) d += `M${x + QUIET},${y + QUIET}h1v1h-1z`;
    }
  }
  return { size: width + QUIET * 2, d };
}

/** QR-Code als SVG, schwarz auf weiß (auch im dunklen Design – sonst liest ihn keine Kamera). */
export function QrView({ value, size = 220 }: { value: string; size?: number }) {
  const { size: modules, d } = useMemo(() => qrPath(value), [value]);
  return (
    <View className="items-center">
      <View className="overflow-hidden rounded-xl" style={{ width: size, height: size }}>
        <Svg width={size} height={size} viewBox={`0 0 ${modules} ${modules}`}>
          <Rect x={0} y={0} width={modules} height={modules} fill="#ffffff" />
          <Path d={d} fill="#000000" />
        </Svg>
      </View>
    </View>
  );
}
