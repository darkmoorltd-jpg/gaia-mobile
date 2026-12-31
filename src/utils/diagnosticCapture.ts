export type DiagnosticView =
  | 'ear_husk_intact' | 'ear_husk_opened' | 'ear_kernel_closeup' | 'ear_base' | 'ear_tip'
  | 'tassel_full' | 'tassel_closeup'
  | 'upper_blade' | 'underside_shade' | 'lower_leaf' | 'upper_whorl' | 'whole_plant'
  | 'lower_stalk_external' | 'stalk_split' | 'root_crown' | 'root_washed'
  | 'sweetpotato_whole_plant' | 'sweetpotato_upper_leaf' | 'sweetpotato_lower_leaf'
  | 'sweetpotato_leaf_underside' | 'sweetpotato_leaf_lesion_closeup'
  | 'sweetpotato_vine_base' | 'sweetpotato_vine_cross_section' | 'sweetpotato_petiole_node'
  | 'sweetpotato_fibrous_root_system' | 'sweetpotato_storage_root_exterior'
  | 'sweetpotato_storage_root_cross_section' | 'sweetpotato_root_damage_closeup'
  | 'sweetpotato_field_pattern' | 'sweetpotato_planting_vine_cutting'
  | 'sweetpotato_storage_root_storage'
  | 'soybean_whole_plant' | 'soybean_seedling' | 'soybean_upper_leaf' | 'soybean_lower_leaf'
  | 'soybean_leaf_underside' | 'soybean_leaf_lesion_closeup' | 'soybean_leaf_pustule_closeup'
  | 'soybean_stem_base' | 'soybean_stem_cross_section' | 'soybean_root_washed' | 'soybean_root_nodules'
  | 'soybean_pod_cluster' | 'soybean_pod_closeup' | 'soybean_seed_closeup' | 'soybean_field_pattern'
  | 'groundnut_whole_plant' | 'groundnut_seedling' | 'groundnut_upper_leaf' | 'groundnut_lower_leaf' | 'groundnut_leaf_underside'
  | 'groundnut_leaf_lesion_closeup' | 'groundnut_rust_pustule_closeup' | 'groundnut_stem_base' | 'groundnut_stem_cross_section'
  | 'groundnut_root_system' | 'groundnut_root_nodules' | 'groundnut_peg_attachment' | 'groundnut_peg_closeup'
  | 'groundnut_pod_cluster' | 'groundnut_pod_shell_closeup' | 'groundnut_kernel_closeup' | 'groundnut_field_pattern'
  | 'yam_whole_vine' | 'yam_vine_base' | 'yam_stem_external' | 'yam_stem_cross_section'
  | 'yam_leaf_upper' | 'yam_leaf_lower' | 'yam_leaf_lesion_closeup' | 'yam_leaf_mosaic_pattern'
  | 'yam_leaf_vein_pattern' | 'yam_tendril_and_leaf_node' | 'yam_root_system'
  | 'yam_tuber_whole' | 'yam_tuber_skin_closeup' | 'yam_tuber_eye_bud'
  | 'yam_tuber_cut_surface' | 'yam_tuber_rot_margin' | 'yam_tuber_cross_section'
  | 'yam_field_pattern' | 'yam_storage_conditions'
  | 'tomato_whole_plant' | 'tomato_seedling' | 'tomato_upper_leaf' | 'tomato_lower_leaf' | 'tomato_leaf_underside'
  | 'tomato_leaf_lesion_closeup' | 'tomato_leaf_curl_detail' | 'tomato_stem_base_external' | 'tomato_stem_cross_section'
  | 'tomato_root_washed' | 'tomato_flower_cluster' | 'tomato_green_fruit_cluster' | 'tomato_ripe_fruit'
  | 'tomato_fruit_lesion_closeup' | 'tomato_calyx_attachment' | 'tomato_fruit_cross_section' | 'tomato_field_pattern' | 'tomato_transplant_plug'
  | 'pepper_whole_plant' | 'pepper_seedling' | 'pepper_upper_leaf' | 'pepper_lower_leaf' | 'pepper_leaf_underside'
  | 'pepper_leaf_lesion_closeup' | 'pepper_leaf_curl_detail' | 'pepper_stem_base_external' | 'pepper_stem_cross_section'
  | 'pepper_root_washed' | 'pepper_flower_cluster' | 'pepper_green_fruit_cluster' | 'pepper_ripe_fruit'
  | 'pepper_fruit_lesion_closeup' | 'pepper_calyx_attachment' | 'pepper_fruit_cross_section' | 'pepper_field_pattern' | 'pepper_transplant_plug'
  | 'eggplant_whole_plant' | 'eggplant_seedling' | 'eggplant_upper_leaf' | 'eggplant_lower_leaf' | 'eggplant_leaf_underside' | 'eggplant_leaf_lesion_closeup' | 'eggplant_leaf_curl_detail' | 'eggplant_stem_base_external' | 'eggplant_stem_cross_section' | 'eggplant_root_washed' | 'eggplant_flower_cluster' | 'eggplant_fruit_cluster' | 'eggplant_green_fruit' | 'eggplant_ripe_fruit' | 'eggplant_fruit_lesion_closeup' | 'eggplant_calyx_attachment' | 'eggplant_fruit_cross_section' | 'eggplant_field_pattern' | 'eggplant_transplant_plug'
  | 'cocoa_whole_tree'
  | 'cocoa_canopy'
  | 'cocoa_young_leaf'
  | 'cocoa_mature_leaf'
  | 'cocoa_leaf_underside'
  | 'cocoa_leaf_lesion_closeup'
  | 'cocoa_swollen_shoot'
  | 'cocoa_stem_canker_external'
  | 'cocoa_stem_canker_margin'
  | 'cocoa_bark_cross_section'
  | 'cocoa_flower_cushion'
  | 'cocoa_cherelle'
  | 'cocoa_immature_pod'
  | 'cocoa_mature_pod'
  | 'cocoa_pod_lesion_closeup'
  | 'cocoa_pod_cross_section'
  | 'cocoa_root_collar'
  | 'cocoa_root_washed'
  | 'cocoa_field_pattern'
  | 'millet_whole_plant'
  | 'millet_seedling'
  | 'millet_upper_leaf'
  | 'millet_lower_leaf'
  | 'millet_leaf_underside'
  | 'millet_leaf_lesion_closeup'
  | 'millet_stem_base'
  | 'millet_stem_cross_section'
  | 'millet_root_washed'
  | 'millet_tiller_cluster'
  | 'millet_boot_stage'
  | 'millet_panicle_full'
  | 'millet_panicle_closeup'
  | 'millet_floret_closeup'
  | 'millet_grain_closeup'
  | 'millet_field_pattern'
  | 'millet_seed_lot'
  | 'sorghum_whole_plant'
  | 'sorghum_seedling'
  | 'sorghum_upper_leaf'
  | 'sorghum_lower_leaf'
  | 'sorghum_leaf_underside'
  | 'sorghum_leaf_lesion_closeup'
  | 'sorghum_stem_base'
  | 'sorghum_stem_split'
  | 'sorghum_root_washed'
  | 'sorghum_tiller_cluster'
  | 'sorghum_boot_stage'
  | 'sorghum_panicle_full'
  | 'sorghum_panicle_closeup'
  | 'sorghum_floret_closeup'
  | 'sorghum_grain_closeup'
  | 'sorghum_field_pattern'
  | 'sorghum_seed_lot';

export type CaptureOrgan =
  | 'ear' | 'tassel' | 'leaf' | 'stalk' | 'root' | 'whole_plant'
  | 'stem' | 'vine' | 'storage_root' | 'field' | 'planting_material' | 'storage' | 'seedling' | 'pod' | 'seed' | 'peg' | 'kernel' | 'tuber' | 'tuber_flesh' | 'vine_node' | 'flower' | 'fruit' | 'fruit_flesh' | 'whole_plant' | 'canopy' | 'leaf' | 'shoot' | 'stem' | 'flower' | 'pod' | 'pod_flesh' | 'root' | 'field' | 'seedling' | 'tiller' | 'panicle' | 'floret' | 'grain' | 'seed';

export type CaptureProfile = {
  key: DiagnosticView;
  label: string;
  organ: CaptureOrgan;
  instruction: string;
  minimumPixels: number;
  minimumSharpness: number;
  maximumGlareRatio: number;
};

