/**
 * Bounded in-memory PCM evidence recorder for Android AEC experiments.
 *
 * Important: AudioRecord timestamps currently describe a hardware clock
 * observation near a read(), not the exact first sample in that buffer.
 * Therefore this recorder preserves evidence and computes diagnostics, but
 * never upgrades timestamp proximity into sample-accurate alignment.
 */
export type PcmEvidenceFrame = {
  data: string;
  sampleRate: number;
  encoding: 'pcm_s16le';
  sequence: number;
  sampleStart: number;
  frameCount: number;
  monotonicNs: number;
  captureHardwareTimestampValid?: boolean;
  captureHardwareFramePosition?: number;
  captureHardwareTimeNs?: number;
  renderHardwareTimestampValid?: boolean;
  renderHardwareFramePosition?: number;
  renderHardwareTimeNs?: number;
  nativeReferenceAvailable?: boolean;
  nativeReferenceStart?: number;
  nativeReferenceData?: string | null;
  rawCapturePreserved?: boolean;
  rawCaptureData?: string | null;
  rawCaptureStage?: string;
  aecRuntimeMode?: string;
  aecEffectivePath?: string;
  nativeAecApplied?: boolean;
};

export type PcmEvidenceTrial = {
  schema: 'gaia.aec.pcm-trial.v1';
  trialId: string;
  startedAtMs: number;
  endedAtMs: number;
  sampleRate: number;
  captureSampleRate: number;
  renderSampleRates: number[];
  mode: string;
  captureFrames: PcmEvidenceFrame[];
  renderFrames: PcmEvidenceFrame[];
  captureFrameCount: number;
  renderFrameCount: number;
  captureDroppedOrDiscontinuous: boolean;
  renderDroppedOrDiscontinuous: boolean;
  timestampedCaptureFrames: number;
  timestampedRenderFrames: number;
  rawPcmAvailable: boolean;
  sampleAccurateAlignmentEstablished: false;
  alignmentStatus: 'not_proven_requires_external_loopback';
  erleDb: null;
  winnerDeclared: false;
  rejectionReasons: string[];
};

type RecorderOptions = {
  maxDurationMs?: number;
  maxFrames?: number;
  maxBytes?: number;
};

/**
 * Collects the actual PCM event payloads from the native audio engine.
 * Memory is bounded; overflow marks the trial invalid instead of silently
 * truncating and then calculating metrics on incomplete evidence.
 */
export class AecPcmTrialRecorder {
  private capture: PcmEvidenceFrame[] = [];
  private render: PcmEvidenceFrame[] = [];
  private bytes = 0;
  private overflow = false;
  private startedAt = 0;
  private lastCaptureSequence: number | null = null;
  private lastRenderStart: number | null = null;
  private sampleRate = 0;
  private renderSampleRates = new Set<number>();
  private mode = 'unknown';
  private active = false;
  private readonly maxDurationMs: number;
  private readonly maxFrames: number;
  private readonly maxBytes: number;

  constructor(options: RecorderOptions = {}) {
    this.maxDurationMs = options.maxDurationMs ?? 15_000;
    this.maxFrames = options.maxFrames ?? 1_500;
    this.maxBytes = options.maxBytes ?? 12 * 1024 * 1024;
  }

  start(mode: string, sampleRate: number): void {
    if (this.active) throw new Error('An AEC PCM trial is already active.');
    if (!Number.isInteger(sampleRate) || sampleRate < 8_000 || sampleRate > 48_000) {
      throw new Error('Unsupported trial sample rate.');
    }
    this.capture = [];
    this.render = [];
    this.bytes = 0;
    this.overflow = false;
    this.startedAt = Date.now();
    this.lastCaptureSequence = null;
    this.lastRenderStart = null;
    this.sampleRate = sampleRate;
    this.renderSampleRates.clear();
    this.mode = mode;
    this.active = true;
  }

