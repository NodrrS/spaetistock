import { useEffect, useMemo, useState } from 'react';
import { FlashList } from '@shopify/flash-list';
import { Bell } from 'lucide-react-native';
import { Typography, useThemeColor } from 'heroui-native';
import { View } from 'react-native';
import { EmptyState } from '@/components/spaeti/EmptyState';
import { describeActivity, describeOwnActivity } from '@/lib/cloud/activityText';
import type { Activity } from '@/lib/cloud/protocol';
import { useSession } from '@/lib/cloud/session';
import { markSeen } from '@/lib/cloud/sync';
import { useInventoryStore } from '@/lib/store';

type Row =
  | { kind: 'day'; key: string; label: string }
  | { kind: 'entry'; key: string; activity: Activity; unread: boolean };

function dayLabel(iso: string): string {
  const date = new Date(iso);
  const today = new Date();
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return 'Heute';
  if (date.toDateString() === yesterday.toDateString()) return 'Gestern';
  return date.toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' });
}

function timeLabel(iso: string): string {
  return new Date(iso).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
}

function Separator() {
  return <View className="h-2" />;
}

/** Wer hat was getan – die letzten 100 Einträge des Ladens, neueste oben. */
export default function AktivitaetScreen() {
  const feed = useInventoryStore((state) => state.feed);
  const lastSeenSeq = useInventoryStore((state) => state.lastSeenSeq);
  const meId = useSession((state) => state.me?.id);
  const [muted] = useThemeColor(['muted']);

  // Was beim Öffnen neu war, bleibt markiert, bis der Bildschirm verlassen wird.
  const [seenAtOpen] = useState(lastSeenSeq);

  useEffect(() => {
    const newest = feed[feed.length - 1]?.seq ?? 0;
    if (newest > lastSeenSeq) markSeen(newest);
  }, [feed, lastSeenSeq]);

  const rows = useMemo(() => {
    const result: Row[] = [];
    let currentDay = '';
    for (const activity of feed.toReversed()) {
      const label = dayLabel(activity.createdAt);
      if (label !== currentDay) {
        currentDay = label;
        result.push({ kind: 'day', key: `day-${activity.seq}`, label });
      }
      result.push({
        kind: 'entry',
        key: `a-${activity.seq}`,
        activity,
        unread: activity.seq > seenAtOpen && activity.memberId !== meId,
      });
    }
    return result;
  }, [feed, seenAtOpen, meId]);

  if (feed.length === 0) {
    return (
      <View className="bg-background flex-1 justify-center">
        <EmptyState
          title="Noch nichts passiert"
          description="Hier steht, wer im Team was gebucht, bestellt oder notiert hat."
          icon={<Bell color={muted} size={26} />}
        />
      </View>
    );
  }

  return (
    <View className="bg-background flex-1">
      <FlashList
        data={rows}
        keyExtractor={(row) => row.key}
        getItemType={(row) => row.kind}
        contentContainerStyle={{ padding: 16, paddingBottom: 48 }}
        ItemSeparatorComponent={Separator}
        renderItem={({ item }) => {
          if (item.kind === 'day') {
            return (
              <Typography type="body-sm" className="text-muted pt-2 font-semibold">
                {item.label}
              </Typography>
            );
          }
          const own = item.activity.memberId === meId;
          const { actor, text, detail } = own
            ? describeOwnActivity(item.activity)
            : describeActivity(item.activity);
          const joiner = /^[a-zäöüß]/.test(text) ? ' ' : ': ';
          return (
            <View
              className={`border-border flex-row gap-3 rounded-2xl border p-3 ${item.unread ? 'bg-accent-soft' : 'bg-surface'}`}
            >
              <View className="flex-1 gap-0.5">
                <Typography type="body-sm">
                  <Typography type="body-sm" className="font-semibold">
                    {actor}
                  </Typography>
                  {`${joiner}${text}`}
                </Typography>
                {detail ? (
                  <Typography type="body-xs" className="text-muted">
                    {detail}
                  </Typography>
                ) : null}
              </View>
              <Typography type="body-xs" className="text-muted">
                {timeLabel(item.activity.createdAt)}
              </Typography>
            </View>
          );
        }}
      />
    </View>
  );
}
