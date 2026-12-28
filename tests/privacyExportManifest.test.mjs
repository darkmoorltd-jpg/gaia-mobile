import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const manifest = JSON.parse(await readFile(new URL('../privacy/gaia-subject-export.v1.json', import.meta.url), 'utf8'));
const forbidden = new Set(manifest.global_exclusions.map((x) => x.toLowerCase()));

test('manifest is versioned and fail-closed', () => {
  assert.equal(manifest.manifest_id, 'gaia-subject-export');
  assert.match(manifest.version, /^\\d+\\.\\d+\\.\\d+$/);
  assert.equal(manifest.execution_enabled, false);
  assert.equal(manifest.storage.enabled, false);
  assert.equal(manifest.deletion.enabled, false);
});

test('every export table binds ownership to the authenticated subject', () => {
  assert.ok(manifest.tables.length > 0);
  for (const table of manifest.tables) {
    assert.equal(table.schema, 'public');
    assert.ok(['direct_subject_foreign_key', 'direct_subject_primary_key'].includes(table.ownership.kind));
    assert.equal(table.ownership.column, 'user_id');
    assert.equal(table.ownership.verified_target, 'auth.users.id');
    assert.equal(table.shared_record, false);
    assert.ok(table.fields.length > 0);
  }
});

test('field allowlists are unique and contain no globally forbidden fields', () => {
  for (const table of manifest.tables) {
    assert.equal(new Set(table.fields).size, table.fields.length, table.table);
    assert.equal(new Set(table.excluded_fields).size, table.excluded_fields.length, table.table);
    for (const field of table.fields) {
      assert.equal(forbidden.has(field.toLowerCase()), false, `${table.table}.${field}`);
    }
  }
});

test('shared and financially sensitive tables remain deferred', () => {
  const deferred = new Set(manifest.deferred_tables.map((x) => x.table));
  for (const table of ['messages', 'payment_history', 'wallet_transactions', 'insurance_policies', 'insurance_claims']) {
    assert.ok(deferred.has(table), table);
    assert.equal(manifest.tables.some((x) => x.table === table), false, table);
  }
});

test('client cannot select a subject identity and storage export is disabled', () => {
  assert.equal(manifest.identity_binding.client_supplied_subject_id_allowed, false);
  assert.equal(manifest.identity_binding.source, 'verified_supabase_auth_jwt');
  assert.equal(manifest.storage.enabled, false);
  assert.equal(manifest.deletion.enabled, false);
});
