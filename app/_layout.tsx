// oxlint-disable-next-line eslint-plugin-import/no-unassigned-import
import '../global.css';

import { GestureHandlerRootView } from 'react-native-gesture-handler';
import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  useFonts,
} from '@expo-google-fonts/inter';
import { useEffect } from 'react';
import { HeroUINativeProvider, useThemeColor } from 'heroui-native';
import { Uniwind } from 'uniwind';
import { SplashScreen, Stack } from 'expo-router';

import { registerServiceWorker } from '@/lib/registerServiceWorker';
import { InstallPrompt } from '@/components/InstallPrompt';
import { HeaderBackButton } from '@/components/spaeti/HeaderBackButton';
import { TrialGate } from '@/components/spaeti/TrialGate';

// Die App ist bewusst hell; ein Dark Mode kann hier später umgeschaltet werden.
Uniwind.setTheme('light');

void SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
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
    <GestureHandlerRootView style={{ flex: 1 }}>
      <HeroUINativeProvider>
        <TrialGate>
          <RootNavigator />
          <InstallPrompt />
        </TrialGate>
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
    </Stack>
  );
}
