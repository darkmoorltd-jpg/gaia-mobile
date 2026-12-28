# GAIA v1.5.5C — Exact Migration Source Recovery, Schema-Only Export Validation & Baseline Construction

**Gate result: BLOCKED — provenance manifest committed; no complete production schema export; no deterministic baseline built or applied.**

Capture date: 2026-12-28  
Production project: `pxvtvuwlpzwlkdoxjrep`  
Staging project: `ceyngigjjkdpejvqeuzq`  
Repository: `darkmoorltd-jpg/gaia-mobile`, branch `main`

## 1. Safety

This gate used read-only production inspection and GitHub repository inspection, plus commits of documentation artifacts to `main`.

No database DDL, migrations, data writes, staging reset, production data copy, identity creation, or custody fixtures were performed. No production secret or row data was included in the provenance manifest.

## 2. Exact migration-source reconciliation

The production Supabase migration ledger was re-read directly: **294 entries**.

The current `main` tree contains **175** SQL files under `supabase/migrations/`. Each ledger row was reconciled against the full filename convention `<ledger_version>_<ledger_name>.sql`, and separately against the migration name with timestamp removed.

| Provenance classification | Count | Meaning |
|---|---:|---|
| Exact version + name filename match on main | 111 | Candidate file has the exact ledger version and name |
| Name match, version mismatch on main | 40 | Similar migration name exists, but filename version differs from ledger version; not accepted as exact replay source |
| No migration-name match on main | 143 | No same-name migration SQL file found on main |
| Total ledger entries | 294 | |

**Important correction to the v1.5.5A/B shorthand:** the earlier figure of 151 was a *name-only* match, not 151 exact version-and-name matches. It consists of 111 exact filename matches plus 40 same-name/version-mismatch candidates. The 143 unmatched names remain unmatched.

A filename match is necessary but does not, by itself, prove the SQL blob is the exact SQL applied in production. Hash/provenance verification against deployment artifacts or archived source remains outstanding.

## 3. All currently listed branch tips inspected

The GitHub repository currently exposes 11 branches. Migration file counts at each tip:

| Branch | Migration SQL files |
|---|---:|
| `main` | 175 |
| `feat/android-native-duplex-reference-pipeline` | 106 |
| `feat/full-duplex-aec-causal-adaptation` | 106 |
| `feat/agent-app-parity` | 6 |
| `fix/agent-registration-integrity` | 6 |
| `gaia-redefinition-2026` | 6 |
| `feat/animalid-aquacultureid-mobile` | 0 |
| `feat/deepseek-domain-vision` | 0 |
| `feat/scientific-review-console` | 0 |
| `feature/economicsid-ui` | 0 |
| `fix/runtime-separated-typechecks` | 0 |

The union of migration *names* across these current branch tips is 175. No branch-tip scan added any of the 143 unmatched ledger migration names beyond the set already represented by main. This is a current-branch-tip inventory, not a complete scan of all historical commit trees, deleted refs, forks, deployment artifacts, or backups.

A previous migration-path history query surfaced 261 commits over three pages. That commit count is not evidence that every historical SQL blob has been recovered. Individual historical blobs have not yet been exhaustively fetched and hash-verified against deployment evidence.

## 4. Provenance manifest

Committed machine-readable manifest:

`docs/migration-recovery/GAIA_V1_5_5C_PRODUCTION_LEDGER_PROVENANCE_MANIFEST.json`

The manifest records all 294 ledger entries and, where present, the candidate path, filename version, and Git blob SHA from the current main tree. It explicitly distinguishes exact filename matches, name-only version mismatches, and no-name-match entries.

This is an inventory artifact, not a recovered source archive and not proof that a candidate's contents match production's applied SQL.

## 5. Schema-only export validation

The Supabase MCP capabilities available in this session provide catalog inspection and SQL execution, but no native schema-only dump/export artifact or authorized database connection string for running `pg_dump --schema-only`.

The v1.5.5B catalog fingerprint is useful as a comparison anchor, but it is not a complete restorable dump. A deterministic baseline must include, at minimum, reviewed DDL for application schemas, extensions, types, relations, constraints, indexes, sequences, routines, triggers, RLS policies, grants/default privileges, and required Storage schema/policy definitions. Platform-managed auth/realtime/storage internals must be handled deliberately, not blindly replayed.

**Export validation result: BLOCKED.** No complete dump file was obtained, so dump integrity, object coverage, portability, and restoreability could not be validated.

## 6. Baseline construction decision

**No baseline migration was generated, committed, or applied.**

Constructing a baseline from partial catalog query output would risk silently omitting security-critical objects and platform-specific dependencies. Replaying the 40 version-mismatch files under altered versions would also falsify migration provenance. Neither is acceptable.

A current-state schema baseline may eventually be built from a complete, reviewed schema-only export, but it must be labeled as a reconstructed baseline. It must not claim to replay the historical 294 migration sequence or historical data transformations.

## 7. Required inputs to unblock

1. An authorized schema-only production export generated with `pg_dump --schema-only` (or a demonstrably equivalent complete export), with rows, secrets, and user data excluded.
2. Archived migration deployment artifacts, repository backups, or historical commit/blob access sufficient to recover the exact SQL for the 143 no-name-match entries and resolve the 40 version-mismatch entries.
3. Hash evidence linking recovered SQL blobs to the deployed migration artifacts, or explicit classification of each entry as manually applied/unrecoverable with supporting evidence.

Once supplied, the recovery process can construct a reviewed baseline in a separate recovery branch, verify it on a freshly provisioned isolated staging project, compare normalized catalog definitions and security grants, and only then proceed to authenticated custody testing.

## 8. Gate acceptance

| Criterion | Result |
|---|---|
| Production migration ledger re-read | PASS — 294 |
| Main migration SQL tree inventoried | PASS — 175 |
| Exact version + name reconciliation | PASS — 111 matches |
| Name-only version-mismatch candidates identified | PASS — 40 |
| No-name-match ledger entries identified | PASS — 143 |
| All current branch tips inventoried | PASS — 11 |
| Full historical blob recovery and deployment hash verification | BLOCKED |
| Complete schema-only production export obtained | BLOCKED |
| Export integrity and restoreability validated | NOT RUN |
| Deterministic baseline constructed | NOT RUN |
| Staging baseline applied and parity proven | NOT RUN |
| Multi-actor custody acceptance | BLOCKED |

**Final decision: v1.5.5C is an evidence-producing recovery gate, not a successful baseline gate.** The next safe step depends on obtaining the complete schema-only export and authoritative migration deployment artifacts. Do not proceed to v1.5.5D baseline application until those prerequisites are satisfied.
