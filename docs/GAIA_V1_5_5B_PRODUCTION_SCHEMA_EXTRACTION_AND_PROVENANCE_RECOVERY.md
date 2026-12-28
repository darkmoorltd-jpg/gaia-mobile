# GAIA v1.5.5B — Production Schema Extraction, Migration Provenance Reconstruction & Deterministic Baseline Recovery

**Status: BLOCKED — provenance inventory and read-only production fingerprint captured; deterministic schema baseline not yet exportable or replayable.**

Captured: 2026-12-28 14:42 UTC  
Production project: `pxvtvuwlpzwlkdoxjrep`  
Staging project: `ceyngigjjkdpejvqeuzq`  
Repository: `darkmoorltd-jpg/gaia-mobile`, branch `main`

## 1. Safety boundary

This gate performed read-only inspection of production and GitHub. It did not:
- apply DDL or migrations to production or staging;
- copy production rows, Auth identities, farmer records, wallet/payment records, storage objects, secrets, or evidence;
- fabricate migration ledger entries;
- run custody fixtures or impersonate users.

Staging remains isolated and is not declared schema-parity compliant.

## 2. Production database identity and current-state inventory

Production is healthy on PostgreSQL 17.6.1.147 (engine major 17). The migration ledger contains **294** rows.

A filtered persistent-object inventory returned:

| Object class | Production count |
|---|---:|
| Persistent schemas | 21 |
| Base tables / partitions | 615 |
| Views | 9 |
| Routines (functions and procedures) | 2,004 |
| Non-internal triggers | 154 |
| RLS policies | 786 |
| Enum types | 13 |
| Migration ledger rows | 294 |

The counts are current-state catalog inventory, not a portable schema dump. Supabase-managed schemas and objects are included where applicable.

Installed extensions observed:
- citext 1.6
- pg_cron 1.6.4
- pg_net 0.20.4
- pg_stat_statements 1.11
- pg_trgm 1.6
- pgcrypto 1.3
- plpgsql 1.0
- postgis 3.3.7
- supabase_vault 0.3.1
- uuid-ossp 1.1
- vector 0.8.2

The extraction inspection also enumerated relation metadata, table columns/defaults, constraints, indexes, RLS policies, trigger definitions, routine definitions, extensions and Storage bucket/policy metadata through read-only catalog queries. The connector did not provide a native `pg_dump --schema-only` artifact or a way to persist a complete, byte-faithful dump. Therefore these inspection results must not be represented as a restorable dump.

### Deterministic catalog fingerprints

Canonicalized ordered catalog-definition sets were hashed at capture time. These fingerprints are useful for later comparison only if the same canonicalization query is rerun unchanged on both databases.

| Definition class | MD5 |
|---|---|
| Relations | `12ae411b6d804ff3f4c1ff990fb22ed9` |
| Columns | `4fa405ba4fd258351dc61984400a7403` |
| Constraints | `a25edc3601097e67aeac8dafdeb60b9a` |
| Indexes | `8f2d1496b8de7bc0020f8fc42c5a99a0` |
| Policies | `5b531df44f15b2a70ab876cfe1fc2124` |
| Triggers | `6852569f47475bce770bbb6d2c289b1e` |
| Routines | `828bec62e5ef86c4a70572d20ddb6a1d` |
| Extensions | `dbd67671a8343572ca336b712a3a09e0` |

Capture timestamp: `2026-12-28T14:42:17.401479+00:00`.

These are not cryptographic signatures or proof of semantic equivalence. In particular, the current fingerprint set does not yet include complete role membership, default privileges, all ACLs, publication/subscription configuration, auth configuration, cron job definitions, vault contents, edge-function source, secrets, or every platform-managed setting.

## 3. Migration provenance reconstruction

Production ledger: **294** entries.

GitHub `main` inventory from the prior v1.5.5A audit:
- SQL migration files: **175**
- Exact migration-name matches against production ledger: **151**
- Ledger names with no exact matching SQL filename on `main`: **143**
- Main-branch SQL files without exact matching ledger names: **24**

The repository migration-path commit API returned **261 commits** over three pages, spanning 2026-12-27 14:12 UTC through 2026-12-28 14:30 UTC. The fourth page was empty. This provides additional history to investigate, but commit count is not migration-source completeness: a commit may alter, rename, delete, or add multiple files, and the returned history window does not establish that every ledger entry has a recoverable exact SQL blob.

No recovered source was promoted to authoritative merely because its title or contents looked similar. No migration hash comparison against the full 294-entry ledger has been completed. The **143 unmatched ledger names remain unresolved** pending exact blob-level recovery or external deployment artifact evidence.

