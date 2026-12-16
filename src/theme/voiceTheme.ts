// src/theme/voiceTheme.ts
// Dark/Light theme for the GAIA Agronomist experience.

export type ThemeMode = 'dark' | 'light';
export type VoiceState = 'idle' | 'listening' | 'thinking' | 'speaking';

export type VoicePalette = {
  mode: ThemeMode;
  bg: string;
  surface: string;
  surfaceElevated: string;
  heroBg: string;
  heroGlow: string;
  ink: string;
  inkInverse: string;
  muted: string;
  border: string;
  accent: string;
  accentDeep: string;
  accentSoftBg: string;
  userBubble: string;
  userBubbleBorder: string;
  userBubbleText: string;
  assistantBubble: string;
  danger: string;
  warningBg: string;
  warningText: string;
  modalBackdrop: string;
  listeningColor: string;
  thinkingColor: string;
  speakingColor: string;
};

export const DARK_VOICE: VoicePalette = {
  mode: 'dark',
  bg: '#020604',
  surface: '#08130F',
  surfaceElevated: '#09291B',
  heroBg: '#073D27',
  heroGlow: '#00FF88',
  ink: '#F1FFF7',
  inkInverse: '#02150B',
  muted: '#91A69A',
  border: '#123D2B',
  accent: '#00FF88',
  accentDeep: '#00D979',
  accentSoftBg: '#06130C',
  userBubble: '#063D27',
  userBubbleBorder: '#087A48',
  userBubbleText: '#F1FFF7',
  assistantBubble: '#08130F',
  danger: '#FF5C5C',
  warningBg: '#2B2410',
  warningText: '#E9D9A8',
  modalBackdrop: 'rgba(0, 8, 4, 0.78)',
  listeningColor: '#00FF88',
  thinkingColor: '#00C8E6',
  speakingColor: '#F5B82E',
};

export const LIGHT_VOICE: VoicePalette = {
  mode: 'light',
  bg: '#F6FAF7',
  surface: '#FFFFFF',
  surfaceElevated: '#EAF6EF',
  heroBg: '#DFF4E8',
  heroGlow: '#10B96B',
  ink: '#0D2418',
  inkInverse: '#FFFFFF',
  muted: '#587063',
  border: '#D2E5DA',
  accent: '#00A859',
  accentDeep: '#008B4A',
  accentSoftBg: '#EBF7F0',
  userBubble: '#DCF5E7',
  userBubbleBorder: '#8CD3AC',
  userBubbleText: '#0D2418',
  assistantBubble: '#FFFFFF',
  danger: '#D9383A',
  warningBg: '#FFF6DB',
  warningText: '#6E5209',
  modalBackdrop: 'rgba(13, 36, 24, 0.45)',
  listeningColor: '#00A859',
  thinkingColor: '#0284C7',
  speakingColor: '#D98A00',
};

export function getVoicePalette(mode: ThemeMode): VoicePalette {
  return mode === 'dark' ? DARK_VOICE : LIGHT_VOICE;
}

export function stateColor(state: VoiceState, palette: VoicePalette): string {
  if (state === 'thinking') return palette.thinkingColor;
  if (state === 'speaking') return palette.speakingColor;
  return palette.listeningColor;
}
