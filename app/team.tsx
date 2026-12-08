import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'expo-router';
import { Crown, LogOut, Share2, User, UserPlus } from 'lucide-react-native';
import {
  Button,
  Chip,
  Input,
  Label,
  Separator,
  TextField,
  Typography,
  useThemeColor,
} from 'heroui-native';
import { Platform, ScrollView, View } from 'react-native';
import { ConfirmDialog, InfoBanner } from '@/components/spaeti/ConfirmDialog';
import { QrView } from '@/components/spaeti/QrView';
import { APP_NAME, APP_URL } from '@/lib/brand';
import { CONTACT } from '@/lib/buildConfig';
import { messageFor } from '@/lib/cloud/errors';
import { formatInviteCode, inviteUrl } from '@/lib/cloud/invite';
import type { MemberInfo } from '@/lib/cloud/protocol';
import { useSession } from '@/lib/cloud/session';
import { callRpc } from '@/lib/cloud/supabase';
import { hapticSuccess, hapticWarning } from '@/lib/haptics';
import { PREMIUM_MEMBER_LIMIT, PREMIUM_PRICE, usePlan, writerIds } from '@/lib/plan';
import { shareText } from '@/lib/shareText';

type Invite = { code: string; expiresAt: string };
type Note = { text: string; tone: 'success' | 'warning' };

/** Adresse der App für den Einladungslink. */
function appOrigin(): string {
  if (Platform.OS === 'web' && typeof window !== 'undefined') return window.location.origin;
  return APP_URL;
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('de-DE', { day: 'numeric', month: 'numeric' });
}

function MemberRow({
  member,
  isMe,
  canWrite,
  onRemove,
}: {
  member: MemberInfo;
  isMe: boolean;
  canWrite: boolean;
  onRemove?: () => void;
}) {
  const [muted, accent] = useThemeColor(['muted', 'accent']);
  const owner = member.role === 'owner';
  return (
    <View className="flex-row items-center gap-3 py-2">
      <View className="bg-accent-soft size-9 items-center justify-center rounded-full">
        {owner ? <Crown color={accent} size={16} /> : <User color={muted} size={16} />}
      </View>
      <View className="flex-1 gap-0.5">
        <Typography type="body" className="font-semibold">
          {isMe ? `${member.displayName} (du)` : member.displayName}
        </Typography>
        <Typography type="body-xs" className="text-muted">
          {owner ? 'Inhaber' : `Mitarbeiter seit ${formatDate(member.joinedAt)}`}
        </Typography>
      </View>
      {canWrite ? null : (
        <Chip size="sm" variant="soft" color="warning">
          <Chip.Label>nur lesen</Chip.Label>
        </Chip>
      )}
      {onRemove ? (
        <Button variant="ghost" size="sm" onPress={onRemove}>
          <Button.Label>Entfernen</Button.Label>
        </Button>
      ) : null}
    </View>
  );
}

