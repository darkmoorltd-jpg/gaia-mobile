import { requireNativeModule, EventEmitter } from 'expo-modules-core';

export type GaiaAecMode = 'auto' | 'platform' | 'native' | 'off';

export type NativeGaiaAudioEngine = {
  getCapabilities(): Promise<Record<string, unknown>>;
  getCaptureSourceCapabilities(): Promise<Record<string, unknown>>;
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

const Native = requireNativeModule<NativeGaiaAudioEngine>('GaiaAudioEngine');
const emitter = new EventEmitter(Native as any);

export const GaiaAudioEngine = {
  getCapabilities: () => Native.getCapabilities(),
  getCaptureSourceCapabilities: () => Native.getCaptureSourceCapabilities(),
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
