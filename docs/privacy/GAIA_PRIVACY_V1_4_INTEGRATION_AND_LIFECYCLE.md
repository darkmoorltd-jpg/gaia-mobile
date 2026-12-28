# GAIA Privacy v1.4 — Export Integration, Key Management & Artifact Lifecycle

## Gate result

This commit adds the bounded expired-artifact cleanup worker and source-contract tests. It does **not** certify the end-to-end export flow.

Staging project `ceyngigjjkdpejvqeuzq` is ACTIVE_HEALTHY but currently has **zero public tables and zero recorded migrations**. The privacy migration has not been applied there; the export bucket and worker are not deployed. Production remains untouched. Therefore authenticated two-account, Storage, cryptographic interoperability, and mobile-device integration tests are blocked until staging schema parity is restored.

## Automated artifact lifecycle

Function: `gaia-privacy-export-cleanup`

- POST only; requires `x-gaia-export-cleanup-token` matching the server-only `GAIA_PRIVACY_EXPORT_CLEANUP_TOKEN` (minimum 32 characters).
- Deploy with gateway JWT verification disabled only because it performs its own dedicated-secret authentication. Never make it a public unauthenticated endpoint.
- Uses the server-side Supabase service credential; never place either secret in the app.
- Scans only completed `data_export` requests with an expiry field.
- Deletes only objects in `gaia-privacy-exports` whose path exactly equals `<request.user_id>/<request.id>.json.enc` and whose recorded expiry is in the past.
- Does not accept caller-provided table, bucket, path, request ID, or expiry.
- Each invocation is bounded to 1,000 rows (four pages of 250); schedule repeated runs so backlog drains without unbounded execution.
- Removal is idempotent. Request metadata remains as an audit trail; downloads are already rejected after expiry by the download worker.

Configure a recurring invocation through Supabase Cron + pg_net, storing the function URL and cleanup token in Supabase Vault. Use a 15-minute schedule initially, monitor failures, and do not put the token in migration SQL, source control, app config, or logs. Supabase's current scheduling guidance recommends Vault for credentials.

## Versioned encryption key ring — implemented in source, not configured

The export worker now reads one server-only secret:

`GAIA_PRIVACY_EXPORT_ENCRYPTION_KEYRING_JSON`

Expected shape (illustrative only; never use example or committed key material):

```json
{
  "active_key_id": "gaia-export-2026-12-a",
  "keys": {
    "gaia-export-2026-12-a": "<base64 of 32 random bytes>",
    "gaia-export-2026-11-a": "<retained prior key, base64 of 32 random bytes>"
  }
}
```

- Encryption always uses `active_key_id`.
- Each AES-256-GCM envelope is version 2 and contains `key_id`, a fresh 12-byte IV, and authenticated ciphertext.
- The request's artifact metadata stores the same key ID. Download rejects a mismatch between envelope and request metadata.
- Decryption resolves the immutable key ID from the retained key ring. Unknown IDs fail closed.
- The loader validates JSON shape, key ID syntax, 1–8 retained keys, strict base64 encoding and exactly 32 decoded bytes per key.
- IV length and minimum GCM tag/ciphertext length are checked before decryption. GCM authentication failure rejects tampered ciphertext.
- Version 1 artifacts from the old single-key worker are not silently interpreted by the v2 worker. Since staging has no deployed artifacts, no migration is needed there. Any future existing v1 artifacts would require an explicit controlled re-encryption or expiry plan before upgrading a live deployment.

Rotation procedure:
1. Generate a new independent 32-byte key in an approved secrets manager.
2. Add it under a new immutable key ID while retaining every key needed by unexpired artifacts.
3. Change `active_key_id` to the new ID and deploy/update the function secret atomically.
4. Verify a newly created artifact uses the new ID and older artifacts still decrypt using retained IDs.
5. Keep prior keys until their artifacts expire and cleanup is verified; then remove retired keys in a separately reviewed secret update.

No key material has been generated, installed, backed up, or rotated by this code change. Never put the JSON secret in source control, SQL, Expo config, logs, or client devices. Configure it only in the staging Edge Function secret store after staging schema and bucket readiness.

## Staging integration test matrix — not yet executed

- Two independent authenticated users: A cannot process or download B's request.
- Invalid, expired, and revoked access tokens rejected.
- Request must be owned, type `data_export`, and in `in_progress` before processing.
- Manifest remains disabled until legal/privacy approval.
- Per-table query failure, row overflow, plaintext size overflow, and Storage upload failure never mark request completed.
- AES-GCM round-trip, wrong key, wrong IV, altered ciphertext/tag, malformed envelope, unknown key ID, and key rotation across old/new artifacts.
- Artifact expiry blocks download; cleanup removes only the expired exact-path object; non-expired and foreign-path objects remain.
- Concurrent processing cannot overwrite an existing object.
- iOS and Android share-sheet delivery removes temporary plaintext cache files.
- Audit trail records system cleanup activity without attributing it to a human administrator.

## Supabase scheduling reference

Supabase recommends `pg_cron` + `pg_net` for scheduled Edge Function calls and storing credentials in Vault. See the official scheduling and secrets documentation:
- https://supabase.com/docs/guides/functions/schedule-functions
- https://supabase.com/docs/guides/functions/secrets

## Deployment controls

No migration, bucket setup, secret, function deployment, cron schedule, production schema, or user data was changed by this source-control gate. Keep `execution_enabled: false` until schema parity, key-ring implementation, legal/privacy approval, and the full staging matrix are complete.
