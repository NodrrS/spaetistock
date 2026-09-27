import { useMemo, useState } from 'react';
import {
  Button,
  Chip,
  Description,
  FieldError,
  Input,
  Label,
  TextField,
  Typography,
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
          <Typography type="h5">Lieferant & Barcode</Typography>
          <View className="flex-row flex-wrap gap-2">
            {supplierChips.map((option) => (
              <Chip
                key={option}
                size="md"
                variant={option === supplier ? 'primary' : 'secondary'}
                color={option === supplier ? 'accent' : 'default'}
                onPress={() => setSupplier(option)}
              >
                <Chip.Label>{option}</Chip.Label>
              </Chip>
            ))}
          </View>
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
  );
}
