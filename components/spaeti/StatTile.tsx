import type { ReactNode } from 'react';
import { Typography } from 'heroui-native';
import { View } from 'react-native';
import { cn } from '@/lib/utils';

type Props = {
  label: string;
  value: string;
  hint?: string;
  icon?: ReactNode;
  tone?: 'default' | 'warning' | 'danger' | 'success';
  className?: string;
};

const toneClasses: Record<NonNullable<Props['tone']>, string> = {
  default: 'bg-surface border-border',
  warning: 'bg-warning-soft border-warning-soft',
  danger: 'bg-danger-soft border-danger-soft',
  success: 'bg-success-soft border-success-soft',
};

export function StatTile({ label, value, hint, icon, tone = 'default', className }: Props) {
  return (
    <View className={cn('flex-1 gap-1 rounded-2xl border p-3', toneClasses[tone], className)}>
      <View className="flex-row items-center gap-1.5">
        {icon}
        <Typography type="body-xs" className="text-muted">
          {label}
        </Typography>
      </View>
      <Typography type="h4">{value}</Typography>
      {hint ? (
        <Typography type="body-xs" className="text-muted">
          {hint}
        </Typography>
      ) : null}
    </View>
  );
}