export default function TeamScreen() {
  const router = useRouter();
  const [accentForeground, muted] = useThemeColor(['accent-foreground', 'muted']);
  const shop = useSession((state) => state.shop);
  const me = useSession((state) => state.me);
  const members = useSession((state) => state.members);
  const refresh = useSession((state) => state.refresh);
  const plan = usePlan();

  const isOwner = me?.role === 'owner';
  const staff = members.filter((member) => member.role === 'member');
  const writers = writerIds(members, plan.memberLimit);
  const full = staff.length >= plan.memberLimit;

  const [invite, setInvite] = useState<Invite | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note | null>(null);
  const [removing, setRemoving] = useState<MemberInfo | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [name, setName] = useState(me?.displayName ?? '');

  const loadInvite = useCallback(async () => {
    if (!shop || !isOwner) return;
    try {
      setInvite(await callRpc<Invite | null>('open_invite', { p_shop: shop.id }));
    } catch {
      // Offline: Die Einladung erscheint, sobald wieder Netz da ist.
    }
  }, [shop, isOwner]);

  useEffect(() => {
    void loadInvite();
    void refresh().catch(() => undefined);
  }, [loadInvite, refresh]);

  const run = async (task: () => Promise<void>, success?: string) => {
    setBusy(true);
    setNote(null);
    try {
      await task();
      if (success) {
        hapticSuccess();
        setNote({ text: success, tone: 'success' });
      }
    } catch (caught) {
      hapticWarning();
      setNote({
        text: messageFor(caught instanceof Error ? caught.message : String(caught)),
        tone: 'warning',
      });
    } finally {
      setBusy(false);
    }
  };

  const createInvite = () =>
    run(async () => {
      if (!shop) return;
      setInvite(await callRpc<Invite>('create_invite', { p_shop: shop.id }));
    });

  const revokeInvite = () =>
    run(async () => {
      if (!shop || !invite) return;
      await callRpc('revoke_invite', { p_shop: shop.id, p_code: invite.code });
      setInvite(null);
    }, 'Der Code gilt nicht mehr.');

  const shareInvite = async () => {
    if (!invite || !shop) return;
    const link = inviteUrl(appOrigin(), invite.code);
    await shareText(
      `Einladung ins Team von ${shop.name} bei ${APP_NAME}.\n\n1. Link öffnen und die App installieren (iPhone: Teilen → Zum Home-Bildschirm).\n2. App vom Home-Bildschirm öffnen → „Ich arbeite hier mit“.\n3. Code eingeben: ${formatInviteCode(invite.code)}\n\n${link}`,
      `Einladung ${APP_NAME}`,
    );
  };

  const removeMember = (member: MemberInfo) =>
    run(async () => {
      if (!shop) return;
      await callRpc('remove_member', { p_shop: shop.id, p_member: member.id });
      await refresh();
    }, `${member.displayName} ist nicht mehr im Team.`);

  const rename = () =>
    run(async () => {
      if (!shop || name.trim().length === 0) return;
      await callRpc('rename_me', { p_shop: shop.id, p_name: name.trim() });
      await refresh();
    }, 'Name gespeichert.');

  const leave = () =>
    run(async () => {
      if (!shop) return;
      await callRpc('leave_shop', { p_shop: shop.id });
      await useSession.getState().signOut();
    });

  if (!shop || !me) return null;

  return (
    <ScrollView className="bg-background flex-1" contentContainerClassName="gap-6 p-4 pb-16">
      <View className="bg-surface border-border gap-2 rounded-2xl border p-4">
        <Typography type="h5">{shop.name}</Typography>
        <Typography type="body-sm">{`Paket: ${plan.label} (${plan.priceLabel})`}</Typography>
        {plan.trialUntil ? (
          <Typography type="body-sm">{`Testversion bis ${new Date(plan.trialUntil).toLocaleDateString('de-DE')}`}</Typography>
        ) : plan.premiumUntil && !plan.complimentary ? (
          <Typography type="body-sm">{`Premium bis ${new Date(plan.premiumUntil).toLocaleDateString('de-DE')}`}</Typography>
        ) : null}
        <Typography type="body-sm">
          {plan.memberLimit === 0
            ? 'Free ist nur für den Inhaber – keine Mitarbeiter-Konten.'
            : `${staff.length} von ${plan.memberLimit} ${plan.memberLimit === 1 ? 'Mitarbeiter-Platz' : 'Mitarbeiter-Plätzen'} belegt`}
        </Typography>
        {plan.trial ? (
          <Typography type="body-xs" className="text-muted">
            {`Danach gilt Free: nur du als Inhaber, ohne Auswertung. Mit Premium (${PREMIUM_PRICE} im Monat) bleiben bis zu ${PREMIUM_MEMBER_LIMIT} Mitarbeiter und die Auswertung. Zum Freischalten melde dich bei ${CONTACT}.`}
          </Typography>
        ) : !plan.premium ? (
          <Typography type="body-xs" className="text-muted">
            {`Mit Premium (${PREMIUM_PRICE} im Monat) bis zu ${PREMIUM_MEMBER_LIMIT} Mitarbeiter und die Auswertung. Zum Freischalten melde dich bei ${CONTACT}.`}
          </Typography>
        ) : null}
      </View>

      <View className="bg-surface border-border gap-1 rounded-2xl border p-4">
        <Typography type="h5">Team</Typography>
        {members.map((member) => (
          <MemberRow
            key={member.id}
            member={member}
            isMe={member.id === me.id}
            canWrite={writers.has(member.id)}
            onRemove={isOwner && member.role === 'member' ? () => setRemoving(member) : undefined}
          />
        ))}
        {members.some((member) => !writers.has(member.id)) ? (
          <Typography type="body-xs" className="text-muted">
            {plan.memberLimit === 0
              ? 'Free ist nur für den Inhaber: Mitarbeiter können nur noch lesen, bis Premium freigeschaltet ist.'
              : 'Mehr Mitarbeiter als das Paket erlaubt: Die zuletzt beigetretenen können nur noch lesen, bis jemand entfernt wird oder Premium freigeschaltet ist.'}
          </Typography>
        ) : null}
      </View>

      {isOwner ? (
        <View className="bg-surface border-border gap-3 rounded-2xl border p-4">
          <Typography type="h5">Mitarbeiter einladen</Typography>
          {invite ? (
            <>
              <QrView value={inviteUrl(appOrigin(), invite.code)} />
              <Typography type="h3" className="text-center tracking-widest">
                {formatInviteCode(invite.code)}
              </Typography>
              <Typography type="body-xs" className="text-muted text-center">
                {`Auf dem Handy des Mitarbeiters: App öffnen → „Ich arbeite hier mit“ → QR-Code scannen oder Code eintippen. Gilt einmal und bis ${formatDate(invite.expiresAt)}`}
              </Typography>
              <Button variant="secondary" onPress={() => void shareInvite()}>
                <Share2 color={muted} size={18} />
                <Button.Label>Einladung per WhatsApp teilen</Button.Label>
              </Button>
              <Button variant="ghost" isDisabled={busy} onPress={() => void revokeInvite()}>
                <Button.Label>Code zurückziehen</Button.Label>
              </Button>
            </>
          ) : full ? (
            <Typography type="body-sm" className="text-muted">
              {plan.premium
                ? 'Alle Plätze sind belegt. Für mehr Plätze melde dich beim Betreiber.'
                : `Free ist nur für den Inhaber. Mit Premium kannst du bis zu ${PREMIUM_MEMBER_LIMIT} Mitarbeiter einladen.`}
            </Typography>
          ) : (
            <Button isDisabled={busy} onPress={() => void createInvite()}>
              <UserPlus color={accentForeground} size={18} />
              <Button.Label>Einladungscode erstellen</Button.Label>
            </Button>
          )}
        </View>
      ) : (
        <View className="bg-surface border-border gap-3 rounded-2xl border p-4">
          <Typography type="h5">Dein Name im Team</Typography>
          <TextField>
            <Label>Name</Label>
            <Input value={name} onChangeText={setName} onSubmitEditing={() => void rename()} />
          </TextField>
          <Button
            variant="secondary"
            isDisabled={busy || name.trim().length === 0 || name.trim() === me.displayName}
            onPress={() => void rename()}
          >
            <Button.Label>Speichern</Button.Label>
          </Button>
          <Separator />
          <Button variant="ghost" onPress={() => setLeaving(true)}>
            <LogOut color={muted} size={18} />
            <Button.Label>Team verlassen</Button.Label>
          </Button>
        </View>
      )}

      {note ? <InfoBanner message={note.text} tone={note.tone} /> : null}

      <ConfirmDialog
        isOpen={removing !== null}
        onOpenChange={(open) => {
          if (!open) setRemoving(null);
        }}
        title={`${removing?.displayName ?? ''} entfernen?`}
        description="Das Handy kann danach nichts mehr sehen oder ändern. Was schon gebucht ist, bleibt mit Namen im Verlauf."
        confirmLabel="Entfernen"
        destructive
        onConfirm={() => {
          if (removing) void removeMember(removing);
        }}
      />
      <ConfirmDialog
        isOpen={leaving}
        onOpenChange={setLeaving}
        title="Team verlassen?"
        description="Dieses Gerät gehört danach nicht mehr zum Laden. Zum Wiederkommen braucht es einen neuen Einladungscode."
        confirmLabel="Verlassen"
        destructive
        onConfirm={() => {
          void leave().then(() => router.replace('/'));
        }}
      />
    </ScrollView>
  );
}
