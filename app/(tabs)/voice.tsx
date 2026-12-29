import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
let VoiceAgronomistScreen: React.ComponentType | null = null;
let voiceModuleLoadError: Error | null = null;

// Keep module evaluation inside a guarded require. A native-module/import-time
// exception occurs before a child ErrorBoundary can mount when using a static
// import, which otherwise leaves the route with no recoverable UI.
try {
  VoiceAgronomistScreen = require('../../src/screens/VoiceAgronomistScreen').default;
  if (!VoiceAgronomistScreen) throw new Error('VoiceAgronomistScreen has no default export');
} catch (error) {
  voiceModuleLoadError = error instanceof Error ? error : new Error(String(error));
  console.error('[GAIA Voice route] module initialization failed', voiceModuleLoadError);
}

type BoundaryState = { error: Error | null };

class VoiceRouteBoundary extends React.Component<React.PropsWithChildren, BoundaryState> {
  state: BoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): BoundaryState {
    return { error };
  }

  componentDidCatch(error: Error) {
    console.error('[GAIA Voice route] render failure', error);
  }

  render() {
    if (this.state.error) {
      return (
        <View style={styles.container}>
          <Text style={styles.title}>GAIA Voice could not load</Text>
          <Text style={styles.body}>The voice screen encountered a startup error. Retry the screen; your conversations remain saved.</Text>
          <Text selectable style={styles.error}>{this.state.error.message}</Text>
          <Pressable onPress={() => this.setState({ error: null })} style={styles.button}>
            <Text style={styles.buttonText}>RETRY GAIA VOICE</Text>
          </Pressable>
        </View>
      );
    }
    return this.props.children;
  }
}

export default function VoiceRoute() {
  const [, setRetryVersion] = React.useState(0);
  if (voiceModuleLoadError || !VoiceAgronomistScreen) {
    return (
      <View style={styles.container}>
        <Text style={styles.title}>GAIA Voice could not initialize</Text>
        <Text style={styles.body}>The Voice module failed during startup. The rest of GAIA remains available.</Text>
        <Text selectable style={styles.error}>{voiceModuleLoadError?.message || 'Voice screen module unavailable'}</Text>
        <Pressable onPress={() => {
          voiceModuleLoadError = null;
          try {
            VoiceAgronomistScreen = require('../../src/screens/VoiceAgronomistScreen').default;
            if (!VoiceAgronomistScreen) throw new Error('VoiceAgronomistScreen has no default export');
          } catch (error) {
            voiceModuleLoadError = error instanceof Error ? error : new Error(String(error));
          }
          setRetryVersion(version => version + 1);
        }} style={styles.button}>
          <Text style={styles.buttonText}>RETRY GAIA VOICE</Text>
        </Pressable>
      </View>
    );
  }

  const Screen = VoiceAgronomistScreen;
  return (
    <VoiceRouteBoundary>
      <Screen />
    </VoiceRouteBoundary>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#060B18', padding: 24, justifyContent: 'center' },
  title: { color: '#FFFFFF', fontSize: 22, fontWeight: '900', marginBottom: 10 },
  body: { color: '#AAB8C2', fontSize: 14, lineHeight: 21, marginBottom: 12 },
  error: { color: '#FF7B91', fontSize: 11, marginBottom: 22 },
  button: { borderWidth: 1, borderColor: '#00FF88', borderRadius: 12, padding: 15, alignItems: 'center' },
  buttonText: { color: '#00FF88', fontWeight: '900' },
});
