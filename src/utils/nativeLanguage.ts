/**
 * GAIA native-language routing.
 *
 * Audio language identification is taken from the speech recognizer when available.
 * Text detection is deliberately conservative: short Latin-script messages are
 * ambiguous, so callers should retain the conversation language as the fallback.
 */
export const NATIVE_LANGUAGE_CODES = ['en', 'ha', 'yo', 'ig', 'pcm', 'fr', 'sw'] as const;
export type NativeLanguageCode = typeof NATIVE_LANGUAGE_CODES[number];

const ALIASES: Record<string, NativeLanguageCode> = {
  english: 'en', en: 'en', hausa: 'ha', ha: 'ha', yoruba: 'yo', yo: 'yo',
  igbo: 'ig', ig: 'ig', 'nigerian pidgin': 'pcm', pidgin: 'pcm', pcm: 'pcm',
  french: 'fr', fr: 'fr', swahili: 'sw', kiswahili: 'sw', sw: 'sw',
};

export function normalizeDetectedLanguage(value?: string | null): NativeLanguageCode | null {
  if (!value) return null;
  const key = value.trim().toLowerCase().replace(/_/g, '-');
  const base = key.split('-')[0];
  return ALIASES[key] || ALIASES[base] || null;
}

const RULES: Array<[NativeLanguageCode, RegExp]> = [
  ['ha', /\b(sannu|barka|yaya|ina|nawa|zan|yau|gobe|nagode|madalla|don allah|ruwa|noma|masara|shuka)\b/i],
  ['yo', /\b(ẹ ká|ẹ se|e se|báwo|bawo|jọwọ|jowo|ẹ jọ̀ọ́|e joor|mo fẹ́|mo fe|òjò|ojo|àgbàdo|agbado|oko|irugbin|ewé|ewe)\b/i],
  ['ig', /\b(kedu|nnoo|ndewo|gịnị|gini|biko|daalu|anyị|anyi|nwanne|ugbo|ọka|oka|ala|mmiri)\b/i],
  ['pcm', /\b(wetin|dey|sabi|chop|waka|abeg|wahala|how far|na so|make i|una|e don|no be)\b/i],
  ['sw', /\b(habari|asante|karibu|kwaheri|jambo|ndiyo|hapana|tafadhali|shamba|mazao|mbolea)\b/i],
  ['fr', /\b(bonjour|merci|oui|salut|comment|bonsoir|au revoir|s'il vous plaît|champ|culture)\b/i],
];

export function detectNativeLanguage(text: string, fallback: string = 'en'): NativeLanguageCode {
  const normalizedFallback = normalizeDetectedLanguage(fallback) || 'en';
  if (!text || text.trim().length < 4) return normalizedFallback;
  for (const [code, pattern] of RULES) if (pattern.test(text)) return code;
  // Diacritic/script cues improve typed-message routing, but do not replace STT metadata.
  if (/[ẹọṣ]/i.test(text)) return 'yo';
  if (/[ịụṅ]/i.test(text)) return 'ig';
  if (/[àáèéìíòóùú]/i.test(text)) return normalizedFallback;
  return normalizedFallback;
}

export function nativeLanguageLabel(code: string): string {
  const labels: Record<string, string> = {
    en: 'English', ha: 'Hausa', yo: 'Yorùbá', ig: 'Igbo',
    pcm: 'Nigerian Pidgin', fr: 'Français', sw: 'Kiswahili',
  };
  return labels[normalizeDetectedLanguage(code) || 'en'] || 'English';
}
