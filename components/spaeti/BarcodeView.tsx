import { useMemo } from 'react';
import { Typography } from 'heroui-native';
import { View } from 'react-native';
import { barRuns, type EncodedBarcode, formatBarcodeDigits } from '@/lib/barcode';

type Props = {
  encoded: EncodedBarcode;
  moduleWidth?: number;
  height?: number;
  showDigits?: boolean;
};

type Segment = { bar: boolean; width: number };

function segmentsOf(modules: string): Segment[] {
  const runs = barRuns(modules);
  const segments: Segment[] = [];
  let cursor = 0;

  for (const run of runs) {
    if (run.start > cursor) segments.push({ bar: false, width: run.start - cursor });
    segments.push({ bar: true, width: run.width });
    cursor = run.start + run.width;
  }

  if (cursor < modules.length) segments.push({ bar: false, width: modules.length - cursor });
  return segments;
}

type PositionedSegment = Segment & { offset: number };

function withOffsets(segments: Segment[]): PositionedSegment[] {
  let offset = 0;
  return segments.map((segment) => {
    const positioned = { ...segment, offset };
    offset += segment.width;
    return positioned;
  });
}

/** Druckvorschau des Barcodes, gerendert aus Balken-Views (funktioniert auf Web und Native). */
export function BarcodeView({ encoded, moduleWidth = 2, height = 56, showDigits = true }: Props) {
  const segments = useMemo(() => withOffsets(segmentsOf(encoded.modules)), [encoded.modules]);

  return (
    <View className="items-center gap-1 self-start rounded-xl bg-white p-3">
      <View style={{ flexDirection: 'row', height }}>
        {segments.map((segment) => (
          <View
            key={segment.offset}
            style={{
              width: segment.width * moduleWidth,
              height,
              backgroundColor: segment.bar ? '#000000' : '#ffffff',
            }}
          />
        ))}
      </View>
      {showDigits ? (
        <Typography type="body-xs" style={{ color: '#000000', letterSpacing: 1.5 }}>
          {formatBarcodeDigits(encoded)}
        </Typography>
      ) : null}
    </View>
  );
}
