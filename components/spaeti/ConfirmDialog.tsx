import { Button, Dialog, Typography } from 'heroui-native';
import { View } from 'react-native';

type Props = {
  isOpen: boolean;
  onOpenChange: (value: boolean) => void;
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel?: string;
  destructive?: boolean;
  onConfirm: () => void;
};

export function ConfirmDialog({
  isOpen,
  onOpenChange,
  title,
  description,
  confirmLabel,
  cancelLabel = 'Abbrechen',
  destructive = false,
  onConfirm,
}: Props) {
  return (
    <Dialog isOpen={isOpen} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay />
        <Dialog.Content>
          <View className="mb-5 gap-1.5">
            <Dialog.Title>{title}</Dialog.Title>
            <Dialog.Description>{description}</Dialog.Description>
          </View>
          <View className="flex-row justify-end gap-3">
            <Button variant="ghost" size="sm" onPress={() => onOpenChange(false)}>
              <Button.Label>{cancelLabel}</Button.Label>
            </Button>
            <Button
              size="sm"
              variant={destructive ? 'danger' : 'primary'}
              onPress={() => {
                onOpenChange(false);
                onConfirm();
              }}
            >
              <Button.Label>{confirmLabel}</Button.Label>
            </Button>
          </View>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog>
  );
}

type BannerProps = {
  message: string;
  tone?: 'success' | 'warning' | 'accent';
};

const bannerTone: Record<NonNullable<BannerProps['tone']>, string> = {
  success: 'bg-success-soft',
  warning: 'bg-warning-soft',
  accent: 'bg-accent-soft',
};

export function InfoBanner({ message, tone = 'success' }: BannerProps) {
  return (
    <View className={`rounded-2xl px-4 py-3 ${bannerTone[tone]}`}>
      <Typography type="body-sm">{message}</Typography>
    </View>
  );
}
