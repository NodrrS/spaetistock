import { useState } from 'react';
import { KeyRound, MailCheck } from 'lucide-react-native';
import {
  Button,
  Description,
  Input,
  Label,
  TextField,
  Typography,
  useThemeColor,
} from 'heroui-native';
import { InfoBanner } from '@/components/spaeti/ConfirmDialog';
import { APP_NAME } from '@/lib/brand';
import { messageFor } from '@/lib/cloud/errors';
import { useSession } from '@/lib/cloud/session';
import { hapticSuccess, hapticWarning } from '@/lib/haptics';
import { AuthCard, AuthShell } from './AuthShell';
import { useCaptcha } from './useCaptcha';

const MIN_PASSWORD = 8;
/** Länge des Codes in den Mails (supabase/config.toml, otp_length). */
const CODE_LENGTH = 8;

/**
 * login     – E-Mail + Passwort
 * register  – Konto anlegen
 * verify    – Code aus der Bestätigungsmail
 * forgot    – E-Mail für „Passwort vergessen“
 * reset     – Code aus der Mail + neues Passwort
 *
 * Codes statt Links: Ein Link aus der Mail öffnet auf dem iPhone Safari, nicht die installierte
 * App – die Anmeldung landete dann im falschen Speicher.
 */
type Mode = 'login' | 'register' | 'verify' | 'forgot' | 'reset';
type Note = { text: string; tone: 'success' | 'warning' };

function errorText(caught: unknown): string {
  return messageFor(caught instanceof Error ? caught.message : String(caught));
}

