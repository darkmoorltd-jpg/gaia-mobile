/**
 * Verified GAIA specialist adapters for field/video workflows.
 *
 * These adapters call existing authenticated production API contracts.
 * Unsupported domains are intentionally not registered: do not substitute a
 * generic model and label it CropID/WeedID/DiseaseID.
 */
import * as FileSystem from 'expo-file-system/legacy';
import type {
  AgriculturalDomain,
  EvidenceReference,
  SpecialistObservation,
  SpecialistPrediction,
  SpecialistModelProvenance,
} from '../../types/agriculturalIntelligence';

const API_BASE = 'https://gaia-api-xuly.onrender.com';

export interface FieldSpecialistRequest {
  imageUri: string;
  accessToken: string;
  evidence: EvidenceReference;
  farmId: string;
  sessionId: string;
  caseId: string;
  cropKey?: string | null;
  growthStage?: string | null;
  regionCode?: string | null;
  latitude?: number | null;
  longitude?: number | null;
}

export interface FieldSpecialistAdapter {
  readonly domain: AgriculturalDomain;
  readonly specialistId: string;
  identify(request: FieldSpecialistRequest): Promise<SpecialistObservation>;
}

export class SpecialistAdapterError extends Error {
  readonly status: number;
  readonly specialistId: string;

  constructor(message: string, status: number, specialistId: string) {
    super(message);
    this.name = 'SpecialistAdapterError';
    this.status = status;
    this.specialistId = specialistId;
  }
}

function requireAuth(request: FieldSpecialistRequest, specialistId: string) {
  if (!request.accessToken) {
    throw new SpecialistAdapterError('Authentication is required.', 401, specialistId);
  }
  if (!request.imageUri) {
    throw new SpecialistAdapterError('A field image is required.', 400, specialistId);
  }
  if (!request.evidence?.id) {
    throw new SpecialistAdapterError('Evidence reference is required.', 400, specialistId);
  }
}


function readModelProvenance(value: unknown): SpecialistModelProvenance {
  const raw = value && typeof value === 'object' ? value as Record<string, unknown> : {};
  const artifact = typeof raw.artifact_sha256 === 'string' ? raw.artifact_sha256.toLowerCase() : null;
  const fingerprint = typeof raw.fingerprint === 'string' ? raw.fingerprint : null;
  const configVersion = typeof raw.config_version === 'string' ? raw.config_version : null;
  const provider = typeof raw.provider === 'string' ? raw.provider : null;
  const modelId = typeof raw.model_id === 'string' ? raw.model_id : null;
  const verified = raw.status === 'verified'
    && !!artifact && /^[0-9a-f]{64}$/.test(artifact)
    && !!fingerprint && /^sha256:[0-9a-f]{64}$/.test(fingerprint)
    && !!configVersion && !!provider && !!modelId
    && raw.fingerprint_algorithm === 'sha256-canonical-lines-v1';
  const limitations = Array.isArray(raw.limitations)
    ? raw.limitations.filter((item): item is string => typeof item === 'string')
    : [];
  return {
    schemaVersion: typeof raw.schema_version === 'string' ? raw.schema_version : '1.0',
    status: verified ? 'verified' : 'unverifiable',
    provider,
    modelId,
    apiBuildSha: typeof raw.api_build_sha === 'string' ? raw.api_build_sha : null,
    artifactSha256: verified ? artifact : null,
    configVersion,
    fingerprint: verified ? fingerprint : null,
    fingerprintAlgorithm: verified && typeof raw.fingerprint_algorithm === 'string'
      ? raw.fingerprint_algorithm : null,
    limitations: verified ? limitations : [
      ...limitations,
      'Immutable model artifact provenance is unavailable; excluded from strict longitudinal comparison.',
    ],
  };
}

function confidence01(value: unknown, scale: 'fraction' | 'percent' = 'fraction'): number {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return 0;
  const normalized = scale === 'percent' ? numeric / 100 : numeric;
  return Math.max(0, Math.min(1, normalized));
}

function prediction(
  label: unknown,
  confidence: unknown,
  scale: 'fraction' | 'percent' = 'fraction',
  extra: Partial<SpecialistPrediction> = {},
): SpecialistPrediction | null {
  if (typeof label !== 'string' || !label.trim()) return null;
  return {
    label: label.trim(),
    confidence: confidence01(confidence, scale),
    ...extra,
  };
}

