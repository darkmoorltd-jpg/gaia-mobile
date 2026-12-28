import * as ort from 'onnxruntime-react-native';
import { Asset } from 'expo-asset';
import * as FileSystem from 'expo-file-system/legacy';
import { Platform } from 'react-native';
import vadModelAsset from '../../assets/models/silero_vad.onnx';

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

export interface StreamingVadBenchmark {
  platform: string;
  warmupFrames: number;
  framesRequested: number;
  framesCompleted: number;
  elapsedMs: number;
  inferenceMsP50: number | null;
  inferenceMsP95: number | null;
  realTimeFactor: number | null;
}

export interface StreamingVadDiagnostics {
  ready: boolean;
  modelId: string;
  framesProcessed: number;
  framesDropped: number;
  inferenceMsLast: number | null;
  inferenceMsP50: number | null;
  inferenceMsP95: number | null;
  queuedFrames: number;
  unavailableReason: string | null;
}

const MODEL: StreamingVadManifest = {
  modelId: 'silero-vad-v6.2.2-16khz-streaming',
  source: 'https://github.com/snakers4/silero-vad/tree/v6.2.2',
  license: 'MIT',
  sha256: '1a153a22f4509e292a94e67d6f9b85e8deb25b4988682b7e174c65279d8788e3',
  sampleRate: 16000,
  frameSamples: 512,
  contextSamples: 64,
  inputs: { audio: 'input', state: 'state', sampleRate: 'sr' },
  outputs: { probability: 'output', nextState: 'stateN' },
};


const SHA256_K = [
  0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
  0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
  0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
  0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
  0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
  0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
  0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
  0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2,
];

function decodeBase64(value: string): Uint8Array {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const lookup = new Int16Array(128);
  lookup.fill(-1);
  for (let i = 0; i < alphabet.length; i++) lookup[alphabet.charCodeAt(i)] = i;
  const output = new Uint8Array(Math.floor(value.length * 3 / 4) -
    (value.endsWith('==') ? 2 : value.endsWith('=') ? 1 : 0));
  let offset = 0, accumulator = 0, bits = 0;
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code === 61) break;
    const digit = code < 128 ? lookup[code] : -1;
    if (digit < 0) continue;
    accumulator = (accumulator << 6) | digit;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      output[offset++] = (accumulator >>> bits) & 255;
    }
  }
  return output.subarray(0, offset);
}

