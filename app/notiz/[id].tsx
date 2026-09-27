import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { NotebookPen, Trash2 } from 'lucide-react-native';
import {
  Button,
  Input,
  Label,
  TextArea,
  TextField,
  Typography,
  useThemeColor,
} from 'heroui-native';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { ConfirmDialog } from '@/components/spaeti/ConfirmDialog';
import { EmptyState } from '@/components/spaeti/EmptyState';
import { formatDateTime } from '@/lib/format';
import { goBackOrReplace } from '@/lib/navigation';
import { useInventoryStore } from '@/lib/store';

/** Tippen soll nicht bei jedem Zeichen den ganzen Speicher neu schreiben. */
const SAVE_DELAY_MS = 400;

export default function NotizScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();

  const note = useInventoryStore((state) => state.notes.find((entry) => entry.id === id));
  const updateNote = useInventoryStore((state) => state.updateNote);
  const deleteNote = useInventoryStore((state) => state.deleteNote);

  const [muted, danger] = useThemeColor(['muted', 'danger']);
  const [title, setTitle] = useState(note?.title ?? '');
  const [body, setBody] = useState(note?.body ?? '');
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Für das Aufräumen beim Verlassen: der Effekt unten läuft nur einmal und
  // würde sonst die Werte vom ersten Rendern sehen.
  const latest = useRef<{ title: string; body: string; id: string | undefined }>({
    title,
    body,
    id,
  });
  latest.current = { title, body, id };

  const dirty = note !== undefined && (title !== note.title || body !== note.body);

  useEffect(() => {
    if (!dirty || !id) return undefined;
    const timer = setTimeout(() => updateNote(id, { title, body }), SAVE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [dirty, id, title, body, updateNote]);

  useEffect(() => {
    return () => {
      const current = latest.current;
      if (!current.id) return;
      // Beim Verlassen den letzten Stand sichern – der Timer oben kommt sonst
      // nicht mehr dazu. Eine komplett leere Notiz wird gar nicht erst behalten.
      if (current.title.trim().length === 0 && current.body.trim().length === 0) {
        deleteNote(current.id);
      } else {
        updateNote(current.id, { title: current.title, body: current.body });
      }
    };
  }, [deleteNote, updateNote]);

  const savedAt = useMemo(() => (note ? formatDateTime(note.updatedAt) : ''), [note]);

  if (!note) {
    return (
      <View className="bg-background flex-1 justify-center">
        <EmptyState
          title="Notiz nicht gefunden"
          description="Sie wurde vermutlich gelöscht."
          icon={<NotebookPen color={muted} size={26} />}
          actionLabel="Zurück zu den Notizen"
          onAction={() => goBackOrReplace('/notizen')}
        />
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      className="bg-background flex-1"
    >
      <ScrollView
        className="flex-1"
        contentContainerClassName="gap-4 p-4 pb-16"
        keyboardShouldPersistTaps="handled"
      >
        <TextField>
          <Label>Titel</Label>
          <Input
            value={title}
            onChangeText={setTitle}
            placeholder="Worum geht es?"
            autoCapitalize="sentences"
          />
        </TextField>

        <TextField>
          <Label>Notiz</Label>
          <TextArea
            value={body}
            onChangeText={setBody}
            placeholder="Text eingeben"
            autoCapitalize="sentences"
          />
        </TextField>

        <View className="flex-row items-center gap-2">
          <Typography type="body-xs" className="text-muted flex-1">
            {dirty ? 'Wird gespeichert …' : `Gespeichert ${savedAt}`}
          </Typography>
          <Button
            size="sm"
            variant="ghost"
            accessibilityLabel="Notiz löschen"
            onPress={() => setConfirmDelete(true)}
          >
            <Trash2 color={danger} size={16} />
            <Button.Label>Löschen</Button.Label>
          </Button>
        </View>
      </ScrollView>

      <ConfirmDialog
        isOpen={confirmDelete}
        onOpenChange={setConfirmDelete}
        title="Notiz löschen"
        description="Die Notiz wird entfernt. Das lässt sich nicht rückgängig machen."
        confirmLabel="Löschen"
        destructive
        onConfirm={() => {
          setConfirmDelete(false);
          // Erst leeren, damit der Aufräum-Effekt beim Verlassen nichts neu anlegt.
          setTitle('');
          setBody('');
          latest.current = { title: '', body: '', id: undefined };
          deleteNote(note.id);
          goBackOrReplace('/notizen');
        }}
      />
    </KeyboardAvoidingView>
  );
}
