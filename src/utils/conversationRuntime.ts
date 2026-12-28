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
      if (elapsedMs >= this.calibrationMs) {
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


/** Per-turn acoustic metrics used for endpoint gating and device benchmarks. */
export interface LiveAcousticMetrics {
  frames: number;
  voicedFrames: number;
  speechDurationMs: number;
  lastSpeechAgeMs: number | null;
  peakDbfs: number;
  meanDbfs: number;
  finalSignalAgeMs: number | null;
  calibrated: boolean;
}

/**
 * Fuses PCM activity with STT final events. Short isolated energy bursts are
 * rejected; a final transcript needs repeated acoustic evidence before it can
 * close a turn. Metrics are diagnostic only and do not imply model accuracy.
 */
export class LiveAcousticTranscriptFusion {
  private readonly vad = new AdaptiveVoiceActivityDetector(400);
  private readonly startedAt = Date.now();
  private lastSpeechAt = 0;
  private firstSpeechAt = 0;
  private finalSignalAt: number | null = null;
  private frames = 0;
  private voicedFrames = 0;
  private peakDbfs = -120;
  private dbfsTotal = 0;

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
    this.dbfsTotal += dbfs;
    this.peakDbfs = Math.max(this.peakDbfs, dbfs);
    if (activity.speaking) {
      this.voicedFrames += 1;
      if (!this.firstSpeechAt) this.firstSpeechAt = now;
      this.lastSpeechAt = now;
    }
    return { speaking: activity.speaking, dbfs };
  }

  markTranscriptFinal(now = Date.now()): void {
    if (this.finalSignalAt === null) this.finalSignalAt = now;
  }

  /** Rejects one/two-frame clicks, knocks and isolated farm-equipment transients. */
  hasReliableSpeechEvidence(): boolean {
    return this.voicedFrames >= 3 && this.firstSpeechAt > 0 &&
      this.lastSpeechAt - this.firstSpeechAt >= 100;
  }

  shouldFinalize(now = Date.now()): boolean {
    if (this.finalSignalAt === null || this.frames < 3) return false;
    // Require sustained evidence, but retain a bounded STT-final fallback for
    // quiet voices whose energy is below the adaptive threshold.
    const evidence = this.hasReliableSpeechEvidence() || this.voicedFrames >= 2;
    if (!evidence) return false;
    const acousticSilence = this.lastSpeechAt > 0 && now - this.lastSpeechAt >= 220;
    return acousticSilence || now - this.finalSignalAt >= 900;
  }

  getMetrics(now = Date.now()): LiveAcousticMetrics {
    return {
      frames: this.frames,
      voicedFrames: this.voicedFrames,
      speechDurationMs: this.firstSpeechAt && this.lastSpeechAt ? Math.max(0, this.lastSpeechAt - this.firstSpeechAt) : 0,
      lastSpeechAgeMs: this.lastSpeechAt ? Math.max(0, now - this.lastSpeechAt) : null,
      peakDbfs: this.peakDbfs,
      meanDbfs: this.frames ? this.dbfsTotal / this.frames : -120,
      finalSignalAgeMs: this.finalSignalAt === null ? null : Math.max(0, now - this.finalSignalAt),
      calibrated: this.frames > 0,
    };
  }
}