export const DIAGNOSTIC_CAPTURE_PROFILES: CaptureProfile[] = [
  { key: 'ear_husk_intact', label: 'Ear — husk intact', organ: 'ear', instruction: 'Photograph the entire ear with husks still attached.', minimumPixels: 400, minimumSharpness: 35, maximumGlareRatio: 0.12 },
  { key: 'ear_husk_opened', label: 'Ear — husk opened', organ: 'ear', instruction: 'Peel back the husk and photograph the full cob without removing kernels.', minimumPixels: 400, minimumSharpness: 40, maximumGlareRatio: 0.10 },
  { key: 'ear_kernel_closeup', label: 'Ear — kernel close-up', organ: 'ear', instruction: 'Take a close, sharply focused image of affected kernels and fungal growth, if present.', minimumPixels: 400, minimumSharpness: 45, maximumGlareRatio: 0.08 },
  { key: 'ear_base', label: 'Ear — base', organ: 'ear', instruction: 'Photograph the attachment/base of the ear.', minimumPixels: 350, minimumSharpness: 35, maximumGlareRatio: 0.12 },
  { key: 'ear_tip', label: 'Ear — tip', organ: 'ear', instruction: 'Photograph the ear tip and any discoloured or damaged kernels.', minimumPixels: 350, minimumSharpness: 40, maximumGlareRatio: 0.10 },
  { key: 'tassel_full', label: 'Tassel — full', organ: 'tassel', instruction: 'Photograph the complete tassel while it is attached to the plant.', minimumPixels: 400, minimumSharpness: 35, maximumGlareRatio: 0.12 },
  { key: 'tassel_closeup', label: 'Tassel — close-up', organ: 'tassel', instruction: 'Photograph any abnormal sori, deformation, or discolouration closely.', minimumPixels: 400, minimumSharpness: 45, maximumGlareRatio: 0.08 },
  { key: 'upper_blade', label: 'Leaf — upper surface', organ: 'leaf', instruction: 'Photograph the affected leaf surface with the full lesion visible.', minimumPixels: 350, minimumSharpness: 35, maximumGlareRatio: 0.12 },
  { key: 'underside_shade', label: 'Leaf — underside', organ: 'leaf', instruction: 'Turn the leaf over and photograph the underside in open shade.', minimumPixels: 350, minimumSharpness: 40, maximumGlareRatio: 0.10 },
  { key: 'lower_leaf', label: 'Leaf — older/lower leaves', organ: 'leaf', instruction: 'Photograph an older lower leaf, including its tip, midrib and margins; keep the leaf attached if possible.', minimumPixels: 350, minimumSharpness: 35, maximumGlareRatio: 0.12 },
  { key: 'upper_whorl', label: 'Leaf — newest whorl', organ: 'leaf', instruction: 'Photograph the newest emerging leaves and whorl to compare young-growth symptoms with older leaves.', minimumPixels: 350, minimumSharpness: 40, maximumGlareRatio: 0.10 },
  { key: 'whole_plant', label: 'Whole plant', organ: 'whole_plant', instruction: 'Step back and photograph the whole plant and its surrounding canopy.', minimumPixels: 400, minimumSharpness: 25, maximumGlareRatio: 0.15 },
  { key: 'lower_stalk_external', label: 'Stalk — external', organ: 'stalk', instruction: 'Photograph the lower stalk, including discolouration, lesions, or lodging.', minimumPixels: 350, minimumSharpness: 35, maximumGlareRatio: 0.12 },
  { key: 'stalk_split', label: 'Stalk — split', organ: 'stalk', instruction: 'Split a representative stalk lengthwise and photograph internal tissue.', minimumPixels: 400, minimumSharpness: 45, maximumGlareRatio: 0.08 },
  { key: 'root_crown', label: 'Root — crown', organ: 'root', instruction: 'Photograph the crown and soil-line transition before washing.', minimumPixels: 350, minimumSharpness: 35, maximumGlareRatio: 0.12 },
  { key: 'root_washed', label: 'Root — washed', organ: 'root', instruction: 'Gently wash soil away and photograph roots and crown against a plain background.', minimumPixels: 400, minimumSharpness: 40, maximumGlareRatio: 0.10 },
];

export const SWEETPOTATO_CAPTURE_PROFILES: CaptureProfile[] = [
  { key: 'sweetpotato_whole_plant', label: 'Sweet potato — whole plant', organ: 'whole_plant', instruction: 'Photograph the whole vine canopy, plant spread and surrounding ground pattern.', minimumPixels: 400, minimumSharpness: 25, maximumGlareRatio: 0.15 },
  { key: 'sweetpotato_upper_leaf', label: 'Sweet potato — young/upper leaf', organ: 'leaf', instruction: 'Photograph a young fully expanded leaf from above, showing veins, margins and distortion.', minimumPixels: 350, minimumSharpness: 35, maximumGlareRatio: 0.12 },
  { key: 'sweetpotato_lower_leaf', label: 'Sweet potato — older/lower leaf', organ: 'leaf', instruction: 'Photograph an older lower leaf, including the full blade and any chlorosis or necrosis.', minimumPixels: 350, minimumSharpness: 35, maximumGlareRatio: 0.12 },
  { key: 'sweetpotato_leaf_underside', label: 'Sweet potato — leaf underside', organ: 'leaf', instruction: 'Turn over an affected leaf and photograph the underside in open shade.', minimumPixels: 350, minimumSharpness: 40, maximumGlareRatio: 0.10 },
  { key: 'sweetpotato_leaf_lesion_closeup', label: 'Sweet potato — leaf lesion close-up', organ: 'leaf', instruction: 'Take a sharply focused close-up of lesion margins; include healthy tissue for comparison.', minimumPixels: 400, minimumSharpness: 45, maximumGlareRatio: 0.08 },
  { key: 'sweetpotato_vine_base', label: 'Sweet potato — vine base', organ: 'vine', instruction: 'Photograph the vine at the soil line and any basal lesion, feeding puncture or discoloration.', minimumPixels: 350, minimumSharpness: 40, maximumGlareRatio: 0.10 },
  { key: 'sweetpotato_vine_cross_section', label: 'Sweet potato — vine cross-section', organ: 'vine', instruction: 'Cut a representative affected vine and photograph the cut surface and vascular tissue.', minimumPixels: 400, minimumSharpness: 45, maximumGlareRatio: 0.08 },
  { key: 'sweetpotato_petiole_node', label: 'Sweet potato — petiole/node', organ: 'vine', instruction: 'Photograph the petiole attachment and vine node, including gum, lesions or distortion if present.', minimumPixels: 350, minimumSharpness: 40, maximumGlareRatio: 0.10 },
  { key: 'sweetpotato_fibrous_root_system', label: 'Sweet potato — fibrous roots', organ: 'root', instruction: 'Gently expose and rinse fine roots; photograph galls, necrosis or abnormal branching against a plain background.', minimumPixels: 400, minimumSharpness: 40, maximumGlareRatio: 0.10 },
  { key: 'sweetpotato_storage_root_exterior', label: 'Sweet potato — storage-root exterior', organ: 'storage_root', instruction: 'Photograph the entire storage root and its skin, including cracks, pits, galleries or lesions.', minimumPixels: 400, minimumSharpness: 35, maximumGlareRatio: 0.12 },
  { key: 'sweetpotato_storage_root_cross_section', label: 'Sweet potato — storage-root cross-section', organ: 'storage_root', instruction: 'Cut a representative root cleanly and photograph internal discoloration, galleries or decay.', minimumPixels: 400, minimumSharpness: 45, maximumGlareRatio: 0.08 },
  { key: 'sweetpotato_root_damage_closeup', label: 'Sweet potato — root damage close-up', organ: 'storage_root', instruction: 'Photograph the boundary of damaged and apparently healthy tissue; include any visible tunnel or scab.', minimumPixels: 400, minimumSharpness: 45, maximumGlareRatio: 0.08 },
  { key: 'sweetpotato_field_pattern', label: 'Sweet potato — field pattern', organ: 'field', instruction: 'Photograph affected and unaffected patches together to show distribution across the field.', minimumPixels: 400, minimumSharpness: 25, maximumGlareRatio: 0.15 },
  { key: 'sweetpotato_planting_vine_cutting', label: 'Sweet potato — planting vine cutting', organ: 'planting_material', instruction: 'Photograph the selected planting vine cutting, nodes and any visible discoloration before planting.', minimumPixels: 400, minimumSharpness: 45, maximumGlareRatio: 0.08 },
  { key: 'sweetpotato_storage_root_storage', label: 'Sweet potato — stored root', organ: 'storage', instruction: 'Photograph the stored root and storage conditions, including any spread of decay between roots.', minimumPixels: 400, minimumSharpness: 40, maximumGlareRatio: 0.10 },
];

