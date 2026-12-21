// ============================================================
// L6 CONFIDENCE CLAMP POLICY
// Single-view diagnoses are capped to prevent false confidence.
// Multi-view (underside, stalk, root) lifts the cap.
// ============================================================

export type ViewTag = 'upper_blade' | 'underside_shade' | 'stalk_split' | 'root_washed';

export interface ClampPolicy {
  cap: number;
  reason: string;
  suggestedRetake?: ViewTag;
}

export const VIEW_CAPS: Record<ViewTag, ClampPolicy> = {
  upper_blade: {
    cap: 70,
    reason: 'Single upper-leaf view cannot confirm underside lesions or vascular involvement',
    suggestedRetake: 'underside_shade',
  },
  underside_shade: {
    cap: 95,
    reason: 'Underside view enables stomatal and reverse-lesion cross-check',
    suggestedRetake: 'stalk_split',
  },
  stalk_split: {
    cap: 95,
    reason: 'Stalk split confirms vascular involvement — high diagnostic specificity',
    suggestedRetake: 'root_washed',
  },
  root_washed: {
    cap: 95,
    reason: 'Root view rules out soil-borne mimics — near-definitive for root pathologies',
  },
};

export interface ClampResult {
  clamped: number;
  wasClamped: boolean;
  cap: number;
  reason?: string;
  needsRetake: boolean;
  retakePrompt?: string;
}

export function applyClamp(rawConfidence: number, viewTag: ViewTag): ClampResult {
  const policy = VIEW_CAPS[viewTag];
  if (!policy) {
    return {
      clamped: rawConfidence,
      wasClamped: false,
      cap: 100,
      needsRetake: false,
    };
  }
  const wasClamped = rawConfidence > policy.cap;
  return {
    clamped: wasClamped ? policy.cap : rawConfidence,
    wasClamped,
    cap: policy.cap,
    reason: wasClamped ? policy.reason : undefined,
    needsRetake: wasClamped,
    retakePrompt: wasClamped && policy.suggestedRetake
      ? `Add a ${policy.suggestedRetake.replace(/_/g, ' ')} view to unlock full confidence.`
      : undefined,
  };
}

export interface QualityCheckResult {
  ok: boolean;
  sharpness: number;
  exposure_mean: number;
  exposure_std: number;
  width: number;
  height: number;
  issues: string[];
  coaching: string[];
  reason?: string | null;
}
