import * as FileSystem from 'expo-file-system/legacy';
import { modelFor } from '../store/settings';
import { saveScan } from '../utils/saveScan';
import { resolveLanguage } from '../utils/language';

const API_BASE = 'https://gaia-api-xuly.onrender.com';

export interface Prediction {
  label: string;
  confidence: number;
}

export interface L5Evidence {
  card_id: string;
  evidence_for: string[];
  evidence_against: string[];
  match_score: number;
  evidence_sources?: Array<{ source_id?: string; title?: string; url?: string; citation?: string }>;
}

export interface L5SafetyFlag {
  type: 'mycotoxin' | 'quarantine' | 'notifiable' | 'misdiagnosis_risk';
  severity: 'low' | 'medium' | 'high';
  message: string;
}

export interface L5Analysis {
  differential: L5Evidence[];
  best_candidate_id: string;
  confidence_delta: number;
  safety_flags: L5SafetyFlag[];
  lab_confirmation_required: boolean;
  reasoning: string;
  model: string;
  elapsed_ms: number;
}

export interface DiagnosisResult {
  predictions: Prediction[];
  top: Prediction;
  model: string;
  processingMs: number;
  scansRemaining?: number;
  gradcam_image?: string | null;
  top_class_index?: number;
  recommendations?: string | null;
  l5_analysis?: L5Analysis;
  l4_candidate_pack?: { candidates?: Array<{ card_id: string; common_name?: string; category?: string; evidence_status?: string; quarantine_flag?: boolean; discriminators?: { for_traits?: unknown[]; against_traits?: unknown[]; lab_confirm?: unknown }; source_refs?: unknown[]; sources?: unknown[] }> };
  diagnostic_status?: 'provisional_triage' | 'diagnostic_allowed';
  diagnostic_message?: string | null;
  diagnostic_release_gate?: Record<string, unknown>;
  capture_quality?: { organ?: string; sharpness?: number; width?: number; height?: number; limitations?: string[] };
  recommended_capture_views?: string[];
  model_provenance?: Record<string, unknown>;
}

export class DiagnosisError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export interface DiagnoseContext {
  scanType?: 'crop' | 'pest' | 'soil' | 'livestock' | 'video' | 'image-qa';
  crop?: string;
  animal?: string;
  notes?: string;
  saveToHistory?: boolean;
}

export async function diagnose(
  imageUri: string,
  modelKey: string,
  token: string,
  opts?: { growthStage?: string; viewTag?: string; cropHint?: string; regionCode?: string },
  context: DiagnoseContext = {},
): Promise<DiagnosisResult> {
  if (!token) throw new DiagnosisError('Not authenticated', 401);
  try {
    const res = await FileSystem.uploadAsync(API_BASE + '/diagnose', imageUri, {
      httpMethod: 'POST',
      uploadType: FileSystem.FileSystemUploadType.MULTIPART,
      fieldName: 'image',
      mimeType: 'image/jpeg',
      headers: { Authorization: 'Bearer ' + token },
      parameters: {
        language: resolveLanguage(),
        model: modelFor(modelKey),
        crop_hint: opts?.cropHint || modelKey,
        view_tag: opts?.viewTag || 'upper_blade',
        growth_stage: opts?.growthStage || '',
        region_code: opts?.regionCode || '',
      },
    });
    if (res.status < 200 || res.status >= 300) {
      let msg = 'Diagnosis failed';
      try { const body = JSON.parse(res.body); msg = body.error || body.detail?.message || body.detail?.quality?.reason || body.message || msg; } catch (e) {}
      throw new DiagnosisError(msg, res.status);
    }
    return JSON.parse(res.body) as DiagnosisResult;
  } catch (e: any) {
    if (e instanceof DiagnosisError) throw e;
    throw new DiagnosisError(e?.message || 'Network error', 0);
  }
}

export async function warmupModel(modelKey: string, _token: string) {
  const r = await fetch(API_BASE + '/models');
  const d = await r.json();
  return (d.models || []).includes(modelKey);
}