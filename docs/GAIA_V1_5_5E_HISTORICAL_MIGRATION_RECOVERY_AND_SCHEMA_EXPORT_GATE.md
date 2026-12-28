# GAIA v1.5.5E — Historical Migration Recovery & Production Schema Export Acquisition

**Gate status: BLOCKED.** No deterministic baseline; no staging schema parity.

## Verified project state
- Production project pxvtvuwlpzwlkdoxjrep: ACTIVE_HEALTHY, PostgreSQL 17.6.1.147, 294 migration ledger entries.
- Staging project ceyngigjjkdpejvqeuzq: migration ledger remains empty.

## Historical source recovery
- Enumerated all 261 commits returned by the GitHub migration-path history endpoint across three pages.
- Inspected deletion commits selected from that index and recovered 31 removed migration-path Git blobs by Git blob SHA.
- Of those 31 blobs, 16 filenames match production ledger migration names; all 16 blob SHAs are identical to the corresponding current-main candidate blob SHAs. They confirm existing current-main source identity, but add no newly recovered missing source.
- The remaining 15 blobs have no exact production-ledger name match and are not credited as recovered applied migrations.
- Thus reconciliation is unchanged: 294 production ledger entries; 175 current-main SQL files; 111 exact version+name matches; 40 same-name/version-mismatch entries; 143 ledger names with no current-main filename match.
- Historical blob inventory: docs/migration-recovery/GAIA_V1_5_5E_HISTORICAL_DELETED_BLOB_CANDIDATES.json

### Scope honesty
The 261-commit index was enumerated, but every historical commit object, unreachable Git object, deleted ref, fork, private archive, and external deployment artifact was not exhaustively traversed. This pass inspected selected deletion commits, not all 261 commit diffs. The accessible GitHub integration does not expose a full git rev-list --all --objects or repository object-database export. Therefore this is an exhaustive index enumeration plus a targeted deletion-commit recovery pass, not proof that every historical source location has been exhausted.

## Artifact and export acquisition
- All 635 GitHub Actions artifacts were enumerated across seven pages: 30 github-pages and 605 gaia-debug-apk. No SQL dump, schema export, database backup, or migration archive was present.
- Available Supabase MCP actions provide project metadata, migration ledger, SQL execution, and migration application; no native pg_dump/schema-export or backup-download action is exposed.
- Production schema export was not acquired. The MCP connection does not expose a database password, database URL, or local pg_dump runtime. No server-side filesystem/OS access was attempted through SQL.

## Required export — private local terminal
Use a trusted local terminal. Do not paste credentials, access tokens, or database URLs into chat. Current Supabase guidance supports authenticated CLI export; for CLI v3, explicitly target the remote project:

    supabase --version
    supabase login
    supabase db dump --remote=pxvtvuwlpzwlkdoxjrep -f schema.sql
    supabase db dump --remote=pxvtvuwlpzwlkdoxjrep -f roles.sql --role-only

Keep schema.sql and roles.sql private; do not commit production dumps to this public application repository. Upload the files privately for validation. Do not export application data, Auth user rows, Storage objects, or Vault plaintext secrets for this schema-only gate.

Coverage caveat: Supabase's standard db dump filters platform-managed schemas such as auth and storage. Custom objects/policies in managed schemas, storage bucket configuration and policies, extensions, grants/default privileges, publication/cron configuration, and other platform settings require separate coverage checks. A schema dump alone is not a complete platform backup.

## Safety decision
- No production DDL, data, or migration history was changed.
- No staging reset or migration was performed.
- No production data, test identities, custody fixtures, or Storage objects were copied/created.
- Do not replay 175 migrations blindly, mark 143 sources recovered from similar filenames, fabricate ledger rows, or build a baseline from catalog counts/fingerprints alone.

## Exit criteria for v1.5.5F
1. Receive authorized schema and role exports privately.
2. Validate dump integrity, compatibility, object coverage, and completeness.
3. Reconcile each of the 294 ledger entries to exact SQL bytes or classify it unresolved with evidence.
4. Review managed-schema objects, grants/default privileges, extensions, storage policies, publications, cron configuration, and platform settings.
5. Build a deterministic baseline in a recovery branch, never directly in production.
6. Restore into isolated staging and compare schema definitions, grants, RLS, routines, triggers, indexes, extensions, and storage policies.
7. Only after parity passes, create isolated test actors and run multi-account/adversarial farm-consumer custody acceptance.

**Decision:** v1.5.5E is complete as an investigation. The engineering gate remains blocked on an authoritative schema export and exact deployment-source provenance.