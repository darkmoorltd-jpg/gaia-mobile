# GAIA Privacy v1.3 — Authenticated Export Worker

## Delivered implementation

Edge Function: `gaia-privacy-export`

Actions (POST JSON):

- `{"action":"process","request_id":"<uuid>"}`
- `{"action":"download","request_id":"<uuid>"}`

Both actions require a valid Supabase Auth user access token in `Authorization: Bearer <JWT>`. The function independently calls `auth.getUser(token)`. The request lookup is constrained by the verified user ID and `request_type = data_export`; a request ID alone never grants access.

## Processing contract

1. A GAIA administrator must review identity and move the request to `in_progress`. That status is the existing schema's approved-to-process gate; the worker does not approve requests.
2. The worker checks the versioned manifest at runtime. It refuses to run unless `execution_enabled = true` and the manifest identity contract is intact.
3. It queries only manifest-declared tables, exact field lists and the authenticated subject's declared ownership column.
4. Any table/query failure aborts the entire export. Partial exports are not marked complete.
5. Each table is capped at 5,000 rows; exceeding the cap fails rather than silently truncating.
6. The JSON payload is encrypted with AES-256-GCM using a random 96-bit IV and a 32-byte server-held key.
7. The encrypted envelope is stored in a private Storage bucket under a path derived from authenticated user ID and request ID. No signed URL is created.
8. The request is marked completed only after upload succeeds. If finalization fails, the worker attempts to remove the orphaned encrypted object.
9. Download repeats authentication and owner binding, checks expiry and request state, decrypts in memory, and streams the JSON response over HTTPS with no-store headers.

## Required server configuration

Set these secrets only in the Supabase Edge Function environment:

- `GAIA_PRIVACY_EXPORT_ENCRYPTION_KEY_B64`: base64 encoding of exactly 32 cryptographically random bytes. Generate outside the app; never commit it or place it in Expo environment variables.
- Supabase-provided `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`.

Provision a **private** Storage bucket named `gaia-privacy-exports`. Do not create public read policies. Only the service role used inside the Edge Function accesses the bucket. A bucket setup migration is intentionally not applied in this gate because staging has not been restored and the privacy tables do not yet exist in staging.

## Current deliberate safety lock

The manifest currently has `execution_enabled: false` and approval state `engineering_allowlist_pending_privacy_and_legal_review`. The worker therefore returns `423 export_manifest_not_approved` before reading subject data. This is intentional: a code commit is not legal approval, and the three-table manifest is not a complete GAIA account export.

Do not flip this flag until the allowlist is reviewed against a fresh production schema snapshot, privacy/legal sign-off is recorded, staging parity is restored, and the full integration test passes.

## Important implementation limits

- The worker does not perform deletion.
- It does not export Storage objects, shared messages, financial records, identity documents, BVN/NIN, wallet PIN material or tokens.
- Delivery is an authenticated HTTPS response. The encrypted object is protected at rest; plaintext exists transiently in function memory during authenticated download.
- The current design uses a server-held AES key, so key rotation and disaster recovery must be operationally managed. Rotating the key without re-encrypting or expiring outstanding artifacts makes old exports undecryptable.
- Artifact expiry is checked on download (24 hours). Automated object cleanup is a separate scheduled-worker gate and is not implemented here.
- A duplicate concurrent processing request may lose the non-upsert Storage write; it must be retried only after checking request state and the object. No blind overwrite is allowed.

## Local validation

```sh
npm run test:privacy-manifest
npm run test:privacy-worker
```

The worker tests are source-contract tests. They do not replace Deno type-checking, deployed Edge Function tests, real JWT tests, Storage bucket tests, cryptographic interoperability tests, or RLS/security review.

## Deployment status

Committed to source control only. Not deployed. No database migration was applied. No Storage bucket was created. No user export was generated or downloaded.
