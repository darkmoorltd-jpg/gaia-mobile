import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { GaiaThemeMode, GAIA_PALETTES } from '../theme/gaiaTheme';

const STORAGE_KEY = 'gaia_theme_mode';

interface GaiaThemeState {
  mode: GaiaThemeMode;
  hydrated: boolean;
  setMode: (mode: GaiaThemeMode) => void;
  toggle: () => void;
  hydrate: () => Promise<void>;
}

export const useGaiaThemeStore = create<GaiaThemeState>((set, get) => ({
  mode: 'dark',
  hydrated: false,

  setMode: (mode) => {
    set({ mode });
    AsyncStorage.setItem(STORAGE_KEY, mode).catch(() => {});
  },

  toggle: () => {
    const next: GaiaThemeMode = get().mode === 'dark' ? 'light' : 'dark';
    set({ mode: next });
    AsyncStorage.setItem(STORAGE_KEY, next).catch(() => {});
  },

  hydrate: async () => {
    if (get().hydrated) return;
    try {
      const saved = await AsyncStorage.getItem(STORAGE_KEY);
      if (saved === 'light' || saved === 'dark') {
        set({ mode: saved as GaiaThemeMode });
      }
    } catch {}
    set({ hydrated: true });
  },
}));

// Convenience hooks
export const useGaiaMode = () => useGaiaThemeStore((s) => s.mode);
export const useGaiaPalette = () => useGaiaThemeStore((s) => GAIA_PALETTES[s.mode]);
export const useGaiaToggle = () => useGaiaThemeStore((s) => s.toggle);
