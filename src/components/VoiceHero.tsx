// src/components/VoiceHero.tsx
import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import VoiceOrb from './VoiceOrb';
import { VoicePalette, VoiceState } from '../theme/voiceTheme';

export default function VoiceHero({
  state,
  active,
  theme,
  statusLabel,
  onMicPress,
  lastUser,
  lastAssistant,
}: {
  state: VoiceState;
  active: boolean;
  theme: VoicePalette;
  statusLabel: string;
  onMicPress: () => void;
  lastUser?: string;
  lastAssistant?: string;
}) {
  const orbState: VoiceState = active ? state : 'idle';

  return (
    <View style={styles.wrap}>
      <VoiceOrb state={orbState} theme={theme} onPress={onMicPress} />

      <Text style={[styles.title, { color: theme.ink }]}>{statusLabel}</Text>
      <Text style={[styles.sub, { color: theme.muted }]}>
        {active
          ? 'Speak naturally. Say "thank you", "goodbye", or "stop" to end.'
          : 'Tap the orb to start a hands-free conversation with GAIA.'}
      </Text>

      {lastUser ? (
        <View
          style={[
            styles.card,
            { backgroundColor: theme.surface, borderColor: theme.border },
          ]}
        >
          <Text style={[styles.lbl, { color: theme.accent }]}>YOU</Text>
          <Text style={[styles.txt, { color: theme.ink }]}>{lastUser}</Text>
        </View>
      ) : null}

      {lastAssistant ? (
        <View
          style={[
            styles.card,
            {
              backgroundColor: theme.surface,
              borderColor:
                orbState === 'speaking' ? theme.speakingColor : theme.border,
            },
          ]}
        >
          <Text style={[styles.lbl, { color: theme.accent }]}>GAIA</Text>
          <Text style={[styles.txt, { color: theme.ink }]}>{lastAssistant}</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', paddingHorizontal: 20, paddingVertical: 16 },
  title: { fontSize: 22, fontWeight: '900', marginTop: 12 },
  sub: {
    fontSize: 12,
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 18,
    paddingHorizontal: 16,
  },
  card: {
    width: '100%',
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    marginTop: 12,
  },
  lbl: { fontSize: 10, fontWeight: '900', letterSpacing: 1, marginBottom: 4 },
  txt: { fontSize: 13, lineHeight: 19 },
});
