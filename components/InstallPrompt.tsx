import { useCallback, useEffect, useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { Text } from 'heroui-native';

/**
 * Install affordance for the PWA, web only:
 * - Android/Chrome: captures `beforeinstallprompt` and shows an "Install" button
 *   that triggers the native install prompt.
 * - iOS/Safari: no programmatic prompt exists, so shows a one-time
 *   "Share → Add to Home Screen" hint (dismissal persisted).
 *
 * Hidden when already installed (standalone display mode) and inside iframes.
 */

// Chrome's install event — not yet in lib.dom.
interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

declare global {
  interface WindowEventMap {
    beforeinstallprompt: BeforeInstallPromptEvent;
  }
}

const HINT_DISMISSED_KEY = 'pwa-install-hint-dismissed';
/** Kurz warten, damit Chrome sein `beforeinstallprompt` noch feuern kann. */
const MANUAL_HINT_DELAY_MS = 2500;

function isEligibleBrowserContext(): boolean {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return false;
  // Already installed / running standalone (navigator.standalone is iOS-only).
  const standalone =
    window.matchMedia('(display-mode: standalone)').matches ||
    Reflect.get(navigator, 'standalone') === true;
  if (standalone) return false;
  // Embedded in an iframe: installing is not possible there.
  if (window.self !== window.top) return false;
  return true;
}

type MobilePlatform = 'ios' | 'android';

/**
 * Auf dem Handy gibt es oft keinen automatischen Install-Knopf: iOS unterstützt
 * `beforeinstallprompt` grundsätzlich nicht, und Chrome auf Android feuert es nur unter
 * eigenen Bedingungen. Deshalb zeigen wir dort eine Anleitung von Hand.
 */
function mobilePlatform(): MobilePlatform | null {
  const ua = navigator.userAgent;
  // Android zuerst prüfen: die iPadOS-Erkennung unten ist eine Heuristik, die sonst
  // fälschlich greifen kann (z. B. wenn `platform` MacIntel meldet, der Browser aber
  // ein Android-Gerät emuliert).
  if (/Android/.test(ua)) return 'android';
  if (/iPad|iPhone|iPod/.test(ua)) return 'ios';
  // iPadOS 13+ gibt sich als macOS aus, ist aber touch-fähig.
  if (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) return 'ios';
  return null;
}

const HINT_TEXT: Record<MobilePlatform, string> = {
  ios: 'Tippe unten auf „Teilen“ und dann auf „Zum Home-Bildschirm“',
  android: 'Menü oben rechts (drei Punkte) und dann „App installieren“',
};

const TAB_BAR_HEIGHT = 49;
// Platz für den schwebenden „+ Produkt“-Button im Bestand, damit der Hinweis ihn nicht verdeckt.
const FAB_CLEARANCE = 76;

export function InstallPrompt() {
  const [installEvent, setInstallEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [manualHint, setManualHint] = useState<MobilePlatform | null>(null);
  const insets = useSafeAreaInsets();
  const bottom = insets.bottom + TAB_BAR_HEIGHT + FAB_CLEARANCE;

  useEffect(() => {
    if (!isEligibleBrowserContext()) return undefined;

    const handleBeforeInstallPrompt = (event: BeforeInstallPromptEvent) => {
      event.preventDefault();
      setInstallEvent(event);
    };
    const handleAppInstalled = () => {
      setInstallEvent(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  useEffect(() => {
    if (!isEligibleBrowserContext()) return undefined;
    const platform = mobilePlatform();
    if (!platform) return undefined;

    let cancelled = false;
    const timer = setTimeout(() => {
      void (async () => {
        try {
          const dismissed = await AsyncStorage.getItem(HINT_DISMISSED_KEY);
          if (!cancelled && !dismissed) setManualHint(platform);
        } catch (_error) {
          // no-op on storage errors
        }
      })();
    }, MANUAL_HINT_DELAY_MS);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, []);

  const handleInstall = useCallback(() => {
    if (!installEvent) return;
    void (async () => {
      await installEvent.prompt();
      await installEvent.userChoice;
      // The captured event is single-use regardless of the user's choice.
      setInstallEvent(null);
    })();
  }, [installEvent]);

  const dismissManualHint = useCallback(() => {
    setManualHint(null);
    AsyncStorage.setItem(HINT_DISMISSED_KEY, 'true').catch(() => {});
  }, []);

  if (Platform.OS !== 'web') return null;

  if (installEvent) {
    return (
      <View
        style={{ bottom }}
        className="border-border bg-surface absolute right-4 left-4 z-50 flex-row items-center gap-3 rounded-lg border p-4 shadow-lg"
      >
        <View className="flex-1">
          <Text.Paragraph type="body-sm" weight="semibold">
            Zum Home-Bildschirm
          </Text.Paragraph>
          <Text.Paragraph type="body-xs" className="text-muted">
            App installieren und im Vollbild nutzen
          </Text.Paragraph>
        </View>
        <Pressable
          accessibilityRole="button"
          className="rounded-md px-3 py-2"
          onPress={() => setInstallEvent(null)}
        >
          <Text.Paragraph type="body-sm" weight="semibold" className="text-muted">
            Später
          </Text.Paragraph>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          className="bg-accent rounded-md px-3 py-2"
          onPress={handleInstall}
        >
          <Text.Paragraph type="body-sm" weight="semibold" className="text-accent-foreground">
            Installieren
          </Text.Paragraph>
        </Pressable>
      </View>
    );
  }

  if (manualHint) {
    return (
      <View
        style={{ bottom }}
        className="border-border bg-surface absolute right-4 left-4 z-50 flex-row items-center gap-3 rounded-lg border p-4 shadow-lg"
      >
        <View className="flex-1">
          <Text.Paragraph type="body-sm" weight="semibold">
            App aufs Handy legen
          </Text.Paragraph>
          <Text.Paragraph type="body-xs" className="text-muted">
            {HINT_TEXT[manualHint]}
          </Text.Paragraph>
        </View>
        <Pressable
          accessibilityRole="button"
          className="rounded-md px-3 py-2"
          onPress={dismissManualHint}
        >
          <Text.Paragraph type="body-sm" weight="semibold" className="text-muted">
            Verstanden
          </Text.Paragraph>
        </Pressable>
      </View>
    );
  }

  return null;
}
