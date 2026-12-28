import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const source = await readFile(new URL('../supabase/functions/gaia-privacy-export/index.ts', import.meta.url), 'utf8');
const manifest = JSON.parse(await readFile(new URL('../src/privacy/gaia-subject-export.v1.json', import.meta.url), 'utf8'));
const bundledManifest = JSON.parse(await readFile(new URL('../supabase/functions/_shared/gaia-subject-export.v1.json', import.meta.url), 'utf8'));

test('Edge Function bundles the exact canonical export manifest', () => {
  assert.deepEqual(bundledManifest, manifest);
});

test('worker validates bearer tokens with Supabase Auth getUser', () => {
  assert.match(source, /authorization\.match\(\/\^Bearer/);
  assert.match(source, /admin\.auth\.getUser\(match\[1\]\)/);
});

test('request lookup is bound to authenticated owner and export type', () => {
  assert.match(source, /\.eq\("user_id", userId\)/);
  assert.match(source, /\.eq\("request_type", "data_export"\)/);
  assert.match(source, /privacyRequest\.status !== "in_progress"/);
});

test('queries use manifest field allowlists and exact owner filter', () => {
  assert.match(source, /const selection = item\.fields\.join\(","\)/);
  assert.match(source, /\.select\(selection\)/);
  assert.match(source, /\.eq\(item\.ownership\.column, userId\)/);
  assert.doesNotMatch(source, /\.select\("\*"\)/);
  assert.equal(manifest.execution_enabled, false);
});

test('export encryption uses a versioned server-side AES-256-GCM key ring', () => {
  assert.match(source, /GAIA_PRIVACY_EXPORT_ENCRYPTION_KEYRING_JSON/);
  assert.match(source, /active_key_id/);
  assert.match(source, /keys: Map<string, CryptoKey>/);
  assert.match(source, /bytes\.length !== 32/);
  assert.match(source, /ids\.length > 8/);
  assert.match(source, /crypto\.getRandomValues\(new Uint8Array\(12\)\)/);
  assert.match(source, /envelope_version: 2/);
  assert.match(source, /key_id: encrypted\.keyId/);
  assert.match(source, /envelope\.key_id !== artifact\.key_id/);
  assert.match(source, /encryption_key_id_unknown/);
  assert.match(source, /iv\.length !== 12/);
  assert.match(source, /MAX_EXPORT_BYTES/);
});

test('legacy single-key configuration and v1 envelopes are rejected', () => {
  assert.doesNotMatch(source, /GAIA_PRIVACY_EXPORT_ENCRYPTION_KEY_B64/);
  assert.doesNotMatch(source, /getEncryptionKey/);
  assert.match(source, /envelope\.envelope_version !== 2/);
});

test('storage object path is derived only from authenticated owner and request id', () => {
  assert.match(source, /safeObjectPath\(userId, privacyRequest\.id\)/);
  assert.match(source, /upsert: false/);
  assert.match(source, /admin\.storage\.from\(BUCKET\)\.upload/);
  assert.match(source, /admin\.storage\.from\(BUCKET\)\.download/);
});

test('download is owner-authenticated, non-cacheable and never returns a signed URL', () => {
  assert.match(source, /privacyRequest\.status !== "completed"/);
  assert.match(source, /Number\.isFinite\(expiresAtMs\)/);
  assert.match(source, /Cache-Control": "no-store, private"/);
  assert.match(source, /Content-Disposition/);
  assert.doesNotMatch(source, /createSignedUrl/);
});

test('worker refuses execution while manifest is not approved', () => {
  assert.match(source, /manifest\.execution_enabled !== true/);
  assert.match(source, /export_manifest_not_approved/);
  assert.equal(manifest.approval_state, 'engineering_allowlist_pending_privacy_and_legal_review');
});

test('sensitive and shared records remain deferred from the payload', () => {
  for (const name of ['messages', 'payment_history', 'wallet_transactions', 'insurance_policies', 'insurance_claims']) {
    assert.ok(manifest.deferred_tables.some((item) => item.table === name));
    assert.ok(!manifest.tables.some((item) => item.table === name));
  }
});
