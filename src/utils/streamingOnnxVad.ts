import * as ort from 'onnxruntime-react-native';

export interface StreamingVadManifest {
  modelId: string;
  source: string;
  license: 'MIT';
  sha256: string | null;
  sampleRate: 16000;
  frameSamples: 512;
  contextSamples: 64;
  inputs: { audio: string; state: string; sampleRate: string };
  outputs: { probability: string; nextState: string };
}

export interface StreamingVadDiagnostics {
  ready: boolean;
  modelId: string;
  framesProcessed: number;
  framesDropped: number;
  inferenceMsLast: number | null;
  inferenceMsP95: number | null;
  queuedFrames: number;
  unavailableReason: string | null;
}

const MODEL: StreamingVadManifest = {
  modelId: 'silero-vad-v6.2.2-16khz-streaming',
  source: 'https://github.com/snakers4/silero-vad/tree/v6.2.2',
  license: 'MIT',
  // Deliberately null until the exact upstream ONNX bytes are vendored and hashed.
  sha256: null,
  sampleRate: 16000,
  frameSamples: 512,
  contextSamples: 64,
  inputs: { audio: 'input', state: 'state', sampleRate: 'sr' },
  outputs: { probability: 'output', nextState: 'stateN' },
};

export class StreamingOnnxVad {
  private session: ort.InferenceSession | null = null;
  private recurrentState = new Float32Array(2 * 1 * 128);
  private context = new Float32Array(MODEL.contextSamples);
  private tail: Promise<void> = Promise.resolve();
  private queuedFrames = 0;
  private processed = 0;
  private dropped = 0;
  private latencies: number[] = [];
  private lastLatency: number | null = null;
  private unavailableReason: string | null = 'Model artifact SHA-256 is not pinned';

  static readonly manifest = MODEL;

  /**
   * modelUri must point to the exact locally bundled ONNX artifact.
   * artifactSha256 must be calculated by the packaging/build pipeline over
   * those exact bytes. This runtime fails closed until the manifest is pinned.
   */
  async initialize(modelUri: string, artifactSha256: string): Promise<void> {
    const expected = MODEL.sha256;
    if (!expected || !/^[a-f0-9]{64}$/i.test(expected)) {
      this.unavailableReason = 'Model admission blocked: manifest SHA-256 is not pinned';
      throw new Error(this.unavailableReason);
    }
    if (!/^[a-f0-9]{64}$/i.test(artifactSha256) ||
        artifactSha256.toLowerCase() !== expected.toLowerCase()) {
      this.unavailableReason = 'Model admission blocked: artifact SHA-256 mismatch';
      throw new Error(this.unavailableReason);
    }

    const session = await ort.InferenceSession.create(modelUri, {
      executionProviders: ['cpu'],
      graphOptimizationLevel: 'all',
    });
    const requiredInputs = [MODEL.inputs.audio, MODEL.inputs.state, MODEL.inputs.sampleRate];
    const requiredOutputs = [MODEL.outputs.probability, MODEL.outputs.nextState];
    if (requiredInputs.some(name => !session.inputNames.includes(name)) ||
        requiredOutputs.some(name => !session.outputNames.includes(name))) {
      this.unavailableReason = 'Model admission blocked: ONNX tensor names do not match manifest';
      await session.release();
      throw new Error(this.unavailableReason);
    }
    this.session = session;
    this.resetStream();
    this.unavailableReason = null;
  }

