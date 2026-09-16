import { Chip } from 'heroui-native';
import { ScrollView } from 'react-native';
import { hapticTap } from '@/lib/haptics';
import { CATEGORIES, CATEGORY_LABELS, type Category } from '@/lib/types';

type Props = {
  value: Category | 'alle';
  onChange: (value: Category | 'alle') => void;
  counts?: Partial<Record<Category | 'alle', number>>;
};

export function CategoryFilter({ value, onChange, counts }: Props) {
  const options: (Category | 'alle')[] = ['alle', ...CATEGORIES];

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerClassName="gap-2 px-4"
    >
      {options.map((option) => {
        const active = option === value;
        const label = option === 'alle' ? 'Alle' : CATEGORY_LABELS[option];
        const count = counts?.[option];
        return (
          <Chip
            key={option}
            size="md"
            variant={active ? 'primary' : 'secondary'}
            color={active ? 'accent' : 'default'}
            onPress={() => {
              hapticTap();
              onChange(option);
            }}
          >
            <Chip.Label>{count === undefined ? label : `${label} ${count}`}</Chip.Label>
          </Chip>
        );
      })}
    </ScrollView>
  );
}
