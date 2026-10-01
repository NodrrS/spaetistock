import { LinearGradient } from 'expo-linear-gradient';
import { Image, StyleSheet, View, type ViewStyle } from 'react-native';
import {
  type BaseTheme,
  DIM_LEVELS,
  useAppearanceStore,
  useResolvedAppearance,
} from '@/lib/appearance';

// Lage der Leuchtblasen hinter dem Glas. Bewusst wenige und groß, damit Text auf
// den Karten ruhig lesbar bleibt; die Unschärfe kommt im Web über `filter`.
const BLOB_SPOTS: { id: string; size: number; style: ViewStyle }[] = [
  { id: 'oben', size: 340, style: { top: -120, left: -110 } },
  { id: 'rechts', size: 380, style: { top: '38%', right: -170 } },
  { id: 'unten', size: 300, style: { bottom: -110, left: -60 } },
  { id: 'akzent', size: 160, style: { top: '58%', left: -40 } },
];

const GRADIENTS: Record<BaseTheme, [string, string, string]> = {
  dark: ['#1d0b2e', '#150a22', '#0d0718'],
  light: ['#fde7f3', '#f3e8ff', '#e6f0ff'],
};

const BLOB_OPACITY: Record<BaseTheme, number> = { dark: 0.45, light: 0.32 };

/** Hintergrund hinter allen Screens: eigenes Bild oder Verlauf mit Leuchtblasen. */
export function GlowBackground() {
  const { base, accent } = useResolvedAppearance();
  const wallpaper = useAppearanceStore((state) => state.wallpaper);
  const dim = useAppearanceStore((state) => state.wallpaperDim);

  if (wallpaper) {
    return (
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <Image
          source={{ uri: wallpaper }}
          resizeMode="cover"
          style={[StyleSheet.absoluteFill, { width: '100%', height: '100%' }]}
        />
        {/* Schleier, damit Text auf jedem Foto lesbar bleibt. */}
        <View
          style={[
            StyleSheet.absoluteFill,
            {
              backgroundColor: base === 'dark' ? '#0d0718' : '#fbf5ff',
              opacity: DIM_LEVELS[dim],
            },
          ]}
        />
      </View>
    );
  }

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <LinearGradient
        colors={GRADIENTS[base]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      {BLOB_SPOTS.map((spot, index) => (
        <View
          key={spot.id}
          style={[
            styles.blob,
            spot.style,
            {
              width: spot.size,
              height: spot.size,
              borderRadius: spot.size / 2,
              backgroundColor: accent.blobs[index],
              opacity: BLOB_OPACITY[base],
            },
          ]}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  blob: {
    position: 'absolute',
    filter: 'blur(70px)',
  },
});
