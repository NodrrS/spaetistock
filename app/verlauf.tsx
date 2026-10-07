import { useMemo, useState } from 'react';
import { FlashList } from '@shopify/flash-list';
import { History } from 'lucide-react-native';
import { Chip, Typography, useThemeColor } from 'heroui-native';
import { View } from 'react-native';
import { EmptyState } from '@/components/spaeti/EmptyState';
import { formatDateTime, formatDelta } from '@/lib/format';
import { useInventoryStore } from '@/lib/store';
import {
  type Movement,
  MOVEMENT_REASON_LABELS,
  MOVEMENT_REASONS,
  type MovementReason,
} from '@/lib/types';

function Separator() {
  return <View className="h-2" />;
}

function renderItem({ item }: { item: Movement }) {
  return (
    <View className="bg-surface border-border flex-row items-center gap-3 rounded-2xl border p-3">
      <View className="flex-1 gap-1">
        <Typography type="body-sm" numberOfLines={1} className="font-semibold">
          {item.productName}
        </Typography>
        <Typography type="body-xs" className="text-muted">
          {`${MOVEMENT_REASON_LABELS[item.reason]}${item.note ? ` · ${item.note}` : ''}${
            item.actorName ? ` · ${item.actorName}` : ''
          } · ${formatDateTime(item.createdAt)}`}
        </Typography>
      </View>
      <View className="items-end gap-1">
        <Chip variant="soft" color={item.delta < 0 ? 'danger' : 'success'} size="sm">
          <Chip.Label>{formatDelta(item.delta)}</Chip.Label>
        </Chip>
        <Typography type="body-xs" className="text-muted">
          {`${item.before} → ${item.after}`}
        </Typography>
      </View>
    </View>
  );
}

export default function VerlaufScreen() {
  const movements = useInventoryStore((state) => state.movements);
  const [reason, setReason] = useState<MovementReason | 'alle'>('alle');
  const [muted] = useThemeColor(['muted']);

  const filtered = useMemo(
    () => (reason === 'alle' ? movements : movements.filter((item) => item.reason === reason)),
    [movements, reason],
  );

  const header = (
    <View className="gap-3 pb-3">
      <View className="flex-row flex-wrap gap-2">
        <Chip
          size="sm"
          variant={reason === 'alle' ? 'primary' : 'secondary'}
          color={reason === 'alle' ? 'accent' : 'default'}
          onPress={() => setReason('alle')}
        >
          <Chip.Label>Alle</Chip.Label>
        </Chip>
        {MOVEMENT_REASONS.map((option) => (
          <Chip
            key={option}
            size="sm"
            variant={reason === option ? 'primary' : 'secondary'}
            color={reason === option ? 'accent' : 'default'}
            onPress={() => setReason(option)}
          >
            <Chip.Label>{MOVEMENT_REASON_LABELS[option]}</Chip.Label>
          </Chip>
        ))}
      </View>
      <Typography type="body-xs" className="text-muted">
        {`${filtered.length} Buchungen`}
      </Typography>
    </View>
  );

  return (
    <View className="bg-background flex-1">
      <FlashList
        data={filtered}
        renderItem={renderItem}
        keyExtractor={(item) => item.id}
        ItemSeparatorComponent={Separator}
        ListHeaderComponent={header}
        contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
        ListEmptyComponent={
          <EmptyState
            title="Noch keine Buchungen"
            description="Sobald du Bestände änderst, Zählungen buchst oder Ware annimmst, erscheint hier der Verlauf."
            icon={<History color={muted} size={26} />}
          />
        }
      />
    </View>
  );
}
