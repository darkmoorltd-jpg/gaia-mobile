/**
 * UAIA Gate 3.1 — owner-scoped field-case and private evidence repository.
 *
 * This layer intentionally persists only verified specialist domains. Camera
 * capture consent is mandatory; research-training eligibility is snapshotted
 * server-side by the database trigger and is never inferred by this client.
 */
import * as FileSystem from 'expo-file-system/legacy';
import { supabase, SUPABASE_ANON_KEY, SUPABASE_URL } from '../../api/supabase';
import type {
  EvidenceModality,
  SpecialistObservation,
} from '../../types/agriculturalIntelligence';

export const FIELD_EVIDENCE_BUCKET = 'gaia-field-evidence';
const MAX_EVIDENCE_BYTES = 15 * 1024 * 1024;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export interface FieldCaseLocationConsent {
  granted: boolean;
  latitude?: number | null;
  longitude?: number | null;
  accuracyM?: number | null;
  capturedAt?: string | null;
}

export interface CreateFieldCaseInput {
  farmId: string;
  sessionId: string;
  cropContext?: Record<string, unknown>;
  captureConsentGranted: boolean;
  captureConsentVersion: string;
  location?: FieldCaseLocationConsent;
}

export interface FieldEvidenceInput {
  id: string;
  caseId: string;
  uri: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  modality: Extract<EvidenceModality, 'photo' | 'video_frame'>;
  capturedAt: string;
  frameIndex?: number | null;
  quality?: Record<string, unknown>;
  location?: {
    latitude: number;
    longitude: number;
    accuracyM?: number | null;
    capturedAt: string;
  } | null;
  sha256Hex?: string | null;
}

function assertUuid(value: string, label: string): void {
  if (!UUID_RE.test(value)) throw new Error(`${label} must be a UUID.`);
}

async function requireSession() {
  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;
  const session = data.session;
  if (!session?.user?.id || !session.access_token) {
    throw new Error('Sign in before creating or uploading a field case.');
  }
  return session;
}

function validateLocation(location?: FieldCaseLocationConsent) {
  if (!location?.granted) return null;
  const { latitude, longitude, accuracyM, capturedAt } = location;
  if (!Number.isFinite(latitude) || latitude! < -90 || latitude! > 90
    || !Number.isFinite(longitude) || longitude! < -180 || longitude! > 180) {
    throw new Error('Location consent was granted, but the GPS coordinates are invalid.');
  }
  if (accuracyM != null && (!Number.isFinite(accuracyM) || accuracyM < 0)) {
    throw new Error('GPS accuracy must be a non-negative number.');
  }
  if (!capturedAt || Number.isNaN(Date.parse(capturedAt))) {
    throw new Error('A valid GPS capture timestamp is required.');
  }
  return {
    location_consent_granted: true,
    location_lat: latitude,
    location_lon: longitude,
    location_accuracy_m: accuracyM ?? null,
    location_captured_at: capturedAt,
  };
}

/** Create a case only for a farm owned by the signed-in farmer. */
export async function createFieldCase(input: CreateFieldCaseInput) {
  assertUuid(input.farmId, 'Farm ID');
  assertUuid(input.sessionId, 'Session ID');
  if (input.captureConsentGranted !== true) {
    throw new Error('You must explicitly agree to field image capture before starting.');
  }
  if (!input.captureConsentVersion?.trim()) {
    throw new Error('A capture consent policy version is required.');
  }

  const session = await requireSession();
  const { data: farm, error: farmError } = await supabase
    .from('farmer_farms')
    .select('id,farmer_user_id,name,boundary_status')
    .eq('id', input.farmId)
    .eq('farmer_user_id', session.user.id)
    .maybeSingle();
  if (farmError) throw farmError;
  if (!farm) throw new Error('This farm is not owned by the signed-in account.');

  const locationFields = validateLocation(input.location);
  const { data, error } = await supabase
    .from('gaia_field_cases')
    .insert({
      owner_user_id: session.user.id,
      farm_id: input.farmId,
      session_id: input.sessionId,
      crop_context: input.cropContext ?? {},
      capture_consent_granted: true,
      capture_consent_version: input.captureConsentVersion,
      ...(locationFields ?? {
        location_consent_granted: false,
      }),
    })
    .select('id,owner_user_id,farm_id,session_id,status,research_training_eligible,created_at')
    .single();
  if (error) throw error;
  return { ...data, farm_name: farm.name, boundary_status: farm.boundary_status };
}

/**
 * Upload to the private bucket first, then append its ledger row. If the row
 * insert fails, attempt to remove the uploaded object so it is not orphaned.
 */
