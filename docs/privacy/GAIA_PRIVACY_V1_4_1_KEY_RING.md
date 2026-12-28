# GAIA Privacy v1.4.1 — Versioned Encryption Key Ring

## Implementation

The authenticated export worker now uses a server-side versioned AES-256-GCM key ring. The only supported key secret is `GAIA_PRIVACY_EXPORT_ENCRYPTION_KEYRING_JSON`.

Schema:

```json
{
  "active_key_id": "immutable-key-id",
  "keys": {
    "immutable-key-id": "<base64-encoded 32-byte key>",
    "previous-key-id": "<base64-encoded 32-byte retained key>"
  }
}
```

Never commit actual key material. Configure the secret only in the Edge Function environment.

## Encryption and decryption

- Encryption selects only the active key.
- Every encryption uses a fresh random 12-byte IV and AES-256-GCM with a 128-bit authentication tag.
- Envelope version 2 stores the immutable key ID, IV and ciphertext.
- Request artifact metadata stores the same key ID; download requires an exact match.
- Decryption resolves the recorded key ID from the retained key ring.
- Unknown key IDs, malformed JSON, invalid key IDs, unsupported key-ring shapes, invalid/non-canonical base64, non-32-byte keys, invalid IV lengths, truncated ciphertext and GCM authentication failures fail closed.
- Key ring is limited to eight retained keys per invocation.
- Version 1 envelopes are rejected. Do not upgrade a live deployment containing v1 artifacts without an explicit re-encryption/expiry plan.

## Rotation procedure

1. Generate a new independent 32-byte key in an approved secrets manager.
2. Add the new key under a never-before-used ID, retaining all keys required by unexpired artifacts.
3. Set `active_key_id` to the new ID and update the Edge Function secret.
4. Verify a new artifact records the new key ID.
5. Verify a prior artifact still decrypts using its retained key ID.
6. Remove a retired key only after its artifacts have expired and cleanup is verified.

Key backup, access review, recovery ownership and rotation approval remain operational responsibilities. No keys were generated or configured by this commit.

## Verification boundary

Source-contract tests were updated, but not executed in this environment. No Deno type-check, cryptographic integration test, staging Edge Function deployment, key rotation, authenticated cross-account test or device test has been run.

Staging project `ceyngigjjkdpejvqeuzq` remains empty (zero public tables and zero recorded migrations). The export manifest remains disabled. No production resources were changed.


## v1.4.2 executable verification

See `docs/privacy/GAIA_PRIVACY_V1_4_2_CRYPTO_TEST_HARNESS.md` for executable Web Crypto tests against the shared module used by the Edge Function.
