# GAIA Privacy v1.2 — Deterministic Export Manifest

## Scope

This gate adds a versioned, fail-closed export allowlist. It is a policy artifact and validator, not an export endpoint or deletion engine.

The manifest at `src/privacy/gaia-subject-export.v1.json` was assembled from the production schema metadata snapshot inspected on 28 December 2026. It includes only three tables whose direct subject binding was confirmed in metadata:

- `farmer_profiles.user_id → auth.users.id`
- `seller_profiles.user_id → auth.users.id`
- `user_status.user_id → auth.users.id`

Only explicit fields are eligible. The farmer profile export excludes `wallet_balance` and `total_sales`. No wildcard selects, dynamic table loops, or client-supplied subject IDs are allowed.

## Explicit deferrals

- `messages`: sender/receiver shared records require participant-aware filtering and redaction.
- Payment, wallet, insurance and claim tables: financial, contractual, counterparty and statutory-retention review is required.
- All Storage buckets: no approved object-path ownership contract exists yet.
- All deletion: this export manifest grants no deletion authority.

The global exclusions list is a defense-in-depth signal, not a substitute for the per-table field allowlist. Future manifest versions must be reviewed against a fresh schema snapshot before they are activated.

## Security contract

1. Subject identity must come from a verified Supabase Auth JWT, never from request body or query parameters.
2. Each table must use its explicitly declared subject column and exact field list.
3. Unknown tables, columns, ownership types, schema drift or missing tables must fail closed.
4. Shared rows must not be exported wholesale merely because a sender, receiver, creator or actor ID matches.
5. No secrets, tokens, wallet PIN material, raw BVN/NIN or identity-document bytes may enter ordinary exports.
6. Storage export remains disabled until bucket/path ownership, access and retention contracts are verified.
7. Deletion remains disabled pending a separate dependency-aware retention manifest and audited server-side worker.

## Validation

Run:

```sh
node --test tests/privacyExportManifest.test.mjs
```

This validates manifest shape and guardrails only. It does not validate a live export, authentication, RLS, storage access, or production data completeness.

## Deployment status

- Manifest and tests are committed to source control only.
- No Supabase migration or production database change is required for this policy artifact.
- No user data was queried, exported, modified or deleted during this gate.
- `execution_enabled` remains `false`; do not wire this manifest to a production export endpoint until server-side implementation and staging parity tests are complete.
