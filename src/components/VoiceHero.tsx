import React, { useEffect, useRef } from 'react';
import { View, Text, StyleSheet, ActivityIndicator, Animated, Easing, Pressable } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { VoiceState, VoicePalette } from '../theme/voiceTheme';

interface Props {
  state: VoiceState;
  active: boolean;
  theme: VoicePalette;
  statusLabel: string;
  statusSub?: string;
  onMicPress: () => void;
}

export default function VoiceHero({ state, active, theme, statusLabel, statusSub, onMicPress }: Props) {
  const rotate1 = useRef(new Animated.Value(0)).current;
  const rotate2 = useRef(new Animated.Value(0)).current;
  const pulse = useRef(new Animated.Value(1)).current;

  const color =
    state === 'thinking' ? theme.thinkingColor :
    state === 'speaking' ? theme.speakingColor :
    theme.listeningColor;

  // Orbital ring rotation — continuous while active
  useEffect(() => {
    if (!active) return;
    const a1 = Animated.loop(Animated.timing(rotate1, {
      toValue: 1, duration: 10000, easing: Easing.linear, useNativeDriver: true,
    }));
    const a2 = Animated.loop(Animated.timing(rotate2, {
      toValue: 1, duration: 14000, easing: Easing.linear, useNativeDriver: true,
    }));
    a1.start(); a2.start();
    return () => { a1.stop(); a2.stop(); };
  }, [active, rotate1, rotate2]);

  // Listening pulse
  useEffect(() => {
    if (state !== 'listening') { pulse.setValue(1); return; }
    const p = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 1.06, duration: 900, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
      Animated.timing(pulse, { toValue: 1, duration: 900, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
    ]));
    p.start();
    return () => p.stop();
  }, [state, pulse]);

  const rot1 = rotate1.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  const rot2 = rotate2.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '-360deg'] });

  return (
    <View style={styles.wrap}>
      <Pressable accessibilityRole="button" accessibilityLabel={active ? 'Stop voice conversation' : 'Start voice conversation'} onPress={onMicPress} hitSlop={8}>
      <Animated.View style={[styles.orb, { transform: [{ scale: state === 'listening' ? pulse : 1 }] }]}>
        <View style={[styles.ringOuter, { borderColor: color + '20' }]} />
        <View style={[styles.ringMid, { borderColor: color + '3a' }]} />

        <Animated.View style={[styles.orbit, { transform: [{ rotate: rot1 }] }]}>
          <View style={[styles.orbitRing, { borderColor: color + '66' }]} />
          <View style={[styles.orbitDot, { backgroundColor: color, top: 4, left: '50%', marginLeft: -4 }]} />
        </Animated.View>

        <Animated.View style={[styles.orbit, { transform: [{ rotate: rot2 }] }]}>
          <View style={[styles.orbitRing2, { borderColor: color + '44' }]} />
          <View style={[styles.orbitDot, { backgroundColor: color + 'dd', bottom: 8, right: 14 }]} />
        </Animated.View>

        <View style={[styles.core, { borderColor: color, backgroundColor: theme.surface }]}>
          {state === 'speaking' ? (
            <View style={styles.waveInline}>
              {Array.from({ length: 9 }).map((_, i) => (
                <View key={i} style={[styles.waveInlineBar, {
                  height: 10 + ((i * 3) % 30),
                  backgroundColor: color,
                }]} />
              ))}
            </View>
          ) : state === 'thinking' ? (
            <ActivityIndicator color={color} size="large" />
          ) : (
            <MaterialCommunityIcons name="leaf" size={54} color={color} />
          )}
        </View>
      </Animated.View>
      </Pressable>

      <Text style={[styles.status, { color: theme.ink }]}>{statusLabel}</Text>
      {statusSub ? <Text style={[styles.statusSub, { color: theme.muted }]}>{statusSub}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', justifyContent: 'center', paddingVertical: 20 },
  orb: { width: 230, height: 230, alignItems: 'center', justifyContent: 'center' },
  ringOuter: { position: 'absolute', width: 230, height: 230, borderRadius: 115, borderWidth: 1 },
  ringMid: { position: 'absolute', width: 200, height: 200, borderRadius: 100, borderWidth: 2 },
  orbit: { position: 'absolute', width: 195, height: 195, alignItems: 'center', justifyContent: 'center' },
  orbitRing: { position: 'absolute', width: 195, height: 195, borderRadius: 97, borderWidth: 1 },
  orbitRing2: { position: 'absolute', width: 175, height: 175, borderRadius: 87, borderWidth: 1 },
  orbitDot: { position: 'absolute', width: 8, height: 8, borderRadius: 4 },
  core: {
    width: 156, height: 156, borderRadius: 78,
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 3,
    shadowOpacity: 0.5, shadowRadius: 24,
    shadowOffset: { width: 0, height: 0 }, elevation: 10,
  },
  status: { fontSize: 20, fontWeight: '900', marginTop: 22, letterSpacing: 0.4 },
  statusSub: { fontSize: 13, marginTop: 6, textAlign: 'center', paddingHorizontal: 30 },
  waveInline: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4 },
  waveInlineBar: { width: 4, borderRadius: 2 },
});
