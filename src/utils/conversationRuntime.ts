export type VoiceCommand = 'stop' | 'repeat' | 'none';

const COMMANDS: Record<Exclude<VoiceCommand, 'none'>, string[]> = {
  stop: [
    'stop', 'stop talking', 'end conversation', 'goodbye', 'bye', 'i am done', 'im done',
    'sai anjima', 'nagode', 'na gode', 'na gama', 'a tsaya', 'a dakata',
    'o da bo', 'o dabọ', 'mo ti pari', 'mo ti tan', 'ẹ jẹ ka duro', 'duro',
    'ka o di', 'ka ọ dị', 'daalu', 'nnoo', 'kwaheri', 'asante', 'au revoir',
    'arrete', 'arrête', 'cest fini', "c'est fini",
  ],
  repeat: [
    'repeat', 'say that again', 'repeat that', 'one more time', 'i did not hear',
    'sake', 'maimaita', 'ka sake fada', 'tun un so', 'tun so', 'jọ̀wọ́ tún un sọ',
    'kwuo ya ozo', 'kwuo ya ọzọ', 'kwaghachi', 'rudia tena', 'sema tena',
    'repete', 'répète', 'encore une fois',
  ],
};

function normalizeCommandText(value: string): string {
  return value.toLocaleLowerCase().normalize('NFKC')
    .replace(/[.,!?;:،؛؟]/g, ' ')
    .replace(/\\s+/g, ' ').trim();
}

function matchesCommand(text: string, phrase: string): boolean {
  return text === phrase || text.endsWith(' ' + phrase) || text.startsWith(phrase + ' ');
}

/** Conservative command parsing: only explicit short commands trigger control actions. */
export function classifyVoiceCommand(transcript: string): VoiceCommand {
  const text = normalizeCommandText(transcript);
  if (!text || text.length > 100) return 'none';
  for (const phrase of COMMANDS.stop) {
    if (matchesCommand(text, normalizeCommandText(phrase))) return 'stop';
  }
  for (const phrase of COMMANDS.repeat) {
    if (matchesCommand(text, normalizeCommandText(phrase))) return 'repeat';
  }
  return 'none';
}

/**
 * Keep complete recent conversational turns rather than an arbitrary tail that
 * can start with an assistant message. Preserve original language and wording.
 */
export function buildConversationalHistory<T extends { role: string; content: string }>(
  messages: T[],
  maxMessages = 20,
): Array<{ role: 'user' | 'assistant'; content: string }> {
  const valid = messages.filter((item) =>
    (item.role === 'user' || item.role === 'assistant') && typeof item.content === 'string' && item.content.trim()
  );
  const bounded = valid.slice(-Math.max(2, maxMessages));
  const firstUser = bounded.findIndex(item => item.role === 'user');
  const aligned = firstUser > 0 ? bounded.slice(firstUser) : bounded;
  return aligned.map(item => ({
    role: item.role as 'user' | 'assistant',
    content: item.content.slice(0, 6000),
  }));
}
