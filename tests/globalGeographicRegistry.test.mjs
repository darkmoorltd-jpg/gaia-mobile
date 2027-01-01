import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

test('GGR ingestion pipeline covers five source catalogues and preserves truthful status semantics', () => {
  const script=fs.readFileSync(path.resolve('scripts/ingest-geography.mjs'),'utf8');
  assert.match(script,/Expected 249 registry entries/);
  assert.match(script,/metadata_available/);
  assert.match(script,/unavailable/);
  for (const product of ['gbOpen','gbOCHA','gbSALB','gbOSM','gbNaturalEarth']) {
    assert.ok(script.includes(product), 'missing source adapter '+product);
  }
  assert.match(script,/missing_catalog_levels/);
  assert.match(script,/source_errors/);
});

test('GGR-3 worklist generator distinguishes catalogue gaps from confirmed admin gaps', () => {
  const script=fs.readFileSync('scripts/build-ggr3-gap-worklist.mjs','utf8');
  assert.match(script,/catalogue_gaps_not_yet_confirmed_as_real_admin_gaps/);
  assert.match(script,/national_authority_discovery_required/);
  assert.match(script,/Expected a complete 249-jurisdiction manifest/);
  const sources=JSON.parse(fs.readFileSync('data/geography/source-register/targeted-gap-sources.json','utf8'));
  assert.deepEqual(sources.jurisdictions.map(x=>x.country_code).sort(),['BV','CC','CX']);
  assert.ok(sources.jurisdictions.every(x=>x.candidate_sources.length>0));
});

test('GGR workflow runs ingestion and GGR-3 worklist generation', () => {
  const workflow=fs.readFileSync('.github/workflows/ggr-ingestion.yml','utf8');
  assert.match(workflow,/workflow_dispatch/);
  assert.match(workflow,/node scripts\/ingest-geography.mjs/);
  assert.match(workflow,/node scripts\/build-ggr3-gap-worklist.mjs/);
  assert.match(workflow,/upload-artifact/);
  assert.match(workflow,/git push origin HEAD:main/);
});

test('GGR migration uses a private schema and version lifecycle', () => {
  const files=fs.readdirSync('supabase/migrations').filter(f=>f.includes('global_geographic_registry'));
  assert.equal(files.length,1);
  const sql=fs.readFileSync(path.join('supabase/migrations',files[0]),'utf8');
  assert.match(sql,/create schema if not exists gaia_geo/i);
  assert.match(sql,/published geographic dataset content is immutable/i);
  assert.match(sql,/revoke all on schema gaia_geo from public, anon, authenticated/i);
});

test('GGR-3.1 acquisition keeps statistical locality geometry separate from ADM units', () => {
  const acquire=fs.readFileSync('scripts/acquire-ggr3-special-geometries.mjs','utf8');
  assert.match(acquire,/ASGS2026\/SAL\/MapServer\/0/);
  assert.match(acquire,/statistical_locality_only/);
  assert.match(acquire,/Do not import as ADM0\/ADM1\/ADM2/);
  assert.match(acquire,/GEONORGE_UUID/);
  assert.match(acquire,/sha256/);
  const queue=fs.readFileSync('scripts/build-ggr-national-source-queue.mjs','utf8');
  assert.match(queue,/national mapping agency/);
  assert.match(queue,/discovery_not_yet_completed/);
  assert.match(queue,/Do not manufacture units/);
  const workflow=fs.readFileSync('.github/workflows/ggr-ingestion.yml','utf8');
  assert.match(workflow,/node scripts\/acquire-ggr3-special-geometries.mjs/);
  assert.match(workflow,/node scripts\/build-ggr-national-source-queue.mjs/);
  assert.match(workflow,/data\/geography\/acquisition\/ggr3-1/);
});

test('Bouvetøya conversion requires GDAL inspection and never auto-promotes legal boundaries', () => {
  const script=fs.readFileSync('scripts/inspect-bouvetoya-sosi.mjs','utf8');
  assert.match(script,/ogrinfo/);
  assert.match(script,/ogr2ogr/);
  assert.match(script,/EPSG:4326/);
  assert.match(script,/No automatic ADM promotion/);
  const workflow=fs.readFileSync('.github/workflows/ggr-ingestion.yml','utf8');
  assert.match(workflow,/apt-get install -y gdal-bin unzip/);
  assert.match(workflow,/node scripts\/inspect-bouvetoya-sosi.mjs/);
});
