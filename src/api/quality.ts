import * as FileSystem from 'expo-file-system/legacy';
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
  viewTag: string = 'upper_blade',
): Promise<QualityCheckResult> {
  try {
    // Expo SDK 56+ replaces global fetch with expo/fetch (winter-fetch polyfill).
    // Its convertFormDataAsync rejects the RN { uri, name, type } part shape with
    // "Unsupported FormDataPart implementation" — client-side, before any request.
    // FileSystem.uploadAsync streams the file from disk via native URLSession
    // and completely bypasses the polyfill.
    const upload = await FileSystem.uploadAsync(
      API_BASE + '/quality-check',
      imageUri,
      {
        httpMethod: 'POST',
        uploadType: FileSystem.FileSystemUploadType.MULTIPART,
        fieldName: 'image',
        mimeType: 'image/jpeg',
        parameters: { view_tag: viewTag },
        headers: { Authorization: 'Bearer ' + token },
      },
    );

    // 404 = server hasn't deployed /quality-check yet — pass through
    if (upload.status === 404) return DEFAULT_OK;

    if (upload.status < 200 || upload.status >= 300) {
      throw new DiagnosisError(
        'Quality check failed: ' + (upload.body || ('HTTP ' + upload.status)),
        upload.status,
      );
    }

    return JSON.parse(upload.body) as QualityCheckResult;
  } catch (e) {
    if (e instanceof DiagnosisError) throw e;
    console.warn('[quality-check] failed:', e);
    return DEFAULT_OK;
  }
}
