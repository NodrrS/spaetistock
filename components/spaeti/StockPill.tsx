import { Chip } from 'heroui-native';
import type { Product } from '@/lib/types';
import { stockLevel } from '@/lib/types';

type Props = {
  product: Product;
  size?: 'sm' | 'md';
};

export function StockPill({ product, size = 'sm' }: Props) {
  const level = stockLevel(product);
  const color = level === 'leer' ? 'danger' : level === 'niedrig' ? 'warning' : 'success';
  const label =
    level === 'leer'
      ? 'leer'
      : level === 'niedrig'
        ? `${product.stock} · knapp`
        : `${product.stock} ${product.unit === 'Stück' ? 'St.' : product.unit}`;

  return (
    <Chip variant="soft" color={color} size={size}>
      <Chip.Label>{label}</Chip.Label>
    </Chip>
  );
}
