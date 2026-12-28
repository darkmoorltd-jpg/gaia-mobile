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
  return text === phrase;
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


/** Adaptive metering-based VAD for devices exposing recorder dBFS values. */
export class AdaptiveVoiceActivityDetector {
  private samples: number[] = [];
  private calibrated = false;
  private active = false;
  private onsetFrames = 0;
  private offsetFrames = 0;
  private thresholdDb = -48;
  private readonly calibrationMs: number;

  constructor(calibrationMs = 520) { this.calibrationMs = calibrationMs; }

  update(levelDb: number, elapsedMs: number): { speaking: boolean; thresholdDb: number; calibrated: boolean } {
    if (!Number.isFinite(levelDb) || levelDb > 0 || levelDb < -120) {
      return { speaking: this.active, thresholdDb: this.thresholdDb, calibrated: this.calibrated };
    }
    if (!this.calibrated && elapsedMs <= this.calibrationMs) {
      this.samples.push(levelDb);
      if (elapsedMs >= this.calibrationMs || this.samples.length >= 5) {
        const sorted = [...this.samples].sort((a, b) => a - b);
        const floor = sorted[Math.floor((sorted.length - 1) * 0.25)] ?? -58;
        this.thresholdDb = Math.max(-56, Math.min(-34, floor + 12));
        this.calibrated = true;
      }
      return { speaking: this.active, thresholdDb: this.thresholdDb, calibrated: this.calibrated };
    }
    if (!this.calibrated) {
      this.thresholdDb = -48;
      this.calibrated = true;
    }
    if (!this.active) {
      this.onsetFrames = levelDb >= this.thresholdDb ? this.onsetFrames + 1 : 0;
      if (this.onsetFrames >= 2) { this.active = true; this.offsetFrames = 0; }
    } else {
      this.offsetFrames = levelDb < this.thresholdDb - 4 ? this.offsetFrames + 1 : 0;
      if (this.offsetFrames >= 3) { this.active = false; this.onsetFrames = 0; }
    }
    return { speaking: this.active, thresholdDb: this.thresholdDb, calibrated: this.calibrated };
  }
}
