import test from 'node:test';
import assert from 'node:assert/strict';
import { AecPcmTrialRecorder } from '../modules/gaia-audio-engine/src/AecPcmTrialRecorder.ts';

const frame = (overrides = {}) => ({
  data: 'AAAAAA==', sampleRate: 16000, encoding: 'pcm_s16le',
  sequence: 0, sampleStart: 0, frameCount: 2, monotonicNs: 1,
  captureHardwareTimestampValid: true, captureHardwareFramePosition: 2,
  captureHardwareTimeNs: 100, ...overrides,
});

test('records paired PCM evidence but never claims sample-accurate alignment or ERLE', () => {
  const recorder = new AecPcmTrialRecorder();
  recorder.start('native', 16000);
  recorder.appendCapture(frame({ rawCaptureData: 'AAAAAA==', rawCapturePreserved: true }));
  recorder.appendRender(frame({ renderHardwareTimestampValid: true, renderHardwareFramePosition: 2, renderHardwareTimeNs: 101 }));
  const trial = recorder.stop();
  assert.equal(trial.captureFrameCount, 2);
  assert.equal(trial.renderFrameCount, 2);
  assert.equal(trial.rawPcmAvailable, true);
  assert.equal(trial.sampleAccurateAlignmentEstablished, false);
  assert.equal(trial.erleDb, null);
  assert.equal(trial.winnerDeclared, false);
  assert.deepEqual(trial.rejectionReasons, []);
});

test('rejects missing reference, raw PCM and incomplete timestamp evidence', () => {
  const recorder = new AecPcmTrialRecorder();
  recorder.start('platform', 16000);
  recorder.appendCapture(frame({ captureHardwareTimestampValid: false }));
  const trial = recorder.stop();
  assert.ok(trial.rejectionReasons.includes('no_render_reference_pcm'));
  assert.ok(trial.rejectionReasons.includes('capture_hardware_timestamps_incomplete'));
  assert.ok(trial.rejectionReasons.includes('pre_native_aec_pcm_not_preserved'));
});

test('marks capture sequence gaps as discontinuities', () => {
  const recorder = new AecPcmTrialRecorder();
  recorder.start('native', 16000);
  recorder.appendCapture(frame({ sequence: 1, rawCaptureData: 'AAAAAA==' }));
  recorder.appendCapture(frame({ sequence: 3, sampleStart: 2, rawCaptureData: 'AAAAAA==' }));
  const trial = recorder.stop();
  assert.equal(trial.captureDroppedOrDiscontinuous, true);
  assert.ok(trial.rejectionReasons.includes('recorder_overflow_or_discontinuity'));
});

test('enforces bounded recording duration and memory', () => {
  const recorder = new AecPcmTrialRecorder({ maxBytes: 1 });
  recorder.start('native', 16000);
  recorder.appendCapture(frame({ rawCaptureData: 'AAAAAA==' }));
  const trial = recorder.stop();
  assert.equal(trial.captureFrameCount, 0);
  assert.equal(trial.captureDroppedOrDiscontinuous, true);
});