export const EGGPLANT_CAPTURE_PROFILES: CaptureProfile[] = [
  { key: 'eggplant_whole_plant', label: 'Eggplant — whole plant', organ: 'whole_plant', instruction: 'Photograph the complete plant and canopy.', minimumPixels: 350, minimumSharpness: 25, maximumGlareRatio: 0.15 },
  { key: 'eggplant_seedling', label: 'Eggplant — seedling', organ: 'seedling', instruction: 'Capture seedling, cotyledons, stem and soil line.', minimumPixels: 350, minimumSharpness: 35, maximumGlareRatio: 0.12 },
  { key: 'eggplant_upper_leaf', label: 'Eggplant — upper leaf', organ: 'leaf', instruction: 'Capture a mature leaf upper surface with the full blade visible.', minimumPixels: 350, minimumSharpness: 35, maximumGlareRatio: 0.12 },
  { key: 'eggplant_lower_leaf', label: 'Eggplant — lower leaf', organ: 'leaf', instruction: 'Capture older lower foliage to compare symptom age.', minimumPixels: 350, minimumSharpness: 35, maximumGlareRatio: 0.12 },
  { key: 'eggplant_leaf_underside', label: 'Eggplant — leaf underside', organ: 'leaf', instruction: 'Show the underside, veins and any visible arthropods.', minimumPixels: 350, minimumSharpness: 35, maximumGlareRatio: 0.12 },
  { key: 'eggplant_leaf_lesion_closeup', label: 'Eggplant — leaf lesion closeup', organ: 'leaf', instruction: 'Show lesion margins sharply with adjacent healthy tissue.', minimumPixels: 350, minimumSharpness: 45, maximumGlareRatio: 0.08 },
  { key: 'eggplant_leaf_curl_detail', label: 'Eggplant — leaf curl detail', organ: 'leaf', instruction: 'Show curled leaf, underside and growing tip.', minimumPixels: 350, minimumSharpness: 35, maximumGlareRatio: 0.12 },
  { key: 'eggplant_stem_base_external', label: 'Eggplant — stem base external', organ: 'stem', instruction: 'Show the stem collar and soil line.', minimumPixels: 350, minimumSharpness: 35, maximumGlareRatio: 0.12 },
  { key: 'eggplant_stem_cross_section', label: 'Eggplant — stem cross section', organ: 'stem', instruction: 'Only photograph an already available cut; do not cut a healthy plant solely for the app.', minimumPixels: 350, minimumSharpness: 45, maximumGlareRatio: 0.08 },
  { key: 'eggplant_root_washed', label: 'Eggplant — root washed', organ: 'root', instruction: 'If already uprooted, gently rinse and show the root system.', minimumPixels: 400, minimumSharpness: 35, maximumGlareRatio: 0.12 },
  { key: 'eggplant_flower_cluster', label: 'Eggplant — flower cluster', organ: 'flower', instruction: 'Capture flowers and adjacent nodes.', minimumPixels: 350, minimumSharpness: 35, maximumGlareRatio: 0.12 },
  { key: 'eggplant_fruit_cluster', label: 'Eggplant — fruit cluster', organ: 'fruit', instruction: 'Show several attached fruits and fruit distribution.', minimumPixels: 400, minimumSharpness: 35, maximumGlareRatio: 0.12 },
  { key: 'eggplant_green_fruit', label: 'Eggplant — green fruit', organ: 'fruit', instruction: 'Show green fruit, calyx and attachment.', minimumPixels: 400, minimumSharpness: 35, maximumGlareRatio: 0.12 },
  { key: 'eggplant_ripe_fruit', label: 'Eggplant — ripe fruit', organ: 'fruit', instruction: 'Show ripe fruit under neutral light.', minimumPixels: 400, minimumSharpness: 35, maximumGlareRatio: 0.12 },
  { key: 'eggplant_fruit_lesion_closeup', label: 'Eggplant — fruit lesion closeup', organ: 'fruit', instruction: 'Show the lesion edge, not only the damaged centre.', minimumPixels: 400, minimumSharpness: 45, maximumGlareRatio: 0.08 },
  { key: 'eggplant_calyx_attachment', label: 'Eggplant — calyx attachment', organ: 'fruit', instruction: 'Show the calyx and fruit attachment clearly.', minimumPixels: 400, minimumSharpness: 35, maximumGlareRatio: 0.12 },
  { key: 'eggplant_fruit_cross_section', label: 'Eggplant — fruit cross section', organ: 'fruit_flesh', instruction: 'Use an already harvested affected fruit; show internal tissue.', minimumPixels: 400, minimumSharpness: 45, maximumGlareRatio: 0.08 },
  { key: 'eggplant_field_pattern', label: 'Eggplant — field pattern', organ: 'field', instruction: 'Show affected and apparently healthy patches together.', minimumPixels: 350, minimumSharpness: 35, maximumGlareRatio: 0.12 },
  { key: 'eggplant_transplant_plug', label: 'Eggplant — transplant plug', organ: 'planting_material', instruction: 'Show the plug/root ball and stem base if available.', minimumPixels: 350, minimumSharpness: 35, maximumGlareRatio: 0.12 },
];

export const SOYBEAN_CAPTURE_PROFILES: CaptureProfile[] = [
  { key: 'soybean_whole_plant', label: 'Soybean — whole plant', organ: 'whole_plant', instruction: 'Photograph the whole soybean plant and canopy, including its growth habit and surrounding plants.', minimumPixels: 400, minimumSharpness: 25, maximumGlareRatio: 0.15 },
  { key: 'soybean_seedling', label: 'Soybean — seedling', organ: 'seedling', instruction: 'Photograph the complete seedling, cotyledons, first leaves and soil line.', minimumPixels: 350, minimumSharpness: 35, maximumGlareRatio: 0.12 },
  { key: 'soybean_upper_leaf', label: 'Soybean — upper leaf surface', organ: 'leaf', instruction: 'Photograph a fully expanded upper leaf with the whole leaflet and visible symptoms.', minimumPixels: 350, minimumSharpness: 35, maximumGlareRatio: 0.12 },
  { key: 'soybean_lower_leaf', label: 'Soybean — older/lower leaf', organ: 'leaf', instruction: 'Photograph an older lower leaf to compare symptom age and distribution.', minimumPixels: 350, minimumSharpness: 35, maximumGlareRatio: 0.12 },
  { key: 'soybean_leaf_underside', label: 'Soybean — leaf underside', organ: 'leaf', instruction: 'Turn over an affected leaflet and photograph the underside in open shade; do not rub off pustules.', minimumPixels: 350, minimumSharpness: 40, maximumGlareRatio: 0.10 },
  { key: 'soybean_leaf_lesion_closeup', label: 'Soybean — lesion close-up', organ: 'leaf', instruction: 'Take a sharply focused close-up of lesion centres and margins, including adjacent healthy tissue.', minimumPixels: 400, minimumSharpness: 45, maximumGlareRatio: 0.08 },
  { key: 'soybean_leaf_pustule_closeup', label: 'Soybean — pustule close-up', organ: 'leaf', instruction: 'Photograph raised structures on the underside with sharp focus and scale; do not infer pathogen identity.', minimumPixels: 400, minimumSharpness: 45, maximumGlareRatio: 0.08 },
  { key: 'soybean_stem_base', label: 'Soybean — stem base', organ: 'stem', instruction: 'Photograph the stem at the soil line, including basal discoloration, lesions or constriction.', minimumPixels: 350, minimumSharpness: 40, maximumGlareRatio: 0.10 },
  { key: 'soybean_stem_cross_section', label: 'Soybean — stem cross-section', organ: 'stem', instruction: 'Cut a representative affected stem and photograph internal tissue and vascular discoloration.', minimumPixels: 400, minimumSharpness: 45, maximumGlareRatio: 0.08 },
  { key: 'soybean_root_washed', label: 'Soybean — washed roots', organ: 'root', instruction: 'Carefully expose and rinse roots; photograph root lesions, branching and overall root condition.', minimumPixels: 400, minimumSharpness: 40, maximumGlareRatio: 0.10 },
  { key: 'soybean_root_nodules', label: 'Soybean — root nodules', organ: 'root', instruction: 'Photograph nodules attached to washed roots. If cut, show internal colour; appearance alone does not prove nitrogen fixation.', minimumPixels: 400, minimumSharpness: 45, maximumGlareRatio: 0.08 },
  { key: 'soybean_pod_cluster', label: 'Soybean — pod cluster', organ: 'pod', instruction: 'Photograph several attached pods on the plant, showing pod set, distribution and visible damage.', minimumPixels: 400, minimumSharpness: 35, maximumGlareRatio: 0.12 },
  { key: 'soybean_pod_closeup', label: 'Soybean — pod close-up', organ: 'pod', instruction: 'Photograph affected pods closely, including punctures, discoloration and shrivelling.', minimumPixels: 400, minimumSharpness: 45, maximumGlareRatio: 0.08 },
  { key: 'soybean_seed_closeup', label: 'Soybean — seed close-up', organ: 'seed', instruction: 'Photograph representative seeds against a plain background, showing seed coat discoloration or shrivelling.', minimumPixels: 400, minimumSharpness: 45, maximumGlareRatio: 0.08 },
  { key: 'soybean_field_pattern', label: 'Soybean — field pattern', organ: 'field', instruction: 'Photograph affected and apparently healthy patches together to show field distribution and low-lying areas.', minimumPixels: 400, minimumSharpness: 25, maximumGlareRatio: 0.15 },
];


