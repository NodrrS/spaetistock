import { useMemo, useState } from 'react';
import { Plus, X } from 'lucide-react-native';
import {
  Button,
  Chip,
  Description,
  FieldError,
  Input,
  Label,
  TextField,
  Typography,
  useThemeColor,
} from 'heroui-native';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { parseInteger, parseNumber } from '@/lib/format';
import { sortedSuppliers, useInventoryStore } from '@/lib/store';
import {
  CATEGORIES,
  CATEGORY_LABELS,
  type Category,
  type Product,
  type ProductDraft,
  UNITS,
  type Unit,
} from '@/lib/types';

/** So viele Vorschläge passen in zwei, drei Zeilen, ohne das Formular zu fluten. */
const MAX_SUPPLIER_CHIPS = 8;

type Props = {
  initial?: Product;
  defaultBarcode?: string;
  submitLabel: string;
  onSubmit: (draft: ProductDraft) => void;
  /** Zeigt zusätzlich einen "Abbrechen"-Knopf, falls das Formular geschlossen werden können muss. */
  onCancel?: () => void;
};

function toInput(value: number): string {
  return String(value).replace('.', ',');
}

export function ProductForm({ initial, defaultBarcode, submitLabel, onSubmit, onCancel }: Props) {
  const knownSuppliers = useInventoryStore((state) => state.suppliers);
  const rememberSupplier = useInventoryStore((state) => state.rememberSupplier);
  const forgetSupplier = useInventoryStore((state) => state.forgetSupplier);

  const [muted, danger] = useThemeColor(['muted', 'danger']);

  // Zuletzt benutzte zuerst; ein neues Produkt startet beim häufigsten Lieferanten.
  const recent = useMemo(() => sortedSuppliers(knownSuppliers), [knownSuppliers]);

  const [name, setName] = useState(initial?.name ?? '');
  const [category, setCategory] = useState<Category>(initial?.category ?? 'bier');
  const [unit, setUnit] = useState<Unit>(initial?.unit ?? 'Flasche');
  const [barcode, setBarcode] = useState(initial?.barcode ?? defaultBarcode ?? '');
  const [supplier, setSupplier] = useState(initial?.supplier ?? recent[0]?.name ?? '');
  const [stock, setStock] = useState(toInput(initial?.stock ?? 0));
  const [minStock, setMinStock] = useState(toInput(initial?.minStock ?? 6));
  const [parLevel, setParLevel] = useState(toInput(initial?.parLevel ?? 24));
  const [packSize, setPackSize] = useState(toInput(initial?.packSize ?? 20));
  const [purchasePrice, setPurchasePrice] = useState(toInput(initial?.purchasePrice ?? 0));
  const [salesPrice, setSalesPrice] = useState(toInput(initial?.salesPrice ?? 0));
  const [deposit, setDeposit] = useState(toInput(initial?.deposit ?? 0));
  const [touched, setTouched] = useState(false);
  /** Löschmodus für die Liste – sonst löscht man beim Auswählen versehentlich etwas. */
  const [editingSuppliers, setEditingSuppliers] = useState(false);
  /** Nicht null, solange das Eingabefeld für einen neuen Lieferanten offen ist. */
  const [newSupplier, setNewSupplier] = useState<string | null>(null);
  /** Zuletzt entfernter Lieferant, solange das Rückgängig angeboten wird. */
  const [removed, setRemoved] = useState<{ name: string; used: number } | null>(null);

  /** Vorschläge plus der gerade eingetippte Name, damit die Auswahl sichtbar bleibt. */
  const supplierChips = useMemo(() => {
    const names = recent.slice(0, MAX_SUPPLIER_CHIPS).map((entry) => entry.name);
    const current = supplier.trim();
    if (
      current.length > 0 &&
      !names.some((entry) => entry.toLowerCase() === current.toLowerCase())
    ) {
      names.unshift(current);
    }
    return names;
  }, [recent, supplier]);

  /** Nur gespeicherte Namen lassen sich löschen, nicht der gerade getippte. */
  const storedNames = useMemo(
    () => new Set(knownSuppliers.map((entry) => entry.name.toLowerCase())),
    [knownSuppliers],
  );

  /**
   * Entfernt sofort statt nachzufragen: Es geht nichts verloren – die Produkte
   * behalten ihren Lieferantennamen, nur der Vorschlag verschwindet. Für den
   * Fehlgriff gibt es darunter ein Rückgängig.
   */
  const removeSupplier = (value: string) => {
    const used = useInventoryStore
      .getState()
      .products.filter((product) => product.supplier.toLowerCase() === value.toLowerCase()).length;
    forgetSupplier(value);
    if (supplier.trim().toLowerCase() === value.toLowerCase()) {
      const next = recent.find((entry) => entry.name.toLowerCase() !== value.toLowerCase());
      setSupplier(next?.name ?? '');
    }
    setRemoved({ name: value, used });
  };

  const confirmNewSupplier = () => {
    const value = (newSupplier ?? '').trim();
    if (value.length > 0) {
      rememberSupplier(value);
      setSupplier(value);
    }
    setNewSupplier(null);
  };

  const nameInvalid = touched && name.trim().length === 0;

  const handleSubmit = () => {
    setTouched(true);
    if (name.trim().length === 0) return;
    onSubmit({
      name: name.trim(),
      category,
      unit,
      barcode: barcode.trim() === '' ? undefined : barcode.trim(),
      supplier: supplier.trim() === '' ? 'Sonstige' : supplier.trim(),
      stock: parseInteger(stock),
      minStock: parseInteger(minStock),
      parLevel: parseInteger(parLevel),
      packSize: Math.max(parseInteger(packSize), 1),
      purchasePrice: parseNumber(purchasePrice),
      salesPrice: parseNumber(salesPrice),
      deposit: parseNumber(deposit),
    });
  };

  return (
    <>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        className="flex-1"
      >
        <ScrollView
          className="flex-1"
          contentContainerClassName="gap-6 p-4 pb-16"
          keyboardShouldPersistTaps="handled"
        >
          <View className="gap-4">
            <TextField isInvalid={nameInvalid}>
              <Label>Produktname</Label>
              <Input
                placeholder="z. B. Sterni 0,5 l"
                value={name}
                onChangeText={setName}
                autoCapitalize="sentences"
              />
              <FieldError>Bitte einen Namen eingeben</FieldError>
            </TextField>

            <View className="gap-2">
              <Label>Kategorie</Label>
              <View className="flex-row flex-wrap gap-2">
                {CATEGORIES.map((option) => (
                  <Chip
                    key={option}
                    size="md"
                    variant={option === category ? 'primary' : 'secondary'}
                    color={option === category ? 'accent' : 'default'}
                    onPress={() => setCategory(option)}
                  >
                    <Chip.Label>{CATEGORY_LABELS[option]}</Chip.Label>
                  </Chip>
                ))}
              </View>
            </View>

            <View className="gap-2">
              <Label>Einheit</Label>
              <View className="flex-row flex-wrap gap-2">
                {UNITS.map((option) => (
                  <Chip
                    key={option}
                    size="md"
                    variant={option === unit ? 'primary' : 'secondary'}
                    color={option === unit ? 'accent' : 'default'}
                    onPress={() => setUnit(option)}
                  >
                    <Chip.Label>{option}</Chip.Label>
                  </Chip>
                ))}
              </View>
            </View>
          </View>

          <View className="gap-4">
            <Typography type="h5">Bestand & Nachschub</Typography>
            <View className="flex-row gap-3">
              <TextField className="flex-1">
                <Label>Bestand</Label>
                <Input value={stock} onChangeText={setStock} keyboardType="number-pad" />
              </TextField>
              <TextField className="flex-1">
                <Label>Gebinde</Label>
                <Input value={packSize} onChangeText={setPackSize} keyboardType="number-pad" />
                <Description>Stück pro Kiste</Description>
              </TextField>
            </View>
            <View className="flex-row gap-3">
              <TextField className="flex-1">
                <Label>Meldebestand</Label>
                <Input value={minStock} onChangeText={setMinStock} keyboardType="number-pad" />
                <Description>ab hier nachordern</Description>
              </TextField>
              <TextField className="flex-1">
                <Label>Sollbestand</Label>
                <Input value={parLevel} onChangeText={setParLevel} keyboardType="number-pad" />
                <Description>bis hier auffüllen</Description>
              </TextField>
            </View>
          </View>

          <View className="gap-4">
            <Typography type="h5">Preise</Typography>
            <View className="flex-row gap-3">
              <TextField className="flex-1">
                <Label>Einkauf €</Label>
                <Input
                  value={purchasePrice}
                  onChangeText={setPurchasePrice}
                  keyboardType="decimal-pad"
                />
              </TextField>
              <TextField className="flex-1">
                <Label>Verkauf €</Label>
                <Input value={salesPrice} onChangeText={setSalesPrice} keyboardType="decimal-pad" />
              </TextField>
              <TextField className="flex-1">
                <Label>Pfand €</Label>
                <Input value={deposit} onChangeText={setDeposit} keyboardType="decimal-pad" />
              </TextField>
            </View>
          </View>

          <View className="gap-4">
            <View className="flex-row items-center gap-2">
              <Typography type="h5" className="flex-1">
                Lieferant & Barcode
              </Typography>
              {recent.length > 0 ? (
                <Button
                  size="sm"
                  variant="ghost"
                  onPress={() => {
                    setEditingSuppliers((value) => !value);
                    setNewSupplier(null);
                  }}
                >
                  <Button.Label>{editingSuppliers ? 'Fertig' : 'Liste bearbeiten'}</Button.Label>
                </Button>
              ) : null}
            </View>

            <View className="flex-row flex-wrap gap-2">
              {supplierChips.map((option) => {
                const removable = editingSuppliers && storedNames.has(option.toLowerCase());
                const selected = !editingSuppliers && option === supplier;
                return (
                  <Chip
                    key={option}
                    size="md"
                    variant={selected ? 'primary' : 'secondary'}
                    color={selected ? 'accent' : removable ? 'danger' : 'default'}
                    accessibilityLabel={
                      removable ? `${option} aus der Liste löschen` : `Lieferant ${option} wählen`
                    }
                    onPress={() => (removable ? removeSupplier(option) : setSupplier(option))}
                  >
                    <Chip.Label>
                      <View className="flex-row items-center gap-1">
                        <Typography type="body-sm">{option}</Typography>
                        {removable ? <X color={danger} size={13} /> : null}
                      </View>
                    </Chip.Label>
                  </Chip>
                );
              })}

              {editingSuppliers || newSupplier !== null ? null : (
                <Chip
                  size="md"
                  variant="secondary"
                  accessibilityLabel="Lieferant zur Liste hinzufügen"
                  onPress={() => setNewSupplier('')}
                >
                  <Chip.Label>
                    <Plus color={muted} size={14} />
                  </Chip.Label>
                </Chip>
              )}
            </View>

            {editingSuppliers ? (
              <Typography type="body-xs" className="text-muted">
                Tippe einen Lieferanten an, um ihn aus der Liste zu nehmen. Deine Produkte behalten
                den Namen.
              </Typography>
            ) : null}

            {removed ? (
              <View className="bg-surface border-border flex-row items-center gap-2 rounded-2xl border p-3">
                <Typography type="body-xs" className="text-muted flex-1">
                  {`„${removed.name}“ ist aus der Liste. ${
                    removed.used === 0
                      ? 'Kein Produkt benutzt den Namen.'
                      : removed.used === 1
                        ? '1 Produkt behält den Namen.'
                        : `${removed.used} Produkte behalten den Namen.`
                  }`}
                </Typography>
                <Button
                  size="sm"
                  variant="secondary"
                  onPress={() => {
                    rememberSupplier(removed.name);
                    setRemoved(null);
                  }}
                >
                  <Button.Label>Rückgängig</Button.Label>
                </Button>
              </View>
            ) : null}

            {newSupplier !== null ? (
              <View className="flex-row items-end gap-2">
                <TextField className="flex-1">
                  <Label>Neuer Lieferant</Label>
                  <Input
                    value={newSupplier}
                    onChangeText={setNewSupplier}
                    placeholder="z. B. Ali Getränke"
                    autoFocus
                    autoCapitalize="words"
                    onSubmitEditing={confirmNewSupplier}
                  />
                </TextField>
                <Button size="md" variant="ghost" onPress={() => setNewSupplier(null)}>
                  <Button.Label>Abbrechen</Button.Label>
                </Button>
                <Button size="md" onPress={confirmNewSupplier}>
                  <Button.Label>Hinzufügen</Button.Label>
                </Button>
              </View>
            ) : null}
            <TextField>
              <Label>Lieferant</Label>
              <Input value={supplier} onChangeText={setSupplier} placeholder="Großhandel" />
              <Description>Neue Namen merkt sich die App für das nächste Produkt</Description>
            </TextField>
            <TextField>
              <Label>Barcode</Label>
              <Input
                value={barcode}
                onChangeText={setBarcode}
                placeholder="EAN, optional"
                keyboardType="number-pad"
              />
              <Description>Für das Scannen an der Kasse</Description>
            </TextField>
          </View>

          {onCancel ? (
            <View className="flex-row gap-3">
              <Button size="lg" variant="ghost" className="flex-1" onPress={onCancel}>
                <Button.Label>Abbrechen</Button.Label>
              </Button>
              <Button size="lg" className="flex-1" onPress={handleSubmit}>
                <Button.Label>{submitLabel}</Button.Label>
              </Button>
            </View>
          ) : (
            <Button size="lg" onPress={handleSubmit}>
              <Button.Label>{submitLabel}</Button.Label>
            </Button>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </>
  );
}
