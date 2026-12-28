import assert from 'node:assert/strict';
import test from 'node:test';
import { validateLoopbackTimeline, pcm16LeToFloat32, normalizedCrossCorrelation, StreamingLinearResampler, estimateEchoAlignment, estimateAdaptiveEchoDelay, fitEchoProbabilityCalibration, calibratedEchoProbability, echoAlignmentScore } from '../src/utils/fullDuplexLoopback.ts';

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


test('estimates positive acoustic delay and echo transfer gain', () => {
  const reference=Float32Array.from({length:6000},(_,i)=>Math.sin(i*0.071)+0.35*Math.sin(i*0.193));
  const delay=347;
  const microphone=new Float32Array(reference.length+delay+100);
  for(let i=0;i<reference.length;i++) microphone[i+delay]=reference[i]*0.42;
  const alignment=estimateEchoAlignment(reference,microphone,16000,1000);
  assert.ok(Math.abs(alignment.delaySamples-delay)<=2, `delay=${alignment.delaySamples}`);
  assert.ok(alignment.correlation>0.98);
  assert.ok(Math.abs(alignment.fittedGain-0.42)<0.03);
  assert.ok(alignment.residualRatio<0.02);
  assert.ok(echoAlignmentScore(alignment)>0.95);
});

test('echo probability calibration requires independent examples from both classes', () => {
  assert.throws(()=>fitEchoProbabilityCalibration([{score:0.1,label:0},{score:0.9,label:1}],10),/Insufficient/);
});

test('fits logistic echo calibration and returns bounded probabilities', () => {
  const records=[
    ...Array.from({length:20},(_,i)=>({score:0.05+i*0.004,label:0 as const})),
    ...Array.from({length:20},(_,i)=>({score:0.85+i*0.004,label:1 as const})),
  ];
  const model=fitEchoProbabilityCalibration(records,10);
  const low=calibratedEchoProbability(0.1,model);
  const high=calibratedEchoProbability(0.9,model);
  assert.ok(low>=0&&low<=1);
  assert.ok(high>=0&&high<=1);
  assert.ok(high>low);
  assert.equal(model.sampleCount,40);
});


test('adaptive delay tracker reports stable acoustic delay across windows', () => {
  // Broadband deterministic excitation avoids periodic-lobe ambiguity in delay estimation.
  const reference=new Float32Array(18000);
  let seed=0x12345678;
  for(let i=0;i<reference.length;i++){
    seed=(1664525*seed+1013904223)>>>0;
    reference[i]=((seed>>>8)/0x800000)*2-1;
  }
  const delay=291;
  const microphone=new Float32Array(reference.length+delay+100);
  for(let i=0;i<reference.length;i++)microphone[i+delay]=reference[i]*0.5;
  const track=estimateAdaptiveEchoDelay(reference,microphone,16000,700,2048,4096);
  assert.ok(Math.abs(track.delaySamples-delay)<=2);
  assert.ok(track.totalWindows>=3);
  assert.ok(track.jitterP95Samples<=2);
});