export const GROUNDNUT_CAPTURE_PROFILES: CaptureProfile[] = [
  { key: 'groundnut_whole_plant', label: 'Groundnut — whole plant', organ: 'whole_plant', instruction: 'Photograph the entire plant and canopy with nearby plants for comparison.', minimumPixels: 400, minimumSharpness: 25, maximumGlareRatio: 0.15 },
  { key: 'groundnut_seedling', label: 'Groundnut — seedling', organ: 'seedling', instruction: 'Photograph the seedling, cotyledons, stem base and soil line.', minimumPixels: 350, minimumSharpness: 35, maximumGlareRatio: 0.12 },
  { key: 'groundnut_upper_leaf', label: 'Groundnut — upper leaf surface', organ: 'leaf', instruction: 'Photograph a fully expanded leaflet from above with the full lesion and healthy margin visible.', minimumPixels: 350, minimumSharpness: 35, maximumGlareRatio: 0.12 },
  { key: 'groundnut_lower_leaf', label: 'Groundnut — lower/older leaf', organ: 'leaf', instruction: 'Photograph an older lower leaf to show symptom age and distribution.', minimumPixels: 350, minimumSharpness: 35, maximumGlareRatio: 0.12 },
  { key: 'groundnut_leaf_underside', label: 'Groundnut — leaflet underside', organ: 'leaf', instruction: 'Turn over an affected leaflet and photograph its underside in open shade.', minimumPixels: 350, minimumSharpness: 40, maximumGlareRatio: 0.10 },
  { key: 'groundnut_leaf_lesion_closeup', label: 'Groundnut — leaf lesion close-up', organ: 'leaf', instruction: 'Take a sharply focused close-up of lesion centres and margins, including healthy tissue.', minimumPixels: 400, minimumSharpness: 45, maximumGlareRatio: 0.08 },
  { key: 'groundnut_rust_pustule_closeup', label: 'Groundnut — rust-like pustule close-up', organ: 'leaf', instruction: 'Photograph raised orange/brown structures on the leaflet underside without rubbing them off; image appearance is not pathogen confirmation.', minimumPixels: 400, minimumSharpness: 45, maximumGlareRatio: 0.08 },
  { key: 'groundnut_stem_base', label: 'Groundnut — stem base', organ: 'stem', instruction: 'Expose the soil-line stem base and photograph lesions, mycelium or discoloration before disturbing tissue.', minimumPixels: 350, minimumSharpness: 40, maximumGlareRatio: 0.10 },
  { key: 'groundnut_stem_cross_section', label: 'Groundnut — stem cross-section', organ: 'stem', instruction: 'Cut a representative affected stem and photograph internal tissue; clean tools between plants.', minimumPixels: 400, minimumSharpness: 45, maximumGlareRatio: 0.08 },
  { key: 'groundnut_root_system', label: 'Groundnut — root system', organ: 'root', instruction: 'Carefully lift and rinse a representative plant; photograph roots and crown without removing attached nodules.', minimumPixels: 400, minimumSharpness: 40, maximumGlareRatio: 0.10 },
  { key: 'groundnut_root_nodules', label: 'Groundnut — root nodules', organ: 'root', instruction: 'Photograph nodules attached to washed roots. Nodule appearance alone does not prove effective nitrogen fixation.', minimumPixels: 400, minimumSharpness: 45, maximumGlareRatio: 0.08 },
  { key: 'groundnut_peg_attachment', label: 'Groundnut — peg attachment', organ: 'peg', instruction: 'Photograph pegs where they enter the soil and their attachment to the plant; include surrounding soil.', minimumPixels: 400, minimumSharpness: 40, maximumGlareRatio: 0.10 },
  { key: 'groundnut_peg_closeup', label: 'Groundnut — peg close-up', organ: 'peg', instruction: 'Photograph representative pegs and any lesion, insect damage or abnormal development.', minimumPixels: 400, minimumSharpness: 45, maximumGlareRatio: 0.08 },
  { key: 'groundnut_pod_cluster', label: 'Groundnut — pod cluster', organ: 'pod', instruction: 'Photograph several pods attached to pegs and show the surrounding pegging-zone soil.', minimumPixels: 400, minimumSharpness: 35, maximumGlareRatio: 0.12 },
  { key: 'groundnut_pod_shell_closeup', label: 'Groundnut — pod shell close-up', organ: 'pod', instruction: 'Photograph the pod shell, lesions, cracks, galleries or mould-like growth; do not infer aflatoxin.', minimumPixels: 400, minimumSharpness: 45, maximumGlareRatio: 0.08 },
  { key: 'groundnut_kernel_closeup', label: 'Groundnut — kernel close-up', organ: 'kernel', instruction: 'Photograph representative kernels against a clean background. Visual appearance cannot detect or quantify aflatoxin.', minimumPixels: 400, minimumSharpness: 45, maximumGlareRatio: 0.08 },
  { key: 'groundnut_field_pattern', label: 'Groundnut — field pattern', organ: 'field', instruction: 'Photograph affected and apparently healthy patches together to show distribution and low-lying areas.', minimumPixels: 400, minimumSharpness: 25, maximumGlareRatio: 0.15 },
];

export const YAM_CAPTURE_PROFILES: CaptureProfile[] = [
  { key: 'yam_whole_vine', label: 'Yam — whole vine', organ: 'whole_plant', instruction: 'Photograph the entire vine canopy and surrounding plants; include the stake or trellis if used.', minimumPixels: 400, minimumSharpness: 25, maximumGlareRatio: 0.15 },
  { key: 'yam_vine_base', label: 'Yam — vine base', organ: 'stem', instruction: 'Photograph the vine base at the soil line before disturbing the plant.', minimumPixels: 350, minimumSharpness: 35, maximumGlareRatio: 0.12 },
  { key: 'yam_stem_external', label: 'Yam — stem exterior', organ: 'stem', instruction: 'Photograph affected and healthy portions of the stem with lesions and discoloration visible.', minimumPixels: 350, minimumSharpness: 35, maximumGlareRatio: 0.12 },
  { key: 'yam_stem_cross_section', label: 'Yam — stem cross-section', organ: 'stem', instruction: 'Photograph a freshly cut representative stem cross-section; clean tools between plants.', minimumPixels: 400, minimumSharpness: 45, maximumGlareRatio: 0.08 },
  { key: 'yam_leaf_upper', label: 'Yam — upper leaf surface', organ: 'leaf', instruction: 'Photograph a fully expanded leaf from above, showing the full blade, veins and healthy margin.', minimumPixels: 350, minimumSharpness: 35, maximumGlareRatio: 0.12 },
  { key: 'yam_leaf_lower', label: 'Yam — lower leaf surface', organ: 'leaf', instruction: 'Photograph the underside of an affected leaf in open shade.', minimumPixels: 350, minimumSharpness: 35, maximumGlareRatio: 0.12 },
  { key: 'yam_leaf_lesion_closeup', label: 'Yam — leaf lesion close-up', organ: 'leaf', instruction: 'Take a sharply focused close-up of lesion centres and margins, including adjacent healthy tissue.', minimumPixels: 400, minimumSharpness: 45, maximumGlareRatio: 0.08 },
  { key: 'yam_leaf_mosaic_pattern', label: 'Yam — mosaic pattern', organ: 'leaf', instruction: 'Photograph the full leaf showing mottling, chlorotic patches and distortion; symptoms do not identify a virus.', minimumPixels: 350, minimumSharpness: 40, maximumGlareRatio: 0.10 },
  { key: 'yam_leaf_vein_pattern', label: 'Yam — vein pattern', organ: 'leaf', instruction: 'Photograph leaf veins and interveinal areas clearly to document pattern distribution.', minimumPixels: 350, minimumSharpness: 40, maximumGlareRatio: 0.10 },
  { key: 'yam_tendril_and_leaf_node', label: 'Yam — tendril and leaf node', organ: 'vine_node', instruction: 'Photograph the leaf attachment and tendril/node together to document vine morphology.', minimumPixels: 350, minimumSharpness: 35, maximumGlareRatio: 0.12 },
  { key: 'yam_root_system', label: 'Yam — root system', organ: 'root', instruction: 'Carefully expose and rinse a representative root system; include attached soil and fine roots where possible.', minimumPixels: 400, minimumSharpness: 40, maximumGlareRatio: 0.10 },
  { key: 'yam_tuber_whole', label: 'Yam — whole tuber', organ: 'tuber', instruction: 'Photograph the entire harvested tuber with a scale and all visible surface damage.', minimumPixels: 400, minimumSharpness: 35, maximumGlareRatio: 0.12 },
  { key: 'yam_tuber_skin_closeup', label: 'Yam — tuber skin close-up', organ: 'tuber', instruction: 'Photograph cracks, galls, galleries, lesions or mould-like growth without cleaning away evidence.', minimumPixels: 400, minimumSharpness: 45, maximumGlareRatio: 0.08 },
  { key: 'yam_tuber_eye_bud', label: 'Yam — tuber eye/bud', organ: 'tuber', instruction: 'Photograph the head and representative eyes/buds; do not infer planting health from appearance alone.', minimumPixels: 400, minimumSharpness: 40, maximumGlareRatio: 0.10 },
  { key: 'yam_tuber_cut_surface', label: 'Yam — cut surface', organ: 'tuber_flesh', instruction: 'Photograph a freshly cut tuber surface against a clean background; use a clean knife.', minimumPixels: 400, minimumSharpness: 45, maximumGlareRatio: 0.08 },
  { key: 'yam_tuber_rot_margin', label: 'Yam — rot margin close-up', organ: 'tuber_flesh', instruction: 'Photograph the boundary between affected and apparently healthy flesh; retain a sample for lab testing.', minimumPixels: 400, minimumSharpness: 45, maximumGlareRatio: 0.08 },
  { key: 'yam_tuber_cross_section', label: 'Yam — tuber cross-section', organ: 'tuber_flesh', instruction: 'Photograph the complete cross-section and internal discoloration; visual appearance cannot identify a pathogen.', minimumPixels: 400, minimumSharpness: 45, maximumGlareRatio: 0.08 },
  { key: 'yam_field_pattern', label: 'Yam — field pattern', organ: 'field', instruction: 'Photograph affected and apparently healthy patches together, including drainage and canopy distribution.', minimumPixels: 400, minimumSharpness: 25, maximumGlareRatio: 0.15 },
  { key: 'yam_storage_conditions', label: 'Yam — storage conditions', organ: 'storage', instruction: 'Photograph tuber arrangement, ventilation, floor contact and visible storage damage.', minimumPixels: 400, minimumSharpness: 25, maximumGlareRatio: 0.15 },
];

