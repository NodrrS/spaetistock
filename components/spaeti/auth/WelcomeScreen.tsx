import { Store, UserPlus } from 'lucide-react-native';
import { Button, Typography, useThemeColor } from 'heroui-native';
import { View } from 'react-native';
import { APP_NAME } from '@/lib/brand';
import { AuthCard, AuthShell } from './AuthShell';
import { LegacyDataCard, useLegacyData } from './LegacyDataCard';

/** Erster Bildschirm ohne Anmeldung: Inhaber oder Mitarbeiter. */
export function WelcomeScreen({ onOwner, onJoin }: { onOwner: () => void; onJoin: () => void }) {
  const [accent, accentForeground] = useThemeColor(['accent', 'accent-foreground']);
  const { legacy } = useLegacyData();

  return (
    <AuthShell
      icon={<Store color={accent} size={28} />}
      title={`Willkommen bei ${APP_NAME}`}
      description="Bestand, Bestellungen und Notizen – gemeinsam für den ganzen Laden, auf jedem Handy aktuell."
    >
      <AuthCard>
        <Button size="lg" onPress={onOwner}>
          <Store color={accentForeground} size={18} />
          <Button.Label>Ich bin Inhaber</Button.Label>
        </Button>
        <Typography type="body-xs" className="text-muted">
          Laden anlegen oder mit deinem Konto anmelden.
        </Typography>
        <View className="h-1" />
        <Button size="lg" variant="secondary" onPress={onJoin}>
          <UserPlus color={accent} size={18} />
          <Button.Label>Ich arbeite hier mit</Button.Label>
        </Button>
        <Typography type="body-xs" className="text-muted">
          Mit dem Einladungscode vom Inhaber beitreten – ohne E-Mail und Passwort.
        </Typography>
      </AuthCard>

      {legacy ? <LegacyDataCard legacy={legacy} variant="welcome" /> : null}
    </AuthShell>
  );
}
