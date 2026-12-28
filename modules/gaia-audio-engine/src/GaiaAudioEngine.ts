import { requireNativeModule, EventEmitter } from 'expo-modules-core';

export type GaiaAecMode = 'auto' | 'platform' | 'native' | 'off';

export type AecTrialMeasurement = {
  validForErle: boolean; reason: string; sampleRate: number; alignedSamples: number;
  delaySamples: number; delayMs: number; correlationPeak: number; peakToSidelobeDb: number;
  rawEchoGain: number | null; residualEchoGain: number | null; erleDb: number | null; correlatedEchoAttenuationDb: number | null;
  rawRms: number; residualRms: number;
  rawEchoExplainedPower: number | null; residualEchoExplainedPower: number | null;
  measurement?: string; winnerDeclared?: false;
};
export type AecTrialSummary = {
  totalTrials: number; validTrials: number; rejectedTrials: number;
  medianErleDb: number | null; q1ErleDb: number | null; q3ErleDb: number | null;
  medianDelayMs: number | null; medianCorrelation: number | null;
  minimumTrialsMet: boolean; winnerDeclared: false;
};
function quantile(values: number[], q: number): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const position = (sorted.length - 1) * q;
  const lower = Math.floor(position), upper = Math.ceil(position);
  return sorted[lower] + (sorted[upper] - sorted[lower]) * (position - lower);
}
/** Descriptive repeated-trial statistics only; this function never selects an AEC winner. */
export function summarizeAecTrials(trials: AecTrialMeasurement[]): AecTrialSummary {
  const valid = trials.filter(t => t.validForErle && Number.isFinite(t.erleDb));
  const erle = valid.map(t => t.erleDb as number);
  const delay = valid.map(t => t.delayMs).filter(Number.isFinite);
  const correlation = valid.map(t => t.correlationPeak).filter(Number.isFinite);
  return {
    totalTrials: trials.length, validTrials: valid.length, rejectedTrials: trials.length - valid.length,
    medianErleDb: quantile(erle, 0.5), q1ErleDb: quantile(erle, 0.25), q3ErleDb: quantile(erle, 0.75),
    medianDelayMs: quantile(delay, 0.5), medianCorrelation: quantile(correlation, 0.5),
    minimumTrialsMet: valid.length >= 5, winnerDeclared: false,
  };
}


export type NativeGaiaAudioEngine = {
  getCapabilities(): Promise<Record<string, unknown>>;
  getCaptureSourceCapabilities(): Promise<Record<string, unknown>>;
  evaluateAecTrial(args: { referenceData: string; microphoneBeforeAecData: string; microphoneAfterAecData: string; sampleRate: number; maxDelayMs: number; farEndOnly: boolean; captureTimestampValid: boolean; renderTimestampValid: boolean; routeStable: boolean; clipped: boolean; droppedFrames: number }): Promise<AecTrialMeasurement>;
  getAudioProcessingStatus(): Promise<Record<string, unknown>>;
  setAecMode(mode: GaiaAecMode): Promise<Record<string, unknown>>;
  runAecBenchmark(durationMs: number): Promise<Record<string, unknown>>;
  setRawCaptureDiagnostics(enabled: boolean): Promise<Record<string, unknown>>;
  createCalibrationStimulus(durationMs: number, sampleRate: number, startHz: number, endHz: number): Promise<Record<string, unknown>>;
  startCapture(sampleRate: number, captureProfile: 'voice_communication' | 'unprocessed'): Promise<Record<string, unknown>>;
  stopCapture(): Promise<{ stopped: boolean }>;
  startPlayback(sampleRate: number): Promise<Record<string, unknown>>;
  writePlaybackFrame(data: string): Promise<Record<string, unknown>>;
  getClockSnapshot(): Promise<Record<string, unknown>>;
  getReferenceAlignmentStatus(): Promise<Record<string, unknown>>;
  resampleReferencePcm(data: string): Promise<Record<string, unknown>>;
  estimateReferenceDelay(referenceData: string, capturedData: string, sampleRate: number): Promise<Record<string, unknown>>;
  stopPlayback(): Promise<{ stopped: boolean }>;
};

export type GaiaAudioFrame = {
  data: string;
  rawCapturePreserved?: boolean;
  rawCaptureData?: string | null;
  rawCaptureStage?: 'after_platform_effect_before_gaia_native_aec' | 'before_gaia_native_aec_platform_effect_disabled';
  platformAecMayHaveProcessedCapture?: boolean;
  rawCaptureIsHardwareUnprocessed?: false;
  captureSource?: 'VOICE_COMMUNICATION' | 'UNPROCESSED';
  nativeReferenceData?: string | null;
  sampleRate: number;
  encoding: 'pcm_s16le';
  sequence: number;
  sampleStart: number;
  frameCount: number;
  monotonicNs: number;
  captureSampleTime?: number;
  captureHostTimeTicks?: number;
  captureHostTimeSeconds?: number;
  captureHardwareTimestampValid?: boolean;
  captureHardwareFramePosition?: number;
  captureHardwareTimeNs?: number;
  renderHardwareTimestampValid?: boolean;
  renderHardwareFramePosition?: number;
  renderHardwareTimeNs?: number;
};