export const TOMATO_CAPTURE_PROFILES: CaptureProfile[] = [
  { key: 'tomato_whole_plant', label: 'Tomato — whole plant', organ: 'whole_plant', instruction: 'Photograph the full plant, canopy, lower stem and surrounding soil; include neighbouring plants for context.', minimumPixels: 400, minimumSharpness: 25, maximumGlareRatio: 0.15 },
  { key: 'tomato_seedling', label: 'Tomato — seedling', organ: 'seedling', instruction: 'Photograph the entire seedling, cotyledons, first true leaves and stem base.', minimumPixels: 350, minimumSharpness: 35, maximumGlareRatio: 0.12 },
  { key: 'tomato_upper_leaf', label: 'Tomato — upper leaf', organ: 'leaf', instruction: 'Photograph a fully expanded upper leaf showing the complete leaflet arrangement, margins and veins.', minimumPixels: 350, minimumSharpness: 35, maximumGlareRatio: 0.12 },
  { key: 'tomato_lower_leaf', label: 'Tomato — older/lower leaf', organ: 'leaf', instruction: 'Photograph an older lower leaf still attached if possible; include the petiole, full blade and surrounding canopy.', minimumPixels: 350, minimumSharpness: 35, maximumGlareRatio: 0.12 },
  { key: 'tomato_leaf_underside', label: 'Tomato — leaf underside', organ: 'leaf', instruction: 'Photograph the underside in open shade, including veins, lesion margins and any visible insect/vector presence without disturbing it.', minimumPixels: 350, minimumSharpness: 40, maximumGlareRatio: 0.10 },
  { key: 'tomato_leaf_lesion_closeup', label: 'Tomato — leaf lesion close-up', organ: 'leaf', instruction: 'Photograph lesion centres and margins sharply with adjacent apparently healthy tissue for comparison.', minimumPixels: 400, minimumSharpness: 45, maximumGlareRatio: 0.08 },
  { key: 'tomato_leaf_curl_detail', label: 'Tomato — leaf curl detail', organ: 'leaf', instruction: 'Photograph new growth and curled or distorted leaflets; include a normal leaf for comparison. Do not infer a virus from appearance.', minimumPixels: 350, minimumSharpness: 40, maximumGlareRatio: 0.10 },
  { key: 'tomato_stem_base_external', label: 'Tomato — stem base exterior', organ: 'stem', instruction: 'Photograph the stem at soil level, including cankers, cracks, discoloration and any visible mycelium.', minimumPixels: 350, minimumSharpness: 35, maximumGlareRatio: 0.12 },
  { key: 'tomato_stem_cross_section', label: 'Tomato — stem cross-section', organ: 'stem', instruction: 'Only on an approved sample, cut a representative stem and photograph vascular and pith tissue; disinfect tools between plants.', minimumPixels: 400, minimumSharpness: 45, maximumGlareRatio: 0.08 },
  { key: 'tomato_root_washed', label: 'Tomato — washed roots', organ: 'root', instruction: 'On an approved sample, gently wash roots and photograph the complete root system and any galls or lesions; retain sample for lab testing.', minimumPixels: 400, minimumSharpness: 40, maximumGlareRatio: 0.10 },
  { key: 'tomato_flower_cluster', label: 'Tomato — flower cluster', organ: 'flower', instruction: 'Photograph the complete flower cluster and close enough to show flowers, pedicels and any abortion or deformity.', minimumPixels: 350, minimumSharpness: 35, maximumGlareRatio: 0.12 },
  { key: 'tomato_green_fruit_cluster', label: 'Tomato — green fruit cluster', organ: 'fruit', instruction: 'Photograph attached green fruits, calyx and peduncle, including affected and unaffected fruit where available.', minimumPixels: 400, minimumSharpness: 35, maximumGlareRatio: 0.12 },
  { key: 'tomato_ripe_fruit', label: 'Tomato — ripe fruit', organ: 'fruit', instruction: 'Photograph the entire ripe fruit with a scale reference and all visible surface abnormalities.', minimumPixels: 400, minimumSharpness: 35, maximumGlareRatio: 0.12 },
  { key: 'tomato_fruit_lesion_closeup', label: 'Tomato — fruit lesion close-up', organ: 'fruit', instruction: 'Photograph the lesion edge, centre and adjacent healthy skin sharply; do not infer a pathogen from fruit spots alone.', minimumPixels: 400, minimumSharpness: 45, maximumGlareRatio: 0.08 },
  { key: 'tomato_calyx_attachment', label: 'Tomato — calyx attachment', organ: 'fruit', instruction: 'Photograph the stem-end/calyx attachment and surrounding fruit surface.', minimumPixels: 350, minimumSharpness: 40, maximumGlareRatio: 0.10 },
  { key: 'tomato_fruit_cross_section', label: 'Tomato — fruit cross-section', organ: 'fruit_flesh', instruction: 'On a harvested representative fruit only, photograph the cut surface and internal tissue; keep a separate sample for laboratory examination.', minimumPixels: 400, minimumSharpness: 45, maximumGlareRatio: 0.08 },
  { key: 'tomato_field_pattern', label: 'Tomato — field pattern', organ: 'field', instruction: 'Photograph affected and apparently healthy patches together, showing row pattern, drainage and nearby crop boundaries.', minimumPixels: 400, minimumSharpness: 25, maximumGlareRatio: 0.15 },
  { key: 'tomato_transplant_plug', label: 'Tomato — transplant plug', organ: 'planting_material', instruction: 'Photograph the transplant, stem base and root plug before planting; do not pull up established plants solely for inspection.', minimumPixels: 350, minimumSharpness: 35, maximumGlareRatio: 0.12 },
];

export const PEPPER_CAPTURE_PROFILES: CaptureProfile[] = [
  { key: 'pepper_whole_plant', label: 'Pepper — Whole plant', organ: 'whole_plant', instruction: 'Photograph the complete pepper plant and surrounding canopy.', minimumPixels: 400, minimumSharpness: 25, maximumGlareRatio: 0.15 },
  { key: 'pepper_seedling', label: 'Pepper — Seedling', organ: 'seedling', instruction: 'Capture the seedling from above with the stem visible.', minimumPixels: 350, minimumSharpness: 35, maximumGlareRatio: 0.12 },
  { key: 'pepper_upper_leaf', label: 'Pepper — Upper leaf surface', organ: 'leaf', instruction: 'Capture a representative mature upper leaf in even light.', minimumPixels: 350, minimumSharpness: 35, maximumGlareRatio: 0.12 },
  { key: 'pepper_lower_leaf', label: 'Pepper — Lower leaf surface', organ: 'leaf', instruction: 'Capture older/lower foliage and the full leaf blade.', minimumPixels: 350, minimumSharpness: 35, maximumGlareRatio: 0.12 },
  { key: 'pepper_leaf_underside', label: 'Pepper — Leaf underside', organ: 'leaf', instruction: 'Turn the leaf gently; include veins and any visible insects.', minimumPixels: 350, minimumSharpness: 40, maximumGlareRatio: 0.12 },
  { key: 'pepper_leaf_lesion_closeup', label: 'Pepper — Leaf symptom close-up', organ: 'leaf', instruction: 'Photograph lesion margins sharply with surrounding healthy tissue.', minimumPixels: 400, minimumSharpness: 45, maximumGlareRatio: 0.08 },
  { key: 'pepper_leaf_curl_detail', label: 'Pepper — Leaf curl detail', organ: 'leaf', instruction: 'Show leaf shape, underside and growing tip without detaching the plant.', minimumPixels: 350, minimumSharpness: 40, maximumGlareRatio: 0.1 },
  { key: 'pepper_stem_base_external', label: 'Pepper — Stem base', organ: 'stem', instruction: 'Show the collar and soil line without obscuring discoloration.', minimumPixels: 350, minimumSharpness: 40, maximumGlareRatio: 0.1 },
  { key: 'pepper_stem_cross_section', label: 'Pepper — Stem cross-section', organ: 'stem', instruction: 'Only capture a fresh cut if already safely available; do not cut a healthy plant solely for the app.', minimumPixels: 400, minimumSharpness: 45, maximumGlareRatio: 0.08 },
  { key: 'pepper_root_washed', label: 'Pepper — Washed roots', organ: 'root', instruction: 'If an affected plant is already uprooted, gently rinse roots and show the full root system.', minimumPixels: 400, minimumSharpness: 40, maximumGlareRatio: 0.1 },
  { key: 'pepper_flower_cluster', label: 'Pepper — Flower cluster', organ: 'flower', instruction: 'Capture flowers and nearby nodes for flower drop or feeding observations.', minimumPixels: 350, minimumSharpness: 35, maximumGlareRatio: 0.12 },
  { key: 'pepper_green_fruit_cluster', label: 'Pepper — Green fruit cluster', organ: 'fruit', instruction: 'Show fruit shape, calyx and attachment to the plant.', minimumPixels: 400, minimumSharpness: 35, maximumGlareRatio: 0.12 },
  { key: 'pepper_ripe_fruit', label: 'Pepper — Ripe fruit', organ: 'fruit', instruction: 'Show colour and whole-fruit condition under neutral light.', minimumPixels: 400, minimumSharpness: 35, maximumGlareRatio: 0.12 },
  { key: 'pepper_fruit_lesion_closeup', label: 'Pepper — Fruit lesion close-up', organ: 'fruit', instruction: 'Capture the lesion edge, not only the damaged centre.', minimumPixels: 400, minimumSharpness: 45, maximumGlareRatio: 0.08 },
  { key: 'pepper_calyx_attachment', label: 'Pepper — Calyx attachment', organ: 'fruit', instruction: 'Show the calyx, stem attachment and any rot or insect entry.', minimumPixels: 350, minimumSharpness: 40, maximumGlareRatio: 0.1 },
  { key: 'pepper_fruit_cross_section', label: 'Pepper — Fruit cross-section', organ: 'fruit_flesh', instruction: 'Use an already harvested affected fruit; show internal tissue and lesion depth.', minimumPixels: 400, minimumSharpness: 45, maximumGlareRatio: 0.08 },
  { key: 'pepper_field_pattern', label: 'Pepper — Field pattern', organ: 'field', instruction: 'Photograph the affected patch and surrounding healthy plants.', minimumPixels: 400, minimumSharpness: 25, maximumGlareRatio: 0.15 },
  { key: 'pepper_transplant_plug', label: 'Pepper — Transplant plug', organ: 'planting_material', instruction: 'Show the plug/root ball and stem base if available.', minimumPixels: 350, minimumSharpness: 35, maximumGlareRatio: 0.12 },
];

