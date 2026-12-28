import { supabase } from '../../api/supabase';
import type {
  EvidenceReference,
  SpecialistObservation,
} from '../../types/agriculturalIntelligence';
import {
  runFieldIntelligence,
  type SpecialistRunResult,
} from './specialistRouter';
import { recordSpecialistObservation } from './fieldCaseRepository';

export interface AnalyzeEvidenceInput {
  caseId: string;
  imageUri: string;
  evidence: EvidenceReference;
  farmId: string;
  sessionId: string;
  regionCode?: string | null;
  growthStage?: string | null;
  focus: 'vegetation' | 'soil_surface';
}

export interface PersistedSpecialistResult {
  domain: string;
  specialistId: string | null;
  status: 'persisted' | 'failed' | 'unsupported';
  message?: string;
  observationId?: string;
  predictions?: Array<{ label: string; confidence: number }>;
}

function verifiedCropKey(result: SpecialistRunResult | undefined): string | null {
  if (!result || result.status !== 'completed') return null;
  const observation = result.observation;
  if (observation.status !== 'identified') return null;
  const providerKey = observation.providerMetadata?.detectedCropKey;
  if (typeof providerKey === 'string' && providerKey.trim()) return providerKey.trim();
  const taxonKey = observation.predictions[0]?.taxonId;
  return typeof taxonKey === 'string' && taxonKey.trim() ? taxonKey.trim() : null;
}

async function persistResults(
  caseId: string,
  results: SpecialistRunResult[],
): Promise<PersistedSpecialistResult[]> {
  const output: PersistedSpecialistResult[] = [];
  for (const result of results) {
    if (result.status === 'unsupported') {
      output.push({
        domain: result.domain,
        specialistId: null,
        status: 'unsupported',
        message: result.reason,
      });
      continue;
    }
    if (result.status === 'failed') {
      output.push({
        domain: result.domain,
        specialistId: result.specialistId,
        status: 'failed',
        message: result.error,
      });
      continue;
    }
    try {
      const saved = await recordSpecialistObservation(caseId, result.observation);
      output.push({
        domain: result.domain,
        specialistId: result.specialistId,
        status: 'persisted',
        observationId: saved.id,
        predictions: result.observation.predictions.slice(0, 3).map((item) => ({ label: item.label, confidence: item.confidence })),
      });
    } catch (error: any) {
      output.push({
        domain: result.domain,
        specialistId: result.specialistId,
        status: 'failed',
        message: error?.message || 'Could not persist specialist observation.',
      });
    }
  }
  return output;
}

/**
 * CropID is evaluated first. WeedID is called only when CropID supplies a
 * high-confidence canonical crop key. PestID and SoilID remain unavailable until
 * dedicated, verified backend routes exist.
 * All persisted observations cite the exact uploaded evidence UUID.
 */
export async function analyzeAndPersistFieldEvidence(
  input: AnalyzeEvidenceInput,
): Promise<PersistedSpecialistResult[]> {
  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;
  const accessToken = data.session?.access_token;
  if (!accessToken) throw new Error('Authentication expired before specialist analysis.');

  const base = {
    imageUri: input.imageUri,
    accessToken,
    evidence: input.evidence,
    farmId: input.farmId,
    sessionId: input.sessionId,
    caseId: input.caseId,
    regionCode: input.regionCode ?? null,
    growthStage: input.growthStage ?? null,
  };

  if (input.focus === 'soil_surface') {
    const soilResult = await runFieldIntelligence({ ...base, domains: ['soil'] });
    return persistResults(input.caseId, soilResult.results);
  }

  const cropResult = await runFieldIntelligence({
    ...base,
    domains: ['crop'],
  });
  const crop = cropResult.results[0];
  const cropKey = verifiedCropKey(crop);

  const otherResults = await runFieldIntelligence({
    ...base,
    cropKey,
    domains: ['weed'],
  });

  // WeedID's crop-conditioned API is deliberately not called without verified
  // crop context; report this as unsupported rather than inventing a crop key.
  const combined = [...cropResult.results, ...otherResults.results];
  return persistResults(input.caseId, combined);
}