  appendCapture(frame: PcmEvidenceFrame): void {
    if (!this.active) return;
    if (frame.sampleRate !== this.sampleRate || frame.encoding !== 'pcm_s16le') {
      this.overflow = true;
      return;
    }
    if (this.lastCaptureSequence !== null && frame.sequence !== this.lastCaptureSequence + 1) {
      this.overflow = true;
    }
    this.lastCaptureSequence = frame.sequence;
    this.append(frame, this.capture);
  }

  appendRender(frame: PcmEvidenceFrame): void {
    if (!this.active) return;
    if (!Number.isInteger(frame.sampleRate) || frame.sampleRate < 8000 || frame.sampleRate > 48000 || frame.encoding !== 'pcm_s16le') {
      this.overflow = true;
      return;
    }
    this.renderSampleRates.add(frame.sampleRate);
    if (this.lastRenderStart !== null && frame.sampleStart !== this.lastRenderStart) {
      this.overflow = true;
    }
    this.lastRenderStart = frame.sampleStart + frame.frameCount;
    this.append(frame, this.render);
  }

  private append(frame: PcmEvidenceFrame, target: PcmEvidenceFrame[]): void {
    const encodedBytes = (frame.data?.length ?? 0) * 0.75;
    const rawBytes = (frame.rawCaptureData?.length ?? 0) * 0.75;
    const referenceBytes = (frame.nativeReferenceData?.length ?? 0) * 0.75;
    const added = encodedBytes + rawBytes + referenceBytes;
    if (target.length + this.capture.length + this.render.length >= this.maxFrames ||
        this.bytes + added > this.maxBytes ||
        Date.now() - this.startedAt > this.maxDurationMs) {
      this.overflow = true;
      return;
    }
    target.push({ ...frame });
    this.bytes += added;
  }

  stop(): PcmEvidenceTrial {
    if (!this.active) throw new Error('No AEC PCM trial is active.');
    this.active = false;
    const captureFrames = this.capture;
    const renderFrames = this.render;
    const reasons: string[] = [];
    if (this.overflow) reasons.push('recorder_overflow_or_discontinuity');
    if (!captureFrames.length) reasons.push('no_capture_pcm');
    if (!renderFrames.length) reasons.push('no_render_reference_pcm');
    if (captureFrames.some(f => !f.captureHardwareTimestampValid)) reasons.push('capture_hardware_timestamps_incomplete');
    if (renderFrames.some(f => f.renderHardwareTimestampValid !== true)) reasons.push('render_hardware_timestamps_incomplete');
    if (!captureFrames.some(f => f.rawCaptureData)) reasons.push('pre_native_aec_pcm_not_preserved');
    if (this.renderSampleRates.size > 1) reasons.push('render_sample_rate_changed_during_trial');

    const trial: PcmEvidenceTrial = {
      schema: 'gaia.aec.pcm-trial.v1',
      trialId: `aec-${this.startedAt}-${Math.random().toString(36).slice(2, 8)}`,
      startedAtMs: this.startedAt,
      endedAtMs: Date.now(),
      sampleRate: this.sampleRate,
      captureSampleRate: this.sampleRate,
      renderSampleRates: [...this.renderSampleRates],
      mode: this.mode,
      captureFrames,
      renderFrames,
      captureFrameCount: captureFrames.reduce((n, f) => n + f.frameCount, 0),
      renderFrameCount: renderFrames.reduce((n, f) => n + f.frameCount, 0),
      captureDroppedOrDiscontinuous: this.overflow,
      renderDroppedOrDiscontinuous: this.overflow,
      timestampedCaptureFrames: captureFrames.filter(f => f.captureHardwareTimestampValid).length,
      timestampedRenderFrames: renderFrames.filter(f => f.renderHardwareTimestampValid).length,
      rawPcmAvailable: captureFrames.some(f => !!f.rawCaptureData),
      sampleAccurateAlignmentEstablished: false,
      alignmentStatus: 'not_proven_requires_external_loopback',
      erleDb: null,
      winnerDeclared: false,
      rejectionReasons: reasons,
    };
    this.capture = [];
    this.render = [];
    this.renderSampleRates.clear();
    return trial;
  }

  isActive(): boolean { return this.active; }
}
