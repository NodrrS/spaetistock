import { useCallback, useEffect, useState } from 'react';
import { QrCode, Share, UserPlus } from 'lucide-react-native';
import { Button, Input, Label, TextField, Typography, useThemeColor } from 'heroui-native';
import { Platform, View } from 'react-native';
import { CodeScanner } from '@/components/spaeti/CodeScanner';
import { InfoBanner } from '@/components/spaeti/ConfirmDialog';
import { APP_NAME } from '@/lib/brand';
import { messageFor } from '@/lib/cloud/errors';
import { formatInviteCode, parseInviteCode } from '@/lib/cloud/invite';
import { useSession } from '@/lib/cloud/session';
import { callRpc } from '@/lib/cloud/supabase';
import { hapticSuccess, hapticWarning } from '@/lib/haptics';
import { AuthCard, AuthShell } from './AuthShell';
import { LegacyDataCard, useLegacyData } from './LegacyDataCard';
import { useCaptcha } from './useCaptcha';

type InviteInfo = { shopName: string; invitedBy: string };

/**
 * iPhone-Browser statt installierter App: Dort ist der Speicher getrennt – eine Anmeldung in
 * Safari wäre in der App vom Home-Bildschirm nicht da. Deshalb erst installieren.
 */
function isIosBrowser(): boolean {
  if (Platform.OS !== 'web' || typeof navigator === 'undefined') return false;
  const ios =
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone =
    window.matchMedia('(display-mode: standalone)').matches ||
    Reflect.get(navigator, 'standalone') === true;
  return ios && !standalone;
}

/** Code aus der Adresse (…/beitreten?code=…), wenn die Seite über den Link geöffnet wurde. */
export function inviteCodeFromUrl(): string | null {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return null;
  return parseInviteCode(window.location.href);
}