function observation(
  request: FieldSpecialistRequest,
  domain: AgriculturalDomain,
  specialistId: string,
  status: SpecialistObservation['status'],
  predictions: SpecialistPrediction[],
  options: {
    confirmation?: SpecialistObservation['confirmation'];
    modelProvenance?: SpecialistModelProvenance | null;
    limitations?: string[];
    providerMetadata?: SpecialistObservation['providerMetadata'];
    cropName?: string | null;
    inferenceReceipt?: string | null;
    inferenceResult?: Record<string, unknown> | null;
  } = {},
): SpecialistObservation {
  return {
    id: `${request.sessionId}:${request.evidence.id}:${specialistId}`,
    domain,
    specialistId,
    specialistVersion: options.modelProvenance?.status === 'verified'
      ? options.modelProvenance.fingerprint : null,
    modelProvenance: options.modelProvenance ?? null,
    inferenceReceipt: options.inferenceReceipt ?? null,
    inferenceResult: options.inferenceResult ?? null,
    status,
    predictions,
    evidenceIds: [request.evidence.id],
    observedAt: request.evidence.capturedAt,
    cropContext: options.cropName || request.cropKey || request.growthStage
      ? {
          cropId: request.cropKey ?? null,
          cropName: options.cropName ?? null,
          growthStage: request.growthStage ?? null,
        }
      : null,
    confirmation: options.confirmation ?? 'specialist_model_candidate',
    limitations: options.limitations ?? [],
    providerMetadata: {
      apiBase: API_BASE,
      farmId: request.farmId,
      sessionId: request.sessionId,
      ...options.providerMetadata,
    },
  };
}

async function uploadMultipart(
  path: string,
  request: FieldSpecialistRequest,
  parameters: Record<string, string>,
  specialistId: string,
): Promise<any> {
  requireAuth(request, specialistId);
  let response: FileSystem.FileSystemUploadResult;
  try {
    response = await FileSystem.uploadAsync(API_BASE + path, request.imageUri, {
      httpMethod: 'POST',
      uploadType: FileSystem.FileSystemUploadType.MULTIPART,
      fieldName: 'image',
      mimeType: 'image/jpeg',
      headers: { Authorization: 'Bearer ' + request.accessToken },
      parameters,
    });
  } catch (error: any) {
    throw new SpecialistAdapterError(
      error?.message || 'Could not reach the specialist service.',
      0,
      specialistId,
    );
  }

  let body: any = {};
  try { body = JSON.parse(response.body || '{}'); } catch {}
  if (response.status < 200 || response.status >= 300) {
    const detail = typeof body.detail === 'string'
      ? body.detail
      : body.detail?.error || body.error || body.message;
    throw new SpecialistAdapterError(
      detail || `${specialistId} request failed.`,
      response.status,
      specialistId,
    );
  }
  return body;
}

/**
 * CropID: botanical species identification followed by GAIA's canonical crop
 * identity resolver. The backend only marks the top supported crop as high
 * confidence when its botanical score is >= 0.65.
 */
export const cropIdAdapter: FieldSpecialistAdapter = {
  domain: 'crop',
  specialistId: 'CropID',
  async identify(request) {
    const body = await uploadMultipart(
      '/identify-crop',
      request,
      { organ: 'auto', case_id: request.caseId, evidence_id: request.evidence.id },
      'CropID',
    );
    const suggestions = Array.isArray(body.suggestions) ? body.suggestions : [];
    const predictions = suggestions.map((item: any) => prediction(
      item.common_name || item.scientific_name,
      item.score,
      'fraction',
      {
        scientificName: item.scientific_name || null,
        taxonId: item.crop_key || null,
      },
    )).filter(Boolean) as SpecialistPrediction[];
    const top = predictions[0];
    const supported = suggestions[0]?.supported === true;
    const identified = body.ok === true && body.is_plant === true
      && supported && body.confidence_level === 'high' && !!top;
    return observation(
      request, 'crop', 'CropID',
      identified ? 'identified' : top ? 'candidate' : 'insufficient_evidence',
      predictions,
      {
        modelProvenance: readModelProvenance(body.model_provenance),
        inferenceReceipt: typeof body.inference_receipt === 'string' ? body.inference_receipt : null,
        inferenceResult: Object.fromEntries(Object.entries(body).filter(([key]) => key !== 'inference_receipt')),
        limitations: identified ? [] : [
          'The botanical candidate is not yet a high-confidence canonical crop match.',
          'Confirm the crop identity in the field before using it as farm inventory.',
        ],
        providerMetadata: {
          endpoint: '/identify-crop',
          confidenceLevel: body.confidence_level || 'unknown',
          detectedCropKey: body.detected_crop_key || null,
        },
      },
    );
  },
};