export async function uploadFieldEvidence(input: FieldEvidenceInput) {
  assertUuid(input.caseId, 'Case ID');
  assertUuid(input.id, 'Evidence ID');
  if (!input.uri) throw new Error('A local evidence file URI is required.');
  if (!input.capturedAt || Number.isNaN(Date.parse(input.capturedAt))) {
    throw new Error('Evidence capture timestamp is invalid.');
  }
  if (input.location) {
    if (!Number.isFinite(input.location.latitude) || input.location.latitude < -90
      || input.location.latitude > 90 || !Number.isFinite(input.location.longitude)
      || input.location.longitude < -180 || input.location.longitude > 180) {
      throw new Error('Evidence GPS coordinates are invalid.');
    }
  }

  const session = await requireSession();
  const info = await FileSystem.getInfoAsync(input.uri);
  if (!info.exists || !info.size || info.size <= 0 || info.size > MAX_EVIDENCE_BYTES) {
    throw new Error('Evidence file is missing, empty, or exceeds the 15 MB limit.');
  }

  const extension = input.mimeType === 'image/png' ? 'png'
    : input.mimeType === 'image/webp' ? 'webp' : 'jpg';
  const objectPath = `${session.user.id}/${input.caseId}/${input.id}.${extension}`;
  const encodedPath = objectPath.split('/').map(encodeURIComponent).join('/');
  const upload = await FileSystem.uploadAsync(
    `${SUPABASE_URL}/storage/v1/object/${FIELD_EVIDENCE_BUCKET}/${encodedPath}`,
    input.uri,
    {
      httpMethod: 'POST',
      uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
      headers: {
        Authorization: `Bearer ${session.access_token}`,
        apikey: SUPABASE_ANON_KEY,
        'Content-Type': input.mimeType,
        'x-upsert': 'false',
      },
    },
  );
  if (upload.status < 200 || upload.status >= 300) {
    throw new Error(`Private evidence upload failed (${upload.status}).`);
  }

  const { data, error } = await supabase.from('gaia_field_evidence').insert({
    id: input.id,
    case_id: input.caseId,
    owner_user_id: session.user.id,
    bucket_id: FIELD_EVIDENCE_BUCKET,
    object_path: objectPath,
    modality: input.modality,
    mime_type: input.mimeType,
    byte_size: info.size,
    sha256_hex: input.sha256Hex ?? null,
    captured_at: input.capturedAt,
    frame_index: input.frameIndex ?? null,
    quality: input.quality ?? {},
    latitude: input.location?.latitude ?? null,
    longitude: input.location?.longitude ?? null,
    accuracy_m: input.location?.accuracyM ?? null,
    location_captured_at: input.location?.capturedAt ?? null,
  }).select('id,case_id,object_path,captured_at,frame_index,quality').single();

  if (error) {
    const cleanup = await supabase.storage.from(FIELD_EVIDENCE_BUCKET).remove([objectPath]);
    if (cleanup.error) {
      console.warn('[UAIA] Uploaded object cleanup failed after ledger insert error:', cleanup.error.message);
    }
    throw error;
  }
  return data;
}

/** Append a verified specialist observation linked to evidence in this case. */
export async function recordSpecialistObservation(
  caseId: string,
  observation: SpecialistObservation,
) {
  assertUuid(caseId, 'Case ID');
  const supported: Record<string, string> = {
    crop: 'CropID',
    weed: 'WeedID',
  };
  if (supported[observation.domain] !== observation.specialistId) {
    throw new Error('This specialist/domain pair is not enabled for field-case persistence.');
  }
  if (!observation.evidenceIds.length || observation.evidenceIds.some(id => !UUID_RE.test(id))) {
    throw new Error('Specialist observations must reference valid evidence UUIDs.');
  }
  if (observation.predictions.some(p =>
    !Number.isFinite(p.confidence) || p.confidence < 0 || p.confidence > 1
  )) {
    throw new Error('Specialist prediction confidence must be between 0 and 1.');
  }

  if (!observation.inferenceReceipt || !observation.inferenceResult) {
    throw new Error('A signed server inference receipt is required. Direct client observation writes are disabled.');
  }
  const session = await requireSession();
  const response = await fetch('https://gaia-api-xuly.onrender.com/uaia/observations/ingest', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + session.access_token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ receipt: observation.inferenceReceipt, result_canonical: observation.inferenceResult }),
  });
  let payload: any = {};
  try { payload = await response.json(); } catch {}
  if (!response.ok || payload.ok !== true || !payload.observation?.id) {
    throw new Error(payload.detail || 'Trusted inference ingestion failed. Rerun the specialist analysis for a fresh receipt.');
  }
  if (payload.observation.case_id !== caseId || payload.observation.owner_user_id !== session.user.id
    || !observation.evidenceIds.includes(payload.observation.evidence_ids?.[0])) {
    throw new Error('Trusted ingestion returned mismatched case/evidence ownership.');
  }
  return { id: payload.observation.id, case_id: payload.observation.case_id, domain: payload.observation.domain,
    specialist_id: payload.observation.specialist_id, status: payload.observation.status, observed_at: payload.observation.observed_at };
}

export async function closeFieldCase(
  caseId: string,
  status: 'completed' | 'failed' | 'abandoned',
) {
  assertUuid(caseId, 'Case ID');
  const session = await requireSession();
  const { data, error } = await supabase
    .from('gaia_field_cases')
    .update({ status, ...(status === 'completed' ? { completed_at: new Date().toISOString() } : {}) })
    .eq('id', caseId)
    .eq('owner_user_id', session.user.id)
    .eq('status', 'capturing')
    .select('id,status,completed_at')
    .single();
  if (error) throw error;
  return data;
}