/** Mitarbeiter: mit Einladungscode und Namen beitreten. */
export function JoinScreen({
  onBack,
  initialCode,
}: {
  onBack: () => void;
  initialCode?: string | null;
}) {
  const [accent, accentForeground] = useThemeColor(['accent', 'accent-foreground']);
  const join = useSession((state) => state.joinWithCode);
  const { legacy } = useLegacyData();
  const captcha = useCaptcha('join');

  const [input, setInput] = useState(initialCode ? formatInviteCode(initialCode) : '');
  const [code, setCode] = useState<string | null>(null);
  const [invite, setInvite] = useState<InviteInfo | null>(null);
  const [name, setName] = useState('');
  const [scanning, setScanning] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const iosBrowser = isIosBrowser();

  const check = useCallback(async (raw: string) => {
    const parsed = parseInviteCode(raw);
    if (!parsed) {
      setError('Das ist kein gültiger Code. Er hat 8 Zeichen, z. B. K7QX-M2PD.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const info = await callRpc<InviteInfo>('check_invite', { p_code: parsed });
      setCode(parsed);
      setInvite(info);
      hapticSuccess();
    } catch (caught) {
      hapticWarning();
      setError(messageFor(caught instanceof Error ? caught.message : String(caught)));
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    if (initialCode && !iosBrowser) void check(initialCode);
  }, [initialCode, iosBrowser, check]);

  const submit = async () => {
    if (!code || name.trim().length === 0 || !captcha.ready) return;
    setBusy(true);
    setError(null);
    try {
      await join(code, name, captcha.token);
      hapticSuccess();
    } catch (caught) {
      hapticWarning();
      setError(messageFor(caught instanceof Error ? caught.message : String(caught)));
      // Ein CAPTCHA-Token gilt nur einmal.
      captcha.reset();
    } finally {
      setBusy(false);
    }
  };

  if (iosBrowser) {
    return (
      <AuthShell
        icon={<Share color={accent} size={28} />}
        title="Erst die App installieren"
        description={`Auf dem iPhone muss ${APP_NAME} vom Home-Bildschirm aus laufen – sonst ist die Anmeldung beim nächsten Öffnen weg.`}
        onBack={onBack}
      >
        <AuthCard>
          <Typography type="body-sm">1. Unten auf „Teilen“ tippen (Quadrat mit Pfeil).</Typography>
          <Typography type="body-sm">
            2. „Zum Home-Bildschirm“ wählen, dann „Hinzufügen“.
          </Typography>
          <Typography type="body-sm">
            {`3. ${APP_NAME} über das neue Symbol öffnen und „Ich arbeite hier mit“ wählen.`}
          </Typography>
        </AuthCard>
        {initialCode ? (
          <AuthCard>
            <Typography type="body-sm" className="text-muted">
              Dein Einladungscode – in der App eintippen:
            </Typography>
            <Typography type="h3" className="text-center tracking-widest">
              {formatInviteCode(initialCode)}
            </Typography>
          </AuthCard>
        ) : null}
      </AuthShell>
    );
  }

  if (code && invite) {
    return (
      <AuthShell
        icon={<UserPlus color={accent} size={28} />}
        title={invite.shopName}
        description={`Eingeladen von ${invite.invitedBy}.`}
        onBack={() => {
          setCode(null);
          setInvite(null);
        }}
      >
        <AuthCard>
          <TextField>
            <Label>Dein Name</Label>
            <Input
              value={name}
              onChangeText={setName}
              placeholder="z. B. Ali"
              autoComplete="given-name"
              onSubmitEditing={() => void submit()}
            />
          </TextField>
          <Typography type="body-xs" className="text-muted">
            Deine Änderungen werden mit deinem Namen für das Team sichtbar gespeichert.
          </Typography>
          {captcha.node}
          <Button
            size="lg"
            isDisabled={busy || name.trim().length === 0 || !captcha.ready}
            onPress={() => void submit()}
          >
            <Button.Label>{busy ? 'Einen Moment …' : 'Beitreten'}</Button.Label>
          </Button>
          {error ? <InfoBanner message={error} tone="warning" /> : null}
        </AuthCard>
        {legacy ? <LegacyDataCard legacy={legacy} variant="member" /> : null}
      </AuthShell>
    );
  }

  return (
    <AuthShell
      icon={<QrCode color={accent} size={28} />}
      title="Dem Laden beitreten"
      description="Der Inhaber findet den Code in Einstellungen → Team. QR-Code scannen oder die 8 Zeichen eintippen."
      onBack={onBack}
    >
      {scanning ? (
        <View className="gap-3">
          <CodeScanner
            only="qr"
            paused={busy}
            hint="QR-Code vom Handy des Inhabers in den Rahmen halten."
            onCode={(text) => {
              setScanning(false);
              setInput(formatInviteCode(parseInviteCode(text) ?? text));
              void check(text);
            }}
          />
          <Button variant="secondary" onPress={() => setScanning(false)}>
            <Button.Label>Code lieber eintippen</Button.Label>
          </Button>
        </View>
      ) : (
        <Button size="lg" onPress={() => setScanning(true)}>
          <QrCode color={accentForeground} size={18} />
          <Button.Label>QR-Code scannen</Button.Label>
        </Button>
      )}

      <AuthCard>
        <TextField>
          <Label>Einladungscode</Label>
          <Input
            value={input}
            onChangeText={setInput}
            placeholder="K7QX-M2PD"
            autoCapitalize="characters"
            autoCorrect={false}
            onSubmitEditing={() => void check(input)}
          />
        </TextField>
        <Button
          variant="secondary"
          isDisabled={busy || input.trim().length === 0}
          onPress={() => void check(input)}
        >
          <Button.Label>{busy ? 'Wird geprüft …' : 'Code prüfen'}</Button.Label>
        </Button>
        {error ? <InfoBanner message={error} tone="warning" /> : null}
      </AuthCard>
    </AuthShell>
  );
}
