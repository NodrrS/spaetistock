import { useEffect, useRef } from 'react';
import { useRouter } from 'expo-router';
import { Toast, useThemeColor, useToast } from 'heroui-native';
import { View } from 'react-native';
import { describeActivity } from '@/lib/cloud/activityText';
import { type Notice, onNotice } from '@/lib/cloud/notices';
import type { Activity } from '@/lib/cloud/protocol';
import { onRemoteActivity } from '@/lib/cloud/sync';

/** Meldungen, die kurz hintereinander kommen, werden zu einer Einblendung zusammengefasst. */
const BATCH_MS = 1500;
const DURATION_MS = 5000;

type ToastContent = {
  title: string;
  body?: string;
  tone: Notice['tone'];
  actionLabel?: string;
  onAction?: () => void;
};

/**
 * Zeigt, was andere gerade getan haben („Ali · Cola 0,5 −1 (Verkauf)“), und Hinweise aus
 * dem Abgleich (abgelehnte Änderungen). Eigene Änderungen dieses Geräts erscheinen nicht.
 */
export function ActivityToaster() {
  const { toast } = useToast();
  const router = useRouter();
  // Fast deckend (Overlay-Farbe des Themes), damit der Text über dem Inhalt lesbar bleibt.
  const [overlay] = useThemeColor(['overlay']);
  const pending = useRef<Activity[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    /**
     * Eigener Aufbau statt toast.show({label}): Der Standard-Toast liest seine Klassen über
     * uniwind aus, und am Glas-Look von bg-surface (backdrop-filter: blur(…)) stürzt dabei
     * der Farbparser culori ab. Ein deckender Hintergrund ist auf dem Handy ohnehin besser lesbar.
     */
    const show = ({ title, body, tone, actionLabel, onAction }: ToastContent) => {
      toast.show({
        duration: DURATION_MS,
        component: (props) => (
          <Toast
            {...props}
            variant={tone}
            placement="top"
            className="bg-background border-border flex-row gap-3 border"
            style={{ backgroundColor: overlay }}
          >
            <View className="flex-1">
              <Toast.Title>{title}</Toast.Title>
              {body ? <Toast.Description>{body}</Toast.Description> : null}
            </View>
            {actionLabel ? (
              <Toast.Action
                onPress={() => {
                  props.hide(props.id);
                  onAction?.();
                }}
              >
                {actionLabel}
              </Toast.Action>
            ) : null}
          </Toast>
        ),
      });
    };

    const flush = () => {
      timer.current = null;
      const rows = pending.current;
      pending.current = [];
      const last = rows[rows.length - 1];
      if (!last) return;

      const open = () => router.push('/aktivitaet');
      if (rows.length === 1) {
        const { actor, text, detail } = describeActivity(last);
        show({
          title: actor,
          body: detail ? `${text} · ${detail}` : text,
          tone: 'default',
          actionLabel: 'Ansehen',
          onAction: open,
        });
        return;
      }
      const actors = [...new Set(rows.map((row) => describeActivity(row).actor))];
      show({
        title: `${actors.slice(0, 2).join(', ')}${actors.length > 2 ? ' …' : ''}`,
        body: `${rows.length} Änderungen – zuletzt: ${describeActivity(last).text}`,
        tone: 'default',
        actionLabel: 'Ansehen',
        onAction: open,
      });
    };

    const offActivity = onRemoteActivity((rows) => {
      pending.current.push(...rows);
      if (!timer.current) timer.current = setTimeout(flush, BATCH_MS);
    });
    const offNotice = onNotice((notice) => {
      show({ title: notice.title, body: notice.body, tone: notice.tone });
    });

    return () => {
      offActivity();
      offNotice();
      if (timer.current) clearTimeout(timer.current);
    };
  }, [toast, router, overlay]);

  return null;
}
