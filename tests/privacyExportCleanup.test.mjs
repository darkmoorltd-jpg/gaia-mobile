import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const source = await readFile(new URL('../supabase/functions/gaia-privacy-export-cleanup/index.ts', import.meta.url), 'utf8');

test('cleanup requires a dedicated high-entropy secret and constant-time comparison', () => {
  assert.match(source, /GAIA_PRIVACY_EXPORT_CLEANUP_TOKEN/);
  assert.match(source, /constantTimeEqual\(supplied, expected\)/);
  assert.match(source, /expected\.length < 32/);
});

test('cleanup is restricted to completed export requests and the dedicated bucket', () => {
  assert.match(source, /\.eq\("request_type", "data_export"\)/);
  assert.match(source, /\.eq\("status", "completed"\)/);
  assert.match(source, /const BUCKET = "gaia-privacy-exports"/);
  assert.match(source, /artifact\.bucket !== BUCKET/);
});

test('cleanup validates deterministic owner/request object paths and expiry', () => {
  assert.match(source, /expectedPath\(row\.user_id, row\.id\)/);
  assert.match(source, /artifact\.object_path !== path/);
  assert.match(source, /expiry > now/);
  assert.match(source, /MAX_PAGES_PER_RUN/);
});

test('cleanup never accepts a caller-provided bucket or object path', () => {
  assert.doesNotMatch(source, /req\.json\(/);
  assert.match(source, /storage\.from\(BUCKET\)\.remove\(\[path\]\)/);\n  assert.match(source, /export_artifact_cleanup/);\n  assert.match(source, /delete \(nextScope as Record<string, unknown>\)\.export_artifact/);\n  assert.match(source, /const from = 0/);
});
