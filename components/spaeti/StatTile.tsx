import type { ReactNode } from 'react';
import { ChevronRight } from 'lucide-react-native';
import { PressableFeedback, Typography, useThemeColor } from 'heroui-native';
import { View } from 'react-native';
import { cn } from '@/lib/utils';

type Props = {
  label: string;
  value: string;
  hint?: string;
  icon?: ReactNode;
  tone?: 'default' | 'warning' | 'danger' | 'success';
  className?: string;
  /** Macht die Kachel antippbar; ein Pfeil zeigt das an. */
  onPress?: () => void;
  accessibilityLabel?: string;
};

const toneClasses: Record<NonNullable<Props['tone']>, string> = {
  default: 'bg-surface border-border',
  warning: 'bg-warning-soft border-warning-soft',
  danger: 'bg-danger-soft border-danger-soft',
  success: 'bg-success-soft border-success-soft',
};

export function StatTile({
  label,
  value,
  hint,
  icon,
  tone = 'default',
  className,
  onPress,
  accessibilityLabel,
}: Props) {
  const [muted] = useThemeColor(['muted']);
  const classes = cn('flex-1 gap-1 rounded-2xl border p-3', toneClasses[tone], className);

  const content = (
    <>
      <View className="flex-row items-center gap-1.5">
        {icon}
        <Typography type="body-xs" className="text-muted flex-1" numberOfLines={1}>
          {label}
        </Typography>
        {onPress ? <ChevronRight color={muted} size={14} /> : null}
      </View>
      <Typography type="h4">{value}</Typography>
      {hint ? (
        <Typography type="body-xs" className="text-muted">
          {hint}
        </Typography>
      ) : null}
    </>
  );

  if (!onPress) return <View className={classes}>{content}</View>;

  return (
    <PressableFeedback
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      className={classes}
    >
      {content}
    </PressableFeedback>
  );
}
