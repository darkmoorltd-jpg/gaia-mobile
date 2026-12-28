# GAIA v1.5.5F — Authoritative Schema Export Validation, Deterministic Baseline Construction & Staging Restoration

**Gate status: BLOCKED — required production exports are not present.**  
**Date:** 2026-12-28  
**Production project:** `pxvtvuwlpzwlkdoxjrep`  
**Staging project:** `ceyngigjjkdpejvqeuzq`

## 1. Input acquisition check

- Current conversation attachments: none.
- Library search for `schema.sql`, `roles.sql`, and an authoritative GAIA production schema export did not find a production export.
- A Library file named `gaia_veterinary_aquaculture_full_schema.sql` (55,109 bytes) exists, but its contents identify it as a proposed VeterinaryID + AquacultureID foundation script, with manual installation notes. It is not a Supabase `pg_dump` of the production project and is not accepted as the v1.5.5F authoritative input.
- No other file is accepted as a substitute for the production schema export.

## 2. Supabase CLI v3 compatibility correction

Supabase CLI v3 is local by default for database commands. Explicitly pass `--remote=<project-ref>` when exporting the hosted production project. The current CLI reference documents:

```bash
supabase login
supabase db dump --remote=pxvtvuwlpzwlkdoxjrep -f schema.sql
supabase db dump --remote=pxvtvuwlpzwlkdoxjrep -f roles.sql --role-only
```

This command pair exports schema and custom roles, not application table data. CLI v3 also excludes Supabase-managed schemas such as `auth`, `storage`, and extension-created schemas from the default dump; their relevant policies/configuration require separate coverage review. Do not treat these two files as a complete platform backup.

Do not paste credentials, database passwords, access tokens, or connection URLs into chat. Transfer the resulting files through a private attachment or approved private channel; never commit production exports to the public application repository.

## 3. Why no baseline was constructed

Without the authoritative export, there is no defensible input against which to:
- validate object definitions and dump completeness;
- verify custom roles, ACLs, and default privileges;
- resolve the 294 production migration ledger records to exact deployed SQL;
- construct a deterministic baseline;
- restore and compare the isolated staging project.

The previous migration reconciliation remains: 294 production ledger entries; 175 current-main migration files; 111 exact version+name filename matches; 40 same-name/version mismatches; 143 ledger names without a current-main filename match. No new exact deployed-source evidence was supplied in this gate.

A baseline generated from catalog counts, partial SQL files, or guessed migration sources would be non-deterministic and unsafe.

## 4. Staging and production safety

- No migration applied to production or staging.
- No staging reset or restore attempted.
- No production data copied.
- No migration ledger rows fabricated or repaired.
- No test identities, farm-consumer fixtures, or Storage objects created.
- No production schema changes made.

## 5. Required v1.5.5F execution sequence after exports arrive

1. Verify file names, sizes, SHA-256 checksums, encoding, SQL completeness, PostgreSQL version compatibility, and dump headers/footers.
2. Parse and inventory schemas, extensions, types, tables, sequences, constraints, indexes, views, routines, triggers, policies, grants, ownership, and default privileges.
3. Independently inventory excluded/managed objects: Auth and Storage policy/configuration, Storage buckets, API-exposed schemas, publications, cron jobs, and other platform settings. Never export user records, Storage objects, or Vault plaintext secrets for this gate.
4. Reconcile all 294 migration ledger rows to exact SQL bytes or record each unresolved provenance dependency. A matching filename alone is insufficient.
5. Build the baseline in a dedicated recovery branch; preserve exact export checksums and source provenance. Do not apply it to production.
6. Restore into the isolated staging project using a reviewed, explicit restore procedure. Confirm target project identity before every destructive or mutating command.
7. Compare staging against production across object definitions, ACLs, default privileges, RLS policies, routines, triggers, indexes, extensions, and relevant Storage/platform configuration.
8. Run Supabase security advisors and resolve material findings before enabling any application test traffic.
9. Only after parity is demonstrated, provision isolated test actors and begin multi-account farm-consumer custody acceptance.

## 6. Gate decision

**v1.5.5F remains BLOCKED pending private delivery of the authoritative production `schema.sql` and `roles.sql` exports.** The similarly named veterinary/aquaculture schema file in the Library is explicitly rejected as a production snapshot. No baseline or staging restoration is claimed.
