import { useState } from 'react';
import { KeyRound } from 'lucide-react-native';
import { Button, Description, Input, Label, TextField, Typography, useThemeColor } from 'heroui-native';
import { InfoBanner } from '@/components/spaeti/ConfirmDialog';
import { messageFor } from '@/lib/cloud/errors';
import { useSession } from '@/lib/cloud/session';
import { hapticWarning } from '@/lib/haptics';
import { AuthCard, AuthShell } from './AuthShell';

const MIN_PASSWORD = 8;

/** Inhaber: anmelden oder Konto anlegen (E-Mail + Passwort, ohne Bestätigungsmail). */
export function OwnerAuthScreen({ onBack }: { onBack: () => void }) {
  const [accent] = useThemeColor(['accent']);
  const signIn = useSession((state) => state.signInOwner);
  const signUp = useSession((state) => state.signUpOwner);

  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const emailValid = /^\S+@\S+\.\S+$/.test(email.trim());
  const passwordValid = password.length >= MIN_PASSWORD;

  const submit = async () => {
    if (!emailValid || !passwordValid) return;
    setBusy(true);
    setError(null);
    try {
      if (mode === 'login') await signIn(email, password);
      else await signUp(email, password);
    } catch (caught) {
      hapticWarning();
      setError(messageFor(caught instanceof Error ? caught.message : String(caught)));
    } finally {
      setBusy(false);
    }
  };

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
        <TextField isInvalid={password.length > 0 && !passwordValid}>
          <Label>Passwort</Label>
          <Input
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoCapitalize="none"
            autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
            onSubmitEditing={() => void submit()}
          />
          <Description>{`Mindestens ${MIN_PASSWORD} Zeichen.`}</Description>
        </TextField>
        <Button size="lg" isDisabled={busy || !emailValid || !passwordValid} onPress={() => void submit()}>
          <Button.Label>
            {busy ? 'Einen Moment …' : mode === 'login' ? 'Anmelden' : 'Konto anlegen'}
          </Button.Label>
        </Button>
        {error ? <InfoBanner message={error} tone="warning" /> : null}
      </AuthCard>

      <Button
        variant="ghost"
        onPress={() => {
          setMode(mode === 'login' ? 'register' : 'login');
          setError(null);
        }}
      >
        <Button.Label>
          {mode === 'login' ? 'Noch kein Konto? Jetzt anlegen' : 'Schon ein Konto? Anmelden'}
        </Button.Label>
      </Button>
      {mode === 'login' ? (
        <Typography type="body-xs" className="text-muted text-center">
          Passwort vergessen? Melde dich beim Betreiber – er setzt es zurück.
        </Typography>
      ) : null}
    </AuthShell>
  );
}
