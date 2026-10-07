import { useRouter } from 'expo-router';
import { Bell, CloudOff, RefreshCw } from 'lucide-react-native';
import { Chip, PressableFeedback, Typography, useThemeColor } from 'heroui-native';
import { View } from 'react-native';
import { useSession } from '@/lib/cloud/session';
import { useSyncStatus } from '@/lib/cloud/sync';
import { useInventoryStore } from '@/lib/store';

/** Ungelesene Einträge der Aktivitätsliste – nur was andere getan haben. */
export function useUnreadCount(): number {
  const feed = useInventoryStore((state) => state.feed);
  const lastSeenSeq = useInventoryStore((state) => state.lastSeenSeq);
  const meId = useSession((state) => state.me?.id);
  let count = 0;
  for (const row of feed) if (row.seq > lastSeenSeq && row.memberId !== meId) count += 1;
  return count;
}

/** Rechts im Kopf jedes Tabs: wartende Änderungen und die Glocke zur Aktivitätsliste. */
export function HeaderStatus() {
  const router = useRouter();
  const [foreground, warning, muted] = useThemeColor(['foreground', 'warning', 'muted']);
  const pending = useInventoryStore((state) => state.outbox.length);
  const online = useSyncStatus((state) => state.online);
  const unread = useUnreadCount();

  return (
    <View className="mr-3 flex-row items-center gap-2">
      {pending > 0 ? (
        <Chip size="sm" variant="soft" color={online ? 'default' : 'warning'}>
          {online ? <RefreshCw color={muted} size={12} /> : <CloudOff color={warning} size={12} />}
          <Chip.Label>
            {online
              ? 'speichert …'
              : pending === 1
                ? '1 Änderung wartet'
                : `${pending} Änderungen warten`}
          </Chip.Label>
        </Chip>
      ) : null}
      <PressableFeedback
        accessibilityRole="button"
        accessibilityLabel={unread > 0 ? `Aktivität, ${unread} neu` : 'Aktivität'}
        onPress={() => router.push('/aktivitaet')}
        className="size-9 items-center justify-center rounded-full"
      >
        <Bell color={foreground} size={20} />
        {unread > 0 ? (
          <View className="bg-danger absolute top-0.5 right-0.5 min-w-4 items-center rounded-full px-1">
            <Typography type="body-xs" className="text-danger-foreground font-semibold">
              {unread > 99 ? '99+' : String(unread)}
            </Typography>
          </View>
        ) : null}
      </PressableFeedback>
    </View>
  );
}
