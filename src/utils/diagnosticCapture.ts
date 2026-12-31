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
  | 'sweetpotato_storage_root_storage';

export type CaptureOrgan =
  | 'ear' | 'tassel' | 'leaf' | 'stalk' | 'root' | 'whole_plant'
  | 'vine' | 'storage_root' | 'field' | 'planting_material' | 'storage';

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

export const DEFAULT_DIAGNOSTIC_VIEWS: DiagnosticView[] = [
  'upper_blade', 'underside_shade', 'whole_plant', 'lower_stalk_external', 'root_crown',
];

export function getCaptureProfiles(cropKey?: string | null): CaptureProfile[] {
  return cropKey === 'sweet_potato' ? SWEETPOTATO_CAPTURE_PROFILES : DIAGNOSTIC_CAPTURE_PROFILES;
}

export function getCaptureProfile(view: string, cropKey?: string | null): CaptureProfile {
  const profiles = getCaptureProfiles(cropKey);
  return profiles.find((item) => item.key === view)
    || profiles.find((item) => item.key === (cropKey === 'sweet_potato' ? 'sweetpotato_upper_leaf' : 'upper_blade'))!;
}

export function getRecommendedViews(category?: string | null, cropKey?: string | null): DiagnosticView[] {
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
  if (category === 'ear_rot' || category === 'fungal_ear_rot') {
    return ['ear_husk_intact', 'ear_husk_opened', 'ear_kernel_closeup', 'ear_base', 'ear_tip'];
  }
  if (category === 'head_smut') return ['tassel_full', 'tassel_closeup'];
  if (category === 'stalk_rot') return ['lower_stalk_external', 'stalk_split'];
  if (category === 'root_rot') return ['root_crown', 'root_washed', 'whole_plant'];
  if (category === 'nutrient_deficiency') return ['lower_leaf', 'upper_whorl', 'upper_blade', 'underside_shade', 'whole_plant'];
  return ['upper_blade', 'underside_shade', 'lower_leaf', 'upper_whorl', 'whole_plant'];
}
