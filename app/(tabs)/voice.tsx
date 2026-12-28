import React from 'react';
import VoiceAgronomistScreen from '../../src/screens/VoiceAgronomistScreen';

/**
 * Keep this as a static import. React Native's Metro runtime does not
 * guarantee that a dynamic import() promise will resolve like a web chunk.
 * The old lazy loader could therefore remain on its loading spinner forever.
 */
export default function VoiceRoute() {
  return <VoiceAgronomistScreen />;
}
