import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DIAGNOSTIC_CAPTURE_PROFILES,
  getCaptureProfile,
  getRecommendedViews,
} from '../src/utils/diagnosticCapture.ts';

test('all supported organ views have explicit and bounded capture thresholds', () => {
  assert.equal(DIAGNOSTIC_CAPTURE_PROFILES.length, 16);
  for (const profile of DIAGNOSTIC_CAPTURE_PROFILES) {
    assert.ok(profile.minimumPixels > 0);
    assert.ok(profile.minimumSharpness > 0);
    assert.ok(profile.maximumGlareRatio > 0 && profile.maximumGlareRatio < 1);
    assert.ok(profile.instruction.length > 10);
  }
});

test('unknown capture view safely falls back to upper leaf profile', () => {
  assert.equal(getCaptureProfile('not-a-real-view').key, 'upper_blade');
});

test('organ-specific recommendation sets do not silently cross organs', () => {
  assert.deepEqual(getRecommendedViews('ear_rot').slice(0, 3), [
    'ear_husk_intact', 'ear_husk_opened', 'ear_kernel_closeup',
  ]);
  assert.deepEqual(getRecommendedViews('head_smut'), ['tassel_full', 'tassel_closeup']);
  assert.deepEqual(getRecommendedViews('stalk_rot'), ['lower_stalk_external', 'stalk_split']);
  assert.deepEqual(getRecommendedViews('root_rot').slice(0, 2), ['root_crown', 'root_washed']);
  assert.deepEqual(getRecommendedViews('leaf'), ['upper_blade', 'underside_shade', 'lower_leaf', 'upper_whorl', 'whole_plant']);
  assert.deepEqual(getRecommendedViews('nutrient_deficiency'), ['lower_leaf', 'upper_whorl', 'upper_blade', 'underside_shade', 'whole_plant']);
});
