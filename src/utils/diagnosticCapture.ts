export type DiagnosticView =
  | 'ear_husk_intact' | 'ear_husk_opened' | 'ear_kernel_closeup' | 'ear_base' | 'ear_tip'
  | 'tassel_full' | 'tassel_closeup'
  | 'upper_blade' | 'underside_shade' | 'lower_leaf' | 'upper_whorl' | 'whole_plant'
  | 'lower_stalk_external' | 'stalk_split'
  | 'root_crown' | 'root_washed';

export type CaptureProfile = {
  key: DiagnosticView;
  label: string;
  organ: 'ear' | 'tassel' | 'leaf' | 'stalk' | 'root' | 'whole_plant';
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
  { key: 'stalk_split', label: 'Stalk — split', organ: 'stalk', instruction: 'Split a representative stalk lengthwise and photograph internal tissue. Avoid handling suspected toxic material.', minimumPixels: 400, minimumSharpness: 45, maximumGlareRatio: 0.08 },
  { key: 'root_crown', label: 'Root — crown', organ: 'root', instruction: 'Photograph the crown and soil-line transition before washing.', minimumPixels: 350, minimumSharpness: 35, maximumGlareRatio: 0.12 },
  { key: 'root_washed', label: 'Root — washed', organ: 'root', instruction: 'Gently wash soil away and photograph roots and crown against a plain background.', minimumPixels: 400, minimumSharpness: 40, maximumGlareRatio: 0.10 },
];

export const DEFAULT_DIAGNOSTIC_VIEWS: DiagnosticView[] = [
  'upper_blade', 'underside_shade', 'whole_plant', 'lower_stalk_external', 'root_crown',
];

export function getCaptureProfile(view: string): CaptureProfile {
  return DIAGNOSTIC_CAPTURE_PROFILES.find((item) => item.key === view)
    || DIAGNOSTIC_CAPTURE_PROFILES.find((item) => item.key === 'upper_blade')!;
}

export function getRecommendedViews(category?: string | null): DiagnosticView[] {
  if (category === 'ear_rot' || category === 'fungal_ear_rot') {
    return ['ear_husk_intact', 'ear_husk_opened', 'ear_kernel_closeup', 'ear_base', 'ear_tip'];
  }
  if (category === 'head_smut') return ['tassel_full', 'tassel_closeup'];
  if (category === 'stalk_rot') return ['lower_stalk_external', 'stalk_split'];
  if (category === 'root_rot') return ['root_crown', 'root_washed', 'whole_plant'];
  if (category === 'nutrient_deficiency') return ['lower_leaf', 'upper_whorl', 'upper_blade', 'underside_shade', 'whole_plant'];
  return ['upper_blade', 'underside_shade', 'lower_leaf', 'upper_whorl', 'whole_plant'];
}
