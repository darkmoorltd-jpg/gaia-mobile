// ============================================================================
// src/theme/gaiaTheme.ts — Light + Dark palettes for GAIA chat
// ============================================================================
export type GaiaThemeMode = 'light' | 'dark';

export interface GaiaPalette {
  mode: GaiaThemeMode;
  bg: string;
  surface: string;
  surfaceAlt: string;
  border: string;
  borderHi: string;
  text: string;
  textMuted: string;
  textDim: string;
  green: string;
  greenDark: string;
  greenSoft: string;
  bubbleIn: string;
  bubbleOut: string;
  bubbleOutText: string;
  danger: string;
  callBgStart: string;
  callBgEnd: string;
  obsidian: string;
  abyss: string;
  neon: string;
  neonSoft: string;
  warning: string;
}

export const GAIA_PALETTES: Record<GaiaThemeMode, GaiaPalette> = {
  light: {
    mode: 'light',
    bg: '#F4FBF5',
    surface: '#FFFFFF',
    surfaceAlt: '#E7F5EA',
    border: '#CFE6D4',
    borderHi: '#22C55E',
    text: '#0F2417',
    textMuted: '#466350',
    textDim: '#7A9684',
    green: '#16A34A',
    greenDark: '#0F7A36',
    greenSoft: 'rgba(22, 163, 74, 0.14)',
    bubbleIn: '#FFFFFF',
    bubbleOut: '#DCFCE7',
    bubbleOutText: '#0F2417',
    danger: '#EF4444',
    callBgStart: '#0EA5E9',
    callBgEnd: '#15803D',
    obsidian: '#F4FBF5',
    abyss: '#F4FBF5',
    neon: '#16A34A',
    neonSoft: 'rgba(22, 163, 74, 0.14)',
    warning: '#FFB300',
  },
  dark: {
    mode: 'dark',
    bg: '#060D09',
    surface: '#0E1B13',
    surfaceAlt: '#15291D',
    border: '#1F3B2A',
    borderHi: '#22C55E',
    text: '#ECFDF3',
    textMuted: '#9BB8A6',
    textDim: '#5E7B69',
    green: '#22C55E',
    greenDark: '#15803D',
    greenSoft: 'rgba(34, 197, 94, 0.16)',
    bubbleIn: '#13241A',
    bubbleOut: '#14532D',
    bubbleOutText: '#ECFDF3',
    danger: '#EF4444',
    callBgStart: '#052E16',
    callBgEnd: '#020617',
    obsidian: '#060D09',
    abyss: '#060D09',
    neon: '#22C55E',
    neonSoft: 'rgba(34, 197, 94, 0.16)',
    warning: '#FFB300',
  },
};

// Backwards-compat shim so existing screens that use palette.obsidian / palette.neon
// keep working when we switch chat to GAIA_PALETTES
export function legacyFromGaia(p: GaiaPalette): any {
  return {
    ...p,
    obsidian: p.bg,
    neon: p.green,
    neonSoft: p.greenSoft,
    danger: p.danger,
    warning: '#FFB300',
  };
}