function sha256HexFromBase64(base64: string): string {
  const bytes = decodeBase64(base64);
  const bitLength = bytes.length * 8;
  const paddedLength = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLength);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLength - 8, Math.floor(bitLength / 0x100000000), false);
  view.setUint32(paddedLength - 4, bitLength >>> 0, false);
  const rotateRight = (x: number, n: number) => (x >>> n) | (x << (32 - n));
  let state = [0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19];
  for (let block = 0; block < paddedLength; block += 64) {
    const words = new Uint32Array(64);
    for (let i = 0; i < 16; i++) words[i] = view.getUint32(block + i * 4, false);
    for (let i = 16; i < 64; i++) {
      const x = words[i - 15], y = words[i - 2];
      const s0 = rotateRight(x, 7) ^ rotateRight(x, 18) ^ (x >>> 3);
      const s1 = rotateRight(y, 17) ^ rotateRight(y, 19) ^ (y >>> 10);
      words[i] = (words[i - 16] + s0 + words[i - 7] + s1) >>> 0;
    }
    let [a,b,c,d,e,f,g,h] = state;
    for (let i = 0; i < 64; i++) {
      const sum1 = rotateRight(e, 6) ^ rotateRight(e, 11) ^ rotateRight(e, 25);
      const choose = (e & f) ^ (~e & g);
      const t1 = (h + sum1 + choose + SHA256_K[i] + words[i]) >>> 0;
      const sum0 = rotateRight(a, 2) ^ rotateRight(a, 13) ^ rotateRight(a, 22);
      const majority = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (sum0 + majority) >>> 0;
      h=g; g=f; f=e; e=(d+t1)>>>0; d=c; c=b; b=a; a=(t1+t2)>>>0;
    }
    state = state.map((value, index) => (value + [a,b,c,d,e,f,g,h][index]) >>> 0);
  }
  return state.map(value => value.toString(16).padStart(8, '0')).join('');
}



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
  private unavailableReason: string | null = 'Model has not been initialized';
  private lifecycleGeneration = 0;

  static readonly manifest = MODEL;

  /** Load the statically bundled model and verify its exact bytes before ONNX admission. */
  async initializeBundled(): Promise<void> {
    const asset = Asset.fromModule(vadModelAsset);
    await asset.downloadAsync();
    if (!asset.localUri) throw new Error('Bundled Silero VAD asset has no local file URI');
    if (!FileSystem.cacheDirectory) throw new Error('Device cache directory is unavailable');

    // Copy the bundled asset to a writable, stable local path. Some standalone
    // iOS builds have failed to open ONNX files directly from the app bundle.
    const destinationUri = `${FileSystem.cacheDirectory}gaia-silero-vad-v6.2.2.onnx`;
    const existing = await FileSystem.getInfoAsync(destinationUri);
    if (!existing.exists || existing.size !== 2327524) {
      if (existing.exists) await FileSystem.deleteAsync(destinationUri, { idempotent: true });
      await FileSystem.copyAsync({ from: asset.localUri, to: destinationUri });
    }

    // Hash the exact writable file passed to ONNX Runtime, not merely the source asset.
    const base64 = await FileSystem.readAsStringAsync(destinationUri, {
      encoding: FileSystem.EncodingType.Base64,
    });
    const actualSha256 = sha256HexFromBase64(base64);
    const modelPath = Platform.OS === 'ios'
      ? destinationUri.replace(/^file:\/\//, '')
      : destinationUri;
    await this.initialize(modelPath, actualSha256);
  }

  /**
   * modelUri must point to the exact locally bundled ONNX artifact.
   * artifactSha256 must be calculated from those exact bytes and match the pinned manifest.
   */
  async initialize(modelUri: string, artifactSha256: string): Promise<void> {
    const generation = ++this.lifecycleGeneration;
    this.unavailableReason = 'ONNX VAD initialization in progress';
    await this.tail;
    const previousSession = this.session;
    this.session = null;
    if (previousSession) await previousSession.release();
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

    let session: ort.InferenceSession | null = null;
    try {
      session = await ort.InferenceSession.create(modelUri, {
        executionProviders: ['cpu'],
        graphOptimizationLevel: 'all',
      });
      const requiredInputs = [MODEL.inputs.audio, MODEL.inputs.state, MODEL.inputs.sampleRate];
      const requiredOutputs = [MODEL.outputs.probability, MODEL.outputs.nextState];
      if (requiredInputs.some(name => !session!.inputNames.includes(name)) ||
          requiredOutputs.some(name => !session!.outputNames.includes(name))) {
        throw new Error('Model admission blocked: ONNX tensor names do not match manifest');
      }
      if (generation !== this.lifecycleGeneration) {
        await session.release();
        throw new Error('ONNX VAD initialization superseded by a newer lifecycle operation');
      }
      this.session = session;
      this.resetStateNow();
      this.unavailableReason = null;
    } catch (error) {
      if (session && this.session !== session) {
        try { await session.release(); } catch {}
      }
      if (generation === this.lifecycleGeneration) {
        this.session = null;
        this.unavailableReason = error instanceof Error ? error.message : 'ONNX VAD initialization failed';
      }
      throw error;
    }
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
    for (let i = 0; i < frame.length; i++) {
      if (!Number.isFinite(frame[i]) || frame[i] < -1.001 || frame[i] > 1.001) {
        return Promise.reject(new Error('VAD frame contains invalid or unnormalized audio samples'));
      }
    }
    if (this.queuedFrames >= 2) {
      this.dropped += 1;
      // Insert a state-reset barrier after already accepted frames. This keeps
      // recurrent state aligned with the real audio timeline when a VAD frame
      // is dropped, without delaying the independent STT PCM path.
      this.tail = this.tail.then(() => {
        this.resetStateNow();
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
            !(nextStateTensor.data instanceof Float32Array) || probabilityTensor.data.length !== 1 ||
            probabilityTensor.type !== 'float32' || nextStateTensor.type !== 'float32' ||
            nextStateTensor.data.length !== this.recurrentState.length ||
            probabilityTensor.dims.length !== 2 || probabilityTensor.dims[0] !== 1 || probabilityTensor.dims[1] !== 1 ||
            nextStateTensor.dims.length !== 3 || nextStateTensor.dims[0] !== 2 ||
            nextStateTensor.dims[1] !== 1 || nextStateTensor.dims[2] !== 128 ||
            !nextStateTensor.data.every(Number.isFinite)) {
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
        this.resetStateNow();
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

  private resetStateNow(): void {
    this.recurrentState.fill(0);
    this.context.fill(0);
  }

  /**
   * Run a sequential inference benchmark against caller-supplied 32 ms frames.
   * This measures runtime throughput only; it does not measure speech accuracy.
   */
  async benchmarkFrames(frames: Float32Array[], warmupFrames = 5): Promise<StreamingVadBenchmark> {
    if (!this.session) throw new Error(this.unavailableReason || 'VAD model is not ready');
    if (!frames.length) throw new Error('At least one benchmark frame is required');
    if (!Number.isInteger(warmupFrames) || warmupFrames < 0 || warmupFrames > 100) {
      throw new Error('Warmup frame count must be an integer between 0 and 100');
    }
    await this.resetStream();
    const warmupFrame = frames[0];
    for (let index = 0; index < warmupFrames; index++) {
      const result = await this.pushFrame(warmupFrame);
      if (result === null) throw new Error('Neural VAD warmup frame was dropped');
    }
    await this.resetStream();
    const started = Date.now();
    const completedLatencies: number[] = [];
    let completed = 0;
    for (const frame of frames) {
      const before = Date.now();
      const probability = await this.pushFrame(frame);
      if (probability !== null) {
        completed += 1;
        completedLatencies.push(Date.now() - before);
      }
    }
    const elapsedMs = Date.now() - started;
    const sorted = completedLatencies.sort((a, b) => a - b);
    const percentile = (fraction: number) => sorted.length
      ? sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * fraction) - 1)]
      : null;
    return {
      platform: Platform.OS,
      warmupFrames,
      framesRequested: frames.length,
      framesCompleted: completed,
      elapsedMs,
      inferenceMsP50: percentile(0.5),
      inferenceMsP95: percentile(0.95),
      realTimeFactor: completed ? elapsedMs / (completed * 32) : null,
    };
  }

  /** Queue a stream reset after all earlier frames, preserving frame order. */
  resetStream(): Promise<void> {
    this.tail = this.tail.then(() => {
      this.resetStateNow();
    }).catch(error => {
      this.unavailableReason = error instanceof Error ? error.message : 'ONNX VAD reset failed';
    });
    return this.tail;
  }

  async close(): Promise<void> {
    this.lifecycleGeneration += 1;
    this.unavailableReason = 'ONNX VAD session is closed';
    await this.tail;
    if (this.session) await this.session.release();
    this.session = null;
    this.resetStateNow();
  }

  isReady(): boolean {
    return this.session !== null;
  }

  diagnostics(): StreamingVadDiagnostics {
    const sorted = [...this.latencies].sort((a, b) => a - b);
    const p50 = sorted.length ? sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.5) - 1)] : null;
    const p95 = sorted.length ? sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1)] : null;
    return {
      ready: this.session !== null,
      modelId: MODEL.modelId,
      framesProcessed: this.processed,
      framesDropped: this.dropped,
      inferenceMsLast: this.lastLatency,
      inferenceMsP50: p50,
      inferenceMsP95: p95,
      queuedFrames: this.queuedFrames,
      unavailableReason: this.unavailableReason,
    };
  }
}
