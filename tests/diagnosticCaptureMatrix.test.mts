import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DIAGNOSTIC_CAPTURE_PROFILES,
  SWEETPOTATO_CAPTURE_PROFILES,
  SOYBEAN_CAPTURE_PROFILES,
  GROUNDNUT_CAPTURE_PROFILES,
  YAM_CAPTURE_PROFILES,
  TOMATO_CAPTURE_PROFILES,
  PEPPER_CAPTURE_PROFILES,
  EGGPLANT_CAPTURE_PROFILES,
  COCOA_CAPTURE_PROFILES,
  MILLET_CAPTURE_PROFILES,
  SORGHUM_CAPTURE_PROFILES,
  getCaptureProfiles,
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

test('sweet potato exposes its own 15 organ-specific views, isolated from maize', () => {
  assert.equal(SWEETPOTATO_CAPTURE_PROFILES.length, 15);
  assert.equal(getCaptureProfiles('sweet_potato'), SWEETPOTATO_CAPTURE_PROFILES);
  assert.ok(SWEETPOTATO_CAPTURE_PROFILES.every((profile) => profile.key.startsWith('sweetpotato_')));
  assert.ok(SWEETPOTATO_CAPTURE_PROFILES.every((profile) => profile.instruction.length > 10));
  assert.equal(getCaptureProfile('unknown', 'sweet_potato').key, 'sweetpotato_upper_leaf');
});

test('sweet potato view recommendations stay within the selected organ', () => {
  assert.deepEqual(getRecommendedViews('leaf', 'sweet_potato'), [
    'sweetpotato_upper_leaf', 'sweetpotato_lower_leaf', 'sweetpotato_leaf_underside', 'sweetpotato_leaf_lesion_closeup',
  ]);
  assert.deepEqual(getRecommendedViews('storage_root', 'sweet_potato'), [
    'sweetpotato_storage_root_exterior', 'sweetpotato_storage_root_cross_section', 'sweetpotato_root_damage_closeup',
  ]);
  assert.deepEqual(getRecommendedViews('vine', 'sweet_potato'), [
    'sweetpotato_vine_base', 'sweetpotato_vine_cross_section', 'sweetpotato_petiole_node',
  ]);
});

test('soybean exposes 15 isolated views including root nodules and reproductive organs', () => {
  assert.equal(SOYBEAN_CAPTURE_PROFILES.length, 15);
  assert.equal(getCaptureProfiles('soybean'), SOYBEAN_CAPTURE_PROFILES);
  assert.ok(SOYBEAN_CAPTURE_PROFILES.every((profile) => profile.key.startsWith('soybean_')));
  assert.ok(SOYBEAN_CAPTURE_PROFILES.every((profile) => profile.instruction.length > 10));
  assert.equal(getCaptureProfile('unknown', 'soybean').key, 'soybean_upper_leaf');
});

test('soybean recommendations stay within the selected organ', () => {
  assert.deepEqual(getRecommendedViews('leaf', 'soybean'), [
    'soybean_upper_leaf', 'soybean_lower_leaf', 'soybean_leaf_underside', 'soybean_leaf_lesion_closeup',
  ]);
  assert.deepEqual(getRecommendedViews('root', 'soybean'), [
    'soybean_root_washed', 'soybean_root_nodules', 'soybean_whole_plant',
  ]);
  assert.deepEqual(getRecommendedViews('pod', 'soybean'), ['soybean_pod_cluster', 'soybean_pod_closeup']);
});

test('groundnut exposes 17 isolated views including leaf surfaces, roots, pegs and pods', () => {
  assert.equal(GROUNDNUT_CAPTURE_PROFILES.length, 17);
  assert.equal(getCaptureProfiles('groundnut'), GROUNDNUT_CAPTURE_PROFILES);
  assert.ok(GROUNDNUT_CAPTURE_PROFILES.every((profile) => profile.key.startsWith('groundnut_')));
  assert.ok(GROUNDNUT_CAPTURE_PROFILES.every((profile) => profile.instruction.length > 10));
  assert.equal(getCaptureProfile('unknown', 'groundnut').key, 'groundnut_upper_leaf');
});

