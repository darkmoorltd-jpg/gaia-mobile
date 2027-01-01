#!/usr/bin/env node
/**
 * GGR-2: ingest geoBoundaries Open metadata into a reproducible local manifest.
 *
 * Usage:
 *   node scripts/ingest-geography.mjs
 *   node scripts/ingest-geography.mjs --download
 *
 * The metadata catalog is fetched once from geoBoundaries. The optional
 * --download flag retrieves simplified GeoJSON files where supplied. This
 * script never marks a jurisdiction validated: metadata presence is not
 * equivalent to verified administrative completeness.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const COUNTRY_FILE = path.join(ROOT, 'src/data/countries.ts');
const OUT = path.join(ROOT, 'data/geography/imports');
const API = 'https://www.geoboundaries.org/api/current/gbOpen/ALL/ALL/';
const DOWNLOAD = process.argv.includes('--download');
const TIMEOUT_MS = 60000;

function parseCountries(source) {
  const entries = [...source.matchAll(/\{\s*"code":\s*"([A-Z]{2})"[\s\S]*?"name":\s*"([^"]+)"[\s\S]*?"iso_alpha3":\s*"([A-Z]{3})"[\s\S]*?"jurisdiction_class":\s*"([^"]+)"[\s\S]*?\n\s*\}/g)];
  const countries = entries.map(m => ({ country_code:m[1], name:m[2], iso_alpha3:m[3], jurisdiction_class:m[4] }));
  const codes = new Set();
  const iso3 = new Set();
  for (const c of countries) {
    if (codes.has(c.country_code) || iso3.has(c.iso_alpha3)) throw new Error('Duplicate jurisdiction code: '+JSON.stringify(c));
    codes.add(c.country_code); iso3.add(c.iso_alpha3);
  }
  if (countries.length !== 249) throw new Error('Expected 249 registry entries; parsed '+countries.length+'. Refusing to generate a partial registry.');
  return countries;
}

async function fetchJson(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(url, { signal:controller.signal, headers:{'Accept':'application/json','User-Agent':'GAIA-GGR-ingestion/1.0'} });
    if (!response.ok) throw new Error('HTTP '+response.status+' for '+url);
    return await response.json();
  } finally { clearTimeout(timer); }
}

function sha256(buffer) { return crypto.createHash('sha256').update(buffer).digest('hex'); }
function levelNumber(value) {
  const m = String(value || '').match(/ADM(\d+)/i);
  return m ? Number(m[1]) : null;
}

await fs.mkdir(OUT, {recursive:true});
const countrySource = await fs.readFile(COUNTRY_FILE, 'utf8');
const countries = parseCountries(countrySource);
const metadata = await fetchJson(API);
if (!Array.isArray(metadata)) throw new Error('geoBoundaries ALL/ALL response was not an array');

const byIso = new Map(countries.map(c => [c.iso_alpha3, []]));
const seenBoundaryIds = new Set();
for (const item of metadata) {
  const iso = String(item.boundaryISO || '').toUpperCase();
  const level = levelNumber(item.boundaryType);
  if (!byIso.has(iso) || level === null) continue;
  if (item.boundaryID && seenBoundaryIds.has(item.boundaryID)) throw new Error('Duplicate boundaryID '+item.boundaryID);
  if (item.boundaryID) seenBoundaryIds.add(item.boundaryID);
  byIso.get(iso).push({
    boundary_id:item.boundaryID || null,
    level,
    level_code:item.boundaryType,
    canonical_name:item.boundaryCanonical || null,
    boundary_name:item.boundaryName || null,
    unit_count:Number(item.admUnitCount || 0),
    boundary_year:item.boundaryYearRepresented || item.boundaryYear || null,
    boundary_source:item.boundarySource || null,
    boundary_source_url:item.boundarySourceURL || null,
    license:item.boundaryLicense || item.licenseDetail || null,
    full_geojson_url:item.gjDownloadURL || null,
    simplified_geojson_url:item.simplifiedGeometryGeoJSON || null,
    source_updated_at:item.sourceDataUpdateDate || null,
    build_date:item.buildDate || null,
    metadata:item
  });
}

const coverage = countries.map(c => {
  const layers = (byIso.get(c.iso_alpha3) || []).sort((a,b)=>a.level-b.level);
  return {
    ...c,
    metadata_status:layers.length?'metadata_available':'unavailable',
    available_levels:[...new Set(layers.map(x=>x.level))],
    highest_available_level:layers.length?Math.max(...layers.map(x=>x.level)):null,
    boundary_count:layers.length,
    layers
  };
});
const retrievedAt = new Date().toISOString();
const manifest = {
  schema:'gaia-ggr-source-manifest/v1',
  dataset_key:'geoboundaries-gbopen',
  source_release:'current (mutable upstream alias)',
  source_api:API,
  retrieved_at:retrievedAt,
  jurisdiction_count:countries.length,
  metadata_record_count:metadata.length,
  jurisdictions:coverage
};
const manifestText = JSON.stringify(manifest,null,2)+'\n';
const manifestPath = path.join(OUT,'geoboundaries-gbopen-manifest.json');
await fs.writeFile(manifestPath,manifestText);
const report = {
  schema:'gaia-ggr-coverage-report/v1',
  retrieved_at:retrievedAt,
  expected_jurisdictions:249,
  assessed_jurisdictions:coverage.length,
  with_metadata:coverage.filter(c=>c.boundary_count>0).length,
  without_metadata:coverage.filter(c=>c.boundary_count===0).map(c=>({country_code:c.country_code,name:c.name,iso_alpha3:c.iso_alpha3})),
  levels:{}
};
for(let level=0;level<=5;level++) report.levels['ADM'+level]=coverage.filter(c=>c.available_levels.includes(level)).length;
await fs.writeFile(path.join(OUT,'coverage-report.json'),JSON.stringify(report,null,2)+'\n');

if (DOWNLOAD) {
  const filesDir=path.join(OUT,'geojson');
  await fs.mkdir(filesDir,{recursive:true});
  const downloads=[];
  for(const country of coverage) for(const layer of country.layers) {
    const url=layer.simplified_geojson_url || layer.full_geojson_url;
    if(!url) continue;
    const response=await fetch(url,{headers:{'User-Agent':'GAIA-GGR-ingestion/1.0'}});
    if(!response.ok) { downloads.push({iso:country.iso_alpha3,level:layer.level,status:'download_failed',http_status:response.status}); continue; }
    const bytes=Buffer.from(await response.arrayBuffer());
    const checksum=sha256(bytes);
    const filename=country.iso_alpha3+'-ADM'+layer.level+'-'+checksum.slice(0,12)+'.geojson';
    await fs.writeFile(path.join(filesDir,filename),bytes);
    downloads.push({iso:country.iso_alpha3,level:layer.level,status:'downloaded',file:filename,sha256:checksum,bytes:bytes.length,source_url:url,license:layer.license});
  }
  await fs.writeFile(path.join(OUT,'download-report.json'),JSON.stringify({retrieved_at:new Date().toISOString(),downloads},null,2)+'\n');
}
console.log(JSON.stringify({
  manifest:manifestPath,
  report:path.join(OUT,'coverage-report.json'),
  jurisdictions:coverage.length,
  with_metadata:report.with_metadata,
  without_metadata:report.without_metadata.length,
  downloaded:DOWNLOAD
},null,2));
