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


/** Adaptive metering-based VAD with bounded slow noise-floor tracking. */
export class AdaptiveVoiceActivityDetector {
  private samples: number[] = [];
  private calibrated = false;
  private active = false;
  private onsetFrames = 0;
  private offsetFrames = 0;
  private noiseFloorDb = -60;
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
        this.noiseFloorDb = sorted[Math.floor((sorted.length - 1) * 0.25)] ?? -58;
        this.thresholdDb = this.boundThreshold(this.noiseFloorDb + 12);
        this.calibrated = true;
      }
      return { speaking: this.active, thresholdDb: this.thresholdDb, calibrated: this.calibrated };
    }
    if (!this.calibrated) {
      this.noiseFloorDb = -60;
      this.thresholdDb = -48;
      this.calibrated = true;
    }

    // Track only quieter, inactive frames. Freeze the floor while speech is active
    // so a long utterance cannot teach the detector that speech is background noise.
    if (!this.active && levelDb < this.thresholdDb - 3) {
      this.noiseFloorDb = this.noiseFloorDb * 0.96 + levelDb * 0.04;
      this.thresholdDb = this.boundThreshold(this.noiseFloorDb + 12);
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

  private boundThreshold(value: number): number {
    return Math.max(-56, Math.min(-34, value));
  }
}

export interface AdaptiveEndpointInput {
  speechDurationMs: number;
  pauseCount: number;
  language?: string;
}

/**
 * Conservative endpoint timing heuristic. Language only adds a small grace
 * allowance; this is not phoneme-aware or language-trained endpointing.
 */
export function getAdaptiveEndpointSilenceMs(input: AdaptiveEndpointInput): number {
  const duration = Math.max(0, Number.isFinite(input.speechDurationMs) ? input.speechDurationMs : 0);
  const pauses = Math.max(0, Math.floor(input.pauseCount || 0));
  const language = (input.language || 'auto').toLowerCase().split('-')[0];
  let windowMs = duration < 1800 ? 620 : duration < 5000 ? 780 : duration < 10000 ? 920 : 1050;
  windowMs += Math.min(3, pauses) * 65;
  // A modest multilingual safety margin, not a claim about language-specific syntax.
  if (['ha', 'yo', 'ig', 'pcm'].includes(language)) windowMs += 70;
  return Math.max(550, Math.min(1300, windowMs));
}


/** Fuses PCM acoustic activity with the live STT final-utterance signal. */
export class LiveAcousticTranscriptFusion {
  private readonly vad = new AdaptiveVoiceActivityDetector(400);
  private startedAt = Date.now();
  private lastSpeechAt = 0;
  private finalSignalAt: number | null = null;
  private frames = 0;

  updatePcm16(data: ArrayBuffer, now = Date.now()): { speaking: boolean; dbfs: number } {
    if (!data.byteLength || data.byteLength % 2) return { speaking: false, dbfs: -120 };
    const samples = new Int16Array(data);
    let sum = 0;
    for (let i = 0; i < samples.length; i++) {
      const value = samples[i] / 32768;
      sum += value * value;
    }
    const rms = Math.sqrt(sum / Math.max(1, samples.length));
    const dbfs = rms > 0 ? 20 * Math.log10(rms) : -120;
    const activity = this.vad.update(dbfs, now - this.startedAt);
    this.frames += 1;
    if (activity.speaking) this.lastSpeechAt = now;
    return { speaking: activity.speaking, dbfs };
  }

  markTranscriptFinal(now = Date.now()): void {
    if (this.finalSignalAt === null) this.finalSignalAt = now;
  }

  shouldFinalize(now = Date.now()): boolean {
    if (this.finalSignalAt === null || this.frames < 3) return false;
    const acousticSilence = this.lastSpeechAt === 0 || now - this.lastSpeechAt >= 180;
    return acousticSilence || now - this.finalSignalAt >= 900;
  }
}
