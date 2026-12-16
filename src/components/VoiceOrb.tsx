// src/components/VoiceOrb.tsx
import React, { useEffect, useRef } from 'react';
import { View, Text, Pressable, Animated, StyleSheet, Dimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { VoicePalette, VoiceState, stateColor } from '../theme/voiceTheme';

const { width } = Dimensions.get('window');

export default function VoiceOrb({
  state,
  theme,
  onPress,
  size = Math.min(width * 0.56, 215),
}: {
  state: VoiceState;
  theme: VoicePalette;
  onPress?: () => void;
  size?: number;
}) {
  const pulse = useRef(new Animated.Value(0)).current;
  const orbit = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const pulseDur =
      state === 'speaking' ? 380 :
      state === 'thinking' ? 650 :
      state === 'idle'     ? 1400 :
      950;
    const orbitDur = state === 'thinking' ? 2600 : 8500;

    const pulseLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: pulseDur, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0, duration: pulseDur, useNativeDriver: true }),
      ]),
    );
    const orbitLoop = Animated.loop(
      Animated.timing(orbit, { toValue: 1, duration: orbitDur, useNativeDriver: true }),
    );

    pulseLoop.start();
    orbitLoop.start();
    return () => {
      pulseLoop.stop();
      orbitLoop.stop();
    };
  }, [state, pulse, orbit]);

  const color = stateColor(state, theme);

  const coreScale = pulse.interpolate({
    inputRange: [0, 1],
    outputRange: [
      0.95,
      state === 'speaking' ? 1.09 :
      state === 'thinking' ? 1.03 :
      state === 'idle'     ? 1.0 :
      1.04,
    ],
  });

  const outerScale = pulse.interpolate({
    inputRange: [0, 1],
    outputRange: [0.98, 1.18],
  });

  const outerOpacity = pulse.interpolate({
    inputRange: [0, 1],
    outputRange: state === 'idle' ? [0.28, 0.05] : [0.42, 0.08],
  });

  const spin = orbit.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });

  const centerIcon: keyof typeof Ionicons.glyphMap =
    state === 'thinking' ? 'hourglass-outline' :
    state === 'speaking' ? 'volume-high' :
    'mic';

  return (
    <Pressable
      onPress={onPress}
      style={[styles.stage, { width: size, height: size }]}
      disabled={!onPress}
    >
      <Animated.View
        style={[
          styles.outerRing,
          {
            borderColor: color,
            opacity: outerOpacity,
            transform: [{ scale: outerScale }],
          },
        ]}
      />
      <Animated.View
        style={[
          styles.orbitTrack,
          {
            borderColor: color,
            opacity: state === 'idle' ? 0.14 : 0.35,
            transform: [{ rotate: spin }],
          },
        ]}
      >
        <View style={[styles.orbitNode, { backgroundColor: color }]} />
      </Animated.View>
      <Animated.View
        style={[
          styles.core,
          {
            backgroundColor: theme.accentSoftBg,
            borderColor: color,
            shadowColor: color,
            transform: [{ scale: coreScale }],
          },
        ]}
      >
        <View style={[styles.coreFill, { backgroundColor: color }]}>
          <Ionicons name={centerIcon} size={46} color="#FFFFFF" />
        </View>
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  stage: { alignItems: 'center', justifyContent: 'center' },
  outerRing: {
    position: 'absolute',
    width: '100%',
    height: '100%',
    borderRadius: 999,
    borderWidth: 2,
  },
  orbitTrack: {
    position: 'absolute',
    width: '88%',
    height: '88%',
    borderRadius: 999,
    borderWidth: 1.5,
  },
  orbitNode: {
    position: 'absolute',
    top: -5,
    alignSelf: 'center',
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  core: {
    width: '62%',
    height: '62%',
    borderRadius: 999,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 6,
    shadowOpacity: 0.45,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 0 },
    elevation: 8,
  },
  coreFill: {
    width: '100%',
    height: '100%',
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
