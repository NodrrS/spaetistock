import { Minus, Plus } from 'lucide-react-native';
import { Button, useThemeColor } from 'heroui-native';
import { TextInput, View } from 'react-native';
import { hapticTap } from '@/lib/haptics';
import { cn } from '@/lib/utils';

type Props = {
  value: number;
  onChange: (value: number) => void;
  /**
   * Für ± statt onChange: meldet nur die Änderung. Beim Bestand wichtig – zwei Handys, die
   * gleichzeitig ± tippen, addieren sich dann, statt sich gegenseitig zu überschreiben.
   */
  onStep?: (delta: number) => void;
  min?: number;
  max?: number;
  step?: number;
  className?: string;
  editable?: boolean;
};

export function QuantityStepper({
  value,
  onChange,
  onStep,
  min = 0,
  max = 9999,
  step = 1,
  className,
  editable = true,
}: Props) {
  const [foreground] = useThemeColor(['foreground']);

  const clamp = (next: number) => Math.min(Math.max(next, min), max);
  const stepBy = (direction: 1 | -1) => {
    hapticTap();
    const next = clamp(value + direction * step);
    if (next === value) return;
    if (onStep) onStep(next - value);
    else onChange(next);
  };

  return (
    <View className={cn('flex-row items-center gap-2', className)}>
      <Button
        isIconOnly
        size="sm"
        variant="tertiary"
        accessibilityLabel="Menge verringern"
        onPress={() => stepBy(-1)}
      >
        <Minus color={foreground} size={18} />
      </Button>

      <TextInput
        value={String(value)}
        editable={editable}
        keyboardType="number-pad"
        selectTextOnFocus
        onChangeText={(text) => {
          const parsed = Number.parseInt(text.replace(/[^\d]/g, ''), 10);
          onChange(clamp(Number.isFinite(parsed) ? parsed : 0));
        }}
        className="bg-default border-border text-foreground h-10 w-16 rounded-xl border text-center text-base font-semibold"
      />

      <Button
        isIconOnly
        size="sm"
        variant="tertiary"
        accessibilityLabel="Menge erhöhen"
        onPress={() => stepBy(1)}
      >
        <Plus color={foreground} size={18} />
      </Button>
    </View>
  );
}