test('groundnut recommendations remain crop- and organ-specific', () => {
  assert.deepEqual(getRecommendedViews('leaf', 'groundnut'), [
    'groundnut_upper_leaf', 'groundnut_lower_leaf', 'groundnut_leaf_underside', 'groundnut_leaf_lesion_closeup',
  ]);
  assert.deepEqual(getRecommendedViews('root', 'groundnut'), [
    'groundnut_root_system', 'groundnut_root_nodules', 'groundnut_whole_plant',
  ]);
  assert.deepEqual(getRecommendedViews('peg', 'groundnut'), [
    'groundnut_peg_attachment', 'groundnut_peg_closeup', 'groundnut_pod_cluster',
  ]);
  assert.deepEqual(getRecommendedViews('pod', 'groundnut'), [
    'groundnut_pod_cluster', 'groundnut_pod_shell_closeup',
  ]);
});

test('yam exposes 19 crop-scoped views across vine, leaf, root, tuber and storage', () => {
  assert.equal(YAM_CAPTURE_PROFILES.length, 19);
  assert.equal(getCaptureProfiles('yam'), YAM_CAPTURE_PROFILES);
  assert.ok(YAM_CAPTURE_PROFILES.every((profile) => profile.key.startsWith('yam_')));
  assert.ok(YAM_CAPTURE_PROFILES.every((profile) => profile.instruction.length > 10));
  assert.equal(getCaptureProfile('unknown', 'yam').key, 'yam_leaf_upper');
});

test('yam recommendations remain organ-specific and isolated', () => {
  assert.deepEqual(getRecommendedViews('leaf', 'yam'), [
    'yam_leaf_upper', 'yam_leaf_lower', 'yam_leaf_lesion_closeup',
  ]);
  assert.deepEqual(getRecommendedViews('tuber', 'yam'), [
    'yam_tuber_whole', 'yam_tuber_skin_closeup', 'yam_tuber_eye_bud',
  ]);
  assert.deepEqual(getRecommendedViews('tuber_flesh', 'yam'), [
    'yam_tuber_cut_surface', 'yam_tuber_rot_margin', 'yam_tuber_cross_section',
  ]);
  assert.deepEqual(getRecommendedViews('storage', 'yam'), [
    'yam_storage_conditions', 'yam_tuber_whole',
  ]);
});


test('tomato exposes 18 crop-scoped views across vegetative, reproductive and fruit organs', () => {
  assert.equal(TOMATO_CAPTURE_PROFILES.length, 18);
  assert.equal(getCaptureProfiles('tomato'), TOMATO_CAPTURE_PROFILES);
  assert.ok(TOMATO_CAPTURE_PROFILES.every((profile) => profile.key.startsWith('tomato_')));
  assert.ok(TOMATO_CAPTURE_PROFILES.every((profile) => profile.instruction.length > 10));
  assert.equal(getCaptureProfile('unknown', 'tomato').key, 'tomato_upper_leaf');
});

test('tomato recommendations remain organ-specific', () => {
  assert.deepEqual(getRecommendedViews('leaf', 'tomato'), [
    'tomato_upper_leaf', 'tomato_lower_leaf', 'tomato_leaf_underside', 'tomato_leaf_lesion_closeup',
  ]);
  assert.deepEqual(getRecommendedViews('stem', 'tomato'), [
    'tomato_stem_base_external', 'tomato_stem_cross_section',
  ]);
  assert.deepEqual(getRecommendedViews('fruit', 'tomato'), [
    'tomato_green_fruit_cluster', 'tomato_ripe_fruit', 'tomato_fruit_lesion_closeup',
  ]);
  assert.deepEqual(getRecommendedViews('root', 'tomato'), ['tomato_root_washed', 'tomato_whole_plant']);
});

test('pepper exposes 18 crop-scoped views across vegetative and reproductive organs', () => {
  assert.equal(PEPPER_CAPTURE_PROFILES.length, 18);
  assert.equal(getCaptureProfiles('pepper'), PEPPER_CAPTURE_PROFILES);
  assert.ok(PEPPER_CAPTURE_PROFILES.every((profile) => profile.key.startsWith('pepper_')));
  assert.ok(PEPPER_CAPTURE_PROFILES.every((profile) => profile.instruction.length > 10));
  assert.equal(getCaptureProfile('unknown', 'pepper').key, 'pepper_upper_leaf');
});

test('pepper recommendations remain crop- and organ-specific', () => {
  assert.deepEqual(getRecommendedViews('leaf', 'pepper'), [
    'pepper_upper_leaf', 'pepper_lower_leaf', 'pepper_leaf_underside', 'pepper_leaf_lesion_closeup',
  ]);
  assert.deepEqual(getRecommendedViews('stem', 'pepper'), [
    'pepper_stem_base_external', 'pepper_stem_cross_section',
  ]);
  assert.deepEqual(getRecommendedViews('fruit', 'pepper'), [
    'pepper_green_fruit_cluster', 'pepper_ripe_fruit', 'pepper_fruit_lesion_closeup', 'pepper_calyx_attachment',
  ]);
  assert.deepEqual(getRecommendedViews('fruit_flesh', 'pepper'), [
    'pepper_fruit_lesion_closeup', 'pepper_fruit_cross_section',
  ]);
});

