import AsyncStorage from '@react-native-async-storage/async-storage';
import { Uniwind } from 'uniwind';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

/**
 * Aussehen der App: Theme (Dunkel, Hell, Eigenes), Akzentfarbe und ein eigenes
 * Hintergrundbild wie beim WhatsApp-Chat. Liegt bewusst NICHT im Inventar-Store:
 * gehört nicht in die Datensicherung und überlebt „Alle Daten löschen“.
 */

export type ThemeMode = 'dark' | 'light' | 'custom';
export type BaseTheme = 'dark' | 'light';
export type WallpaperDim = 'leicht' | 'mittel' | 'stark';

export type AccentId = 'pink' | 'orange' | 'lime' | 'cyan' | 'violett';

type Accent = {
  label: string;
  /** Akzent je Grundton – im Hellen etwas dunkler, damit Text darauf lesbar bleibt. */
  accent: Record<BaseTheme, string>;
  foreground: string;
  /** Verlauf auf Primär-Knöpfen (.bg-accent in global.css). */
  from: string;
  to: string;
  /** Leuchtblasen in GlowBackground. */
  blobs: [string, string, string, string];
  swatch: string;
};

export const ACCENTS: Record<AccentId, Accent> = {
  pink: {
    label: 'Pink',
    accent: { dark: 'oklch(0.7 0.24 345)', light: 'oklch(0.6 0.24 350)' },
    foreground: 'oklch(0.99 0 0)',
    from: 'oklch(0.76 0.2 355)',
    to: 'oklch(0.58 0.25 300)',
    blobs: ['#ff4fa3', '#8b3dff', '#ff7ac8', '#3de0ff'],
    swatch: '#ff4fa3',
  },
  orange: {
    label: 'Späti-Orange',
    accent: { dark: 'oklch(0.74 0.18 50)', light: 'oklch(0.64 0.19 45)' },
    foreground: 'oklch(0.99 0 0)',
    from: 'oklch(0.82 0.16 75)',
    to: 'oklch(0.62 0.22 25)',
    blobs: ['#ff8a3d', '#ff3d6e', '#ffc23d', '#7a3dff'],
    swatch: '#ff8a3d',
  },
  lime: {
    label: 'Neon',
    accent: { dark: 'oklch(0.86 0.2 130)', light: 'oklch(0.62 0.17 140)' },
    foreground: 'oklch(0.2 0.05 140)',
    from: 'oklch(0.92 0.19 115)',
    to: 'oklch(0.72 0.18 165)',
    blobs: ['#b6ff3d', '#3dffb0', '#3d9bff', '#ff4fd8'],
    swatch: '#b6ff3d',
  },
  cyan: {
    label: 'Ozean',
    accent: { dark: 'oklch(0.78 0.14 210)', light: 'oklch(0.58 0.15 230)' },
    foreground: 'oklch(0.99 0 0)',
    from: 'oklch(0.84 0.13 195)',
    to: 'oklch(0.58 0.2 265)',
    blobs: ['#3de0ff', '#3d6bff', '#7af5d6', '#b23dff'],
    swatch: '#3de0ff',
  },
  violett: {
    label: 'Violett',
    accent: { dark: 'oklch(0.68 0.23 295)', light: 'oklch(0.55 0.25 295)' },
    foreground: 'oklch(0.99 0 0)',
    from: 'oklch(0.74 0.2 315)',
    to: 'oklch(0.52 0.25 275)',
    blobs: ['#8b3dff', '#3d4dff', '#d13dff', '#ff4fa3'],
    swatch: '#8b3dff',
  },
};

export const ACCENT_IDS: AccentId[] = ['pink', 'orange', 'lime', 'cyan', 'violett'];

/** Grundfarbe hinter allem – auch für Statusleiste und PWA-Startbildschirm. */
export const BASE_COLORS: Record<BaseTheme, string> = { dark: '#150a22', light: '#f6ecfb' };

/** Wie stark ein Hintergrundbild abgedunkelt (bzw. im Hellen aufgehellt) wird. */
export const DIM_LEVELS: Record<WallpaperDim, number> = { leicht: 0.3, mittel: 0.5, stark: 0.7 };

