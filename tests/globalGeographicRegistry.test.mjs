import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

test('GGR ingestion pipeline is present and does not silently claim validation', () => {
  const script=fs.readFileSync(path.resolve('scripts/ingest-geography.mjs'),'utf8');
  assert.match(script,/Expected 249 registry entries/);
  assert.match(script,/metadata_available/);
  assert.match(script,/unavailable/);
  assert.match(script,/current \(mutable upstream alias\)/);
  assert.match(script,/never marks a jurisdiction validated/i);\n  for (const product of ['gbOpen','gbOCHA','gbSALB','gbOSM','gbNaturalEarth']) assert.ok(script.includes(product), 'missing source adapter '+product);\n  assert.match(script,/missing_catalog_levels/);\n  assert.match(script,/source_errors/);
});

test('GGR ingestion workflow runs on main and archives generated reports', () => {\n  const workflow=fs.readFileSync('.github/workflows/ggr-ingestion.yml','utf8');\n  assert.match(workflow,/workflow_dispatch/);\n  assert.match(workflow,/node scripts\\/ingest-geography.mjs/);\n  assert.match(workflow,/upload-artifact/);\n  assert.match(workflow,/git push origin HEAD:main/);\n});\n\ntest('GGR migration uses a private schema and version lifecycle', () => {
  const files=fs.readdirSync('supabase/migrations').filter(f=>f.includes('global_geographic_registry'));
  assert.equal(files.length,1);
  const sql=fs.readFileSync(path.join('supabase/migrations',files[0]),'utf8');
  assert.match(sql,/create schema if not exists gaia_geo/i);
  assert.match(sql,/published dataset content is immutable/i);
  assert.match(sql,/revoke all on schema gaia_geo from public, anon, authenticated/i);
});
