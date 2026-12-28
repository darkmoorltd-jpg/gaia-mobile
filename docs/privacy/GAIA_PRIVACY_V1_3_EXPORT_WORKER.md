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
6. The JSON payload is limited to 20 MiB and encrypted with AES-256-GCM using a random 96-bit IV and a 32-byte server-held key.
7. The encrypted envelope is stored in a private Storage bucket under a path derived from authenticated user ID and request ID. No signed URL is created.
8. The request is marked completed only after upload succeeds. If finalization fails, the worker attempts to remove the orphaned encrypted object.
9. Download repeats authentication and owner binding, checks expiry and request state, decrypts in memory, and streams the JSON response over HTTPS with no-store headers.

## Required server configuration

Set these secrets only in the Supabase Edge Function environment:

- `GAIA_PRIVACY_EXPORT_ENCRYPTION_KEYRING_JSON`: server-only JSON key ring with an `active_key_id` and a `keys` object containing one or more immutable key IDs mapped to base64-encoded 32-byte AES keys. See the v1.4 key-ring procedure. Never commit key material or place it in Expo environment variables.
- Supabase-provided `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`.

The bucket is configured with a 32 MiB object limit to accommodate the base64 AES-GCM envelope for a maximum 20 MiB plaintext payload. Provision a **private** Storage bucket named `gaia-privacy-exports` using `supabase/diagnostics/gaia_privacy_export_bucket_setup.sql`. Do not create public read policies. Only the service role used inside the Edge Function accesses the bucket. The setup SQL is committed but intentionally not executed because staging has not been restored and the privacy tables do not yet exist in staging.

## Mobile integration

The Privacy Centre now exposes **Prepare encrypted export** when an export request reaches `in_progress`, and **Download my data copy** when the request reaches `completed`. The client invokes the Edge Function with the signed-in user's session. Downloaded bytes are written temporarily to the app cache, passed to the native share sheet, and then removed from the cache. The client never receives the Storage object path as a usable download URL or the encryption key.

## Current deliberate safety lock

The manifest currently has `execution_enabled: false` and approval state `engineering_allowlist_pending_privacy_and_legal_review`. The worker therefore returns `423 export_manifest_not_approved` before reading subject data. This is intentional: a code commit is not legal approval, and the three-table manifest is not a complete GAIA account export.

Do not flip this flag until the allowlist is reviewed against a fresh production schema snapshot, privacy/legal sign-off is recorded, staging parity is restored, and the full integration test passes.

## Important implementation limits

- The worker does not perform deletion.
- The current client app flow does not perform the administrator identity review; an authorized administrator must move the request into `in_progress` through the existing reviewed workflow.
- It does not export Storage objects, shared messages, financial records, identity documents, BVN/NIN, wallet PIN material or tokens.
- Delivery is an authenticated HTTPS response. The encrypted object is protected at rest; plaintext exists transiently in function memory during authenticated download.
- The v1.4.1 worker uses a versioned server-held AES key ring. Each v2 envelope records its key ID; retain historical keys until all corresponding artifacts expire and cleanup is verified.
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
