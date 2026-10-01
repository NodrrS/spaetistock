import { useState } from 'react';
import { Check, ImageMinus, ImagePlus, Moon, Palette, Sun } from 'lucide-react-native';
import { Button, Chip, Separator, Typography, useThemeColor } from 'heroui-native';
import { Image, Pressable, View } from 'react-native';
import { InfoBanner } from './ConfirmDialog';
import {
  ACCENT_IDS,
  ACCENTS,
  type ThemeMode,
  useAppearanceStore,
  type WallpaperDim,
} from '@/lib/appearance';
import { hapticTap } from '@/lib/haptics';
import { pickWallpaper } from '@/lib/wallpaper';

const MODES: { value: ThemeMode; label: string }[] = [
  { value: 'dark', label: 'Dunkel' },
  { value: 'light', label: 'Hell' },
  { value: 'custom', label: 'Eigenes' },
];

const DIMS: { value: WallpaperDim; label: string }[] = [
  { value: 'leicht', label: 'Leicht' },
  { value: 'mittel', label: 'Mittel' },
  { value: 'stark', label: 'Stark' },
];

/** Einstellungen → Aussehen: Theme, eigene Farbe, Hintergrundbild. */
export function AppearanceSection() {
  const mode = useAppearanceStore((state) => state.mode);
  const customBase = useAppearanceStore((state) => state.customBase);
  const customAccent = useAppearanceStore((state) => state.customAccent);
  const wallpaper = useAppearanceStore((state) => state.wallpaper);
  const wallpaperDim = useAppearanceStore((state) => state.wallpaperDim);
  const setMode = useAppearanceStore((state) => state.setMode);
  const setCustomBase = useAppearanceStore((state) => state.setCustomBase);
  const setCustomAccent = useAppearanceStore((state) => state.setCustomAccent);
  const setWallpaper = useAppearanceStore((state) => state.setWallpaper);
  const setWallpaperDim = useAppearanceStore((state) => state.setWallpaperDim);

  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [muted, foreground, accentForeground] = useThemeColor([
    'muted',
    'foreground',
    'accent-foreground',
  ]);

  const chooseWallpaper = async () => {
    setError(null);
    setBusy(true);
    try {
      const uri = await pickWallpaper();
      if (uri) await setWallpaper(uri);
    } catch {
      setError('Das Bild ließ sich nicht speichern. Ein kleineres Foto versuchen.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View className="bg-surface border-border gap-4 rounded-2xl border p-4">
      <View className="flex-row items-center gap-2">
        <Palette color={muted} size={18} />
        <Typography type="h5">Aussehen</Typography>
      </View>

      <View className="flex-row gap-2">
        {MODES.map((option) => (
          <Chip
            key={option.value}
            size="md"
            variant={mode === option.value ? 'primary' : 'secondary'}
            color={mode === option.value ? 'accent' : 'default'}
            onPress={() => {
              hapticTap();
              setMode(option.value);
            }}
          >
            <Chip.Label>{option.label}</Chip.Label>
          </Chip>
        ))}
      </View>

      {mode === 'custom' ? (
        <View className="gap-3">
          <Typography type="body-sm" className="font-semibold">
            Grundton
          </Typography>
          <View className="flex-row gap-2">
            <Chip
              size="sm"
              variant={customBase === 'dark' ? 'primary' : 'secondary'}
              color={customBase === 'dark' ? 'accent' : 'default'}
              onPress={() => setCustomBase('dark')}
            >
              <Moon color={customBase === 'dark' ? accentForeground : foreground} size={14} />
              <Chip.Label>Dunkel</Chip.Label>
            </Chip>
            <Chip
              size="sm"
              variant={customBase === 'light' ? 'primary' : 'secondary'}
              color={customBase === 'light' ? 'accent' : 'default'}
              onPress={() => setCustomBase('light')}
            >
              <Sun color={customBase === 'light' ? accentForeground : foreground} size={14} />
              <Chip.Label>Hell</Chip.Label>
            </Chip>
          </View>

          <Typography type="body-sm" className="font-semibold">
            {`Farbe · ${ACCENTS[customAccent].label}`}
          </Typography>
          <View className="flex-row flex-wrap gap-3">
            {ACCENT_IDS.map((id) => {
              const active = id === customAccent;
              return (
                <Pressable
                  key={id}
                  accessibilityRole="button"
                  accessibilityLabel={`Farbe ${ACCENTS[id].label}`}
                  accessibilityState={{ selected: active }}
                  onPress={() => {
                    hapticTap();
                    setCustomAccent(id);
                  }}
                  className="size-11 items-center justify-center rounded-full border-2"
                  style={{
                    backgroundColor: ACCENTS[id].swatch,
                    borderColor: active ? foreground : 'transparent',
                    boxShadow: `0 6px 18px -4px ${ACCENTS[id].swatch}`,
                  }}
                >
                  {active ? <Check color="#1a1024" size={20} strokeWidth={3} /> : null}
                </Pressable>
              );
            })}
          </View>
        </View>
      ) : null}

      <Separator />

      <View className="gap-3">
        <Typography type="body-sm" className="font-semibold">
          Hintergrundbild
        </Typography>

        {wallpaper ? (
          <View className="flex-row items-center gap-3">
            <Image
              source={{ uri: wallpaper }}
              resizeMode="cover"
              className="border-border rounded-xl border"
              style={{ width: 56, height: 96 }}
            />
            <View className="flex-1 gap-2">
              <Typography type="body-xs" className="text-muted">
                Schleier über dem Bild
              </Typography>
              <View className="flex-row flex-wrap gap-2">
                {DIMS.map((option) => (
                  <Chip
                    key={option.value}
                    size="sm"
                    variant={wallpaperDim === option.value ? 'primary' : 'secondary'}
                    color={wallpaperDim === option.value ? 'accent' : 'default'}
                    onPress={() => setWallpaperDim(option.value)}
                  >
                    <Chip.Label>{option.label}</Chip.Label>
                  </Chip>
                ))}
              </View>
            </View>
          </View>
        ) : (
          <Typography type="body-xs" className="text-muted">
            Ein eigenes Foto hinter der ganzen App – wie beim Chat-Hintergrund. Es bleibt nur auf
            diesem Gerät.
          </Typography>
        )}

        {error ? <InfoBanner tone="warning" message={error} /> : null}

        <View className="flex-row gap-2">
          <Button
            variant="secondary"
            className="flex-1"
            isDisabled={busy}
            onPress={() => void chooseWallpaper()}
          >
            <ImagePlus color={muted} size={18} />
            <Button.Label>{wallpaper ? 'Anderes Bild' : 'Bild wählen'}</Button.Label>
          </Button>
          {wallpaper ? (
            <Button
              variant="secondary"
              isIconOnly
              accessibilityLabel="Hintergrundbild entfernen"
              onPress={() => void setWallpaper(null)}
            >
              <ImageMinus color={muted} size={18} />
            </Button>
          ) : null}
        </View>
      </View>
    </View>
  );
}