export const COCOA_CAPTURE_PROFILES: CaptureProfile[] = [
  { key: 'cocoa_whole_tree', label: 'Cocoa — whole tree', organ: 'whole_plant', instruction: 'Photograph the entire plant and surrounding crop stand.', minimumPixels: 350, minimumSharpness: 25, maximumGlareRatio: 0.15 },
  { key: 'cocoa_canopy', label: 'Cocoa — canopy', organ: 'canopy', instruction: 'Capture the canopy clearly in even, natural light.', minimumPixels: 350, minimumSharpness: 35, maximumGlareRatio: 0.12 },
  { key: 'cocoa_young_leaf', label: 'Cocoa — young leaf', organ: 'leaf', instruction: 'Capture the full affected leaf surface; include veins, margins and lesion detail where present.', minimumPixels: 350, minimumSharpness: 35, maximumGlareRatio: 0.12 },
  { key: 'cocoa_mature_leaf', label: 'Cocoa — mature leaf', organ: 'leaf', instruction: 'Capture the full affected leaf surface; include veins, margins and lesion detail where present.', minimumPixels: 350, minimumSharpness: 35, maximumGlareRatio: 0.12 },
  { key: 'cocoa_leaf_underside', label: 'Cocoa — leaf underside', organ: 'leaf', instruction: 'Capture the full affected leaf surface; include veins, margins and lesion detail where present.', minimumPixels: 350, minimumSharpness: 35, maximumGlareRatio: 0.12 },
  { key: 'cocoa_leaf_lesion_closeup', label: 'Cocoa — leaf lesion closeup', organ: 'leaf', instruction: 'Capture the full affected leaf surface; include veins, margins and lesion detail where present.', minimumPixels: 350, minimumSharpness: 45, maximumGlareRatio: 0.08 },
  { key: 'cocoa_swollen_shoot', label: 'Cocoa — swollen shoot', organ: 'shoot', instruction: 'Capture the swollen shoot clearly in even, natural light.', minimumPixels: 350, minimumSharpness: 35, maximumGlareRatio: 0.12 },
  { key: 'cocoa_stem_canker_external', label: 'Cocoa — stem canker external', organ: 'stem', instruction: 'Show the stem base or affected tissue; use only already available cut material.', minimumPixels: 350, minimumSharpness: 35, maximumGlareRatio: 0.12 },
  { key: 'cocoa_stem_canker_margin', label: 'Cocoa — stem canker margin', organ: 'stem', instruction: 'Show the stem base or affected tissue; use only already available cut material.', minimumPixels: 350, minimumSharpness: 35, maximumGlareRatio: 0.12 },
  { key: 'cocoa_bark_cross_section', label: 'Cocoa — bark cross section', organ: 'stem', instruction: 'Show the stem base or affected tissue; use only already available cut material.', minimumPixels: 350, minimumSharpness: 45, maximumGlareRatio: 0.08 },
  { key: 'cocoa_flower_cushion', label: 'Cocoa — flower cushion', organ: 'flower', instruction: 'Capture the flower cushion clearly in even, natural light.', minimumPixels: 350, minimumSharpness: 35, maximumGlareRatio: 0.12 },
  { key: 'cocoa_cherelle', label: 'Cocoa — cherelle', organ: 'pod', instruction: 'Show pod shape, attachment and any affected surface clearly.', minimumPixels: 400, minimumSharpness: 35, maximumGlareRatio: 0.12 },
  { key: 'cocoa_immature_pod', label: 'Cocoa — immature pod', organ: 'pod', instruction: 'Show pod shape, attachment and any affected surface clearly.', minimumPixels: 400, minimumSharpness: 35, maximumGlareRatio: 0.12 },
  { key: 'cocoa_mature_pod', label: 'Cocoa — mature pod', organ: 'pod', instruction: 'Show pod shape, attachment and any affected surface clearly.', minimumPixels: 400, minimumSharpness: 35, maximumGlareRatio: 0.12 },
  { key: 'cocoa_pod_lesion_closeup', label: 'Cocoa — pod lesion closeup', organ: 'pod', instruction: 'Show pod shape, attachment and any affected surface clearly.', minimumPixels: 400, minimumSharpness: 45, maximumGlareRatio: 0.08 },
  { key: 'cocoa_pod_cross_section', label: 'Cocoa — pod cross section', organ: 'pod_flesh', instruction: 'Capture the pod cross section clearly in even, natural light.', minimumPixels: 400, minimumSharpness: 45, maximumGlareRatio: 0.08 },
  { key: 'cocoa_root_collar', label: 'Cocoa — root collar', organ: 'root', instruction: 'If already uprooted, gently wash and photograph the root system.', minimumPixels: 400, minimumSharpness: 35, maximumGlareRatio: 0.12 },
  { key: 'cocoa_root_washed', label: 'Cocoa — root washed', organ: 'root', instruction: 'If already uprooted, gently wash and photograph the root system.', minimumPixels: 400, minimumSharpness: 35, maximumGlareRatio: 0.12 },
  { key: 'cocoa_field_pattern', label: 'Cocoa — field pattern', organ: 'field', instruction: 'Capture the field pattern clearly in even, natural light.', minimumPixels: 350, minimumSharpness: 35, maximumGlareRatio: 0.12 },
];

export const MILLET_CAPTURE_PROFILES: CaptureProfile[] = [
  { key: 'millet_whole_plant', label: 'Millet — whole plant', organ: 'whole_plant', instruction: 'Photograph the entire plant and surrounding crop stand.', minimumPixels: 350, minimumSharpness: 25, maximumGlareRatio: 0.15 },
  { key: 'millet_seedling', label: 'Millet — seedling', organ: 'seedling', instruction: 'Capture the seedling clearly in even, natural light.', minimumPixels: 350, minimumSharpness: 35, maximumGlareRatio: 0.12 },
  { key: 'millet_upper_leaf', label: 'Millet — upper leaf', organ: 'leaf', instruction: 'Capture the full affected leaf surface; include veins, margins and lesion detail where present.', minimumPixels: 350, minimumSharpness: 35, maximumGlareRatio: 0.12 },
  { key: 'millet_lower_leaf', label: 'Millet — lower leaf', organ: 'leaf', instruction: 'Capture the full affected leaf surface; include veins, margins and lesion detail where present.', minimumPixels: 350, minimumSharpness: 35, maximumGlareRatio: 0.12 },
  { key: 'millet_leaf_underside', label: 'Millet — leaf underside', organ: 'leaf', instruction: 'Capture the full affected leaf surface; include veins, margins and lesion detail where present.', minimumPixels: 350, minimumSharpness: 35, maximumGlareRatio: 0.12 },
  { key: 'millet_leaf_lesion_closeup', label: 'Millet — leaf lesion closeup', organ: 'leaf', instruction: 'Capture the full affected leaf surface; include veins, margins and lesion detail where present.', minimumPixels: 350, minimumSharpness: 45, maximumGlareRatio: 0.08 },
  { key: 'millet_stem_base', label: 'Millet — stem base', organ: 'stem', instruction: 'Show the stem base or affected tissue; use only already available cut material.', minimumPixels: 350, minimumSharpness: 35, maximumGlareRatio: 0.12 },
  { key: 'millet_stem_cross_section', label: 'Millet — stem cross section', organ: 'stem', instruction: 'Show the stem base or affected tissue; use only already available cut material.', minimumPixels: 350, minimumSharpness: 45, maximumGlareRatio: 0.08 },
  { key: 'millet_root_washed', label: 'Millet — root washed', organ: 'root', instruction: 'If already uprooted, gently wash and photograph the root system.', minimumPixels: 400, minimumSharpness: 35, maximumGlareRatio: 0.12 },
  { key: 'millet_tiller_cluster', label: 'Millet — tiller cluster', organ: 'tiller', instruction: 'Capture the tiller cluster clearly in even, natural light.', minimumPixels: 350, minimumSharpness: 35, maximumGlareRatio: 0.12 },
  { key: 'millet_boot_stage', label: 'Millet — boot stage', organ: 'panicle', instruction: 'Capture the full emerging or mature panicle, including its structure.', minimumPixels: 400, minimumSharpness: 35, maximumGlareRatio: 0.12 },
  { key: 'millet_panicle_full', label: 'Millet — panicle full', organ: 'panicle', instruction: 'Capture the full emerging or mature panicle, including its structure.', minimumPixels: 400, minimumSharpness: 35, maximumGlareRatio: 0.12 },
  { key: 'millet_panicle_closeup', label: 'Millet — panicle closeup', organ: 'panicle', instruction: 'Capture the full emerging or mature panicle, including its structure.', minimumPixels: 400, minimumSharpness: 45, maximumGlareRatio: 0.08 },
  { key: 'millet_floret_closeup', label: 'Millet — floret closeup', organ: 'floret', instruction: 'Show individual florets and any exudate or abnormal structures.', minimumPixels: 400, minimumSharpness: 45, maximumGlareRatio: 0.08 },
  { key: 'millet_grain_closeup', label: 'Millet — grain closeup', organ: 'grain', instruction: 'Photograph a representative grain close-up; do not infer toxin or pathogen identity from appearance.', minimumPixels: 400, minimumSharpness: 45, maximumGlareRatio: 0.08 },
  { key: 'millet_field_pattern', label: 'Millet — field pattern', organ: 'field', instruction: 'Capture the field pattern clearly in even, natural light.', minimumPixels: 350, minimumSharpness: 35, maximumGlareRatio: 0.12 },
  { key: 'millet_seed_lot', label: 'Millet — seed lot', organ: 'seed', instruction: 'Capture the seed lot clearly in even, natural light.', minimumPixels: 400, minimumSharpness: 35, maximumGlareRatio: 0.12 },
];