The source inventory is therefore **incomplete**. The production ledger records that migrations were applied; it does not supply the SQL needed to replay them.

## 4. Staging comparison

Staging is healthy, isolated, and contains no production business data.

| Property | Production | Staging |
|---|---|---|
| Project ref | `pxvtvuwlpzwlkdoxjrep` | `ceyngigjjkdpejvqeuzq` |
| PostgreSQL | 17.6.1.147 | 17.12.0.012 |
| Migration ledger | 294 | 0 at initial provisioning |
| Non-system schemas (prior inventory) | 113 | 9 |
| Base tables (prior inventory) | 615 | 41 |
| Views (prior inventory) | 9 | 3 |
| Routines (prior inventory) | 2,033 | 110 |
| Non-internal triggers (prior inventory) | 154 | 12 |
| RLS policies (prior inventory) | 786 | 0 |
| Enum types (prior inventory) | 13 | 12 |

The earlier database-wide counts and the filtered persistent-object counts in this report use different catalog filters; do not compare them as if they were the same metric. PostgreSQL patch versions also differ. Staging is **not** a baseline replica.

## 5. Security finding requiring a separate remediation gate

The production table inventory returned a Supabase critical RLS-disabled advisory for **17 application tables**:
- `public.spatial_ref_sys`
- `gaia_aqua.water_parameter_aliases`
- `gaia_knowledge.source_admissibility_policy`
- `gaia_intelligence.dataset_versions`
- `gaia_intelligence.training_examples`
- `gaia_intelligence.curation_queue`
- `gaia_intelligence.curation_decisions`
- `gaia_intelligence.research_sources`
- `gaia_intelligence.dataset_version_sources`
- `gaia_intelligence.dataset_review_tasks`
- `gaia_intelligence.dataset_review_decisions`
- `gaia_intelligence.dataset_release_audit`
- `gaia_intelligence.researcher_memberships`
- `gaia_intelligence.researcher_workspace_audit`
- `gaia_intelligence.adjudication_cases`
- `gaia_intelligence.adjudication_opinions`
- `gaia_intelligence.adjudication_audit`

Do not blindly enable RLS on these tables: doing so without matching policies may break legitimate service workflows. A separate authorization review must classify intended access and define/test policies. The broader catalog also contains RLS-disabled Supabase-managed tables; some do not grant anon/authenticated SELECT. Those are not to be altered as part of this recovery gate.

## 6. Deterministic recovery decision

**Do not build or apply a baseline migration yet.** A baseline generated from current production state can be a valid current-state reconstruction only after a complete schema-only export and review. It cannot truthfully claim to replay the original 294 migrations, their historical data transformations, or their side effects.

Required sequence:

1. Obtain a consistent schema-only export from production using an authorized `pg_dump --schema-only` connection or equivalent export that captures application schemas, types, tables, constraints, indexes, sequences, functions, triggers, RLS policies, grants/default privileges, relevant Storage definitions, and required extension declarations. Exclude all rows and secrets.
2. Recover each unmatched migration from Git history by exact version/name and blob SHA; verify file content hashes against any deployment artifact/backup. Classify every ledger entry as exact source recovered, equivalent-but-not-identical candidate, manually applied SQL, or unresolved. Do not silently substitute similar migrations.
3. Build a reviewed baseline and separately ordered forward migrations in a recovery branch. Preserve a manifest of the original production ledger and source hashes. Do not insert fake migration-history records.
4. Provision a fresh staging database from the reviewed baseline, then apply only verified forward migrations.
5. Rerun the same canonical fingerprint query on staging and compare all object classes. Add checks for ACLs, default privileges, role membership, publications, cron definitions and Storage policies before declaring parity.
6. Run schema/security contracts, then create isolated test actors and execute the multi-actor custody journey.

## 7. Gate result

| Acceptance criterion | Result |
|---|---|
| Production catalog inspected read-only | PASS |
| Catalog fingerprint captured | PASS (partial canonical fingerprint) |
| Production schema-only restorable dump obtained | BLOCKED |
| All 294 migration sources recovered and verified | FAIL / 143 unmatched on main |
| Historical migration provenance fully reconstructed | BLOCKED |
| Staging deterministic baseline applied | NOT RUN |
| Definition-level production/staging parity | NOT RUN |
| Multi-actor custody acceptance | BLOCKED |
| Production data copied to staging | NOT DONE (correct) |

**Next dependency:** a full authorized schema-only production export plus deployment/archive access sufficient to recover exact source blobs for the 143 unmatched ledger entries. Until both are available, staging cannot safely be promoted as a deterministic baseline.
