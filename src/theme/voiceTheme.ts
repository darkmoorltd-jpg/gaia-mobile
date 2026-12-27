export type ThemeMode = 'dark' | 'light';
export type VoiceState = 'idle' | 'listening' | 'thinking' | 'speaking';

export interface VoicePalette {
  mode: ThemeMode;
  bg: string;
  surface: string;
  surfaceElevated: string;
  border: string;
  ink: string;
  inkInverse: string;
  muted: string;
  accent: string;
  accentDeep: string;
  accentSoftBg: string;
  danger: string;
  userBubble: string;
  userBubbleBorder: string;
  userBubbleText: string;
  assistantBubble: string;
  heroBg: string;
  heroGlow: string;
  listeningColor: string;
  thinkingColor: string;
  speakingColor: string;
  modalBackdrop: string;
  warningBg: string;
  warningText: string;
}

export function getVoicePalette(mode: ThemeMode): VoicePalette {
  if (mode === 'light') {
    return {
      mode: 'light',
      bg: '#f4f7f5',
      surface: '#ffffff',
      surfaceElevated: '#f0f7f2',
      border: '#d7e2dc',
      ink: '#0b1a10',
      inkInverse: '#ffffff',
      muted: '#5b6f64',
      accent: '#00a05a',
      accentDeep: '#007a45',
      accentSoftBg: 'rgba(0,160,90,0.08)',
      danger: '#d92c3e',
      userBubble: '#dcf3e6',
      userBubbleBorder: '#b0e0c5',
      userBubbleText: '#0b1a10',
      assistantBubble: '#ffffff',
      heroBg: '#e9f4ee',
      heroGlow: '#00a05a',
      listeningColor: '#00a05a',
      thinkingColor: '#c07a00',
      speakingColor: '#b88900',
      modalBackdrop: 'rgba(0,0,0,0.4)',
      warningBg: '#fdf6e3',
      warningText: '#7a5a00',
    };
  }
  return {
    mode: 'dark',
    bg: '#060B18',
    surface: '#0F1419',
    surfaceElevated: '#1A2028',
    border: 'rgba(255,255,255,0.08)',
    ink: '#ffffff',
    inkInverse: '#000000',
    muted: '#8899a6',
    accent: '#00ff88',
    accentDeep: '#00b45f',
    accentSoftBg: 'rgba(0,255,136,0.10)',
    danger: '#ff3b5c',
    userBubble: '#00ff88',
    userBubbleBorder: '#00cc6a',
    userBubbleText: '#000000',
    assistantBubble: '#1A2028',
    heroBg: 'rgba(0,255,136,0.06)',
    heroGlow: '#00ff88',
    listeningColor: '#00ff88',
    thinkingColor: '#00d977',
    speakingColor: '#ffd700',
    modalBackdrop: 'rgba(0,0,0,0.75)',
    warningBg: 'rgba(255,179,0,0.12)',
    warningText: '#ffb300',
  };
}


export function stateColor(state: VoiceState, palette: VoicePalette): string {
  switch (state) {
    case 'listening': return palette.listeningColor;
    case 'thinking': return palette.thinkingColor;
    case 'speaking': return palette.speakingColor;
    default: return palette.accent;
  }
}
