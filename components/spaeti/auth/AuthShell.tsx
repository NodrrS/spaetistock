import type { ReactNode } from 'react';
import { ChevronLeft } from 'lucide-react-native';
import { Button, Typography, useThemeColor } from 'heroui-native';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/** Rahmen für alle Bildschirme vor der App: Symbol, Titel, Text, darunter der Inhalt. */
export function AuthShell({
  icon,
  title,
  description,
  onBack,
  children,
}: {
  icon: ReactNode;
  title: string;
  description?: string;
  onBack?: () => void;
  children?: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const [muted] = useThemeColor(['muted']);

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      className="bg-background flex-1"
    >
      <ScrollView
        className="flex-1"
        contentContainerClassName="flex-grow justify-center gap-6 px-6 py-8"
        contentContainerStyle={{ paddingTop: insets.top + 24, paddingBottom: insets.bottom + 32 }}
        keyboardShouldPersistTaps="handled"
      >
        {onBack ? (
          <View className="flex-row">
            <Button variant="ghost" size="sm" onPress={onBack}>
              <ChevronLeft color={muted} size={18} />
              <Button.Label>Zurück</Button.Label>
            </Button>
          </View>
        ) : null}
        <View className="items-center gap-3">
          <View className="bg-accent-soft size-16 items-center justify-center rounded-full">
            {icon}
          </View>
          <Typography type="h4" className="text-center">
            {title}
          </Typography>
          {description ? (
            <Typography type="body" className="text-muted text-center">
              {description}
            </Typography>
          ) : null}
        </View>
        {children}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

/** Weiße Karte für Formulare und Hinweise auf diesen Bildschirmen. */
export function AuthCard({ children }: { children: ReactNode }) {
  return <View className="bg-surface border-border gap-3 rounded-2xl border p-4">{children}</View>;
}
