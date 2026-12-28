import { createHash } from 'node:crypto';
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

const manifestPath = resolve('assets/models/silero-vad-v6.2.2.manifest.json');
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
const modelPath = resolve(manifest.artifact_path);
const licensePath = resolve('assets/models/SILERO_VAD_LICENSE');

if (!existsSync(modelPath)) throw new Error(`Missing ONNX artifact: ${manifest.artifact_path}`);
if (!existsSync(licensePath)) throw new Error('Missing upstream MIT license file');
const model = readFileSync(modelPath);
const actualHash = createHash('sha256').update(model).digest('hex');

if (model.length !== manifest.artifact_bytes) {
  throw new Error(`Model byte length mismatch: expected ${manifest.artifact_bytes}, got ${model.length}`);
}
if (actualHash !== manifest.sha256) {
  throw new Error(`Model SHA-256 mismatch: expected ${manifest.sha256}, got ${actualHash}`);
}
if (manifest.sample_rate_hz !== 16000 || manifest.frame_samples !== 512 || manifest.context_samples !== 64) {
  throw new Error('Unexpected Silero streaming audio contract');
}
if (JSON.stringify(manifest.input_tensors.sr.shape) !== JSON.stringify([1])) {
  throw new Error('Silero sample-rate tensor must have int64 shape [1]');
}
console.log(`Verified ${manifest.model_id}: ${model.length} bytes, SHA-256 ${actualHash}`);