/**
 * Resolve the native bridge defensively. A development client or store build
 * can be running an older binary that does not yet contain this custom module.
 * Importing this file must not crash the entire Voice route in that situation.
 * Calls to native functionality fail with an actionable error; UI rendering
 * and non-native chat remain available.
 */
let nativeModuleUnavailableReason: string | null = null;
const Native: NativeGaiaAudioEngine = (() => {
  try {
    return requireNativeModule<NativeGaiaAudioEngine>('GaiaAudioEngine');
  } catch (error) {
    nativeModuleUnavailableReason = error instanceof Error
      ? error.message
      : 'GaiaAudioEngine native module is not linked in this app binary';
    console.warn(
      '[GAIA audio] Native audio module unavailable. Rebuild the development client or app binary to enable live microphone/audio features.',
      nativeModuleUnavailableReason,
    );
    return new Proxy({}, {
      get: (_target, property) => {
        if (property === 'then') return undefined;
        return (..._args: unknown[]) => Promise.reject(new Error(
          'GAIA live audio is unavailable in this installed app build. Rebuild the iOS/Android app with the GAIA audio native module, then reopen GAIA Voice.',
        ));
      },
    }) as NativeGaiaAudioEngine;
  }
})();

let emitter: any;
try {
  emitter = nativeModuleUnavailableReason
    ? { addListener: () => ({ remove: () => undefined }) }
    : new EventEmitter(Native as any);
} catch (error) {
  nativeModuleUnavailableReason = error instanceof Error ? error.message : 'Native audio event bridge unavailable';
  emitter = { addListener: () => ({ remove: () => undefined }) };
}

export function getGaiaAudioEngineAvailability() {
  return {
    available: nativeModuleUnavailableReason === null,
    reason: nativeModuleUnavailableReason,
  };
}

export const GaiaAudioEngine = {
  getCapabilities: () => Native.getCapabilities(),
  getCaptureSourceCapabilities: () => Native.getCaptureSourceCapabilities(),
  evaluateAecTrial: (referenceData: string, microphoneBeforeAecData: string, microphoneAfterAecData: string, sampleRate: number, maxDelayMs: number, farEndOnly: boolean, captureTimestampValid: boolean, renderTimestampValid: boolean, routeStable: boolean, clipped: boolean, droppedFrames: number) => Native.evaluateAecTrial({ referenceData, microphoneBeforeAecData, microphoneAfterAecData, sampleRate, maxDelayMs, farEndOnly, captureTimestampValid, renderTimestampValid, routeStable, clipped, droppedFrames }),
  getAudioProcessingStatus: () => Native.getAudioProcessingStatus(),
  setAecMode: (mode: GaiaAecMode) => Native.setAecMode(mode),
  runAecBenchmark: (durationMs = 3000) => Native.runAecBenchmark(durationMs),
  setRawCaptureDiagnostics: (enabled: boolean) => Native.setRawCaptureDiagnostics(enabled),
  createCalibrationStimulus: (durationMs = 5000, sampleRate = 24000, startHz = 80, endHz = 10000) => Native.createCalibrationStimulus(durationMs, sampleRate, startHz, endHz),
  startCapture: (sampleRate = 16000, captureProfile: 'voice_communication' | 'unprocessed' = 'voice_communication') => Native.startCapture(sampleRate, captureProfile),
  stopCapture: () => Native.stopCapture(),
  startPlayback: (sampleRate = 24000) => Native.startPlayback(sampleRate),
  writePlaybackFrame: (pcm16Base64: string) => Native.writePlaybackFrame(pcm16Base64),
  getClockSnapshot: () => Native.getClockSnapshot(),
  getReferenceAlignmentStatus: () => Native.getReferenceAlignmentStatus(),
  resampleReferencePcm: (pcm16Base64: string) => Native.resampleReferencePcm(pcm16Base64),
  estimateReferenceDelay: (referencePcm16Base64: string, capturedPcm16Base64: string, sampleRate: number) =>
    Native.estimateReferenceDelay(referencePcm16Base64, capturedPcm16Base64, sampleRate),
  stopPlayback: () => Native.stopPlayback(),
  addAudioFrameListener: (listener: (frame: GaiaAudioFrame) => void) =>
    emitter.addListener('onAudioFrame', listener),
  addRenderReferenceListener: (listener: (frame: GaiaAudioFrame) => void) =>
    emitter.addListener('onRenderReferenceFrame', listener),
  addStatusListener: (listener: (status: Record<string, unknown>) => void) =>
    emitter.addListener('onAudioStatus', listener),
};
