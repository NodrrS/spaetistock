import { useMemo, useState } from 'react';
import { FlashList } from '@shopify/flash-list';
import { useRouter } from 'expo-router';
import { NotebookPen, Plus } from 'lucide-react-native';
import { Button, PressableFeedback, SearchField, Typography, useThemeColor } from 'heroui-native';
import { View } from 'react-native';
import { EmptyState } from '@/components/spaeti/EmptyState';
import { formatDateTime } from '@/lib/format';
import { hapticTap } from '@/lib/haptics';
import { useInventoryStore } from '@/lib/store';
import { type Note, notePreview, noteTitle } from '@/lib/types';

function Separator() {
  return <View className="h-2" />;
}

export default function NotizenScreen() {
  const router = useRouter();
  const notes = useInventoryStore((state) => state.notes);
  const addNote = useInventoryStore((state) => state.addNote);

  const [query, setQuery] = useState('');
  const [muted, accentForeground] = useThemeColor(['muted', 'accent-foreground']);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const list =
      needle.length === 0
        ? notes
        : notes.filter(
            (note) =>
              note.title.toLowerCase().includes(needle) || note.body.toLowerCase().includes(needle),
          );
    // Zuletzt bearbeitete oben – wie im Notizblock, in dem man vorne weiterschreibt.
    return [...list].sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
  }, [notes, query]);

  const openNew = () => {
    hapticTap();
    const note = addNote({ title: '', body: '' });
    router.push({ pathname: '/notiz/[id]', params: { id: note.id } });
  };

  const header =
    notes.length === 0 ? null : (
      <View className="gap-3 pb-3">
        <SearchField value={query} onChange={setQuery}>
          <SearchField.Group>
            <SearchField.SearchIcon />
            <SearchField.Input placeholder="In Notizen suchen" />
            <SearchField.ClearButton />
          </SearchField.Group>
        </SearchField>
        <Typography type="body-xs" className="text-muted">
          {`${filtered.length} von ${notes.length}`}
        </Typography>
      </View>
    );

  const renderItem = ({ item }: { item: Note }) => {
    const preview = notePreview(item);
    return (
      <PressableFeedback
        accessibilityRole="button"
        onPress={() => router.push({ pathname: '/notiz/[id]', params: { id: item.id } })}
        className="bg-surface border-border gap-1 rounded-2xl border p-4"
      >
        <Typography type="body" numberOfLines={1} className="font-semibold">
          {noteTitle(item)}
        </Typography>
        {preview.length > 0 ? (
          <Typography type="body-sm" numberOfLines={2} className="text-muted">
            {preview}
          </Typography>
        ) : null}
        <Typography type="body-xs" className="text-muted">
          {formatDateTime(item.updatedAt)}
        </Typography>
      </PressableFeedback>
    );
  };

  return (
    <View className="bg-background flex-1">
      <FlashList
        data={filtered}
        renderItem={renderItem}
        keyExtractor={(item) => item.id}
        ItemSeparatorComponent={Separator}
        ListHeaderComponent={header}
        contentContainerStyle={{ padding: 16, paddingBottom: 112 }}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={
          notes.length === 0 ? (
            <EmptyState
              title="Noch keine Notiz"
              description="Für alles, was sonst auf einem Zettel neben der Kasse landet: Reklamationen, Absprachen mit dem Lieferanten, was nachbestellt werden soll."
              icon={<NotebookPen color={muted} size={26} />}
              actionLabel="Erste Notiz schreiben"
              onAction={openNew}
            />
          ) : (
            <EmptyState
              title="Keine Treffer"
              description="Andere Wörter probieren oder die Suche zurücksetzen."
              icon={<NotebookPen color={muted} size={26} />}
            />
          )
        }
      />

      <Button size="lg" className="absolute right-4 bottom-5" onPress={openNew}>
        <Plus color={accentForeground} size={18} />
        <Button.Label>Notiz</Button.Label>
      </Button>
    </View>
  );
}
