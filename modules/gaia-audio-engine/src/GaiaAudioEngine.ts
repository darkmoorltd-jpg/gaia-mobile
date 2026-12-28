import { requireNativeModule, EventEmitter } from 'expo-modules-core';

type NativeGaiaAudioEngine = {
  getCapabilities(): Promise<Record<string, unknown>>;
  startCapture(sampleRate: number): Promise<Record<string, unknown>>;
  stopCapture(): Promise<{ stopped: boolean }>;
};

export type GaiaAudioFrame = {
  data: string;
  sampleRate: number;
  encoding: 'pcm_s16le';
};

const Native = requireNativeModule<NativeGaiaAudioEngine>('GaiaAudioEngine');
const emitter = new EventEmitter(Native as any);

export const GaiaAudioEngine = {
  getCapabilities: () => Native.getCapabilities(),
  startCapture: (sampleRate = 16000) => Native.startCapture(sampleRate),
  stopCapture: () => Native.stopCapture(),
  addAudioFrameListener: (listener: (frame: GaiaAudioFrame) => void) =>
    emitter.addListener('onAudioFrame', listener),
  addStatusListener: (listener: (status: Record<string, unknown>) => void) =>
    emitter.addListener('onAudioStatus', listener),
};
