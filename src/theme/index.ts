import React from 'react';
import { create } from 'zustand';
import { useColorScheme } from 'react-native';
import { useThemeMode } from '../store/themeMode';

export const darkPalette = {
  obsidian: '#000000', abyss: '#080c0a',
  surface: 'rgba(255,255,255,0.03)', surfaceHi: 'rgba(255,255,255,0.06)',
  border: 'rgba(0,255,136,0.12)', borderHi: 'rgba(0,255,136,0.28)',
  neon: '#00ff88', neonDim: '#00cc6a',
  neonGlow: 'rgba(0,255,136,0.35)', neonSoft: 'rgba(0,255,136,0.08)',
  crops: '#00ff88', pests: '#ff8a3d', soil: '#c68a5c', livestock: '#b47aff',
  danger: '#ff3b5c', warning: '#ffb830',
  text: '#ffffff', textMuted: '#7a8884', textDim: '#4a5350',
  gradientNeon: ['#00ff88', '#00cc6a'],
  gradientCrops: ['#003a1f', '#00ff88'],
  gradientPests: ['#3a1a00', '#ff8a3d'],
  gradientSoil: ['#2a1a0d', '#c68a5c'],
  gradientLive: ['#1a0033', '#b47aff'],
};

export const lightPalette = {
  obsidian: '#ffffff', abyss: '#f5f7fa',
  surface: 'rgba(0,0,0,0.04)', surfaceHi: 'rgba(0,0,0,0.08)',
  border: 'rgba(0,150,80,0.2)', borderHi: 'rgba(0,150,80,0.45)',
  neon: '#009e52', neonDim: '#007a3e',
  neonGlow: 'rgba(0,158,82,0.25)', neonSoft: 'rgba(0,158,82,0.1)',
  crops: '#009e52', pests: '#d46a1f', soil: '#8a5a35', livestock: '#7a3fc9',
  danger: '#c92a3f', warning: '#c98a10',
  text: '#0a1a12', textMuted: '#4a5a52', textDim: '#8a9990',
  gradientNeon: ['#009e52', '#00b862'],
  gradientCrops: ['#d4f0e0', '#009e52'],
  gradientPests: ['#fde8d4', '#d46a1f'],
  gradientSoil: ['#f0e4d4', '#8a5a35'],
  gradientLive: ['#ece0f8', '#7a3fc9'],
};

interface ThemeState {
  mode: 'light' | 'dark';
  palette: typeof darkPalette;
  setMode: (m: 'light' | 'dark') => void;
}

export const useTheme = create<ThemeState>((set) => ({
  mode: 'light',
  palette: lightPalette,
  setMode: (m) => set({
    mode: m,
    palette: m === 'dark' ? darkPalette : lightPalette,
  }),
}));

// Static legacy export
export const palette = lightPalette;

export const typography = {
  hero: { fontSize: 42, fontWeight: '900' as const, letterSpacing: -1.5 },
  title: { fontSize: 32, fontWeight: '800' as const, letterSpacing: -1 },
  heading: { fontSize: 22, fontWeight: '700' as const, letterSpacing: -0.5 },
  body: { fontSize: 15, fontWeight: '500' as const },
  caption: { fontSize: 13, fontWeight: '500' as const, letterSpacing: 0.3 },
  micro: { fontSize: 11, fontWeight: '600' as const, letterSpacing: 1.2 },
  mono: { fontSize: 12, fontFamily: 'monospace', letterSpacing: 0.5 },
};
export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32, xxxl: 48 };
export const radius = { sm: 10, md: 16, lg: 22, xl: 28, full: 999 };
export const shadows = {
  neon: { shadowColor: '#00ff88', shadowOffset: { width: 0, height: 0 }, shadowOpacity: 0.55, shadowRadius: 24, elevation: 12 },
  soft: { shadowColor: '#000', shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.4, shadowRadius: 20, elevation: 8 },
};


// ── ThemeProvider ──
// Passthrough component. Zustand handles theme globally, so no context needed.
// Kept for compatibility with code that imports <ThemeProvider>.

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  return React.createElement(React.Fragment, null, children);
}

export default ThemeProvider;

// ── ThemeSync ──
// Bridges useThemeMode + system color scheme into the legacy useTheme store.
// Import this in _layout.tsx and call once at the app root.
import { useEffect } from 'react';

export function useSyncTheme() {
  const mode = useThemeMode((s) => s.mode);
  const loaded = useThemeMode((s) => s.loaded);
  const system = useColorScheme();
  const setTheme = useTheme((s) => s.setMode);

  useEffect(() => {
    if (!loaded) return;
    const effective: 'light' | 'dark' =
      mode === 'auto' ? (system === 'dark' ? 'dark' : 'light') : mode;
    setTheme(effective);
  }, [mode, loaded, system, setTheme]);
}

export * from './gaiaTheme';

export { useGaiaThemeStore, useGaiaMode, useGaiaPalette, useGaiaToggle } from '../store/gaiaTheme';