/**
 * WeedID: uses the dedicated crop-conditioned WeedID workflow, including its
 * knowledge bundle and saved scan record. A crop key is mandatory because
 * weed relevance and management depend on the cultivated crop.
 */
export const weedIdAdapter: FieldSpecialistAdapter = {
  domain: 'weed',
  specialistId: 'WeedID',
  async identify(request) {
    if (!request.cropKey) {
      throw new SpecialistAdapterError(
        'Select or verify the cultivated crop before running WeedID.',
        422,
        'WeedID',
      );
    }
    const parameters: Record<string, string> = {
      crop_key: request.cropKey,
      idempotency_key: `video_${request.sessionId}_${request.evidence.id}`,
      case_id: request.caseId,
      evidence_id: request.evidence.id,
    };
    if (request.regionCode) parameters.region_code = request.regionCode;
    if (request.growthStage) parameters.growth_stage = request.growthStage;
    if (request.latitude != null) parameters.latitude = String(request.latitude);
    if (request.longitude != null) parameters.longitude = String(request.longitude);

    const body = await uploadMultipart('/weed/diagnose', request, parameters, 'WeedID');
    const top = prediction(
      body.common_name || body.weed_name || body.top_species_label || body.scientific_name,
      body.confidence,
      'percent',
      {
        scientificName: body.scientific_name || null,
        taxonId: body.top_species_id || null,
      },
    );
    const alternatives = Array.isArray(body.alternatives)
      ? body.alternatives.map((item: any) => prediction(
          item.label, item.confidence, 'percent', { taxonId: item.species_id || null },
        )).filter(Boolean) as SpecialistPrediction[]
      : [];
    const predictions = [...(top ? [top] : []), ...alternatives];
    const identified = body.identification_status === 'confident'
      && !!body.top_species_id && !!top;
    const status: SpecialistObservation['status'] = identified
      ? 'identified'
      : body.identification_status === 'no_weed_detected'
        ? 'not_detected'
        : predictions.length ? 'candidate' : 'insufficient_evidence';
    return observation(request, 'weed', 'WeedID', status, predictions, {
      modelProvenance: readModelProvenance(body.model_provenance),
      inferenceReceipt: typeof body.inference_receipt === 'string' ? body.inference_receipt : null,
      inferenceResult: Object.fromEntries(Object.entries(body).filter(([key]) => key !== 'inference_receipt')),
      limitations: identified ? [] : [
        body.identification_note || 'Weed species could not be confirmed from this frame.',
        'A single frame does not quantify weed coverage or farm-wide infestation.',
      ],
      providerMetadata: {
        endpoint: '/weed/diagnose',
        scanId: body.scan_id || null,
        identificationStatus: body.identification_status || 'unknown',
        threat: body.threat ? JSON.stringify(body.threat) : null,
        processingMs: body.processing_ms ?? null,
      },
    });
  },
};

/**
 * PestID and SoilID intentionally have no active adapters.
 *
 * The currently inspected POST /diagnose implementation is a crop-contextual
 * L4/L5 differential pipeline. Its "model" form field is used as an effective
 * crop key, not as a pest_102class or soil_11class model selector. Calling it
 * from these adapters would mislabel crop/disease candidates as PestID/SoilID.
 * Keep both domains fail-closed until dedicated backend routes are implemented.
 */
/**
 * Only verified and callable adapters are exported. DiseaseID, AnimalID,
 * AquacultureID and ClimateID remain unavailable to this video-frame router
 * until their image/frame request contracts are verified and suitable.
 */
export const VERIFIED_FIELD_SPECIALISTS: readonly FieldSpecialistAdapter[] = [
  cropIdAdapter,
  weedIdAdapter,
];

export function getVerifiedFieldSpecialists(): readonly FieldSpecialistAdapter[] {
  return VERIFIED_FIELD_SPECIALISTS;
}