const WALLPAPER_KEY = 'spaeti-hintergrundbild';

type State = {
  mode: ThemeMode;
  customBase: BaseTheme;
  customAccent: AccentId;
  wallpaperDim: WallpaperDim;
  /** data:-URL; separat gespeichert, siehe loadWallpaper. */
  wallpaper: string | null;
  setMode: (mode: ThemeMode) => void;
  setCustomBase: (base: BaseTheme) => void;
  setCustomAccent: (accent: AccentId) => void;
  setWallpaperDim: (dim: WallpaperDim) => void;
  setWallpaper: (uri: string | null) => Promise<void>;
};

export const useAppearanceStore = create<State>()(
  persist(
    (set) => ({
      mode: 'dark',
      customBase: 'dark',
      customAccent: 'pink',
      wallpaperDim: 'mittel',
      wallpaper: null,
      setMode: (mode) => set({ mode }),
      setCustomBase: (customBase) => set({ customBase }),
      setCustomAccent: (customAccent) => set({ customAccent }),
      setWallpaperDim: (wallpaperDim) => set({ wallpaperDim }),
      setWallpaper: async (uri) => {
        // Erst speichern, dann anzeigen: scheitert das Speichern (Speicher voll),
        // soll der Nutzer das sofort sehen und nicht erst nach dem nächsten Start.
        if (uri) await AsyncStorage.setItem(WALLPAPER_KEY, uri);
        else await AsyncStorage.removeItem(WALLPAPER_KEY);
        set({ wallpaper: uri });
      },
    }),
    {
      name: 'spaeti-aussehen',
      version: 1,
      storage: createJSONStorage(() => AsyncStorage),
      // Bild erst NACH dem Wiederherstellen laden: ein setState davor würde die
      // Standardwerte speichern und die gespeicherte Wahl überschreiben.
      onRehydrateStorage: () => () => {
        void AsyncStorage.getItem(WALLPAPER_KEY)
          .then((wallpaper) => {
            if (wallpaper) useAppearanceStore.setState({ wallpaper });
          })
          .catch(() => undefined);
      },
      // Das Bild ist groß und ändert sich selten – nicht bei jeder Einstellung neu schreiben.
      partialize: (state) => ({
        mode: state.mode,
        customBase: state.customBase,
        customAccent: state.customAccent,
        wallpaperDim: state.wallpaperDim,
      }),
    },
  ),
);

export function baseThemeOf(state: Pick<State, 'mode' | 'customBase'>): BaseTheme {
  return state.mode === 'custom' ? state.customBase : state.mode;
}

export function accentOf(state: Pick<State, 'mode' | 'customAccent'>): Accent {
  return ACCENTS[state.mode === 'custom' ? state.customAccent : 'pink'];
}

/** Grundton und Akzent für die aktuelle Auswahl. */
export function useResolvedAppearance() {
  const mode = useAppearanceStore((state) => state.mode);
  const customBase = useAppearanceStore((state) => state.customBase);
  const customAccent = useAppearanceStore((state) => state.customAccent);
  return {
    base: baseThemeOf({ mode, customBase }),
    accent: accentOf({ mode, customAccent }),
  };
}

/** Schaltet Uniwind-Theme und Akzentvariablen passend zum Store um. */
export function applyAppearance(state: Pick<State, 'mode' | 'customBase' | 'customAccent'>) {
  const base = baseThemeOf(state);
  const accent = accentOf(state);

  Uniwind.setTheme(base);
  Uniwind.updateCSSVariables(base, {
    '--accent': accent.accent[base],
    '--accent-foreground': accent.foreground,
    '--accent-from': accent.from,
    '--accent-to': accent.to,
  });

  if (typeof document !== 'undefined') {
    document.documentElement.style.backgroundColor = BASE_COLORS[base];
    for (const meta of document.querySelectorAll('meta[name="theme-color"]')) {
      meta.setAttribute('content', BASE_COLORS[base]);
    }
  }
}
