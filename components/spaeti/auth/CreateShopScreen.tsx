import { useEffect, useState } from 'react';
import { CheckCircle2, Store } from 'lucide-react-native';
import { Button, Input, Label, Switch, TextField, Typography, useThemeColor } from 'heroui-native';
import { View } from 'react-native';
import { InfoBanner } from '@/components/spaeti/ConfirmDialog';
import { messageFor } from '@/lib/cloud/errors';
import { keepSafetyCopy, type LegacyData } from '@/lib/cloud/legacy';
import type { Snapshot } from '@/lib/cloud/protocol';
import { useSession } from '@/lib/cloud/session';
import { callRpc } from '@/lib/cloud/supabase';
import { hapticSuccess, hapticWarning } from '@/lib/haptics';
import { AuthCard, AuthShell } from './AuthShell';
import { legacySummary, useLegacyData } from './LegacyDataCard';

type Result = { ok: boolean; products: number; mismatches: string[] };

/**
 * Prüft nach dem Hochladen, ob jedes Produkt mit seinem Bestand angekommen ist. Die alten
 * Daten bleiben ohnehin auf dem Gerät – das hier sagt nur, ob man ihnen trauen kann.
 */
function verify(legacy: LegacyData, snapshot: Snapshot): Result {
  const uploaded = new Map(snapshot.products.map((product) => [product.id, product.stock]));
  const mismatches: string[] = [];
  for (const product of legacy.backup.products) {
    const stock = uploaded.get(product.id);
    if (stock === undefined) mismatches.push(`${product.name}: fehlt`);
    else if (stock !== Math.max(product.stock, 0)) {
      mismatches.push(`${product.name}: ${stock} statt ${product.stock}`);
    }
  }
  return { ok: mismatches.length === 0, products: snapshot.products.length, mismatches };
}

/** Inhaber ohne Laden: Laden anlegen und dabei die Daten dieses Geräts übernehmen. */
export function CreateShopScreen() {
  const [accent, success] = useThemeColor(['accent', 'success']);
  const createShop = useSession((state) => state.createShop);
  const refresh = useSession((state) => state.refresh);
  const signOut = useSession((state) => state.signOut);
  const email = useSession((state) => state.email);
  const { loading, legacy } = useLegacyData();

  const [name, setName] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [migrate, setMigrate] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);

  useEffect(() => {
    if (legacy?.storeName) setName((current) => current || legacy.storeName);
  }, [legacy]);

  const valid = name.trim().length > 0 && displayName.trim().length > 0;

  const submit = async () => {
    if (!valid) return;
    setBusy(true);
    setError(null);
    try {
      const shopId = await createShop(name, displayName);
      if (legacy && migrate) {
        await keepSafetyCopy(legacy.json);
        await callRpc('import_backup', {
          p_shop: shopId,
          p_backup: {
            ...legacy.backup,
            settings: { ...legacy.backup.settings, storeName: name.trim() },
          },
        });
        const snapshot = await callRpc<Snapshot>('shop_snapshot', { p_shop: shopId });
        const checked = verify(legacy, snapshot);
        if (checked.ok) hapticSuccess();
        else hapticWarning();
        setResult(checked);
        return;
      }
      await refresh();
    } catch (caught) {
      hapticWarning();
      setError(messageFor(caught instanceof Error ? caught.message : String(caught)));
    } finally {
      setBusy(false);
    }
  };

  if (result) {
    return (
      <AuthShell
        icon={<CheckCircle2 color={result.ok ? success : accent} size={28} />}
        title={result.ok ? 'Alles übernommen' : 'Fast alles übernommen'}
        description={
          result.ok
            ? `${result.products} Produkte mit Bestand, Verlauf, Bestellungen und Notizen sind jetzt in deinem Laden.`
            : 'Bei einigen Produkten stimmt der Bestand nicht. Die alten Daten liegen weiter auf diesem Gerät – bitte beim Betreiber melden.'
        }
      >
        {result.ok ? null : (
          <AuthCard>
            {result.mismatches.slice(0, 10).map((line) => (
              <Typography key={line} type="body-sm">
                {line}
              </Typography>
            ))}
          </AuthCard>
        )}
        <Button size="lg" onPress={() => void refresh()}>
          <Button.Label>Los geht’s</Button.Label>
        </Button>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      icon={<Store color={accent} size={28} />}
      title="Deinen Laden anlegen"
      description={email ? `Angemeldet als ${email}.` : undefined}
    >
      <AuthCard>
        <TextField>
          <Label>Name des Ladens</Label>
          <Input value={name} onChangeText={setName} placeholder="z. B. Brudi Späti" />
        </TextField>
        <TextField>
          <Label>Dein Name</Label>
          <Input
            value={displayName}
            onChangeText={setDisplayName}
            placeholder="So sieht dich dein Team"
            autoComplete="given-name"
          />
        </TextField>
      </AuthCard>

      {loading ? null : legacy ? (
        <AuthCard>
          <View className="flex-row items-center gap-3">
            <View className="flex-1 gap-1">
              <Typography type="body-sm" className="font-semibold">
                Daten von diesem Gerät übernehmen
              </Typography>
              <Typography type="body-xs" className="text-muted">
                {legacySummary(legacy)}
              </Typography>
            </View>
            <Switch isSelected={migrate} onSelectedChange={setMigrate} />
          </View>
          <Typography type="body-xs" className="text-muted">
            Die alten Daten bleiben zusätzlich auf dem Gerät liegen, falls etwas schiefgeht.
          </Typography>
        </AuthCard>
      ) : null}

      <Button size="lg" isDisabled={busy || !valid} onPress={() => void submit()}>
        <Button.Label>{busy ? 'Wird angelegt …' : 'Laden anlegen'}</Button.Label>
      </Button>
      {error ? <InfoBanner message={error} tone="warning" /> : null}

      <Button variant="ghost" onPress={() => void signOut()}>
        <Button.Label>Mit anderem Konto anmelden</Button.Label>
      </Button>
    </AuthShell>
  );
}
