#!/usr/bin/env node
/**
 * GGR-2: ingest multiple geoBoundaries source catalogues and report jurisdiction/level gaps.\n * Pipeline revision: 2.1 — per-source and union coverage, with explicit ADM0–ADM5 catalogue gaps.
 *
 * Usage:
 *   node scripts/ingest-geography.mjs
 *   node scripts/ingest-geography.mjs --download
 *
 * Each source catalogue is fetched independently. The optional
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
const SOURCES = [
  { key:'geoboundaries_open', product:'gbOpen', role:'general-purpose open boundaries' },
  { key:'geoboundaries_ocha', product:'gbOCHA', role:'humanitarian COD-AB boundaries' },
  { key:'geoboundaries_salb', product:'gbSALB', role:'UN SALB / nationally contributed boundaries' },
  { key:'geoboundaries_osm', product:'gbOSM', role:'OpenStreetMap-derived boundaries' },
  { key:'geoboundaries_naturalearth', product:'gbNaturalEarth', role:'low-resolution cartographic fallback' }
];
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
const sourceResults = [];
for (const source of SOURCES) {
  const api = `https://www.geoboundaries.org/api/current/${source.product}/ALL/ALL/`;
  try {
    const metadata = await fetchJson(api);
    if (!Array.isArray(metadata)) throw new Error('ALL/ALL response was not an array');
    sourceResults.push({ ...source, api, metadata, error:null });
  } catch (error) {
    sourceResults.push({ ...source, api, metadata:[], error:String(error?.message || error) });
  }
}

const jurisdictions = countries.map(country => {
  const sourceCoverage = {};
  const allLevels = new Set();
  const allLayers = [];
  for (const source of sourceResults) {
    const layers = source.metadata
      .filter(item => String(item.boundaryISO || '').toUpperCase() === country.iso_alpha3)
      .map(item => {
        const level = levelNumber(item.boundaryType);
        return level === null ? null : {
          source_key:source.key,
          source_product:source.product,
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
        };
      }).filter(Boolean).sort((a,b)=>a.level-b.level);
    const levels = [...new Set(layers.map(layer=>layer.level))];
    for (const level of levels) allLevels.add(level);
    allLayers.push(...layers);
    sourceCoverage[source.key] = {
      product:source.product,
      role:source.role,
      status:source.error ? 'source_error' : (layers.length ? 'metadata_available' : 'unavailable'),
      error:source.error,
      available_levels:levels,
      missing_catalog_levels:[0,1,2,3,4,5].filter(level=>!levels.includes(level)),
      boundary_count:layers.length
    };
  }
  return {
    ...country,
    metadata_status:allLayers.length?'metadata_available':'unavailable',
    available_levels:[...allLevels].sort((a,b)=>a-b),
    missing_catalog_levels:[0,1,2,3,4,5].filter(level=>!allLevels.has(level)),
    highest_available_level:allLevels.size?Math.max(...allLevels):null,
    boundary_count:allLayers.length,
    source_coverage:sourceCoverage,
    layers:allLayers
  };
});

const retrievedAt = new Date().toISOString();
const manifest = {
  schema:'gaia-ggr-source-manifest/v2',
  dataset_key:'gaia-global-admin-boundaries',
  source_release:'current (mutable upstream aliases; archive exact files before publication)',
  retrieved_at:retrievedAt,
  jurisdiction_count:countries.length,
  sources:sourceResults.map(source=>({
    key:source.key, product:source.product, role:source.role, api:source.api,
    metadata_record_count:source.metadata.length, error:source.error
  })),
  metadata_record_count:sourceResults.reduce((sum,source)=>sum+source.metadata.length,0),
  jurisdictions
};
const manifestText = JSON.stringify(manifest,null,2)+'\n';
const manifestPath = path.join(OUT,'global-admin-boundaries-manifest.json');
await fs.writeFile(manifestPath,manifestText);

const report = {
  schema:'gaia-ggr-coverage-report/v2',
  retrieved_at:retrievedAt,
  expected_jurisdictions:249,
  assessed_jurisdictions:jurisdictions.length,
  with_any_source_metadata:jurisdictions.filter(c=>c.boundary_count>0).length,
  without_any_source_metadata:jurisdictions.filter(c=>c.boundary_count===0).map(c=>({country_code:c.country_code,name:c.name,iso_alpha3:c.iso_alpha3})),
  source_errors:sourceResults.filter(source=>source.error).map(source=>({key:source.key,product:source.product,error:source.error})),
  by_source:{},
  by_level:{},
  jurisdiction_gaps:jurisdictions.map(c=>({
    country_code:c.country_code,name:c.name,iso_alpha3:c.iso_alpha3,
    available_levels:c.available_levels,
    missing_catalog_levels:c.missing_catalog_levels,
    sources_without_metadata:Object.entries(c.source_coverage).filter(([,v])=>v.status==='unavailable').map(([key])=>key),
    source_errors:Object.entries(c.source_coverage).filter(([,v])=>v.status==='source_error').map(([key])=>key)
  }))
};
for (const source of sourceResults) {
  const matched = jurisdictions.filter(c=>c.source_coverage[source.key]?.boundary_count>0);
  report.by_source[source.key] = {
    product:source.product,role:source.role,
    metadata_records:source.metadata.length,
    jurisdictions_with_metadata:matched.length,
    jurisdictions_without_metadata:jurisdictions.filter(c=>c.source_coverage[source.key]?.status==='unavailable').map(c=>({country_code:c.country_code,name:c.name,iso_alpha3:c.iso_alpha3})),
    error:source.error
  };
}
for (let level=0;level<=5;level++) {
  report.by_level['ADM'+level] = {
    jurisdictions_with_any_source_metadata:jurisdictions.filter(c=>c.available_levels.includes(level)).length,
    jurisdictions_without_catalog_metadata:jurisdictions.filter(c=>!c.available_levels.includes(level)).map(c=>({country_code:c.country_code,name:c.name,iso_alpha3:c.iso_alpha3}))
  };
}
const reportPath = path.join(OUT,'coverage-report.json');
await fs.writeFile(reportPath,JSON.stringify(report,null,2)+'\n');

if (DOWNLOAD) {
  const filesDir=path.join(OUT,'geojson');
  await fs.mkdir(filesDir,{recursive:true});
  const downloads=[];
  for(const country of jurisdictions) for(const layer of country.layers) {
    const url=layer.simplified_geojson_url || layer.full_geojson_url;
    if(!url) continue;
    const response=await fetch(url,{headers:{'User-Agent':'GAIA-GGR-ingestion/2.0'}});
    if(!response.ok) { downloads.push({iso:country.iso_alpha3,source:layer.source_key,level:layer.level,status:'download_failed',http_status:response.status}); continue; }
    const bytes=Buffer.from(await response.arrayBuffer());
    const checksum=sha256(bytes);
    const filename=layer.source_key+'-'+country.iso_alpha3+'-ADM'+layer.level+'-'+checksum.slice(0,12)+'.geojson';
    await fs.writeFile(path.join(filesDir,filename),bytes);
    downloads.push({iso:country.iso_alpha3,source:layer.source_key,level:layer.level,status:'downloaded',file:filename,sha256:checksum,bytes:bytes.length,source_url:url,license:layer.license});
  }
  await fs.writeFile(path.join(OUT,'download-report.json'),JSON.stringify({retrieved_at:new Date().toISOString(),downloads},null,2)+'\n');
}
console.log(JSON.stringify({
  manifest:manifestPath,
  report:path.join(OUT,'coverage-report.json'),
  jurisdictions:jurisdictions.length,
  with_any_source_metadata:report.with_any_source_metadata,
  without_any_source_metadata:report.without_any_source_metadata.length,
  source_errors:report.source_errors.length,
  downloaded:DOWNLOAD
},null,2));
