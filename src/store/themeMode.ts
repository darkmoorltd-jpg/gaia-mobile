import { create } from 'zustand';
import { Appearance } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

export type ThemeMode = 'dark' | 'light' | 'auto';

interface ThemeModeState {
  mode: ThemeMode;
  loaded: boolean;
  load: () => Promise<void>;
  setMode: (m: ThemeMode) => Promise<void>;
}

function applyNativeAppearance(mode: ThemeMode) {
  // Keep native surfaces (alerts, pickers and system UI) aligned with the
  // JavaScript palette. "auto" removes the app-level override.
  try {
    Appearance.setColorScheme(mode === 'auto' ? 'auto' : mode);
  } catch {
    // The JS theme bridge remains authoritative if a platform lacks this API.
  }
}

export const useThemeMode = create<ThemeModeState>((set) => ({
  mode: 'auto',
  loaded: false,
  load: async () => {
    let mode: ThemeMode = 'auto';
    try {
      const stored = await AsyncStorage.getItem('gaia_theme_mode');
      if (stored === 'light' || stored === 'dark' || stored === 'auto') {
        mode = stored;
      }
    } catch {
      // Keep the safe default and allow the app to continue booting.
    }
    applyNativeAppearance(mode);
    set({ mode, loaded: true });
  },
  setMode: async (mode) => {
    // Update immediately so every subscribed screen switches without waiting
    // for disk I/O; persistence is still awaited by callers when needed.
    set({ mode });
    applyNativeAppearance(mode);
    try {
      await AsyncStorage.setItem('gaia_theme_mode', mode);
    } catch {
      // The current session still uses the selected theme; persistence can
      // be retried on the next explicit selection.
    }
  },
}));
