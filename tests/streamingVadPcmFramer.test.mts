import test from 'node:test';
import assert from 'node:assert/strict';
import { StreamingVadPcmFramer } from '../src/utils/streamingVadPcmFramer.ts';

function encode(samples: Int16Array): Uint8Array {
  const bytes = new Uint8Array(samples.length * 2);
  const view = new DataView(bytes.buffer);
  samples.forEach((sample, index) => view.setInt16(index * 2, sample, true));
  return bytes;
}

function collect(chunks: Uint8Array[]) {
  const framer = new StreamingVadPcmFramer();
  const frames: Float32Array[] = [];
  for (const chunk of chunks) frames.push(...framer.pushPcm16(chunk.buffer.slice(chunk.byteOffset, chunk.byteOffset + chunk.byteLength)));
  return { framer, frames };
}

const source = Int16Array.from({ length: 4099 }, (_, i) => ((i * 7919) % 65536) - 32768);
const bytes = encode(source);
const expected = Array.from(source, sample => sample / 32768);

test('arbitrary odd/even transport partitions preserve every PCM16 sample', () => {
  const chunks: Uint8Array[] = [];
  let offset = 0;
  const sizes = [1, 3, 2, 17, 512, 5, 1023, 64, 7, 2048, 9];
  let index = 0;
  while (offset < bytes.length) {
    const size = sizes[index++ % sizes.length];
    chunks.push(bytes.slice(offset, Math.min(bytes.length, offset + size)));
    offset += size;
  }
  const { framer, frames } = collect(chunks);
  const actual = frames.flatMap(frame => Array.from(frame));
  const framedSamples = Math.floor(source.length / 512) * 512;
  assert.equal(frames.length, Math.floor(source.length / 512));
  assert.deepEqual(actual, expected.slice(0, framedSamples));
  assert.equal(framer.bufferedSamples(), source.length - framedSamples);
  assert.equal(framer.hasIncompleteSample(), false);
});

test('single-byte callbacks correctly join across chunk boundaries', () => {
  const chunks = Array.from(bytes, byte => Uint8Array.of(byte));
  const { framer, frames } = collect(chunks);
  const actual = frames.flatMap(frame => Array.from(frame));
  assert.deepEqual(actual, expected.slice(0, Math.floor(source.length / 512) * 512));
  assert.equal(framer.bufferedSamples(), source.length % 512);
  assert.equal(framer.hasIncompleteSample(), false);
});

test('empty callbacks do not consume or corrupt a pending half-sample', () => {
  const framer = new StreamingVadPcmFramer();
  framer.pushPcm16(bytes.slice(0, 1).buffer);
  assert.equal(framer.hasIncompleteSample(), true);
  assert.deepEqual(framer.pushPcm16(new ArrayBuffer(0)), []);
  const frames = framer.pushPcm16(bytes.slice(1, 1025).buffer);
  assert.equal(frames.length, 1);
  assert.equal(frames[0][0], expected[0]);
});

test('reset clears buffered samples and incomplete byte state', () => {
  const framer = new StreamingVadPcmFramer();
  framer.pushPcm16(bytes.slice(0, 1025).buffer);
  assert.equal(framer.bufferedSamples(), 512);
  assert.equal(framer.hasIncompleteSample(), true);
  framer.reset();
  assert.equal(framer.bufferedSamples(), 0);
  assert.equal(framer.hasIncompleteSample(), false);
  const fresh = encode(source.slice(0, 512));
  const resetFrames = framer.pushPcm16(fresh.buffer);
  assert.equal(resetFrames.length, 1);
  assert.deepEqual(Array.from(resetFrames[0]), expected.slice(0, 512));
});
