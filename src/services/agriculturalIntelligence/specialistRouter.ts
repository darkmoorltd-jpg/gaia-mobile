/**
 * GAIA field intelligence router.
 *
 * Dispatches explicit specialist requests to verified adapters only. It does
 * not infer unsupported capabilities or turn service failures into negatives.
 */
import type {
  AgriculturalDomain,
  EvidenceReference,
  SpecialistObservation,
} from '../../types/agriculturalIntelligence';
import {
  getVerifiedFieldSpecialists,
  type FieldSpecialistRequest,
} from './specialistAdapters';

export interface FieldIntelligenceRequest extends Omit<FieldSpecialistRequest, 'evidence'> {
  evidence: EvidenceReference;
  domains: AgriculturalDomain[];
}

export type SpecialistRunResult =
  | {
      domain: AgriculturalDomain;
      specialistId: string;
      status: 'completed';
      observation: SpecialistObservation;
    }
  | {
      domain: AgriculturalDomain;
      specialistId: string;
      status: 'failed';
      error: string;
      httpStatus: number;
    }
  | {
      domain: AgriculturalDomain;
      specialistId: string | null;
      status: 'unsupported';
      reason: string;
    };

export interface FieldIntelligenceResult {
  evidenceId: string;
  requestedDomains: AgriculturalDomain[];
  results: SpecialistRunResult[];
  completed: number;
  failed: number;
  unsupported: number;
}

export async function runFieldIntelligence(
  request: FieldIntelligenceRequest,
): Promise<FieldIntelligenceResult> {
  const domains = [...new Set(request.domains)];
  const adapters = getVerifiedFieldSpecialists();
  const byDomain = new Map(adapters.map((adapter) => [adapter.domain, adapter]));

  const results = await Promise.all(domains.map(async (domain): Promise<SpecialistRunResult> => {
    const adapter = byDomain.get(domain);
    if (!adapter) {
      return {
        domain,
        specialistId: null,
        status: 'unsupported',
        reason: 'No verified video-frame adapter is registered for this specialist.',
      };
    }
    if (domain === 'weed' && !request.cropKey) {
      return {
        domain,
        specialistId: adapter.specialistId,
        status: 'unsupported',
        reason: 'WeedID requires a verified cultivated-crop key; CropID did not provide one for this evidence.',
      };
    }

    try {
      const observation = await adapter.identify(request);
      return {
        domain,
        specialistId: adapter.specialistId,
        status: 'completed',
        observation,
      };
    } catch (error: any) {
      return {
        domain,
        specialistId: adapter.specialistId,
        status: 'failed',
        error: error?.message || 'Specialist request failed.',
        httpStatus: Number.isFinite(error?.status) ? error.status : 0,
      };
    }
  }));

  return {
    evidenceId: request.evidence.id,
    requestedDomains: domains,
    results,
    completed: results.filter((item) => item.status === 'completed').length,
    failed: results.filter((item) => item.status === 'failed').length,
    unsupported: results.filter((item) => item.status === 'unsupported').length,
  };
}
