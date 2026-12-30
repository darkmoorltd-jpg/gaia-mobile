/**
 * Crop-scoped DiseaseID route resolver.
 *
 * CropID must first resolve and confirm a canonical crop ID. This resolver
 * selects the crop's DiseaseID knowledge route; it does not perform diagnosis.
 * Empty/unreviewed knowledge packs are deliberately non-diagnostic.
 */
export type DiseaseRouteStatus =
  | 'registered_not_diagnosis_enabled'
  | 'research_seed_not_expert_approved'
  | 'expert_reviewed'
  | 'field_validated'
  | 'diagnosis_enabled';

export interface CropDiseaseRouteRecord {
  canonical_crop_id: string;
  diseaseid: {
    specialist_id: 'DiseaseID';
    route_key: string;
    knowledge_pack_id: string;
    status: DiseaseRouteStatus;
    diseases: unknown[];
  };
  governance?: {
    enabled_for_autonomous_diagnosis?: boolean;
    expert_review_status?: string;
  };
}

export interface CropDiseaseRegistry {
  registry_id: string;
  records: CropDiseaseRouteRecord[];
}

export interface DiseaseRouteResolution {
  canonicalCropId: string;
  specialistId: 'DiseaseID';
  routeKey: string;
  knowledgePackId: string;
  routeResolved: true;
  diagnosisEnabled: boolean;
  status: DiseaseRouteStatus;
  reason: string;
}

const DIAGNOSIS_RELEASE_STATES = new Set<DiseaseRouteStatus>([
  'diagnosis_enabled',
]);

/**
 * Resolve an exact canonical crop ID after CropID/user confirmation.
 * No fuzzy name matching is performed here: callers must resolve synonyms
 * upstream and must not silently dispatch on an uncertain crop candidate.
 */
export function resolveCropDiseaseRoute(
  registry: CropDiseaseRegistry,
  canonicalCropId: string,
  cropIdentityConfirmed: boolean,
): DiseaseRouteResolution | null {
  if (!cropIdentityConfirmed || !canonicalCropId.trim()) return null;

  const matches = registry.records.filter(
    (record) => record.canonical_crop_id === canonicalCropId,
  );
  if (matches.length !== 1) return null;

  const record = matches[0];
  const disease = record.diseaseid;
  const enabled = DIAGNOSIS_RELEASE_STATES.has(disease.status)
    && record.governance?.enabled_for_autonomous_diagnosis === true
    && disease.diseases.length > 0;

  return {
    canonicalCropId: record.canonical_crop_id,
    specialistId: 'DiseaseID',
    routeKey: disease.route_key,
    knowledgePackId: disease.knowledge_pack_id,
    routeResolved: true,
    diagnosisEnabled: enabled,
    status: disease.status,
    reason: enabled
      ? 'Crop-specific DiseaseID route is released; continue through evidence and image-quality gates.'
      : 'Route identity exists, but this crop pack is not approved and enabled for autonomous diagnosis. Return unavailable/insufficient-evidence; do not call a generic disease model as a substitute.',
  };
}
