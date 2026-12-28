import * as Device from 'expo-device';
import * as FileSystem from 'expo-file-system/legacy';
import { Platform } from 'react-native';
import { StreamingOnnxVad } from './streamingOnnxVad';

export interface LabelledVadFrame {
  frame: Float32Array;
  label: 0 | 1;
  condition: string;
}

export interface VadDeviceRunMetadata {
  appCommit: string;
  runId: string;
  repeat: number;
  fixtureSet: string;
}

export interface VadDeviceRunReport {
  metadata: Record<string, unknown>;
  records: Array<Record<string, unknown>>;
  jsonl: string;
}

/**
 * Physical-device capture harness. Feed it pre-recorded, independently labelled
 * 512-sample frames. It captures the real ONNX probabilities and device metadata;
 * it does not create labels or infer acoustic accuracy from synthetic audio.
 */
export async function captureLabelledVadRun(
  vad: StreamingOnnxVad,
  frames: LabelledVadFrame[],
  run: VadDeviceRunMetadata,
): Promise<VadDeviceRunReport> {
  if (!vad.isReady()) throw new Error('ONNX VAD must be initialized on this device');
  if (!frames.length) throw new Error('At least one labelled fixture frame is required');
  if (!run.appCommit.trim() || !run.runId.trim() || !run.fixtureSet.trim() ||
      !Number.isInteger(run.repeat) || run.repeat < 1) {
    throw new Error('Run metadata requires appCommit, runId, fixtureSet and repeat >= 1');
  }
  for (const item of frames) {
    if ((item.label !== 0 && item.label !== 1) || !item.condition.trim() ||
        item.frame.length !== 512) {
      throw new Error('Invalid labelled fixture frame, condition or frame length');
    }
  }

  await vad.resetStream();
  const startedAt = new Date().toISOString();
  const records: Array<Record<string, unknown>> = [];
  for (let index = 0; index < frames.length; index++) {
    const item = frames[index];
    const probability = await vad.pushFrame(item.frame);
    if (probability === null || probability === undefined) {
      throw new Error(`VAD frame ${index} was dropped; capture is invalid and must be repeated`);
    }
    records.push({
      runId: run.runId,
      frameId: index,
      condition: item.condition,
      label: item.label,
      probability,
    });
  }
  const metadata = {
    schemaVersion: 1,
    runId: run.runId,
    repeat: run.repeat,
    fixtureSet: run.fixtureSet,
    appCommit: run.appCommit,
    platform: Platform.OS,
    manufacturer: Device.manufacturer,
    modelName: Device.modelName,
    osVersion: Device.osVersion,
    deviceType: Device.deviceType,
    onnxModelId: StreamingOnnxVad.manifest.modelId,
    sampleRate: 16000,
    frameSamples: 512,
    frameDurationMs: 32,
    startedAt,
    completedAt: new Date().toISOString(),
    framesRequested: frames.length,
    framesCaptured: records.length,
  };
  const jsonl = [
    JSON.stringify({ type: 'metadata', ...metadata }),
    ...records.map(record => JSON.stringify({ type: 'frame', ...metadata, ...record })),
  ].join('\n') + '\n';
  return { metadata, records, jsonl };
}

/** Persist a run report in app cache for controlled export from a debug workflow. */
export async function saveVadDeviceRun(report: VadDeviceRunReport): Promise<string> {
  if (!FileSystem.cacheDirectory) throw new Error('Device cache directory unavailable');
  const safeId = String(report.metadata.runId || 'run').replace(/[^a-zA-Z0-9_-]/g, '_');
  const uri = `${FileSystem.cacheDirectory}gaia-vad-${safeId}.jsonl`;
  await FileSystem.writeAsStringAsync(uri, report.jsonl, {
    encoding: FileSystem.EncodingType.UTF8,
  });
  return uri;
}