export const SORGHUM_CAPTURE_PROFILES: CaptureProfile[] = [
  { key: 'sorghum_whole_plant', label: 'Sorghum — whole plant', organ: 'whole_plant', instruction: 'Photograph the entire plant and surrounding crop stand.', minimumPixels: 350, minimumSharpness: 25, maximumGlareRatio: 0.15 },
  { key: 'sorghum_seedling', label: 'Sorghum — seedling', organ: 'seedling', instruction: 'Capture the seedling clearly in even, natural light.', minimumPixels: 350, minimumSharpness: 35, maximumGlareRatio: 0.12 },
  { key: 'sorghum_upper_leaf', label: 'Sorghum — upper leaf', organ: 'leaf', instruction: 'Capture the full affected leaf surface; include veins, margins and lesion detail where present.', minimumPixels: 350, minimumSharpness: 35, maximumGlareRatio: 0.12 },
  { key: 'sorghum_lower_leaf', label: 'Sorghum — lower leaf', organ: 'leaf', instruction: 'Capture the full affected leaf surface; include veins, margins and lesion detail where present.', minimumPixels: 350, minimumSharpness: 35, maximumGlareRatio: 0.12 },
  { key: 'sorghum_leaf_underside', label: 'Sorghum — leaf underside', organ: 'leaf', instruction: 'Capture the full affected leaf surface; include veins, margins and lesion detail where present.', minimumPixels: 350, minimumSharpness: 35, maximumGlareRatio: 0.12 },
  { key: 'sorghum_leaf_lesion_closeup', label: 'Sorghum — leaf lesion closeup', organ: 'leaf', instruction: 'Capture the full affected leaf surface; include veins, margins and lesion detail where present.', minimumPixels: 350, minimumSharpness: 45, maximumGlareRatio: 0.08 },
  { key: 'sorghum_stem_base', label: 'Sorghum — stem base', organ: 'stem', instruction: 'Show the stem base or affected tissue; use only already available cut material.', minimumPixels: 350, minimumSharpness: 35, maximumGlareRatio: 0.12 },
  { key: 'sorghum_stem_split', label: 'Sorghum — stem split', organ: 'stem', instruction: 'Show the stem base or affected tissue; use only already available cut material.', minimumPixels: 350, minimumSharpness: 45, maximumGlareRatio: 0.12 },
  { key: 'sorghum_root_washed', label: 'Sorghum — root washed', organ: 'root', instruction: 'If already uprooted, gently wash and photograph the root system.', minimumPixels: 400, minimumSharpness: 35, maximumGlareRatio: 0.12 },
  { key: 'sorghum_tiller_cluster', label: 'Sorghum — tiller cluster', organ: 'tiller', instruction: 'Capture the tiller cluster clearly in even, natural light.', minimumPixels: 350, minimumSharpness: 35, maximumGlareRatio: 0.12 },
  { key: 'sorghum_boot_stage', label: 'Sorghum — boot stage', organ: 'panicle', instruction: 'Capture the full emerging or mature panicle, including its structure.', minimumPixels: 400, minimumSharpness: 35, maximumGlareRatio: 0.12 },
  { key: 'sorghum_panicle_full', label: 'Sorghum — panicle full', organ: 'panicle', instruction: 'Capture the full emerging or mature panicle, including its structure.', minimumPixels: 400, minimumSharpness: 35, maximumGlareRatio: 0.12 },
  { key: 'sorghum_panicle_closeup', label: 'Sorghum — panicle closeup', organ: 'panicle', instruction: 'Capture the full emerging or mature panicle, including its structure.', minimumPixels: 400, minimumSharpness: 45, maximumGlareRatio: 0.08 },
  { key: 'sorghum_floret_closeup', label: 'Sorghum — floret closeup', organ: 'floret', instruction: 'Show individual florets and any exudate or abnormal structures.', minimumPixels: 400, minimumSharpness: 45, maximumGlareRatio: 0.08 },
  { key: 'sorghum_grain_closeup', label: 'Sorghum — grain closeup', organ: 'grain', instruction: 'Photograph a representative grain close-up; do not infer toxin or pathogen identity from appearance.', minimumPixels: 400, minimumSharpness: 45, maximumGlareRatio: 0.08 },
  { key: 'sorghum_field_pattern', label: 'Sorghum — field pattern', organ: 'field', instruction: 'Capture the field pattern clearly in even, natural light.', minimumPixels: 350, minimumSharpness: 35, maximumGlareRatio: 0.12 },
  { key: 'sorghum_seed_lot', label: 'Sorghum — seed lot', organ: 'seed', instruction: 'Capture the seed lot clearly in even, natural light.', minimumPixels: 400, minimumSharpness: 35, maximumGlareRatio: 0.12 },
];

export const DEFAULT_DIAGNOSTIC_VIEWS: DiagnosticView[] = [
  'upper_blade', 'underside_shade', 'whole_plant', 'lower_stalk_external', 'root_crown',
];

export function getCaptureProfiles(cropKey?: string | null): CaptureProfile[] {
  return cropKey === 'sweet_potato' ? SWEETPOTATO_CAPTURE_PROFILES : cropKey === 'soybean' ? SOYBEAN_CAPTURE_PROFILES : cropKey === 'groundnut' ? GROUNDNUT_CAPTURE_PROFILES : cropKey === 'yam' ? YAM_CAPTURE_PROFILES : cropKey === 'tomato' ? TOMATO_CAPTURE_PROFILES : cropKey === 'pepper' ? PEPPER_CAPTURE_PROFILES : cropKey === 'eggplant' ? EGGPLANT_CAPTURE_PROFILES : cropKey === 'cocoa' ? COCOA_CAPTURE_PROFILES : (cropKey === 'millet' || cropKey === 'pearl_millet') ? MILLET_CAPTURE_PROFILES : cropKey === 'sorghum' ? SORGHUM_CAPTURE_PROFILES : DIAGNOSTIC_CAPTURE_PROFILES;
}

export function getCaptureProfile(view: string, cropKey?: string | null): CaptureProfile {
  const profiles = getCaptureProfiles(cropKey);
  return profiles.find((item) => item.key === view)
    || profiles.find((item) => item.key === (cropKey === 'sweet_potato' ? 'sweetpotato_upper_leaf' : cropKey === 'soybean' ? 'soybean_upper_leaf' : cropKey === 'groundnut' ? 'groundnut_upper_leaf' : cropKey === 'yam' ? 'yam_leaf_upper' : cropKey === 'tomato' ? 'tomato_upper_leaf' : cropKey === 'pepper' ? 'pepper_upper_leaf' : cropKey === 'eggplant' ? 'eggplant_upper_leaf' : cropKey === 'cocoa' ? 'cocoa_mature_leaf' : (cropKey === 'millet' || cropKey === 'pearl_millet') ? 'millet_upper_leaf' : cropKey === 'sorghum' ? 'sorghum_upper_leaf' : 'upper_blade'))!;
}

