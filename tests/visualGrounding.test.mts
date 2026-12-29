import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeContainViewport,
  projectNormalizedBox,
  projectNormalizedPolygon,
} from '../src/services/agriculturalIntelligence/visualGrounding.ts';

test('contain viewport letterboxes a landscape image in portrait container', () => {
  const viewport = computeContainViewport(300, 400, 1600, 900);
  assert.deepEqual(viewport, { x: 0, y: 115.625, width: 300, height: 168.75 });
});

test('projects normalized box inside the displayed image rather than whole container', () => {
  const viewport = computeContainViewport(300, 400, 1600, 900)!;
  const projected = projectNormalizedBox([0.1, 0.2, 0.5, 0.8], viewport);
  assert.ok(projected);
  assert.equal(projected.x, 30);
  assert.equal(projected.y, 149.375);
  assert.equal(projected.width, 120);
  assert.ok(Math.abs(projected.height - 101.25) < 1e-9);
});

test('rejects malformed or out-of-range normalized boxes', () => {
  const viewport = { x: 0, y: 0, width: 100, height: 100 };
  assert.equal(projectNormalizedBox([-0.1, 0, 0.5, 0.5], viewport), null);
  assert.equal(projectNormalizedBox([0, 0, 0, 0.5], viewport), null);
  assert.equal(projectNormalizedBox([0, 0, Number.NaN, 0.5], viewport), null);
});

test('projects polygon points against the same image viewport', () => {
  const viewport = { x: 10, y: 20, width: 200, height: 100 };
  assert.equal(
    projectNormalizedPolygon([[0, 0], [1, 0], [0.5, 1]], viewport),
    '10,20 210,20 110,120',
  );
});

test('rejects invalid polygon geometry and invalid image dimensions', () => {
  assert.equal(projectNormalizedPolygon([[0, 0], [1, 1]], { x: 0, y: 0, width: 1, height: 1 }), null);
  assert.equal(computeContainViewport(0, 100, 100, 100), null);
});