  /**
   * One 32 ms frame at 16 kHz, mono float32 normalized to [-1, 1].
   * Frames are serialized to preserve recurrent state and sample ordering.
   * The bounded queue drops new VAD work under overload; microphone PCM must
   * still be delivered independently to the STT path.
   */
  pushFrame(frame: Float32Array): Promise<number | null> {
    if (!this.session) return Promise.reject(new Error(this.unavailableReason || 'VAD model is not ready'));
    if (frame.length !== MODEL.frameSamples) {
      return Promise.reject(new Error('Expected exactly 512 mono float32 samples at 16 kHz'));
    }
    if (this.queuedFrames >= 2) {
      this.dropped += 1;
      // Insert a state-reset barrier after already accepted frames. This keeps
      // recurrent state aligned with the real audio timeline when a VAD frame
      // is dropped, without delaying the independent STT PCM path.
      this.tail = this.tail.then(() => {
        this.resetStream();
      }).catch(error => {
        this.unavailableReason = error instanceof Error ? error.message : 'ONNX VAD queue failed';
      });
      return Promise.resolve(null);
    }

    this.queuedFrames += 1;
    let resolveResult!: (value: number | null) => void;
    let rejectResult!: (reason: unknown) => void;
    const result = new Promise<number | null>((resolve, reject) => {
      resolveResult = resolve;
      rejectResult = reject;
    });

    this.tail = this.tail.then(async () => {
      try {
        if (!this.session) throw new Error(this.unavailableReason || 'ONNX VAD session is unavailable');
        const started = Date.now();
        const audio = new Float32Array(MODEL.contextSamples + MODEL.frameSamples);
        audio.set(this.context, 0);
        audio.set(frame, MODEL.contextSamples);

        const feeds: Record<string, ort.Tensor> = {
          [MODEL.inputs.audio]: new ort.Tensor('float32', audio, [1, audio.length]),
          [MODEL.inputs.state]: new ort.Tensor('float32', this.recurrentState, [2, 1, 128]),
          [MODEL.inputs.sampleRate]: new ort.Tensor('int64', BigInt64Array.from([16000n]), [1]),
        };
        const output = await this.session!.run(feeds);
        const probabilityTensor = output[MODEL.outputs.probability];
        const nextStateTensor = output[MODEL.outputs.nextState];
        if (!probabilityTensor || !nextStateTensor || !(probabilityTensor.data instanceof Float32Array) ||
            !(nextStateTensor.data instanceof Float32Array) || probabilityTensor.data.length < 1 ||
            nextStateTensor.data.length !== this.recurrentState.length) {
          throw new Error('ONNX VAD returned an invalid output tensor contract');
        }

        const probability = probabilityTensor.data[0];
        if (!Number.isFinite(probability) || probability < 0 || probability > 1) {
          throw new Error('ONNX VAD returned an invalid speech probability');
        }
        this.recurrentState = new Float32Array(nextStateTensor.data);
        this.context.set(frame.subarray(frame.length - MODEL.contextSamples));
        this.lastLatency = Date.now() - started;
        this.latencies.push(this.lastLatency);
        if (this.latencies.length > 100) this.latencies.shift();
        this.processed += 1;
        resolveResult(probability);
      } catch (error) {
        this.unavailableReason = error instanceof Error ? error.message : 'ONNX inference failed';
        const failedSession = this.session;
        this.session = null;
        try { await failedSession?.release(); } catch {}
        rejectResult(error);
      } finally {
        this.queuedFrames = Math.max(0, this.queuedFrames - 1);
      }
    }).catch(error => {
      // Keep the serial chain alive after one failed inference.
      this.unavailableReason = error instanceof Error ? error.message : 'ONNX inference failed';
    });
    return result;
  }

  resetStream(): void {
    this.recurrentState.fill(0);
    this.context.fill(0);
  }

  async close(): Promise<void> {
    await this.tail;
    if (this.session) await this.session.release();
    this.session = null;
    this.resetStream();
  }

  diagnostics(): StreamingVadDiagnostics {
    const sorted = [...this.latencies].sort((a, b) => a - b);
    const p95 = sorted.length ? sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1)] : null;
    return {
      ready: this.session !== null,
      modelId: MODEL.modelId,
      framesProcessed: this.processed,
      framesDropped: this.dropped,
      inferenceMsLast: this.lastLatency,
      inferenceMsP95: p95,
      queuedFrames: this.queuedFrames,
      unavailableReason: this.unavailableReason,
    };
  }
}
