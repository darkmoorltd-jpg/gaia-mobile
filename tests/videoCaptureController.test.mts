import test from 'node:test';
import assert from 'node:assert/strict';
import { VideoCaptureController } from '../src/services/agriculturalIntelligence/videoCaptureController.ts';
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

test('samples sequentially and stops at configured frame limit', async () => {
  let inCallback = 0;
  let maxInCallback = 0;
  let stopped: any = null;
  const controller = new VideoCaptureController<number>({
    intervalMs: 1, maxFrames: 3,
    capture: async () => 7,
    onFrame: async () => {
      inCallback += 1;
      maxInCallback = Math.max(maxInCallback, inCallback);
      await wait(2);
      inCallback -= 1;
      return true;
    },
    onStopped: (summary) => { stopped = summary; },
  });
  controller.start();
  for (let i = 0; i < 100 && !stopped; i += 1) await wait(2);
  assert.ok(stopped);
  assert.equal(stopped.reason, 'max_frames');
  assert.equal(stopped.attemptedFrames, 3);
  assert.equal(stopped.acceptedFrames, 3);
  assert.equal(maxInCallback, 1);
});

test('quality-rejected frames are excluded from accepted count', async () => {
  let stopped: any = null;
  const controller = new VideoCaptureController<number>({
    intervalMs: 1, maxFrames: 2, capture: async () => 1,
    onFrame: async (frame) => frame.index !== 0,
    onStopped: (summary) => { stopped = summary; },
  });
  controller.start();
  for (let i = 0; i < 100 && !stopped; i += 1) await wait(2);
  assert.equal(stopped.attemptedFrames, 2);
  assert.equal(stopped.acceptedFrames, 1);
});

test('manual stop waits for the in-flight frame callback', async () => {
  let release!: () => void;
  let stopped: any = null;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  const controller = new VideoCaptureController<string>({
    capture: async () => 'frame',
    onFrame: async () => { await gate; return true; },
    onStopped: (summary) => { stopped = summary; },
  });
  controller.start();
  await wait(1);
  const pendingStop = controller.stop('manual');
  release();
  const summary = await pendingStop;
  assert.equal(summary.acceptedFrames, 1);
  assert.equal(stopped.acceptedFrames, 1);
});
