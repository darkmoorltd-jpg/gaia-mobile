import assert from 'node:assert/strict';
import test from 'node:test';
import { validateLoopbackTimeline, pcm16LeToFloat32, normalizedCrossCorrelation, StreamingLinearResampler } from '../src/utils/fullDuplexLoopback.ts';

test('accepts contiguous monotonic capture events', () => {
  const result = validateLoopbackTimeline([
    { sequence: 0, sampleStart: 0, frameCount: 512, monotonicNs: 1000 },
    { sequence: 1, sampleStart: 512, frameCount: 512, monotonicNs: 33000000 },
  ]);
  assert.equal(result.valid, true);
  assert.equal(result.samples, 1024);
  assert.equal(result.gaps, 0);
});

test('rejects sequence, sample and clock discontinuities', () => {
  const result = validateLoopbackTimeline([
    { sequence: 0, sampleStart: 0, frameCount: 512, monotonicNs: 1000 },
    { sequence: 2, sampleStart: 600, frameCount: 512, monotonicNs: 900 },
  ]);
  assert.equal(result.valid, false);
  assert.ok(result.errors.length >= 3);
});

test('decodes little-endian PCM16 without retaining source bytes', () => {
  const bytes = new Uint8Array([0, 128, 0, 0, 255, 127]);
  const values = pcm16LeToFloat32(bytes);
  assert.equal(values.length, 3);
  assert.equal(values[0], -1);
  assert.equal(values[1], 0);
  assert.ok(values[2] > 0.99);
});

test('correlation is high for identical signals and low for unrelated signals', () => {
  const a = Float32Array.from({length:128}, (_,i) => Math.sin(i * 0.19));
  const b = new Float32Array(a);
  const c = Float32Array.from({length:128}, (_,i) => Math.cos(i * 0.31));
  assert.ok(normalizedCrossCorrelation(a,b,16) > 0.99);
  assert.ok(normalizedCrossCorrelation(a,c,16) < 0.8);
});

test('resampler preserves 16 kHz frame cadence across 48 kHz callback boundaries', () => {
  const resampler = new StreamingLinearResampler(48000, 16000);
  const input = Float32Array.from({length:1536}, (_,i)=>Math.sin(i*0.01));
  const first = resampler.process(input);
  const second = resampler.process(input);
  const third = resampler.process(input);
  assert.equal(first.length,512);
  assert.equal(second.length,512);
  assert.equal(third.length,512);
});
