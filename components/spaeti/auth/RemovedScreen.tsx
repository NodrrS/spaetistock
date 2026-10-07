import { UserX } from 'lucide-react-native';
import { Button, Typography, useThemeColor } from 'heroui-native';
import { useSession } from '@/lib/cloud/session';
import { useInventoryStore } from '@/lib/store';
import { AuthCard, AuthShell } from './AuthShell';

/** Der Inhaber hat dieses Mitglied entfernt. */
export function RemovedScreen() {
  const [muted] = useThemeColor(['muted']);
  const shopName = useSession((state) => state.shop?.name);
  const signOut = useSession((state) => state.signOut);
  const pending = useInventoryStore((state) => state.outbox.length);

  return (
    <AuthShell
      icon={<UserX color={muted} size={28} />}
      title="Nicht mehr im Team"
      description={`Dieses Gerät gehört nicht mehr zu ${shopName ?? 'dem Laden'}. Wenn das ein Versehen war, bitte den Inhaber um einen neuen Einladungscode.`}
    >
      {pending > 0 ? (
        <AuthCard>
          <Typography type="body-sm">
            {pending === 1
              ? '1 Änderung von diesem Gerät konnte nicht mehr gespeichert werden.'
              : `${pending} Änderungen von diesem Gerät konnten nicht mehr gespeichert werden.`}
          </Typography>
        </AuthCard>
      ) : null}
      <Button size="lg" onPress={() => void signOut()}>
        <Button.Label>Neu beitreten</Button.Label>
      </Button>
    </AuthShell>
  );
}
