/**
 * GAIA Unified Agricultural Intelligence — shared contracts.
 * These contracts describe evidence exchanged between specialist IDs and farm workflows.
 * They do not implement or assume unverified specialist inference endpoints.
 */
export const AGRICULTURAL_DOMAINS = [
  'crop', 'weed', 'disease', 'pest', 'soil', 'animal', 'aquaculture', 'climate',
] as const;
export type AgriculturalDomain = (typeof AGRICULTURAL_DOMAINS)[number];

export type EvidenceStatus =
  | 'identified' | 'candidate' | 'not_detected' | 'insufficient_evidence'
  | 'needs_field_verification' | 'failed';
export type EvidenceModality =
  | 'photo' | 'video_frame' | 'field_observation' | 'soil_test'
  | 'weather' | 'satellite' | 'laboratory';

export interface GeoEvidence {
  latitude: number;
  longitude: number;
  accuracyM?: number | null;
  zoneId?: string | null;
}

export interface EvidenceReference {
  id: string;
  modality: EvidenceModality;
  capturedAt: string;
  assetRef?: string | null;
  frameIndex?: number | null;
  quality?: {
    accepted: boolean;
    blurScore?: number | null;
    exposureScore?: number | null;
    glareDetected?: boolean | null;
    notes?: string[];
  };
  location?: GeoEvidence | null;
}

export interface SpecialistPrediction {
  taxonId?: string | null;
  scientificName?: string | null;
  commonName?: string | null;
  label: string;
  /** Normalized probability/confidence in the inclusive range [0, 1]. */
  confidence: number;
}

export interface SpecialistModelProvenance {
  schemaVersion: string;
  status: 'verified' | 'unverifiable';
  provider: string | null;
  modelId: string | null;
  apiBuildSha: string | null;
  artifactSha256: string | null;
  configVersion: string | null;
  fingerprint: string | null;
  fingerprintAlgorithm: string | null;
  limitations: string[];
}

export interface SpecialistObservation {
  id: string;
  domain: AgriculturalDomain;
  specialistId: string;
  /** Strict longitudinal key: only a verified immutable model fingerprint. */
  specialistVersion?: string | null;
  modelProvenance?: SpecialistModelProvenance | null;
  inferenceReceipt?: string | null;
  inferenceResult?: Record<string, unknown> | null;
  status: EvidenceStatus;
  predictions: SpecialistPrediction[];
  evidenceIds: string[];
  observedAt: string;
  cropContext?: {
    cropId?: string | null;
    cropName?: string | null;
    growthStage?: string | null;
  } | null;
  confirmation:
    | 'visual_observation'
    | 'specialist_model_candidate'
    | 'field_verified'
    | 'laboratory_confirmed'
    | 'not_applicable';
  limitations?: string[];
  providerMetadata?: Record<string, string | number | boolean | null>;
}

export type FarmMeasurementKind =
  | 'plant_count' | 'weed_cover_fraction' | 'crop_cover_fraction'
  | 'visible_damage_fraction' | 'disease_incidence_fraction' | 'pest_count'
  | 'canopy_cover_fraction' | 'vegetation_index' | 'plant_height_estimate_cm';

export interface FarmMeasurement {
  id: string;
  kind: FarmMeasurementKind;
  value: number;
  unit: 'count' | 'fraction' | 'percent' | 'cm' | 'index';
  method: string;
  evidenceIds: string[];
  measuredAt: string;
  uncertainty?: number | null;
  limitations?: string[];
}

export interface AgriculturalFieldCase {
  schemaVersion: '1.0';
  caseId: string;
  farmId: string;
  userId: string;
  sessionId: string;
  capturedAt: string;
  cropContext?: {
    cropId?: string | null;
    cropName?: string | null;
    variety?: string | null;
    plantingDate?: string | null;
    growthStage?: string | null;
  } | null;
  evidence: EvidenceReference[];
  observations: SpecialistObservation[];
  measurements: FarmMeasurement[];
  consent: {
    purpose: 'farm_monitoring' | 'diagnosis' | 'research' | 'service_improvement';
    granted: boolean;
    policyVersion: string;
    recordedAt: string;
  };
}

export interface SpecialistRequest {
  domain: AgriculturalDomain;
  evidence: EvidenceReference;
  imageUri: string;
  farmId: string;
  sessionId: string;
  cropContext?: AgriculturalFieldCase['cropContext'];
}

export interface SpecialistAdapter {
  readonly domain: AgriculturalDomain;
  readonly specialistId: string;
  identify(request: SpecialistRequest): Promise<SpecialistObservation>;
}

export function isValidConfidence(value: number): boolean {
  return Number.isFinite(value) && value >= 0 && value <= 1;
}

export function isValidGeoEvidence(value: GeoEvidence): boolean {
  return Number.isFinite(value.latitude)
    && value.latitude >= -90 && value.latitude <= 90
    && Number.isFinite(value.longitude)
    && value.longitude >= -180 && value.longitude <= 180
    && (value.accuracyM == null
      || (Number.isFinite(value.accuracyM) && value.accuracyM >= 0));
}

/** Validate specialist output before admitting it into a farm case. */
export function validateSpecialistObservation(
  observation: SpecialistObservation,
  knownEvidenceIds: ReadonlySet<string>,
): string[] {
  const errors: string[] = [];
  if (!observation.id.trim()) errors.push('Observation ID is required.');
  if (!observation.specialistId.trim()) errors.push('Specialist ID is required.');
  if (!observation.observedAt || Number.isNaN(Date.parse(observation.observedAt))) {
    errors.push('A valid observation timestamp is required.');
  }
  if (observation.predictions.some((item) => !isValidConfidence(item.confidence))) {
    errors.push('Prediction confidence must be between 0 and 1.');
  }
  if (observation.evidenceIds.length === 0) {
    errors.push('At least one evidence reference is required.');
  }
  for (const evidenceId of observation.evidenceIds) {
    if (!knownEvidenceIds.has(evidenceId)) errors.push('Unknown evidence reference: ' + evidenceId);
  }
  if (observation.status === 'identified'
    && observation.confirmation === 'visual_observation') {
    errors.push('Visual observation cannot be represented as a confirmed identification.');
  }
  return [...new Set(errors)];
}
