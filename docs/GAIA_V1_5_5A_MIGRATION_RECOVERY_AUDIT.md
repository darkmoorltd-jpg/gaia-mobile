# GAIA v1.5.5A — Migration Recovery & Staging Schema Parity Audit

**Audit date:** 2026-12-28  
**Production project:** `pxvtvuwlpzwlkdoxjrep`  
**Staging project:** `ceyngigjjkdpejvqeuzq`  
**Repository:** `darkmoorltd-jpg/gaia-mobile`, branch `main`

## Decision

**PARITY NOT ESTABLISHED. Do not run custody acceptance tests in this staging project.**

The staging project was created successfully and is healthy, but its database is not a reconstruction of production. No production data was copied.

## Evidence

### Migration ledger vs repository

- Production Supabase migration ledger: **294 entries**.
- SQL files under `supabase/migrations/` on `main`: **175 files**.
- Exact migration-name matches between the production ledger and the main-branch SQL filenames: **151**.
- Production ledger names without an exact SQL filename match on `main`: **143**.

The exact-name comparison is deliberately conservative. A mismatch does not prove the SQL is unrecoverable: some entries may have been applied through direct SQL, renamed, squashed, or stored in another Git ref. It does prove that the main branch alone is not a complete reproducible migration archive.

### Live database object inventory

Read-only catalog queries against both projects returned:

| Object class | Production | Staging |
| --- | ---: | ---: |
| Non-system schemas | 113 | 9 |
| Base tables | 615 | 41 |
| Views | 9 | 3 |
| Routines | 2,033 | 110 |
| Non-internal triggers | 154 | 12 |
| RLS policies | 786 | 0 |
| Enum types | 13 | 12 |

These are database-wide counts from catalog queries, not an assertion that every object is application-owned. Supabase-managed schemas and objects are included. The large deltas are sufficient to reject parity.

### Relevant staging facts

- Project status: `ACTIVE_HEALTHY`.
- Region: `eu-west-1`.
- Migration ledger: empty at audit time.
- Public application tables: none at initial inspection.
- No test identities or farm-to-consumer fixtures were created.

## Recovery findings

The Git repository has multiple branches with migration directories, including older feature branches. A branch scan recovered additional migration-file candidates, but it did not establish a complete, ordered, authoritative source for the production ledger. Production migration names that are not present in the main branch remain unresolved.

The production database catalog can describe the current schema, but a catalog snapshot is not equivalent to the original migration history. Reconstructing a synthetic baseline from current catalog state would not reproduce historical data transformations, seed operations, function bodies that are not captured in the chosen snapshot, or migration-time side effects. It must not be labelled as replay of the original 294 migrations.

## Required recovery procedure

1. Enumerate every Git ref and historical commit containing `supabase/migrations/*.sql`; collect SQL by exact ledger name and verify file hashes.
2. For every unmatched ledger entry, classify it as:
   - recoverable from Git history;
   - recoverable from a trusted deployment artifact or backup;
   - direct-SQL/manual change with no original migration;
   - irrecoverable pending owner-provided source.
3. Obtain a consistent production schema-only dump, including application schemas, extensions, types, tables, constraints, indexes, functions, triggers, RLS policies, grants, and storage definitions. Exclude production rows and secrets.
4. Build a reviewed baseline plus ordered forward migrations in a separate recovery branch. Preserve the original migration ledger in an audit manifest; do not fabricate historical migration records or pretend a baseline replays the original history.
5. Provision a fresh staging database from the reviewed baseline and apply all forward migrations.
6. Compare normalized catalog definitions (not just object counts) for schemas, relations, columns, constraints, indexes, functions, triggers, policies, grants, extensions, and storage buckets.
7. Run security and application contract tests. Only then authorize test actor creation.

## Hard stop conditions

- Never apply the 175 available files blindly to the empty staging project.
- Never copy production farmer, identity, wallet, payment, evidence, or other business data into staging.
- Never mark a migration as applied solely to silence migration drift.
- Never claim schema parity from matching table counts alone.
- Never run positive custody acceptance until actor isolation and the relevant schema/function/policy parity are proven.

## Acceptance status

| Gate | Status |
| --- | --- |
| Dedicated staging project provisioned | PASS |
| Production data isolated from staging | PASS |
| Migration source completeness | FAIL |
| Schema object-count parity | FAIL |
| Definition-level schema parity | NOT RUN — prerequisite failed |
| Multi-actor custody acceptance | BLOCKED |
