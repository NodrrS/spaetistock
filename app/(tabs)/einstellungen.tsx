import { useState } from 'react';
import { useRouter } from 'expo-router';
import {
  Barcode,
  Database,
  FileUp,
  History,
  Info,
  KeyRound,
  RotateCcw,
  Tags,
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
import { ConfirmDialog } from '@/components/spaeti/ConfirmDialog';
import { LicenseEntry } from '@/components/spaeti/LicenseEntry';
import { StatTile } from '@/components/spaeti/StatTile';
import { formatEuro } from '@/lib/format';
import { useInventoryStore } from '@/lib/store';
import { PLAYGROUND } from '@/lib/buildConfig';
import { CONTACT, useLicenseStore } from '@/lib/license';
import { kindLabel, licenseDaysLeft, licenseEnd } from '@/lib/licenseKey';
import { usePlan } from '@/lib/plan';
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
  const license = useLicenseStore((state) => state.license);
  const plan = usePlan();

  const [resetOpen, setResetOpen] = useState(false);
  const [licenseEntryOpen, setLicenseEntryOpen] = useState(false);
  const [muted, dangerForeground] = useThemeColor(['muted', 'danger-foreground']);

  const purchaseValue = products.reduce(
    (sum, product) => sum + product.stock * product.purchasePrice,
    0,
  );
  const salesValue = products.reduce((sum, product) => sum + product.stock * product.salesPrice, 0);
  const depositValue = products.reduce((sum, product) => sum + product.stock * product.deposit, 0);
  const lowCount = products.filter((product) => stockLevel(product) !== 'ok').length;
  const openOrders = orders.filter((order) => order.status === 'offen').length;
  const daysLeft = license ? licenseDaysLeft(license) : 0;
  const licenseText = license
    ? `${license.kunde} · ${kindLabel(license)} bis ${licenseEnd(license).toLocaleDateString(
        'de-DE',
      )} · ${daysLeft === 0 ? 'letzter Tag' : daysLeft === 1 ? 'noch 1 Tag' : `noch ${daysLeft} Tage`}`
    : 'Kein Lizenzcode hinterlegt.';

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      className="bg-background flex-1"
    >
      <ScrollView contentContainerClassName="gap-6 p-4 pb-16" keyboardShouldPersistTaps="handled">
        <View className="bg-surface border-border gap-4 rounded-2xl border p-4">
          <Typography type="h5">Laden</Typography>
          <TextField>
            <Label>Name</Label>
            <Input
              value={settings.storeName}
              onChangeText={(value) => setSettings({ storeName: value })}
              placeholder="Späti Kreuzberg"
            />
          </TextField>
          <TextField>
            <Label>Inhaber / Team</Label>
            <Input
              value={settings.ownerName}
              onChangeText={(value) => setSettings({ ownerName: value })}
              placeholder="optional"
            />
          </TextField>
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

          <Separator />

          <Button variant="danger" onPress={() => setResetOpen(true)}>
            <RotateCcw color={dangerForeground} size={18} />
            <Button.Label>Alle Daten löschen</Button.Label>
          </Button>
        </View>

        <View className="bg-surface border-border gap-3 rounded-2xl border p-4">
          <View className="flex-row items-center gap-2">
            <KeyRound color={muted} size={18} />
            <Typography type="h5">Lizenz</Typography>
          </View>
          <View className="gap-1">
            <Typography type="body-sm">{licenseText}</Typography>
            <Typography type="body-sm">{`Paket: ${plan.label} (${plan.priceLabel})`}</Typography>
            <Typography type="body-xs" className="text-muted">
              {`Danach ist die App gesperrt. Deine Daten bleiben erhalten und lassen sich exportieren. Einen neuen Code bekommst du von ${CONTACT}.`}
            </Typography>
          </View>
          {licenseEntryOpen ? (
            <LicenseEntry onApplied={() => setLicenseEntryOpen(false)} />
          ) : (
            <Button variant="secondary" onPress={() => setLicenseEntryOpen(true)}>
              <KeyRound color={muted} size={18} />
              <Button.Label>Neuen Code eingeben</Button.Label>
            </Button>
          )}
        </View>

        <View className="bg-accent-soft flex-row gap-3 rounded-2xl p-4">
          <Info color={muted} size={18} />
          <Typography type="body-xs" className="flex-1">
            Alles liegt nur auf diesem Gerät und funktioniert offline. Bestand, Zählungen und
            Bestellungen bleiben gespeichert, bis du sie hier löschst.
          </Typography>
        </View>
      </ScrollView>

      <ConfirmDialog
        isOpen={resetOpen}
        onOpenChange={setResetOpen}
        title="Alle Daten löschen"
        description="Produkte, Bewegungen, Bestellungen und laufende Zählungen werden entfernt. Das lässt sich nicht rückgängig machen."
        confirmLabel="Löschen"
        destructive
        onConfirm={resetAll}
      />
    </KeyboardAvoidingView>
  );
}
