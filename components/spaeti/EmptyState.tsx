import type { ReactNode } from 'react';
import { Button, Typography } from 'heroui-native';
import { View } from 'react-native';

type Props = {
  title: string;
  description: string;
  icon?: ReactNode;
  actionLabel?: string;
  onAction?: () => void;
};

export function EmptyState({ title, description, icon, actionLabel, onAction }: Props) {
  return (
    <View className="items-center gap-3 px-8 py-12">
      {icon ? (
        <View className="bg-accent-soft size-14 items-center justify-center rounded-full">
          {icon}
        </View>
      ) : null}
      <Typography type="h5" className="text-center">
        {title}
      </Typography>
      <Typography type="body-sm" className="text-muted text-center">
        {description}
      </Typography>
      {actionLabel && onAction ? (
        <Button variant="secondary" size="sm" onPress={onAction} className="mt-2">
          <Button.Label>{actionLabel}</Button.Label>
        </Button>
      ) : null}
    </View>
  );
}
