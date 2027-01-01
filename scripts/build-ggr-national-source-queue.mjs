#!/usr/bin/env node
/**
 * Create the national-source discovery queue from current catalogue metadata.
 * Existing boundary_source URLs are leads only, not proof of national authority
 * or reuse permission. ADM levels are source-native catalogue labels.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const input=path.join(ROOT,'data/geography/imports/global-admin-boundaries-manifest.json');
const out=path.join(ROOT,'data/geography/acquisition/ggr3-1/national-source-discovery-queue.json');
const manifest=JSON.parse(await fs.readFile(input,'utf8'));
if(manifest.jurisdiction_count!==249||manifest.jurisdictions?.length!==249)throw new Error('Refusing to create queue from incomplete 249-jurisdiction manifest');
const levels=[2,3,4,5];
const queue=manifest.jurisdictions.map(c=>{
 const missing=levels.filter(n=>!(c.available_levels||[]).includes(n));
 if(!missing.length)return null;
 const leads=(c.layers||[]).map(l=>({
  provider:l.boundary_source||l.source_key,
  source_url:l.boundary_source_url||l.full_geojson_url||null,
  source_product:l.source_product,
  level:l.level,
  unit_count:l.unit_count,
  year:l.boundary_year,
  licence:l.license,
  lead_status:'unverified_source_lead'
 }));
 return {
  country_code:c.country_code,iso_alpha3:c.iso_alpha3,name:c.name,
  jurisdiction_class:c.jurisdiction_class,
  target_missing_catalogue_levels:missing,
  priority:missing.includes(2)?'P0_ADM2':missing.includes(3)?'P1_ADM3':missing.includes(4)?'P2_ADM4':'P3_ADM5',
  discovery_tasks:[
   'Identify national mapping agency / cadastral authority official boundary catalogue',
   'Identify national statistical office official administrative-unit code and boundary release',
   'Check legislation or official gazette establishing administrative tiers and current names',
   'Record dataset-level licence, commercial reuse, attribution, share-alike and redistribution terms',
   'Compare national units against existing catalogue source units and document mismatches'
  ],
  existing_catalogue_source_leads:leads,
  status:'discovery_not_yet_completed',
  warning:'A missing catalogue level does not establish that the jurisdiction has that administrative tier. Do not manufacture units.'
 };
}).filter(Boolean).sort((a,b)=>a.priority.localeCompare(b.priority)||a.name.localeCompare(b.name));
const summary={jurisdictions_with_ADM2_catalogue_gap:queue.filter(x=>x.target_missing_catalogue_levels.includes(2)).length,jurisdictions_with_ADM3_gap:queue.filter(x=>x.target_missing_catalogue_levels.includes(3)).length,jurisdictions_with_ADM4_gap:queue.filter(x=>x.target_missing_catalogue_levels.includes(4)).length,jurisdictions_with_ADM5_gap:queue.filter(x=>x.target_missing_catalogue_levels.includes(5)).length};
await fs.mkdir(path.dirname(out),{recursive:true});
await fs.writeFile(out,JSON.stringify({schema:'gaia-ggr-national-source-discovery-queue/v1',generated_at:new Date().toISOString(),summary,queue},null,2)+'\n');
console.log(JSON.stringify({output:path.relative(ROOT,out),summary,queue_items:queue.length},null,2));