test('pepper capture avoids destructive sampling instructions and states evidence limits', () => {
  const stemCut = PEPPER_CAPTURE_PROFILES.find((profile) => profile.key === 'pepper_stem_cross_section');
  const roots = PEPPER_CAPTURE_PROFILES.find((profile) => profile.key === 'pepper_root_washed');
  assert.ok(stemCut?.instruction.includes('do not cut a healthy plant'));
  assert.ok(roots?.instruction.includes('already uprooted'));
  assert.equal(PEPPER_CAPTURE_PROFILES.length, 18);
});

test('eggplant exposes 19 isolated crop-specific views across vegetative and reproductive organs', () => {
  assert.equal(EGGPLANT_CAPTURE_PROFILES.length, 19);
  assert.equal(getCaptureProfiles('eggplant'), EGGPLANT_CAPTURE_PROFILES);
  assert.ok(EGGPLANT_CAPTURE_PROFILES.every((profile) => profile.key.startsWith('eggplant_')));
  assert.ok(EGGPLANT_CAPTURE_PROFILES.every((profile) => profile.instruction.length > 10));
  assert.equal(getCaptureProfile('unknown', 'eggplant').key, 'eggplant_upper_leaf');
});
test('eggplant capture recommendations remain crop- and organ-specific', () => {
  assert.deepEqual(getRecommendedViews('leaf', 'eggplant'), ['eggplant_upper_leaf','eggplant_lower_leaf','eggplant_leaf_underside','eggplant_leaf_lesion_closeup']);
  assert.deepEqual(getRecommendedViews('stem', 'eggplant'), ['eggplant_stem_base_external','eggplant_stem_cross_section']);
  assert.deepEqual(getRecommendedViews('fruit', 'eggplant'), ['eggplant_fruit_cluster','eggplant_green_fruit','eggplant_ripe_fruit','eggplant_fruit_lesion_closeup','eggplant_calyx_attachment']);
  assert.deepEqual(getRecommendedViews('fruit_flesh', 'eggplant'), ['eggplant_fruit_lesion_closeup','eggplant_fruit_cross_section']);
});


test('MZ-23 adds crop-isolated cocoa, millet and sorghum capture profiles', () => {
  for (const [crop, profiles, count] of [
    ['cocoa', COCOA_CAPTURE_PROFILES, 19],
    ['millet', MILLET_CAPTURE_PROFILES, 17],
    ['sorghum', SORGHUM_CAPTURE_PROFILES, 17],
  ] as const) {
    assert.equal(profiles.length, count);
    assert.equal(getCaptureProfiles(crop), profiles);
    assert.ok(profiles.every((profile) => profile.key.startsWith(crop + '_')));
    assert.ok(profiles.every((profile) => profile.instruction.length > 10));
    assert.ok(profiles.every((profile) => profile.minimumPixels > 0 && profile.minimumSharpness > 0));
    assert.equal(getCaptureProfile('unknown', crop).key, crop === 'cocoa' ? 'cocoa_mature_leaf' : crop + '_upper_leaf');
  }
  assert.equal(getCaptureProfiles('pearl_millet'), MILLET_CAPTURE_PROFILES);
  assert.equal(getCaptureProfile('unknown', 'pearl_millet').key, 'millet_upper_leaf');
  const all = [...COCOA_CAPTURE_PROFILES, ...MILLET_CAPTURE_PROFILES, ...SORGHUM_CAPTURE_PROFILES];
  assert.equal(new Set(all.map((profile) => profile.key)).size, 53);
});

test('MZ-23 recommendations stay crop- and organ-specific', () => {
  assert.deepEqual(getRecommendedViews('pod', 'cocoa'), [
    'cocoa_immature_pod', 'cocoa_mature_pod', 'cocoa_pod_lesion_closeup',
  ]);
  assert.deepEqual(getRecommendedViews('leaf', 'millet'), [
    'millet_upper_leaf', 'millet_lower_leaf', 'millet_leaf_underside', 'millet_leaf_lesion_closeup',
  ]);
  assert.deepEqual(getRecommendedViews('panicle', 'sorghum'), [
    'sorghum_boot_stage', 'sorghum_panicle_full', 'sorghum_panicle_closeup',
  ]);
});
