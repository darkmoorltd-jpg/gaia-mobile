/**
 * MZ-21.1 Pepper field-observation capture matrix.
 * These are observation labels only; they do not identify a pathogen or authorize treatment.
 */
export type PepperOrgan =
  | 'whole_plant' | 'seedling' | 'leaf' | 'stem' | 'root'
  | 'flower' | 'fruit' | 'fruit_flesh' | 'field' | 'planting_material';

export type PepperCaptureView = {
  tag: string;
  organ: PepperOrgan;
  title: string;
  instruction: string;
  required: boolean;
};

export const PEPPER_CAPTURE_VIEWS: PepperCaptureView[] = [
  { tag: 'pepper_whole_plant', organ: 'whole_plant', title: 'Whole plant', instruction: 'Photograph the complete plant and overall growth habit.', required: true },
  { tag: 'pepper_seedling', organ: 'seedling', title: 'Seedling', instruction: 'Capture the seedling from above with the stem visible.', required: false },
  { tag: 'pepper_upper_leaf', organ: 'leaf', title: 'Upper leaf surface', instruction: 'Capture a representative mature upper leaf in even light.', required: true },
  { tag: 'pepper_lower_leaf', organ: 'leaf', title: 'Lower leaf surface', instruction: 'Capture older/lower foliage and the full leaf blade.', required: true },
  { tag: 'pepper_leaf_underside', organ: 'leaf', title: 'Leaf underside', instruction: 'Turn the leaf gently; include veins and any visible insects.', required: true },
  { tag: 'pepper_leaf_lesion_closeup', organ: 'leaf', title: 'Leaf symptom close-up', instruction: 'Photograph lesion margins sharply with surrounding healthy tissue.', required: false },
  { tag: 'pepper_leaf_curl_detail', organ: 'leaf', title: 'Leaf curl detail', instruction: 'Show leaf shape, underside and growing tip without detaching the plant.', required: false },
  { tag: 'pepper_stem_base_external', organ: 'stem', title: 'Stem base', instruction: 'Show the collar and soil line without obscuring discoloration.', required: false },
  { tag: 'pepper_stem_cross_section', organ: 'stem', title: 'Stem cross-section', instruction: 'Only capture a fresh cut if already safely available; do not cut a healthy plant solely for the app.', required: false },
  { tag: 'pepper_root_washed', organ: 'root', title: 'Washed roots', instruction: 'If an affected plant is already uprooted, gently rinse roots and show the full root system.', required: false },
  { tag: 'pepper_flower_cluster', organ: 'flower', title: 'Flower cluster', instruction: 'Capture flowers and nearby nodes for flower drop or feeding observations.', required: false },
  { tag: 'pepper_green_fruit_cluster', organ: 'fruit', title: 'Green fruit cluster', instruction: 'Show fruit shape, calyx and attachment to the plant.', required: false },
  { tag: 'pepper_ripe_fruit', organ: 'fruit', title: 'Ripe fruit', instruction: 'Show colour and whole-fruit condition under neutral light.', required: false },
  { tag: 'pepper_fruit_lesion_closeup', organ: 'fruit', title: 'Fruit lesion close-up', instruction: 'Capture the lesion edge, not only the damaged centre.', required: false },
  { tag: 'pepper_calyx_attachment', organ: 'fruit', title: 'Calyx attachment', instruction: 'Show the calyx, stem attachment and any rot or insect entry.', required: false },
  { tag: 'pepper_fruit_cross_section', organ: 'fruit_flesh', title: 'Fruit cross-section', instruction: 'Use an already harvested affected fruit; show internal tissue and lesion depth.', required: false },
  { tag: 'pepper_field_pattern', organ: 'field', title: 'Field pattern', instruction: 'Photograph the affected patch and surrounding healthy plants.', required: true },
  { tag: 'pepper_transplant_plug', organ: 'planting_material', title: 'Transplant plug', instruction: 'Show the plug/root ball and stem base if available.', required: false },
];

export const PEPPER_REQUIRED_VIEWS: Record<PepperOrgan, string[]> = {
  whole_plant: ['pepper_whole_plant', 'pepper_upper_leaf'],
  seedling: ['pepper_seedling', 'pepper_transplant_plug'],
  leaf: ['pepper_upper_leaf', 'pepper_lower_leaf', 'pepper_leaf_underside'],
  stem: ['pepper_stem_base_external', 'pepper_stem_cross_section'],
  root: ['pepper_root_washed', 'pepper_stem_base_external'],
  flower: ['pepper_flower_cluster', 'pepper_whole_plant'],
  fruit: ['pepper_green_fruit_cluster', 'pepper_ripe_fruit', 'pepper_fruit_lesion_closeup', 'pepper_calyx_attachment'],
  fruit_flesh: ['pepper_fruit_lesion_closeup', 'pepper_fruit_cross_section'],
  field: ['pepper_field_pattern', 'pepper_whole_plant'],
  planting_material: ['pepper_transplant_plug', 'pepper_seedling'],
};

export const PEPPER_EVIDENCE_NOTICE =
  'Pepper observations are provisional. A photograph cannot confirm pathogen, virus, insect species or nutrient deficiency. Laboratory or field verification may be required.';
