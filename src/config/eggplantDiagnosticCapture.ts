/** MZ-22.1 Eggplant observation capture. Labels are not diagnoses or treatment authority. */
export type EggplantOrgan = 'whole_plant'|'seedling'|'leaf'|'stem'|'root'|'flower'|'fruit'|'fruit_flesh'|'field'|'planting_material';
export type EggplantCaptureView = { tag:string; organ:EggplantOrgan; title:string; instruction:string; required:boolean };
export const EGGPLANT_CAPTURE_VIEWS: EggplantCaptureView[] = [
  { tag: 'eggplant_whole_plant', organ: 'whole_plant', title: 'whole plant', instruction: 'Capture the entire plant and growth habit.', required: true },
  { tag: 'eggplant_seedling', organ: 'seedling', title: 'seedling', instruction: 'Capture the seedling with stem and growing point visible.', required: false },
  { tag: 'eggplant_upper_leaf', organ: 'leaf', title: 'upper leaf', instruction: 'Capture a representative mature leaf upper surface.', required: true },
  { tag: 'eggplant_lower_leaf', organ: 'leaf', title: 'lower leaf', instruction: 'Capture older lower foliage and full leaf blade.', required: true },
  { tag: 'eggplant_leaf_underside', organ: 'leaf', title: 'leaf underside', instruction: 'Show leaf underside, veins and any visible arthropods.', required: true },
  { tag: 'eggplant_leaf_lesion_closeup', organ: 'leaf', title: 'leaf lesion closeup', instruction: 'Show lesion margin sharply with adjacent healthy tissue.', required: false },
  { tag: 'eggplant_leaf_curl_detail', organ: 'leaf', title: 'leaf curl detail', instruction: 'Show curled leaf, underside and growing tip.', required: false },
  { tag: 'eggplant_stem_base_external', organ: 'stem', title: 'stem base external', instruction: 'Show stem collar and soil line.', required: false },
  { tag: 'eggplant_stem_cross_section', organ: 'stem', title: 'stem cross section', instruction: 'Only photograph an already available cut; do not cut a healthy plant for the app.', required: false },
  { tag: 'eggplant_root_washed', organ: 'root', title: 'root washed', instruction: 'If already uprooted, gently rinse and show the root system.', required: false },
  { tag: 'eggplant_flower_cluster', organ: 'flower', title: 'flower cluster', instruction: 'Capture flowers and adjacent nodes.', required: false },
  { tag: 'eggplant_fruit_cluster', organ: 'fruit', title: 'fruit cluster', instruction: 'Show several fruits and their attachment to the plant.', required: false },
  { tag: 'eggplant_green_fruit', organ: 'fruit', title: 'green fruit', instruction: 'Show green fruit, calyx and attachment.', required: false },
  { tag: 'eggplant_ripe_fruit', organ: 'fruit', title: 'ripe fruit', instruction: 'Show ripe fruit under neutral light.', required: false },
  { tag: 'eggplant_fruit_lesion_closeup', organ: 'fruit', title: 'fruit lesion closeup', instruction: 'Show lesion edge, not only damaged centre.', required: false },
  { tag: 'eggplant_calyx_attachment', organ: 'fruit', title: 'calyx attachment', instruction: 'Show calyx and fruit attachment clearly.', required: false },
  { tag: 'eggplant_fruit_cross_section', organ: 'fruit_flesh', title: 'fruit cross section', instruction: 'Use an already harvested affected fruit; show internal tissue.', required: false },
  { tag: 'eggplant_field_pattern', organ: 'field', title: 'field pattern', instruction: 'Show affected patch and surrounding healthy plants.', required: true },
  { tag: 'eggplant_transplant_plug', organ: 'planting_material', title: 'transplant plug', instruction: 'Show plug/root ball and stem base if available.', required: false },
];
export const EGGPLANT_REQUIRED_VIEWS: Record<EggplantOrgan,string[]> = {
 whole_plant:['eggplant_whole_plant','eggplant_upper_leaf'], seedling:['eggplant_seedling','eggplant_transplant_plug'],
 leaf:['eggplant_upper_leaf','eggplant_lower_leaf','eggplant_leaf_underside'],
 stem:['eggplant_stem_base_external','eggplant_stem_cross_section'], root:['eggplant_root_washed','eggplant_stem_base_external'],
 flower:['eggplant_flower_cluster','eggplant_whole_plant'], fruit:['eggplant_fruit_cluster','eggplant_ripe_fruit','eggplant_fruit_lesion_closeup','eggplant_calyx_attachment'],
 fruit_flesh:['eggplant_fruit_lesion_closeup','eggplant_fruit_cross_section'], field:['eggplant_field_pattern','eggplant_whole_plant'],
 planting_material:['eggplant_transplant_plug','eggplant_seedling']
};
export const EGGPLANT_EVIDENCE_NOTICE = 'Eggplant observations are provisional. A photograph cannot confirm pathogen, pest species or nutrient deficiency. Laboratory or field verification may be required.';
