import { useState } from 'react';
import * as Clipboard from 'expo-clipboard';
import { ClipboardPaste, KeyRound } from 'lucide-react-native';
import { Button, Input, Label, TextField, Typography, useThemeColor } from 'heroui-native';
import { View } from 'react-native';
import { InfoBanner } from '@/components/spaeti/ConfirmDialog';
import { hapticSuccess, hapticWarning } from '@/lib/haptics';
import { CONTACT, useLicenseStore } from '@/lib/license';
import { kindLabel, licenseEnd } from '@/lib/licenseKey';

type Note = { text: string; tone: 'success' | 'warning' };

/**
 * Eingabe eines Lizenzcodes – auf dem Sperrbildschirm und in den Einstellungen.
 * Der Code kommt per WhatsApp; „Einfügen“ holt ihn aus der Zwischenablage, der Rest der
 * Nachricht darf mit drin sein.
 */
export function LicenseEntry({ onApplied }: { onApplied?: () => void }) {
  const apply = useLicenseStore((state) => state.apply);
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note | null>(null);
  const [muted, accentForeground] = useThemeColor(['muted', 'accent-foreground']);

  const paste = async () => {
    setNote(null);
    let text = '';
    try {
      text = await Clipboard.getStringAsync();
    } catch {
      setNote({
        text: 'Einfügen geht hier nicht automatisch. Halte das Feld gedrückt und wähle „Einfügen“.',
        tone: 'warning',
      });
      return;
    }
    if (text.trim().length === 0) {
      setNote({
        text: 'Die Zwischenablage ist leer. Halte den Code in der Nachricht gedrückt und wähle „Kopieren“.',
        tone: 'warning',
      });
      return;
    }
    setValue(text.trim());
  };

  const submit = async () => {
    if (busy || value.trim().length === 0) return;
    setBusy(true);
    setNote(null);
    const result = await apply(value);
    setBusy(false);
    if (!result.ok) {
      hapticWarning();
      setNote({ text: result.message, tone: 'warning' });
      return;
    }
    hapticSuccess();
    const { license } = result;
    setValue('');
    setNote({
      text: `Freigeschaltet: ${license.kunde} · ${license.premium ? 'Premium' : 'Basis'} · ${kindLabel(
        license,
      )} bis ${licenseEnd(license).toLocaleDateString('de-DE')}.`,
      tone: 'success',
    });
    onApplied?.();
  };

  return (
    <View className="gap-3">
      <TextField>
        <Label>Lizenzcode</Label>
        <Input
          value={value}
          onChangeText={setValue}
          placeholder="Code aus der Nachricht"
          autoCapitalize="none"
          autoCorrect={false}
          onSubmitEditing={() => void submit()}
        />
      </TextField>
      <View className="flex-row gap-3">
        <Button variant="secondary" className="flex-1" onPress={() => void paste()}>
          <ClipboardPaste color={muted} size={18} />
          <Button.Label>Einfügen</Button.Label>
        </Button>
        <Button
          className="flex-1"
          isDisabled={busy || value.trim().length === 0}
          onPress={() => void submit()}
        >
          <KeyRound color={accentForeground} size={18} />
          <Button.Label>{busy ? 'Prüfe …' : 'Freischalten'}</Button.Label>
        </Button>
      </View>
      {note ? <InfoBanner message={note.text} tone={note.tone} /> : null}
      <Typography type="body-xs" className="text-muted">
        {`Den Code bekommst du von ${CONTACT}.`}
      </Typography>
    </View>
  );
}
