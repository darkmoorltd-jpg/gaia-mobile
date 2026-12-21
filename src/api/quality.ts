// ============================================================
// L1 QUALITY GATE — client
// Calls /quality-check before the main /diagnose to save scans.
// ============================================================

import { DiagnosisError } from './models';
import type { QualityCheckResult } from '../utils/cascadePolicy';

const API_BASE = 'https://gaia-api-xuly.onrender.com';

const DEFAULT_OK: QualityCheckResult = {
  ok: true,
  sharpness: 0,
  exposure_mean: 0,
  exposure_std: 0,
  width: 0,
  height: 0,
  issues: [],
  coaching: [],
  reason: null,
};

export async function qualityCheck(
  imageUri: string,
  token: string,
): Promise<QualityCheckResult> {
  try {
    const form = new FormData();
    form.append('image', {
      uri: imageUri,
      name: 'photo.jpg',
      type: 'image/jpeg',
    } as any);

    const resp = await fetch(API_BASE + '/quality-check', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token },
      body: form,
    });

    // If endpoint doesn't exist (old API), pass through — don't block the user
    if (resp.status === 404) {
      return DEFAULT_OK;
    }

    if (!resp.ok) {
      const body = await resp.text().catch(() => '');
      throw new DiagnosisError(
        'Quality check failed: ' + (body || `HTTP ${resp.status}`),
        resp.status,
      );
    }

    const data = (await resp.json()) as QualityCheckResult;
    return data;
  } catch (e) {
    if (e instanceof DiagnosisError) throw e;

    // Network error — do NOT block. Let the main scan fail on its own terms.
    // Returning ok:true here means the user sees the real diagnosis error
    // (which will be "offline queue" if truly disconnected) rather than a
    // misleading quality-gate error.
    console.warn('[quality-check] failed:', e);
    return DEFAULT_OK;
  }
}
