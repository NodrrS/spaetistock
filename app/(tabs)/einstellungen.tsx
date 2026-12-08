import { useEffect, useState } from 'react';
import { useRouter } from 'expo-router';
import {
  Barcode,
  Database,
  FileUp,
  History,
  Info,
  LogOut,
  RotateCcw,
  Tags,
  Users,
} from 'lucide-react-native';
import {
  Button,
  Input,
  Label,
  Separator,
  TextField,
  Typography,
  useThemeColor,
} from 'heroui-native';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { AppearanceSection } from '@/components/spaeti/AppearanceSection';
import { ConfirmDialog, InfoBanner } from '@/components/spaeti/ConfirmDialog';
import { StatTile } from '@/components/spaeti/StatTile';
import { PLAYGROUND } from '@/lib/buildConfig';
import { messageFor } from '@/lib/cloud/errors';
import { useSession } from '@/lib/cloud/session';
import { formatEuro } from '@/lib/format';
import { usePlan } from '@/lib/plan';
import { useInventoryStore } from '@/lib/store';
import { stockLevel } from '@/lib/types';

export default function EinstellungenScreen() {
  const router = useRouter();
  const settings = useInventoryStore((state) => state.settings);
  const setSettings = useInventoryStore((state) => state.setSettings);
  const products = useInventoryStore((state) => state.products);
  const movements = useInventoryStore((state) => state.movements);
  const orders = useInventoryStore((state) => state.orders);
  const supplierPrices = useInventoryStore((state) => state.supplierPrices);
  const seedDemoData = useInventoryStore((state) => state.seedDemoData);
  const seedDemoHistory = useInventoryStore((state) => state.seedDemoHistory);
  const resetAll = useInventoryStore((state) => state.resetAll);
  const pending = useInventoryStore((state) => state.outbox.length);
  const me = useSession((state) => state.me);
  const email = useSession((state) => state.email);
  const members = useSession((state) => state.members);
  const signOut = useSession((state) => state.signOut);
  const plan = usePlan();
  const isOwner = me?.role === 'owner';

  const [resetOpen, setResetOpen] = useState(false);
  const [signOutOpen, setSignOutOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Der Ladenname wird beim Verlassen des Feldes gespeichert, nicht bei jedem Tastendruck –
  // sonst stünde jeder Buchstabe einzeln in der Aktivitätsliste.
  const [storeName, setStoreName] = useState(settings.storeName);
  useEffect(() => setStoreName(settings.storeName), [settings.storeName]);
  const [muted, dangerForeground] = useThemeColor(['muted', 'danger-foreground']);
  const staff = members.filter((member) => member.role === 'member').length;

  const purchaseValue = products.reduce(
    (sum, product) => sum + product.stock * product.purchasePrice,
    0,
  );
  const salesValue = products.reduce((sum, product) => sum + product.stock * product.salesPrice, 0);
  const depositValue = products.reduce((sum, product) => sum + product.stock * product.deposit, 0);
  const lowCount = products.filter((product) => stockLevel(product) !== 'ok').length;
  const openOrders = orders.filter((order) => order.status === 'offen').length;

  const saveStoreName = () => {
    const name = storeName.trim();
    if (name.length === 0) setStoreName(settings.storeName);
    else if (name !== settings.storeName) setSettings({ storeName: name });
  };

  const reset = async () => {
    setError(null);
    try {
      await resetAll();
    } catch (caught) {
      setError(messageFor(caught instanceof Error ? caught.message : String(caught)));
    }
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      className="bg-background flex-1"
    >
      <ScrollView contentContainerClassName="gap-6 p-4 pb-16" keyboardShouldPersistTaps="handled">
        <View className="bg-surface border-border gap-4 rounded-2xl border p-4">
          <Typography type="h5">Laden</Typography>
          <TextField isDisabled={!isOwner}>
            <Label>Name</Label>
            <Input
              value={storeName}
              onChangeText={setStoreName}
              onBlur={saveStoreName}
              onSubmitEditing={saveStoreName}
              placeholder="Späti Kreuzberg"
              editable={isOwner}
            />
          </TextField>
          <Button variant="secondary" onPress={() => router.push('/team')}>
            <Users color={muted} size={18} />
            <Button.Label>{`Team (${staff + 1} ${staff === 0 ? 'Person' : 'Personen'})`}</Button.Label>
          </Button>
          <Typography type="body-xs" className="text-muted">
            {`Paket: ${plan.label} (${plan.priceLabel})${
              plan.trialUntil
                ? ` · bis ${new Date(plan.trialUntil).toLocaleDateString('de-DE')}, danach Free`
                : plan.premiumUntil && !plan.complimentary
                  ? ` · bis ${new Date(plan.premiumUntil).toLocaleDateString('de-DE')}`
                  : ''
            }`}
          </Typography>
        </View>

        <AppearanceSection />

        <View className="gap-3">
          <Typography type="h5">Kennzahlen</Typography>
          <View className="flex-row gap-3">
            <StatTile label="Produkte" value={String(products.length)} />
            <StatTile
              label="Nachordern"
              value={String(lowCount)}
              tone={lowCount > 0 ? 'warning' : 'success'}
            />
            <StatTile label="Bestellungen" value={`${openOrders} offen`} />
          </View>
          <View className="flex-row gap-3">
            <StatTile label="Warenwert EK" value={formatEuro(purchaseValue)} />
            <StatTile label="Warenwert VK" value={formatEuro(salesValue)} />
            <StatTile label="Pfand" value={formatEuro(depositValue)} />
          </View>
        </View>

        <View className="bg-surface border-border gap-3 rounded-2xl border p-4">
          <Typography type="h5">Preise & Etiketten</Typography>

          <Button variant="secondary" onPress={() => router.push('/preise')}>
            <Tags color={muted} size={18} />
            <Button.Label>{`Preisvergleich (${supplierPrices.length} Angebote)`}</Button.Label>
          </Button>
          <Typography type="body-xs" className="text-muted">
            Gebindepreise mehrerer Lieferanten je Produkt vergleichen, Bestpreis erkennen und als
            Einkaufspreis übernehmen.
          </Typography>

          <Separator />

          <Button variant="secondary" onPress={() => router.push('/etiketten')}>
            <Barcode color={muted} size={18} />
            <Button.Label>Barcode-Etiketten drucken</Button.Label>
          </Button>
          <Typography type="body-xs" className="text-muted">
            A4-Bogen mit Name, Preis und EAN-Barcode. Produkte ohne EAN bekommen einen internen
            Barcode zum Scannen beim Zählen.
          </Typography>
        </View>

        <View className="bg-surface border-border gap-3 rounded-2xl border p-4">
          <Typography type="h5">Daten</Typography>

          <Button variant="secondary" onPress={() => router.push('/verlauf')}>
            <History color={muted} size={18} />
            <Button.Label>{`Verlauf ansehen (${movements.length})`}</Button.Label>
          </Button>

          <Button variant="secondary" onPress={() => router.push('/daten')}>
            <FileUp color={muted} size={18} />
            <Button.Label>Import & Export</Button.Label>
          </Button>
          <Typography type="body-xs" className="text-muted">
            Excel-Bericht für die Steuerberatung, Inventarliste als CSV, bearbeitete Listen
            hochladen oder eine komplette Sicherung erstellen.
          </Typography>

          <Separator />

          <Button variant="secondary" onPress={seedDemoData}>
            <Database color={muted} size={18} />
            <Button.Label>Demo-Sortiment ergänzen</Button.Label>
          </Button>
          <Typography type="body-xs" className="text-muted">
            Fügt typische Späti-Artikel hinzu, ohne bestehende Produkte zu überschreiben.
          </Typography>

          {PLAYGROUND ? (
            <>
              <Button
                variant="secondary"
                onPress={() => {
                  seedDemoHistory();
                  router.push('/auswertung');
                }}
              >
                <History color={muted} size={18} />
                <Button.Label>Demo-Verlauf (60 Tage) erzeugen</Button.Label>
              </Button>
              <Typography type="body-xs" className="text-muted">
                Nur im Playground: erfindet Verkäufe, Lieferungen und Inventuren für die Auswertung.
                Ersetzt vorhandene Tagessummen.
              </Typography>
            </>
          ) : null}

          {isOwner ? (
            <>
              <Separator />
              <Button variant="danger" onPress={() => setResetOpen(true)}>
                <RotateCcw color={dangerForeground} size={18} />
                <Button.Label>Alle Daten löschen</Button.Label>
              </Button>
            </>
          ) : null}
          {error ? <InfoBanner message={error} tone="warning" /> : null}
        </View>

        <View className="bg-surface border-border gap-3 rounded-2xl border p-4">
          <Typography type="h5">Konto</Typography>
          <Typography type="body-sm">
            {isOwner ? `Inhaber · ${email ?? ''}` : `${me?.displayName ?? ''} · Mitarbeiter-Gerät`}
          </Typography>
          <Button variant="secondary" isDisabled={pending > 0} onPress={() => setSignOutOpen(true)}>
            <LogOut color={muted} size={18} />
            <Button.Label>Abmelden</Button.Label>
          </Button>
          {pending > 0 ? (
            <Typography type="body-xs" className="text-muted">
              Abmelden geht erst, wenn alle Änderungen gespeichert sind (Internet nötig).
            </Typography>
          ) : null}
        </View>

        <View className="bg-accent-soft flex-row gap-3 rounded-2xl p-4">
          <Info color={muted} size={18} />
          <Typography type="body-xs" className="flex-1">
            Die Daten des Ladens liegen in Frankfurt (EU) und auf jedem Handy des Teams. Ohne
            Internet geht alles weiter – die Änderungen werden nachgeholt, sobald wieder Netz da
            ist.
          </Typography>
        </View>
      </ScrollView>

      <ConfirmDialog
        isOpen={resetOpen}
        onOpenChange={setResetOpen}
        title="Alle Daten löschen"
        description="Produkte, Bewegungen, Bestellungen und Notizen des ganzen Ladens werden entfernt – auf allen Handys. Das Team bleibt. Das lässt sich nicht rückgängig machen."
        confirmLabel="Löschen"
        destructive
        onConfirm={() => void reset()}
      />
      <ConfirmDialog
        isOpen={signOutOpen}
        onOpenChange={setSignOutOpen}
        title="Abmelden?"
        description={
          isOwner
            ? 'Du kannst dich jederzeit mit E-Mail und Passwort wieder anmelden.'
            : 'Auf diesem Gerät gibt es kein Passwort: Zum Wiederkommen brauchst du einen neuen Einladungscode vom Inhaber.'
        }
        confirmLabel="Abmelden"
        destructive={!isOwner}
        onConfirm={() => void signOut()}
      />
    </KeyboardAvoidingView>
  );
}
