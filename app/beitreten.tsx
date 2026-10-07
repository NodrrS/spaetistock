import { useEffect } from 'react';
import { useRouter } from 'expo-router';
import { CheckCircle2 } from 'lucide-react-native';
import { Button, useThemeColor } from 'heroui-native';
import { AuthShell } from '@/components/spaeti/auth/AuthShell';
import { useSession } from '@/lib/cloud/session';

const JUST_JOINED_MS = 2 * 60 * 1000;

/**
 * Ziel des Einladungslinks, wenn dieses Gerät schon angemeldet ist (sonst zeigt das
 * AuthGate den Beitritt). Ein Gerät gehört genau zu einem Laden.
 */
export default function BeitretenScreen() {
  const router = useRouter();
  const [success] = useThemeColor(['success']);
  const shopName = useSession((state) => state.shop?.name);
  const joinedAt = useSession((state) => state.me?.joinedAt);

  // Gerade über diesen Link beigetreten: gleich in die App, nicht „Schon dabei“ zeigen.
  useEffect(() => {
    if (joinedAt && Date.now() - Date.parse(joinedAt) < JUST_JOINED_MS) router.replace('/');
  }, [joinedAt, router]);

  return (
    <AuthShell
      icon={<CheckCircle2 color={success} size={28} />}
      title="Schon dabei"
      description={`Dieses Gerät gehört schon zu ${shopName ?? 'einem Laden'}. Der Einladungscode ist für ein anderes Handy gedacht.`}
    >
      <Button size="lg" onPress={() => router.replace('/')}>
        <Button.Label>Zur App</Button.Label>
      </Button>
    </AuthShell>
  );
}
