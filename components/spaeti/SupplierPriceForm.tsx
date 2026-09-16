import { useState } from 'react';
import { Button, Description, Input, Label, TextField, Typography } from 'heroui-native';
import { Chip } from 'heroui-native';
import { View } from 'react-native';
import { SUPPLIERS } from '@/lib/catalog';
import { formatEuro, parseInteger, parseNumber } from '@/lib/format';
import { useInventoryStore } from '@/lib/store';
import type { SupplierPrice, Unit } from '@/lib/types';

type Props = {
  productId: string;
  unit: Unit;
  defaultPackSize: number;
  initial?: SupplierPrice;
  onDone: () => void;
};

function toInput(value: number): string {
  return String(value).replace('.', ',');
}

export function SupplierPriceForm({ productId, unit, defaultPackSize, initial, onDone }: Props) {
  const upsertSupplierPrice = useInventoryStore((state) => state.upsertSupplierPrice);

  const [supplier, setSupplier] = useState(initial?.supplier ?? SUPPLIERS[0]);
  const [packPrice, setPackPrice] = useState(toInput(initial?.packPrice ?? 0));
  const [packSize, setPackSize] = useState(toInput(initial?.packSize ?? defaultPackSize));
  const [note, setNote] = useState(initial?.note ?? '');
  const [touched, setTouched] = useState(false);

  const price = parseNumber(packPrice);
  const size = Math.max(parseInteger(packSize), 1);
  const unitPrice = price / size;
  const priceInvalid = touched && price <= 0;

  const handleSubmit = () => {
    setTouched(true);
    if (price <= 0) return;
    upsertSupplierPrice(
      {
        productId,
        supplier,
        packPrice: price,
        packSize: size,
        note: note.trim() === '' ? undefined : note.trim(),
      },
      initial?.id,
    );
    onDone();
  };

  return (
    <View className="border-border gap-4 rounded-2xl border p-3">
      <Typography type="body-sm" className="font-semibold">
        {initial ? 'Preis bearbeiten' : 'Preis erfassen'}
      </Typography>

      <View className="gap-2">
        <Label>Lieferant</Label>
        <View className="flex-row flex-wrap gap-2">
          {SUPPLIERS.map((option) => (
            <Chip
              key={option}
              size="sm"
              variant={option === supplier ? 'primary' : 'secondary'}
              color={option === supplier ? 'accent' : 'default'}
              onPress={() => setSupplier(option)}
            >
              <Chip.Label>{option}</Chip.Label>
            </Chip>
          ))}
        </View>
        <TextField>
          <Input value={supplier} onChangeText={setSupplier} placeholder="Großhandel" />
        </TextField>
      </View>

      <View className="flex-row gap-3">
        <TextField className="flex-1" isInvalid={priceInvalid}>
          <Label>Gebindepreis €</Label>
          <Input value={packPrice} onChangeText={setPackPrice} keyboardType="decimal-pad" />
          <Description>Preis für ein ganzes Gebinde</Description>
        </TextField>
        <TextField className="flex-1">
          <Label>{`Gebinde (${unit})`}</Label>
          <Input value={packSize} onChangeText={setPackSize} keyboardType="number-pad" />
          <Description>Stück pro Kiste</Description>
        </TextField>
      </View>

      <TextField>
        <Label>Notiz</Label>
        <Input value={note} onChangeText={setNote} placeholder="z. B. Abholpreis, ab 5 Kisten" />
      </TextField>

      <View className="bg-accent-soft rounded-xl p-3">
        <Typography type="body-sm">
          {price > 0
            ? `Stückpreis: ${formatEuro(unitPrice)} pro ${unit}`
            : 'Gebindepreis eingeben, der Stückpreis wird berechnet.'}
        </Typography>
      </View>

      <View className="flex-row gap-2">
        <Button variant="ghost" className="flex-1" onPress={onDone}>
          <Button.Label>Abbrechen</Button.Label>
        </Button>
        <Button className="flex-1" onPress={handleSubmit}>
          <Button.Label>Speichern</Button.Label>
        </Button>
      </View>
    </View>
  );
}
