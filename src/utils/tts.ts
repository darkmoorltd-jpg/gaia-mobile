import * as Speech from 'expo-speech';

const LANG_MAP = {
  english: 'en-GB',
  hausa: 'ha-NG',
  yoruba: 'yo-NG',
  igbo: 'ig-NG',
  pidgin: 'en-NG',
  french: 'fr-FR',
};

type LanguageKey = keyof typeof LANG_MAP;
type SpeechOptions = { pitch?: number; rate?: number };

let currentUtterance: string | null = null;

export function isSpeaking() {
  return currentUtterance !== null;
}

export async function speak(text: string, language: LanguageKey = 'english', options: SpeechOptions = {}): Promise<void> {
  // Stop any ongoing speech
  await stopSpeaking();

  if (!text || !text.trim()) return;

  const lang = LANG_MAP[language] || 'en-GB';

  return new Promise<void>((resolve) => {
    currentUtterance = text;

    Speech.speak(text, {
      language: lang,
      pitch: options.pitch ?? 1.0,
      rate: options.rate ?? 0.92,
      onDone: () => {
        currentUtterance = null;
        resolve();
      },
      onStopped: () => {
        currentUtterance = null;
        resolve();
      },
      onError: (err: Error) => {
        console.warn('TTS error:', err);
        currentUtterance = null;
        resolve();
      },
    });
  });
}

export async function stopSpeaking() {
  try {
    const speaking = await Speech.isSpeakingAsync();
    if (speaking) {
      await Speech.stop();
    }
  } catch (e) {
    // ignore
  }
  currentUtterance = null;
}

export async function getAvailableVoices() {
  try {
    return await Speech.getAvailableVoicesAsync();
  } catch {
    return [];
  }
}

export function supportsLanguage(language: string): language is LanguageKey {
  return language in LANG_MAP;
}
