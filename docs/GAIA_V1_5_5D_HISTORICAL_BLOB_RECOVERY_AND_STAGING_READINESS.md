# GAIA v1.5.5D — Historical Git Blob Recovery & Staging Readiness

Date: 2026-12-28
Repository: darkmoorltd-jpg/gaia-mobile
Production project: pxvtvuwlpzwlkdoxjrep
Staging project: ceyngigjjkdpejvqeuzq

## Gate result

**BLOCKED — historical recovery produced one verified deleted-blob retrieval, but did not recover the missing production migration sources or establish staging parity.**

No production or staging DDL was executed. No migration was applied. No database was reset. No production data was copied. No test users, custody fixtures, or storage objects were created.

## Work performed

1. Re-read the installed Supabase engineering/security guidance.
2. Re-read the production migration ledger: 294 entries.
3. Re-read GitHub migration-path history: 261 commits across the three pages previously inspected.
4. Inspected historical commits explicitly describing migration filename alignment and removal.
5. Retrieved a deleted migration blob by its immutable Git blob SHA.
6. Inspected the GitHub Actions artifact listing (first page, 100-item page size). The returned leading entries were GitHub Pages artifacts; this is not evidence that no other artifact types exist on later pages.
7. Confirmed the available Supabase MCP actions do not provide a complete native schema-only pg_dump download or an authorized database connection string suitable for pg_dump.

## Historical blob recovery evidence

Recovered the deleted blob:

- Former path: `supabase/migrations/20261228041500_gaia_contradiction_benchmark_list_domain_scope_fix_v1.sql`
- Git blob SHA: `3fc8f23b9e55f19f8a98479e669735336f986087`
- Removal commit: `0286ae54330d61d56b3cd799481f7a2934d50ead`
- The production ledger contains the same migration name at version `20261228041532`.
- The corrected current-version file is a separate source candidate; the removed blob is evidence of a prior misversioned filename, not proof of the exact SQL bytes deployed to production.

This validates that Git blob recovery is technically possible when a deletion commit and blob SHA are known. It does not resolve the 143 ledger entries without a same-name file on main, and it does not establish deployment provenance.

## Current unresolved migration reconciliation

The v1.5.5C reconciliation remains authoritative:

- Production ledger entries: 294.
- Current main SQL migration files: 175.
- Exact version-and-name filename matches: 111.
- Same-name, different-version files: 40.
- No same-name file on main: 143.

The historical commit audit performed in this gate was targeted, not exhaustive across every commit, fork, tag, unreachable Git object, backup, CI artifact, or deployment archive. Therefore, the 143 unmatched entries must not be described as unrecoverable. They remain unresolved pending an exhaustive source search and authoritative deployment artifact reconciliation.

## CI / deployment artifact findings

The first GitHub Actions artifacts page reports 635 artifacts in total. The leading returned entries were named `github-pages`. Artifact pagination and workflow-specific inspection were not completed, and GitHub artifact downloads are not equivalent to a database migration archive unless their contents and provenance are verified.

No authoritative Supabase deployment SQL archive or complete schema-only export was obtained in this gate.

## Staging readiness

Staging project `ceyngigjjkdpejvqeuzq` remains isolated and must not be treated as schema-parity ready. Its earlier audit found an empty migration ledger. No baseline was constructed or applied in this gate.

## Required inputs to unblock

1. An authorized complete production schema-only export (including required schemas, functions, triggers, constraints, indexes, policies, grants, and extension declarations), delivered through an approved secure channel.
2. Archived exact migration SQL for unresolved production ledger entries, or verifiable deployment artifacts with immutable hashes and provenance.
3. Access to all relevant repository forks, tags, release assets, historical refs, and CI artifacts if they are outside the currently inspected GitHub repository history.
4. A controlled staging restore procedure and explicit approval to restore the recovered baseline into the isolated staging project.

Do not provide service-role keys, database passwords, or access tokens in chat. Use an approved secure secret-sharing or project access mechanism.

## Exit criteria

This gate can pass only when every production ledger entry is classified as:
- exact deployed SQL source recovered and hash-verified;
- superseded/misversioned source resolved with authoritative deployed bytes;
- or explicitly unresolved with a named external artifact dependency.

Then:
- validate a complete schema-only export;
- build a deterministic baseline from reviewed sources;
- restore into staging;
- compare schema definitions, grants, RLS, functions, triggers, indexes, storage policies, and relevant platform configuration;
- only after parity, provision independent test actors and execute custody acceptance.

**No positive multi-account acceptance was run.**
