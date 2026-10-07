import { ClipboardList, NotebookPen, Package, Settings, Sigma } from 'lucide-react-native';
import { Tabs } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useThemeColor } from 'heroui-native';
import { useUniwind } from 'uniwind';
import { HeaderStatus } from '@/components/spaeti/HeaderStatus';
import { useResolvedAppearance } from '@/lib/appearance';

export default function TabLayout() {
  const { theme } = useUniwind();
  const { base } = useResolvedAppearance();
  const [background, foreground, border, accent, muted] = useThemeColor([
    'background',
    'foreground',
    'border',
    'accent',
    'muted',
  ]);

  return (
    <>
      <StatusBar style={theme === 'dark' ? 'light' : 'dark'} />
      <Tabs
        screenOptions={{
          headerStyle: { backgroundColor: background },
          headerTintColor: foreground,
          headerTitleStyle: { color: foreground },
          headerShadowVisible: false,
          headerRight: () => <HeaderStatus />,
          sceneStyle: { backgroundColor: background },
          tabBarStyle: {
            backgroundColor:
              base === 'dark' ? 'rgba(29, 11, 46, 0.55)' : 'rgba(255, 255, 255, 0.55)',
            borderTopColor: border,
            // Web/PWA: Glas-Leiste über den Leuchtblasen.
            ...({ backdropFilter: 'blur(20px) saturate(160%)' } as object),
          },
          tabBarActiveTintColor: accent,
          tabBarInactiveTintColor: muted,
        }}
      >
        <Tabs.Screen
          name="index"
          options={{
            title: 'Bestand',
            tabBarIcon: ({ color, size }) => <Package color={color} size={size ?? 24} />,
          }}
        />
        <Tabs.Screen
          name="zaehlen"
          options={{
            title: 'Zählen',
            tabBarIcon: ({ color, size }) => <Sigma color={color} size={size ?? 24} />,
          }}
        />
        <Tabs.Screen
          name="bestellung"
          options={{
            title: 'Bestellung',
            tabBarIcon: ({ color, size }) => <ClipboardList color={color} size={size ?? 24} />,
          }}
        />
        <Tabs.Screen
          name="notizen"
          options={{
            title: 'Notizen',
            tabBarIcon: ({ color, size }) => <NotebookPen color={color} size={size ?? 24} />,
          }}
        />
        <Tabs.Screen
          name="einstellungen"
          options={{
            title: 'Einstellungen',
            tabBarIcon: ({ color, size }) => <Settings color={color} size={size ?? 24} />,
          }}
        />
      </Tabs>
    </>
  );
}
