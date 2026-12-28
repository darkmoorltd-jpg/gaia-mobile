export interface CapturedFrame<T> {
  value: T;
  index: number;
  capturedAt: string;
  elapsedMs: number;
}

export interface VideoCaptureControllerOptions<T> {
  capture: () => Promise<T | null | undefined>;
  onFrame: (frame: CapturedFrame<T>) => Promise<void>;
  onError?: (error: unknown) => void;
  intervalMs?: number;
  maxFrames?: number;
  maxDurationMs?: number;
}

export type CaptureStopReason = 'manual' | 'max_frames' | 'max_duration' | 'cancelled';

export interface CaptureSummary {
  reason: CaptureStopReason;
  attemptedFrames: number;
  acceptedFrames: number;
  startedAt: string;
  endedAt: string;
  durationMs: number;
}

/**
 * Sequential, non-overlapping keyframe sampler. It owns its counters and
 * timestamps so React render closures cannot cause stale-frame persistence.
 */
export class VideoCaptureController<T> {
  private running = false;
  private stopReason: CaptureStopReason = 'manual';
  private timer: ReturnType<typeof setTimeout> | null = null;
  private startedAtMs = 0;
  private startedAtIso = '';
  private attempted = 0;
  private accepted = 0;
  private finishPromise: Promise<CaptureSummary> | null = null;

  constructor(private readonly options: VideoCaptureControllerOptions<T>) {}

  get isRunning() { return this.running; }
  get acceptedFrames() { return this.accepted; }
  get attemptedFrames() { return this.attempted; }

  start(): void {
    if (this.running) throw new Error('Video capture is already running.');
    this.running = true;
    this.stopReason = 'manual';
    this.startedAtMs = Date.now();
    this.startedAtIso = new Date(this.startedAtMs).toISOString();
    this.attempted = 0;
    this.accepted = 0;
    this.finishPromise = null;
    void this.captureNext();
  }

  stop(reason: CaptureStopReason = 'manual'): Promise<CaptureSummary> {
    if (this.finishPromise) return this.finishPromise;
    this.stopReason = reason;
    this.running = false;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.finishPromise = Promise.resolve(this.summary());
    return this.finishPromise;
  }

  private summary(): CaptureSummary {
    const ended = Date.now();
    return {
      reason: this.stopReason,
      attemptedFrames: this.attempted,
      acceptedFrames: this.accepted,
      startedAt: this.startedAtIso,
      endedAt: new Date(ended).toISOString(),
      durationMs: Math.max(0, ended - this.startedAtMs),
    };
  }

  private async captureNext(): Promise<void> {
    if (!this.running) return;
    const maxFrames = this.options.maxFrames ?? 20;
    const maxDuration = this.options.maxDurationMs ?? 45_000;
    if (this.attempted >= maxFrames) {
      await this.stop('max_frames');
      return;
    }
    if (Date.now() - this.startedAtMs >= maxDuration) {
      await this.stop('max_duration');
      return;
    }

    try {
      const value = await this.options.capture();
      if (value != null) {
        const frame: CapturedFrame<T> = {
          value,
          index: this.attempted,
          capturedAt: new Date().toISOString(),
          elapsedMs: Date.now() - this.startedAtMs,
        };
        this.attempted += 1;
        await this.options.onFrame(frame);
        this.accepted += 1;
      }
    } catch (error) {
      this.attempted += 1;
      try { this.options.onError?.(error); } catch {}
    }

    if (!this.running) return;
    if (this.attempted >= maxFrames) {
      await this.stop('max_frames');
      return;
    }
    if (Date.now() - this.startedAtMs >= maxDuration) {
      await this.stop('max_duration');
      return;
    }
    this.timer = setTimeout(() => { void this.captureNext(); }, this.options.intervalMs ?? 2_000);
  }
}
