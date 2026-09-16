import { ChevronLeft, X } from 'lucide-react-native';
import { useThemeColor } from 'heroui-native';
import { Pressable } from 'react-native';
import { type Href } from 'expo-router';
import { goBackOrReplace } from '@/lib/navigation';

type Props = {
  /** 'back' für normale Unterseiten (Pfeil), 'close' für Formulare/Modale (X). */
  variant?: 'back' | 'close';
  /** Wohin, falls es keinen vorherigen Bildschirm gibt (z. B. nach Neuladen). */
  fallback?: Href;
  /** Überschreibt die Navigation, z. B. um nur einen Bearbeiten-Modus zu verlassen. */
  onPress?: () => void;
};

/**
 * Kopfzeilen-Knopf, der ein Fenster IMMER schließen kann – auch wenn kein
 * vorheriger Bildschirm in der Historie existiert (z. B. nach einem Neuladen
 * der Seite oder einem direkten Link). Ersetzt den automatischen Zurück-Pfeil
 * von React Navigation, der in diesem Fall unsichtbar bliebe.
 */
export function HeaderBackButton({ variant = 'back', fallback = '/', onPress }: Props) {
  const [foreground] = useThemeColor(['foreground']);
  const Icon = variant === 'close' ? X : ChevronLeft;
  const label = variant === 'close' ? 'Schließen' : 'Zurück';

  return (
    <Pressable
      onPress={onPress ?? (() => goBackOrReplace(fallback))}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={12}
      style={{ paddingHorizontal: 12, paddingVertical: 10, marginLeft: -8 }}
    >
      <Icon color={foreground} size={24} />
    </Pressable>
  );
}
