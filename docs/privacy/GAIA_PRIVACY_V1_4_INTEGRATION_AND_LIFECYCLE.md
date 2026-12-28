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

## Key management — required before any export is enabled

The existing v1.3 worker uses one AES-256-GCM key. A single mutable key is not a rotation strategy: changing it makes existing encrypted artifacts undecryptable.

Before staging integration:
1. Replace the single-key setting with a versioned key ring: one active key ID plus retained decryption keys keyed by immutable key ID.
2. Persist the key ID in each encrypted envelope and artifact metadata. Encryption must use only the active key; decryption must resolve only a known key ID.
3. Reject unknown IDs, malformed key rings, non-32-byte keys, duplicate IDs, invalid IV lengths, and authentication-tag failures.
4. Keep prior keys available until every artifact encrypted under them has expired and cleanup has been verified. Then retire the old key in a separately reviewed operation.
5. Back up key material in an approved secrets manager with restricted access and documented recovery/rotation ownership. Never commit key material.
6. Rotate by adding a new key, switching the active ID, and retaining the old key for the maximum artifact TTL plus operational safety margin. Do not overwrite the old key in place.

No key has been generated, installed, or rotated by this gate. Do not enable the manifest while the current single-key implementation remains in place.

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
