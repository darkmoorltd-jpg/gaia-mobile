import * as FileSystem from 'expo-file-system/legacy';
import * as ImageManipulator from 'expo-image-manipulator';
import jpeg from 'jpeg-js';

export interface FrameQuality {
  accepted: boolean;
  blurScore: number;
  exposureScore: number;
  glareDetected: boolean;
  notes: string[];
  sampledWidth: number;
  sampledHeight: number;
}

const SAMPLE_WIDTH = 320;
const MIN_LAPLACIAN_VARIANCE = 45;
const MAX_CLIPPED_FRACTION = 0.22;
const MAX_DARK_FRACTION = 0.48;

function base64ToBytes(base64: string): Uint8Array {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const clean = base64.replace(/[^A-Za-z0-9+/]/g, '');
  const output = new Uint8Array(Math.floor(clean.length * 3 / 4));
  let out = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const a = alphabet.indexOf(clean[i]);
    const b = alphabet.indexOf(clean[i + 1]);
    const c = alphabet.indexOf(clean[i + 2]);
    const d = alphabet.indexOf(clean[i + 3]);
    const n = (a << 18) | (b << 12) | ((c < 0 ? 0 : c) << 6) | (d < 0 ? 0 : d);
    if (out < output.length) output[out++] = (n >> 16) & 255;
    if (clean[i + 2] !== '=') output[out++] = (n >> 8) & 255;
    if (clean[i + 3] !== '=') output[out++] = n & 255;
  }
  return output.subarray(0, out);
}

function luminance(data: Uint8Array, index: number): number {
  return 0.2126 * data[index] + 0.7152 * data[index + 1] + 0.0722 * data[index + 2];
}

/**
 * Computes conservative image-quality signals on a 320px-wide JPEG derivative.
 * These are capture-quality heuristics, not disease confidence or diagnosis.
 */
export async function assessFrameQuality(uri: string): Promise<FrameQuality> {
  const derivative = await ImageManipulator.manipulateAsync(
    uri,
    [{ resize: { width: SAMPLE_WIDTH } }],
    { compress: 0.55, format: ImageManipulator.SaveFormat.JPEG, base64: true },
  );
  if (!derivative.base64) throw new Error('Could not create a frame-quality preview.');
  const decoded = jpeg.decode(base64ToBytes(derivative.base64), { useTArray: true });
  const { width, height, data } = decoded;
  if (width < 3 || height < 3) throw new Error('Frame is too small for quality assessment.');

  let sum = 0;
  let sumSquares = 0;
  let count = 0;
  let clipped = 0;
  let dark = 0;
  let glare = 0;

  // Sample interior pixels; use the 4-neighbour Laplacian as a blur proxy.
  for (let y = 1; y < height - 1; y += 2) {
    for (let x = 1; x < width - 1; x += 2) {
      const i = (y * width + x) * 4;
      const center = luminance(data, i);
      const left = luminance(data, i - 4);
      const right = luminance(data, i + 4);
      const up = luminance(data, i - width * 4);
      const down = luminance(data, i + width * 4);
      const lap = left + right + up + down - 4 * center;
      sum += lap;
      sumSquares += lap * lap;
      count += 1;
      if (center >= 248) clipped += 1;
      if (center <= 28) dark += 1;
      if (center >= 250 && Math.abs(lap) <= 3) glare += 1;
    }
  }

  const mean = sum / Math.max(1, count);
  const blurScore = Math.max(0, sumSquares / Math.max(1, count) - mean * mean);
  const clippedFraction = clipped / Math.max(1, count);
  const darkFraction = dark / Math.max(1, count);
  const glareFraction = glare / Math.max(1, count);
  const notes: string[] = [];
  if (blurScore < MIN_LAPLACIAN_VARIANCE) notes.push('Image may be blurred; hold the camera steady and refocus.');
  if (clippedFraction > MAX_CLIPPED_FRACTION) notes.push('Too much of the image is overexposed.');
  if (darkFraction > MAX_DARK_FRACTION) notes.push('Image is too dark to inspect reliably.');
  if (glareFraction > 0.08) notes.push('Strong glare or reflective highlights detected.');

  return {
    accepted: blurScore >= MIN_LAPLACIAN_VARIANCE
      && clippedFraction <= MAX_CLIPPED_FRACTION
      && darkFraction <= MAX_DARK_FRACTION
      && glareFraction <= 0.08,
    blurScore: Number(blurScore.toFixed(2)),
    exposureScore: Number((1 - Math.min(1, clippedFraction + darkFraction)).toFixed(3)),
    glareDetected: glareFraction > 0.08,
    notes,
    sampledWidth: width,
    sampledHeight: height,
  };
}
