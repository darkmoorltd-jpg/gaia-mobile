#!/usr/bin/env node
/**
 * GGR-3: build a deterministic worklist from the latest source manifest and
 * the reviewed targeted-source register. Catalogue gaps are not proof that
 * administrative units exist or are missing in the real world.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const INPUT = path.join(ROOT, 'data/geography/imports/global-admin-boundaries-manifest.json');
const REGISTER = path.join(ROOT, 'data/geography/source-register/targeted-gap-sources.json');
const OUT = path.join(ROOT, 'data/geography/imports/ggr3-gap-worklist.json');
const manifest = JSON.parse(await fs.readFile(INPUT, 'utf8'));
const register = JSON.parse(await fs.readFile(REGISTER, 'utf8'));
if (manifest.jurisdiction_count !== 249 || manifest.jurisdictions?.length !== 249) {
  throw new Error('Expected a complete 249-jurisdiction manifest; refusing partial worklist.');
}
const targeted = new Map(register.jurisdictions.map(item => [item.country_code, item]));
const levels = [0,1,2,3,4,5];
const items = manifest.jurisdictions.map(country => {
  const targetedSource = targeted.get(country.country_code) || null;
  const available = new Set(country.available_levels || []);
  const missing = levels.filter(level => !available.has(level));
  const unresolved = missing.filter(level => !targetedSource?.expected_admin_levels?.includes(level));
  return {
    country_code:country.country_code,
    iso_alpha3:country.iso_alpha3,
    name:country.name,
    jurisdiction_class:country.jurisdiction_class,
    source_metadata_status:country.metadata_status,
    available_catalogue_levels:[...available].sort((a,b)=>a-b),
    missing_catalogue_levels:missing,
    catalogue_gaps_not_yet_confirmed_as_real_admin_gaps:missing,
    targeted_resolution:targetedSource ? {
      resolution:targetedSource.resolution,
      administrative_model:targetedSource.administrative_model,
      expected_admin_levels:targetedSource.expected_admin_levels,
      required_geometry:targetedSource.required_geometry,
      candidate_sources:targetedSource.candidate_sources,
      next_action:targetedSource.next_action
    } : null,
    work_status:targetedSource ? 'targeted_source_review_required' : (missing.length ? 'national_authority_discovery_required' : 'catalogue_levels_present_validation_required')
  };
});
const byLevel = {};
for (const level of levels) {
  const missingItems = items.filter(item => item.missing_catalogue_levels.includes(level));
  byLevel['ADM'+level] = {
    jurisdictions_with_catalogue_metadata:249-missingItems.length,
    jurisdictions_missing_catalogue_metadata:missingItems.length,
    jurisdictions:missingItems.map(item=>({country_code:item.country_code,name:item.name}))
  };
}
const worklist = {
  schema:'gaia-ggr3-gap-worklist/v1',
  generated_at:new Date().toISOString(),
  jurisdiction_count:249,
  targeted_source_register:register,
  summary:{
    jurisdictions_with_any_metadata:items.filter(item=>item.source_metadata_status==='metadata_available').length,
    jurisdictions_without_any_metadata:items.filter(item=>item.source_metadata_status==='unavailable').map(item=>({country_code:item.country_code,name:item.name})),
    targeted_special_cases:items.filter(item=>item.targeted_resolution).map(item=>({country_code:item.country_code,name:item.name,resolution:item.targeted_resolution.resolution})),
    national_authority_discovery_required:items.filter(item=>item.work_status==='national_authority_discovery_required').length,
    catalogue_levels_present_validation_required:items.filter(item=>item.work_status==='catalogue_levels_present_validation_required').length
  },
  by_level:byLevel,
  jurisdictions:items,
  governance:{
    warning:'Missing catalogue levels are discovery gaps, not evidence that the corresponding administrative tier exists. Never synthesize ADM units to fill a numeric target.',
    promotion_gate:'A source may be ingested only after dataset-specific licence review, source authority assessment, temporal currency review, geometry QA, hierarchy validation and human approval.',
    locality_rule:'Statistical areas, suburbs, settlements, islands and postal areas must remain in separate feature classes unless an authoritative source establishes that they are administrative units.'
  }
};
await fs.mkdir(path.dirname(OUT),{recursive:true});
await fs.writeFile(OUT,JSON.stringify(worklist,null,2)+'\n');
console.log(JSON.stringify({output:path.relative(ROOT,OUT),jurisdictions:items.length,summary:worklist.summary,by_level:Object.fromEntries(Object.entries(byLevel).map(([k,v])=>[k,v.jurisdictions_missing_catalogue_metadata]))},null,2));
