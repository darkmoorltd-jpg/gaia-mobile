import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';

type VoiceScreenComponent = React.ComponentType;

export default function VoiceRoute() {
  const [Screen, setScreen] = useState<VoiceScreenComponent | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    import('../../src/screens/VoiceAgronomistScreen')
      .then((module) => {
        if (mounted) setScreen(() => module.default);
      })
      .catch((error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        console.error('[GAIA Voice] screen module failed to load', error);
        if (mounted) setLoadError(message || 'Unknown module loading error');
      });
    return () => { mounted = false; };
  }, []);

  if (loadError) {
    return (
      <View style={{ flex: 1, backgroundColor: '#060B18', justifyContent: 'center', padding: 24 }}>
        <Text style={{ color: '#00FF88', fontSize: 22, fontWeight: '900', marginBottom: 10 }}>GAIA Voice could not start</Text>
        <Text style={{ color: '#B8C5D1', fontSize: 13, lineHeight: 20, marginBottom: 12 }}>
          The Voice experience failed to load. Your other GAIA screens remain available.
        </Text>
        <Text selectable style={{ color: '#81909E', fontSize: 11, lineHeight: 17, marginBottom: 22 }}>{loadError}</Text>
        <Pressable
          onPress={() => {
            setLoadError(null);
            setScreen(null);
            import('../../src/screens/VoiceAgronomistScreen')
              .then((module) => setScreen(() => module.default))
              .catch((error: unknown) => setLoadError(error instanceof Error ? error.message : String(error)));
          }}
          style={{ borderWidth: 1, borderColor: '#00FF88', borderRadius: 10, padding: 14, alignItems: 'center' }}
        >
          <Text style={{ color: '#00FF88', fontWeight: '900' }}>RETRY VOICE</Text>
        </Pressable>
      </View>
    );
  }

  if (!Screen) {
    return (
      <View style={{ flex: 1, backgroundColor: '#060B18', alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color="#00FF88" size="large" />
        <Text style={{ color: '#B8C5D1', fontSize: 12, marginTop: 14 }}>Loading GAIA Voice Agronomist…</Text>
      </View>
    );
  }

  return <Screen />;
}