/** Inhaber: anmelden, Konto anlegen und bestätigen, Passwort zurücksetzen. */
export function OwnerAuthScreen({ onBack }: { onBack: () => void }) {
  const [accent] = useThemeColor(['accent']);
  const signIn = useSession((state) => state.signInOwner);
  const signUp = useSession((state) => state.signUpOwner);
  const verifySignup = useSession((state) => state.verifySignup);
  const resendSignupCode = useSession((state) => state.resendSignupCode);
  const requestPasswordReset = useSession((state) => state.requestPasswordReset);
  const resetPassword = useSession((state) => state.resetPassword);

  const [mode, setMode] = useState<Mode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note | null>(null);

  const captchaAction = mode === 'register' ? 'signup' : mode === 'login' ? 'login' : 'recover';
  const captcha = useCaptcha(captchaAction);

  const emailValid = /^\S+@\S+\.\S+$/.test(email.trim());
  const passwordValid = password.length >= MIN_PASSWORD;
  const codeValid = code.replace(/\s/g, '').length === CODE_LENGTH;

  const switchTo = (next: Mode) => {
    setMode(next);
    setNote(null);
    setCode('');
    if (next !== 'reset') setPassword('');
  };

  /** Führt einen Schritt aus; ein CAPTCHA-Token gilt nur einmal, danach wird ein neues geholt. */
  const run = async (task: () => Promise<void>, usesCaptcha: boolean) => {
    setBusy(true);
    setNote(null);
    try {
      await task();
    } catch (caught) {
      hapticWarning();
      const text = errorText(caught);
      setNote({ text, tone: 'warning' });
      // Noch nicht bestätigt: direkt zur Code-Eingabe.
      if (caught instanceof Error && /email not confirmed/i.test(caught.message)) {
        setMode('verify');
        setNote({
          text: 'Bitte zuerst die E-Mail bestätigen. Wir haben dir einen Code geschickt.',
          tone: 'warning',
        });
      }
    } finally {
      setBusy(false);
      if (usesCaptcha) captcha.reset();
    }
  };

  const submitLogin = () =>
    run(async () => {
      await signIn(email, password, captcha.token);
    }, true);

  const submitRegister = () =>
    run(async () => {
      const result = await signUp(email, password, captcha.token);
      if (result === 'confirm') {
        hapticSuccess();
        setMode('verify');
        setNote({ text: `Wir haben einen Code an ${email.trim()} geschickt.`, tone: 'success' });
      }
    }, true);

  const submitVerify = () =>
    run(async () => {
      await verifySignup(email, code);
      hapticSuccess();
    }, false);

  const resend = () =>
    run(async () => {
      await resendSignupCode(email, captcha.token);
      setNote({
        text: 'Neuer Code ist unterwegs. Auch im Spam-Ordner nachsehen.',
        tone: 'success',
      });
    }, true);

  const submitForgot = () =>
    run(async () => {
      await requestPasswordReset(email, captcha.token);
      hapticSuccess();
      setMode('reset');
      setPassword('');
      setNote({ text: `Wir haben einen Code an ${email.trim()} geschickt.`, tone: 'success' });
    }, true);

  const submitReset = () =>
    run(async () => {
      await resetPassword(email, code, password);
      hapticSuccess();
    }, false);

  const emailField = (
    <TextField isInvalid={email.length > 0 && !emailValid}>
      <Label>E-Mail</Label>
      <Input
        value={email}
        onChangeText={setEmail}
        placeholder="name@beispiel.de"
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
      />
    </TextField>
  );

  const passwordField = (label: string, onSubmit: () => void) => (
    <TextField isInvalid={password.length > 0 && !passwordValid}>
      <Label>{label}</Label>
      <Input
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoCapitalize="none"
        autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
        onSubmitEditing={onSubmit}
      />
      <Description>{`Mindestens ${MIN_PASSWORD} Zeichen.`}</Description>
    </TextField>
  );

  const codeField = (onSubmit: () => void) => (
    <TextField isInvalid={code.length > 0 && !codeValid}>
      <Label>Code aus der E-Mail</Label>
      <Input
        value={code}
        onChangeText={(value) => setCode(value.replace(/[^\d\s]/g, ''))}
        placeholder="12345678"
        keyboardType="number-pad"
        autoComplete="one-time-code"
        maxLength={CODE_LENGTH + 2}
        onSubmitEditing={onSubmit}
      />
      <Description>{`${CODE_LENGTH} Ziffern. Die Mail kommt von ${APP_NAME} – auch im Spam-Ordner nachsehen.`}</Description>
    </TextField>
  );

  const banner = note ? <InfoBanner message={note.text} tone={note.tone} /> : null;

  if (mode === 'verify') {
    return (
      <AuthShell
        icon={<MailCheck color={accent} size={28} />}
        title="E-Mail bestätigen"
        description={`Gib den Code ein, den wir an ${email.trim()} geschickt haben.`}
        onBack={() => switchTo('login')}
      >
        <AuthCard>
          {codeField(() => void submitVerify())}
          <Button size="lg" isDisabled={busy || !codeValid} onPress={() => void submitVerify()}>
            <Button.Label>{busy ? 'Einen Moment …' : 'Bestätigen'}</Button.Label>
          </Button>
          {banner}
        </AuthCard>
        {captcha.node}
        <Button variant="ghost" isDisabled={busy || !captcha.ready} onPress={() => void resend()}>
          <Button.Label>Code noch einmal schicken</Button.Label>
        </Button>
      </AuthShell>
    );
  }

  if (mode === 'forgot' || mode === 'reset') {
    return (
      <AuthShell
        icon={<KeyRound color={accent} size={28} />}
        title="Passwort zurücksetzen"
        description={
          mode === 'forgot'
            ? 'Wir schicken dir einen Code an deine E-Mail-Adresse.'
            : `Gib den Code aus der Mail an ${email.trim()} und dein neues Passwort ein.`
        }
        onBack={() => switchTo('login')}
      >
        <AuthCard>
          {mode === 'forgot' ? (
            <>
              {emailField}
              {captcha.node}
              <Button
                size="lg"
                isDisabled={busy || !emailValid || !captcha.ready}
                onPress={() => void submitForgot()}
              >
                <Button.Label>{busy ? 'Einen Moment …' : 'Code schicken'}</Button.Label>
              </Button>
            </>
          ) : (
            <>
              {codeField(() => undefined)}
              {passwordField('Neues Passwort', () => void submitReset())}
              <Button
                size="lg"
                isDisabled={busy || !codeValid || !passwordValid}
                onPress={() => void submitReset()}
              >
                <Button.Label>{busy ? 'Einen Moment …' : 'Passwort speichern'}</Button.Label>
              </Button>
            </>
          )}
          {banner}
        </AuthCard>
        {mode === 'reset' ? (
          <Button variant="ghost" isDisabled={busy} onPress={() => switchTo('forgot')}>
            <Button.Label>Keinen Code bekommen? Noch einmal schicken</Button.Label>
          </Button>
        ) : null}
      </AuthShell>
    );
  }

  const submit = mode === 'login' ? submitLogin : submitRegister;
  const ready = emailValid && passwordValid && captcha.ready;

  return (
    <AuthShell
      icon={<KeyRound color={accent} size={28} />}
      title={mode === 'login' ? 'Als Inhaber anmelden' : 'Inhaber-Konto anlegen'}
      description={
        mode === 'login'
          ? 'Mit der E-Mail und dem Passwort, mit denen du deinen Laden angelegt hast.'
          : 'Mit dem Konto legst du deinen Laden an und lädst dein Team ein. Mitarbeiter brauchen kein eigenes Konto.'
      }
      onBack={onBack}
    >
      <AuthCard>
        {emailField}
        {passwordField('Passwort', () => {
          if (ready) void submit();
        })}
        {captcha.node}
        <Button size="lg" isDisabled={busy || !ready} onPress={() => void submit()}>
          <Button.Label>
            {busy ? 'Einen Moment …' : mode === 'login' ? 'Anmelden' : 'Konto anlegen'}
          </Button.Label>
        </Button>
        {banner}
      </AuthCard>

      <Button variant="ghost" onPress={() => switchTo(mode === 'login' ? 'register' : 'login')}>
        <Button.Label>
          {mode === 'login' ? 'Noch kein Konto? Jetzt anlegen' : 'Schon ein Konto? Anmelden'}
        </Button.Label>
      </Button>
      {mode === 'login' ? (
        <Button variant="ghost" size="sm" onPress={() => switchTo('forgot')}>
          <Button.Label>Passwort vergessen?</Button.Label>
        </Button>
      ) : null}
      {mode === 'register' ? (
        <Typography type="body-xs" className="text-muted text-center">
          Bitte eine E-Mail-Adresse nehmen, die du wirklich liest – darüber setzt du später ein
          vergessenes Passwort zurück.
        </Typography>
      ) : null}
    </AuthShell>
  );
}
