import * as FileSystem from 'expo-file-system/legacy';

const API_BASE = (process.env.EXPO_PUBLIC_GAIA_API_BASE_URL || 'https://gaia-api-xuly.onrender.com').replace(/\/$/, '');

export type DiagnosticCaseImage = {
  image_id: string;
  case_id: string;
  view_tag: string;
  organ: string;
  sha256: string;
  quality: Record<string, unknown>;
};

export type DiagnosticCaseAnalysis = {
  case_id: string;
  status: 'needs_more_evidence' | 'abstained' | 'completed';
  diagnostic_status: 'provisional_triage' | 'diagnostic_allowed';
  message: string;
  required_views?: string[];
  retake_views?: string[];
  available_views?: string[];
  image_count?: number;
  candidates?: any[];
  structured_differentials?: any;
  visual_evidence?: Array<{
    card_id: string;
    common_name?: string;
    evidence_status?: string;
    supporting_evidence: Array<{ view_tag: string; observation: string }>;
    contradicting_evidence: Array<{ view_tag: string; observation: string }>;
    views_assessed: string[];
    source_refs?: any[];
  }>;
  per_view_analysis?: any[];
  diagnostic_results?: any[];
  release_gate?: Record<string, unknown>;
  score_semantics?: string;
  scans_remaining?: number | null;
  analysis_version?: string;
  yam_species?: string | null;
};

async function readJson<T>(response: any): Promise<T> {
  const body = await response.text();
  let parsed: any = {};
  try { parsed = body ? JSON.parse(body) : {}; } catch {}
  if (!response.ok) {
    const detail = parsed.detail;
    const message = typeof detail === 'string' ? detail : detail?.message || parsed.message || 'Diagnostic case request failed';
    throw new Error(message);
  }
  return parsed as T;
}

export async function createDiagnosticCase(
  token: string,
  cropKey: string,
  growthStage?: string,
  regionCode?: string,
  yamSpecies?: string,
): Promise<{ case_id: string; status: string; crop_key: string; yam_species?: string | null }> {
  const form = new FormData();
  form.append('crop_key', cropKey === 'pearl_millet' ? 'millet' : cropKey);
  if (growthStage) form.append('growth_stage', growthStage);
  if (regionCode) form.append('region_code', regionCode);
  if (yamSpecies) form.append('yam_species', yamSpecies);
  const response = await fetch(API_BASE + '/diagnostic-cases', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + token },
    body: form,
  });
  return readJson(response);
}

export async function addDiagnosticCaseImage(
  token: string,
  caseId: string,
  imageUri: string,
  viewTag: string,
): Promise<DiagnosticCaseImage> {
  const extension = imageUri.split('?')[0].split('.').pop()?.toLowerCase();
  const mimeType = extension === 'png' ? 'image/png' : extension === 'webp' ? 'image/webp' : 'image/jpeg';
  const response = await FileSystem.uploadAsync(
    API_BASE + '/diagnostic-cases/' + encodeURIComponent(caseId) + '/images',
    imageUri,
    {
      httpMethod: 'POST',
      uploadType: FileSystem.FileSystemUploadType.MULTIPART,
      fieldName: 'image',
      mimeType,
      headers: { Authorization: 'Bearer ' + token },
      parameters: { view_tag: viewTag },
    },
  );
  if (response.status < 200 || response.status >= 300) {
    let message = 'Could not attach image to diagnostic case';
    try {
      const body = JSON.parse(response.body);
      message = typeof body.detail === 'string' ? body.detail : body.detail?.message || body.message || message;
    } catch {}
    throw new Error(message);
  }
  return JSON.parse(response.body) as DiagnosticCaseImage;
}

export async function analyzeDiagnosticCase(
  token: string,
  caseId: string,
): Promise<DiagnosticCaseAnalysis> {
  const response = await fetch(API_BASE + '/diagnostic-cases/' + encodeURIComponent(caseId) + '/analyze', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + token },
  });
  return readJson(response);
}

export async function getDiagnosticCase(token: string, caseId: string): Promise<any> {
  const response = await fetch(API_BASE + '/diagnostic-cases/' + encodeURIComponent(caseId), {
    headers: { Authorization: 'Bearer ' + token },
  });
  return readJson(response);
}

export type DiagnosticFieldContext = {
  field_pattern?: string;
  soil_test?: string;
  tissue_test?: string;
  soil_ph?: string;
  weather_history?: string;
  irrigation_or_waterlogging_history?: string;
  fertilizer_history?: string;
  herbicide_or_spray_history?: string;
  management_notes?: string;
};

export async function updateDiagnosticCaseContext(
  token: string,
  caseId: string,
  fieldContext: DiagnosticFieldContext,
): Promise<{ case_id: string; field_context: DiagnosticFieldContext; status: string }> {
  const response = await fetch(API_BASE + '/diagnostic-cases/' + encodeURIComponent(caseId) + '/context', {
    method: 'PATCH',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify(fieldContext),
  });
  return readJson(response);
}
