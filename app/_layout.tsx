// oxlint-disable-next-line eslint-plugin-import/no-unassigned-import
import '../global.css';

import { GestureHandlerRootView } from 'react-native-gesture-handler';
// Einzeln importiert: Der Sammel-Import legt alle 18 Schnitte ins Build, wir brauchen vier.
import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular';
import { Inter_500Medium } from '@expo-google-fonts/inter/500Medium';
import { Inter_600SemiBold } from '@expo-google-fonts/inter/600SemiBold';
import { Inter_700Bold } from '@expo-google-fonts/inter/700Bold';
import { useFonts } from '@expo-google-fonts/inter/useFonts';
import { useEffect } from 'react';
import { HeroUINativeProvider, useThemeColor } from 'heroui-native';
import { Uniwind } from 'uniwind';
import { SplashScreen, Stack } from 'expo-router';
import { Platform } from 'react-native';
import { enableScreens } from 'react-native-screens';
import { DarkTheme, DefaultTheme, ThemeProvider } from '@react-navigation/native';

import {
  applyAppearance,
  BASE_COLORS,
  useAppearanceStore,
  useResolvedAppearance,
} from '@/lib/appearance';
import { registerServiceWorker } from '@/lib/registerServiceWorker';
import { InstallPrompt } from '@/components/InstallPrompt';
import { GlowBackground } from '@/components/spaeti/GlowBackground';
import { HeaderBackButton } from '@/components/spaeti/HeaderBackButton';
import { AuthGate } from '@/components/spaeti/AuthGate';

// Im Web legen die Tabs inaktive Screens sonst nur per z-index nach hinten.
// Mit durchsichtigen Glas-Hintergründen schienen sie dann alle durcheinander;
// so blendet react-native-screens sie mit display: none aus.
if (Platform.OS === 'web') enableScreens(true);

// Start dunkel; die gespeicherte Wahl (Dunkel/Hell/Eigenes) schaltet RootLayout um.
Uniwind.setTheme('dark');

// Navigation malt sonst eine eigene, deckende Fläche über GlowBackground.
const navigationThemes = {
  dark: {
    ...DarkTheme,
    colors: { ...DarkTheme.colors, background: 'transparent', card: 'transparent' },
  },
  light: {
    ...DefaultTheme,
    colors: { ...DefaultTheme.colors, background: 'transparent', card: 'transparent' },
  },
};

void SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const { base } = useResolvedAppearance();
  const mode = useAppearanceStore((state) => state.mode);
  const customBase = useAppearanceStore((state) => state.customBase);
  const customAccent = useAppearanceStore((state) => state.customAccent);

  // Im Effekt statt beim Laden des Moduls: Uniwind legt seine Laufzeit-Styles
  // erst beim Start an und verwirft dabei frühere Überschreibungen.
  useEffect(() => {
    applyAppearance({ mode, customBase, customAccent });
  }, [mode, customBase, customAccent]);

  const [loaded, error] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
  });

  useEffect(() => {
    registerServiceWorker();
  }, []);

  useEffect(() => {
    if (loaded || error) {
      void SplashScreen.hideAsync();
    }
  }, [loaded, error]);

  if (!loaded && !error) {
    return null;
  }

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: BASE_COLORS[base] }}>
      <GlowBackground />
      <HeroUINativeProvider>
        <ThemeProvider value={navigationThemes[base]}>
          <AuthGate>
            <RootNavigator />
          </AuthGate>
          {/* Außerhalb des Gates: Mitarbeiter sollen die App installieren, BEVOR sie beitreten. */}
          <InstallPrompt />
        </ThemeProvider>
      </HeroUINativeProvider>
    </GestureHandlerRootView>
  );
}

function RootNavigator() {
  const [background, foreground] = useThemeColor(['background', 'foreground']);

  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: background },
        headerTintColor: foreground,
        headerTitleStyle: { color: foreground },
        headerShadowVisible: false,
        contentStyle: { backgroundColor: background },
      }}
    >
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen
        name="produkt/neu"
        options={{
          title: 'Neues Produkt',
          presentation: 'modal',
          headerLeft: () => <HeaderBackButton variant="close" fallback="/" />,
        }}
      />
      <Stack.Screen
        name="produkt/[id]"
        options={{
          title: 'Produkt',
          headerLeft: () => <HeaderBackButton variant="back" fallback="/" />,
        }}
      />
      <Stack.Screen
        name="notiz/[id]"
        options={{
          title: 'Notiz',
          headerLeft: () => <HeaderBackButton variant="back" fallback="/notizen" />,
        }}
      />
      <Stack.Screen
        name="scan"
        options={{
          title: 'Code scannen',
          presentation: 'modal',
          headerLeft: () => <HeaderBackButton variant="close" fallback="/" />,
        }}
      />
      <Stack.Screen
        name="auswertung"
        options={{
          title: 'Auswertung',
          headerLeft: () => <HeaderBackButton variant="back" fallback="/" />,
        }}
      />
      <Stack.Screen
        name="verlauf"
        options={{
          title: 'Verlauf',
          headerLeft: () => <HeaderBackButton variant="back" fallback="/einstellungen" />,
        }}
      />
      <Stack.Screen
        name="preise"
        options={{
          title: 'Preisvergleich',
          headerLeft: () => <HeaderBackButton variant="back" fallback="/einstellungen" />,
        }}
      />
      <Stack.Screen
        name="etiketten"
        options={{
          title: 'Etiketten drucken',
          headerLeft: () => <HeaderBackButton variant="back" fallback="/einstellungen" />,
        }}
      />
      <Stack.Screen
        name="daten"
        options={{
          title: 'Import & Export',
          headerLeft: () => <HeaderBackButton variant="back" fallback="/einstellungen" />,
        }}
      />
      <Stack.Screen
        name="team"
        options={{
          title: 'Team',
          headerLeft: () => <HeaderBackButton variant="back" fallback="/einstellungen" />,
        }}
      />
      <Stack.Screen
        name="aktivitaet"
        options={{
          title: 'Aktivität',
          headerLeft: () => <HeaderBackButton variant="back" fallback="/" />,
        }}
      />
      <Stack.Screen name="beitreten" options={{ headerShown: false }} />
    </Stack>
  );
}