export function getRecommendedViews(category?: string | null, cropKey?: string | null): DiagnosticView[] {
  if (cropKey === 'cocoa' || cropKey === 'millet' || cropKey === 'pearl_millet' || cropKey === 'sorghum') {
    const prefix = cropKey;
    const views: Record<string, DiagnosticView[]> = {
      leaf: cropKey === 'cocoa' ? ['cocoa_young_leaf','cocoa_mature_leaf','cocoa_leaf_underside','cocoa_leaf_lesion_closeup'] : (cropKey === 'millet' || cropKey === 'pearl_millet') ? ['millet_upper_leaf','millet_lower_leaf','millet_leaf_underside','millet_leaf_lesion_closeup'] : ['sorghum_upper_leaf','sorghum_lower_leaf','sorghum_leaf_underside','sorghum_leaf_lesion_closeup'],
      stem: cropKey === 'cocoa' ? ['cocoa_stem_canker_external','cocoa_stem_canker_margin','cocoa_bark_cross_section'] : cropKey === 'millet' ? ['millet_stem_base','millet_stem_cross_section'] : ['sorghum_stem_base','sorghum_stem_split'],
      root: cropKey === 'cocoa' ? ['cocoa_root_collar','cocoa_root_washed'] : cropKey === 'millet' ? ['millet_root_washed','millet_whole_plant'] : ['sorghum_root_washed','sorghum_whole_plant'],
      panicle: cropKey === 'cocoa' ? ['cocoa_flower_cushion','cocoa_cherelle'] : cropKey === 'millet' ? ['millet_boot_stage','millet_panicle_full','millet_panicle_closeup'] : ['sorghum_boot_stage','sorghum_panicle_full','sorghum_panicle_closeup'],
      pod: ['cocoa_immature_pod','cocoa_mature_pod','cocoa_pod_lesion_closeup'],
      pod_flesh: ['cocoa_pod_lesion_closeup','cocoa_pod_cross_section'],
      floret: cropKey === 'millet' ? ['millet_panicle_closeup','millet_floret_closeup'] : ['sorghum_panicle_closeup','sorghum_floret_closeup'],
      grain: cropKey === 'millet' ? ['millet_panicle_closeup','millet_grain_closeup'] : ['sorghum_panicle_closeup','sorghum_grain_closeup'],
      field: cropKey === 'cocoa' ? ['cocoa_field_pattern','cocoa_whole_tree'] : cropKey === 'millet' ? ['millet_field_pattern','millet_whole_plant'] : ['sorghum_field_pattern','sorghum_whole_plant'],
      whole_plant: cropKey === 'cocoa' ? ['cocoa_whole_tree','cocoa_canopy'] : cropKey === 'millet' ? ['millet_whole_plant','millet_upper_leaf'] : ['sorghum_whole_plant','sorghum_upper_leaf'],
      seedling: cropKey === 'millet' ? ['millet_seedling','millet_whole_plant'] : ['sorghum_seedling','sorghum_whole_plant'],
      seed: cropKey === 'millet' ? ['millet_seed_lot','millet_grain_closeup'] : ['sorghum_seed_lot','sorghum_grain_closeup'],
      tiller: cropKey === 'millet' ? ['millet_tiller_cluster','millet_whole_plant'] : ['sorghum_tiller_cluster','sorghum_whole_plant'],
    };
    return views[category || 'leaf'] || views.leaf;
  }

  if (cropKey === 'sweet_potato') {
    const sweetPotatoViews: Record<string, DiagnosticView[]> = {
      leaf: ['sweetpotato_upper_leaf', 'sweetpotato_lower_leaf', 'sweetpotato_leaf_underside', 'sweetpotato_leaf_lesion_closeup'],
      vine: ['sweetpotato_vine_base', 'sweetpotato_vine_cross_section', 'sweetpotato_petiole_node'],
      root: ['sweetpotato_fibrous_root_system', 'sweetpotato_whole_plant'],
      storage_root: ['sweetpotato_storage_root_exterior', 'sweetpotato_storage_root_cross_section', 'sweetpotato_root_damage_closeup'],
      field: ['sweetpotato_field_pattern', 'sweetpotato_whole_plant'],
      planting_material: ['sweetpotato_planting_vine_cutting', 'sweetpotato_vine_base'],
      storage: ['sweetpotato_storage_root_storage', 'sweetpotato_storage_root_exterior', 'sweetpotato_root_damage_closeup'],
      whole_plant: ['sweetpotato_whole_plant', 'sweetpotato_upper_leaf'],
    };
    return sweetPotatoViews[category || 'leaf'] || sweetPotatoViews.leaf;
  }
  if (cropKey === 'soybean') {
    const soybeanViews: Record<string, DiagnosticView[]> = {
      leaf: ['soybean_upper_leaf', 'soybean_lower_leaf', 'soybean_leaf_underside', 'soybean_leaf_lesion_closeup'],
      stem: ['soybean_stem_base', 'soybean_stem_cross_section'],
      root: ['soybean_root_washed', 'soybean_root_nodules', 'soybean_whole_plant'],
      pod: ['soybean_pod_cluster', 'soybean_pod_closeup'],
      seed: ['soybean_seed_closeup', 'soybean_pod_closeup'],
      seedling: ['soybean_seedling', 'soybean_stem_base'],
      field: ['soybean_field_pattern', 'soybean_whole_plant'],
      whole_plant: ['soybean_whole_plant', 'soybean_upper_leaf'],
    };
    return soybeanViews[category || 'leaf'] || soybeanViews.leaf;
  }

  if (cropKey === 'groundnut') {
    const groundnutViews: Record<string, DiagnosticView[]> = {
      leaf: ['groundnut_upper_leaf', 'groundnut_lower_leaf', 'groundnut_leaf_underside', 'groundnut_leaf_lesion_closeup'],
      stem: ['groundnut_stem_base', 'groundnut_stem_cross_section'],
      root: ['groundnut_root_system', 'groundnut_root_nodules', 'groundnut_whole_plant'],
      peg: ['groundnut_peg_attachment', 'groundnut_peg_closeup', 'groundnut_pod_cluster'],
      pod: ['groundnut_pod_cluster', 'groundnut_pod_shell_closeup'],
      kernel: ['groundnut_kernel_closeup', 'groundnut_pod_shell_closeup'],
      seedling: ['groundnut_seedling', 'groundnut_stem_base'],
      field: ['groundnut_field_pattern', 'groundnut_whole_plant'],
      whole_plant: ['groundnut_whole_plant', 'groundnut_upper_leaf'],
    };
    return groundnutViews[category || 'leaf'] || groundnutViews.leaf;
  }
  if (cropKey === 'tomato') {
    const tomatoViews: Record<string, DiagnosticView[]> = {
      leaf: ['tomato_upper_leaf','tomato_lower_leaf','tomato_leaf_underside','tomato_leaf_lesion_closeup'],
      stem: ['tomato_stem_base_external','tomato_stem_cross_section'],
      root: ['tomato_root_washed','tomato_whole_plant'],
      flower: ['tomato_flower_cluster','tomato_whole_plant'],
      fruit: ['tomato_green_fruit_cluster','tomato_ripe_fruit','tomato_fruit_lesion_closeup'],
      fruit_flesh: ['tomato_fruit_lesion_closeup','tomato_fruit_cross_section'],
      seedling: ['tomato_seedling','tomato_transplant_plug'],
      planting_material: ['tomato_transplant_plug','tomato_seedling'],
      field: ['tomato_field_pattern','tomato_whole_plant'],
      whole_plant: ['tomato_whole_plant','tomato_upper_leaf'],
    };
    return tomatoViews[category || 'leaf'] || tomatoViews.leaf;
  }
  if (cropKey === 'pepper') {
    const pepperViews: Record<string, DiagnosticView[]> = {
      leaf: ['pepper_upper_leaf','pepper_lower_leaf','pepper_leaf_underside','pepper_leaf_lesion_closeup'],
      stem: ['pepper_stem_base_external','pepper_stem_cross_section'],
      root: ['pepper_root_washed','pepper_stem_base_external'],
      flower: ['pepper_flower_cluster','pepper_whole_plant'],
      fruit: ['pepper_green_fruit_cluster','pepper_ripe_fruit','pepper_fruit_lesion_closeup','pepper_calyx_attachment'],
      fruit_flesh: ['pepper_fruit_lesion_closeup','pepper_fruit_cross_section'],
      seedling: ['pepper_seedling','pepper_transplant_plug'],
      planting_material: ['pepper_transplant_plug','pepper_seedling'],
      field: ['pepper_field_pattern','pepper_whole_plant'],
      whole_plant: ['pepper_whole_plant','pepper_upper_leaf'],
    };
    return pepperViews[category || 'leaf'] || pepperViews.leaf;
  }
  if (cropKey === 'eggplant') {
    const eggplantViews: Record<string, DiagnosticView[]> = {
      leaf: ['eggplant_upper_leaf','eggplant_lower_leaf','eggplant_leaf_underside','eggplant_leaf_lesion_closeup'],
      stem: ['eggplant_stem_base_external','eggplant_stem_cross_section'],
      root: ['eggplant_root_washed','eggplant_whole_plant'],
      flower: ['eggplant_flower_cluster','eggplant_whole_plant'],
      fruit: ['eggplant_fruit_cluster','eggplant_green_fruit','eggplant_ripe_fruit','eggplant_fruit_lesion_closeup','eggplant_calyx_attachment'],
      fruit_flesh: ['eggplant_fruit_lesion_closeup','eggplant_fruit_cross_section'],
      seedling: ['eggplant_seedling','eggplant_transplant_plug'],
      planting_material: ['eggplant_transplant_plug','eggplant_seedling'],
      field: ['eggplant_field_pattern','eggplant_whole_plant'],
      whole_plant: ['eggplant_whole_plant','eggplant_upper_leaf'],
    };
    return eggplantViews[category || 'leaf'] || eggplantViews.leaf;
  }
  if (cropKey === 'yam') {
    const yamViews: Record<string, DiagnosticView[]> = {
      leaf: ['yam_leaf_upper', 'yam_leaf_lower', 'yam_leaf_lesion_closeup'],
      stem: ['yam_vine_base', 'yam_stem_external', 'yam_stem_cross_section'],
      vine_node: ['yam_tendril_and_leaf_node', 'yam_whole_vine'],
      root: ['yam_root_system', 'yam_vine_base'],
      tuber: ['yam_tuber_whole', 'yam_tuber_skin_closeup', 'yam_tuber_eye_bud'],
      tuber_flesh: ['yam_tuber_cut_surface', 'yam_tuber_rot_margin', 'yam_tuber_cross_section'],
      field: ['yam_field_pattern', 'yam_whole_vine'],
      storage: ['yam_storage_conditions', 'yam_tuber_whole'],
      whole_plant: ['yam_whole_vine', 'yam_leaf_upper'],
    };
    return yamViews[category || 'leaf'] || yamViews.leaf;
  }
  if (category === 'ear_rot' || category === 'fungal_ear_rot') {
    return ['ear_husk_intact', 'ear_husk_opened', 'ear_kernel_closeup', 'ear_base', 'ear_tip'];
  }
  if (category === 'head_smut') return ['tassel_full', 'tassel_closeup'];
  if (category === 'stalk_rot') return ['lower_stalk_external', 'stalk_split'];
  if (category === 'root_rot') return ['root_crown', 'root_washed', 'whole_plant'];
  if (category === 'nutrient_deficiency') return ['lower_leaf', 'upper_whorl', 'upper_blade', 'underside_shade', 'whole_plant'];
  return ['upper_blade', 'underside_shade', 'lower_leaf', 'upper_whorl', 'whole_plant'];
}
