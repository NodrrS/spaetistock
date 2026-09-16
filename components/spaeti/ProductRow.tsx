import type { ReactNode } from 'react';
import { Minus, Plus } from 'lucide-react-native';
import { Button, PressableFeedback, Typography, useThemeColor } from 'heroui-native';
import { View } from 'react-native';
import { StockPill } from './StockPill';
import { formatEuro } from '@/lib/format';
import { hapticTap } from '@/lib/haptics';
import { CATEGORY_LABELS, type Product } from '@/lib/types';

type Props = {
  product: Product;
  onPress: () => void;
  onAdjust?: (delta: number) => void;
  right?: ReactNode;
  subtitle?: string;
};

export function ProductRow({ product, onPress, onAdjust, right, subtitle }: Props) {
  const [foreground] = useThemeColor(['foreground']);

  return (
    <PressableFeedback
      onPress={onPress}
      className="bg-surface border-border flex-row items-center gap-3 rounded-2xl border p-3"
    >
      <View className="flex-1 gap-1.5">
        <Typography type="body" numberOfLines={1} className="font-semibold">
          {product.name}
        </Typography>
        <View className="flex-row items-center gap-2">
          <StockPill product={product} />
          <Typography type="body-xs" numberOfLines={1} className="text-muted flex-1">
            {subtitle ?? `${CATEGORY_LABELS[product.category]} · ${formatEuro(product.salesPrice)}`}
          </Typography>
        </View>
      </View>

      {right ??
        (onAdjust ? (
          <View className="flex-row items-center gap-2">
            <Button
              isIconOnly
              size="sm"
              variant="tertiary"
              accessibilityLabel={`${product.name}: eins abziehen`}
              onPress={() => {
                hapticTap();
                onAdjust(-1);
              }}
            >
              <Minus color={foreground} size={18} />
            </Button>
            <Button
              isIconOnly
              size="sm"
              variant="tertiary"
              accessibilityLabel={`${product.name}: eins hinzufügen`}
              onPress={() => {
                hapticTap();
                onAdjust(1);
              }}
            >
              <Plus color={foreground} size={18} />
            </Button>
          </View>
        ) : null)}
    </PressableFeedback>
  );
}
