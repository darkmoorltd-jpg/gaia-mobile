#!/usr/bin/env node
/**
 * GGR-3.1 targeted acquisition.
 *
 * Downloads ABS ASGS Edition 4 Suburbs and Localities features for the two
 * Australian external territories as statistical/locality candidates.
 * These are NOT legal administrative boundaries and are never promoted to
 * gaia_geo ADM tables by this script.
 *
 * Probes the Norwegian Geonorge download API for the official Bouvetøya B20
 * dataset. The API is order/capability based; a capability response is
 * archived for follow-up rather than guessing a download URL.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const OUT=path.join(ROOT,'data/geography/acquisition/ggr3-1');
const TIMEOUT=60000;
const ABS_LAYER='https://geo.abs.gov.au/arcgis/rest/services/ASGS2026/SAL/MapServer/0';
const GEONORGE_UUID='687232b8-a662-4c68-8868-005034c30649';
const GEONORGE_CAPS='https://nedlasting.geonorge.no/api/capabilities/'+GEONORGE_UUID;

function sha256(b){return crypto.createHash('sha256').update(b).digest('hex');}
async function get(url,accept='application/json',attempts=3){
  let last;
  for(let attempt=1;attempt<=attempts;attempt++){
    const ctl=new AbortController();const timer=setTimeout(()=>ctl.abort(),TIMEOUT);
    try{const r=await fetch(url,{signal:ctl.signal,headers:{Accept:accept,'User-Agent':'GAIA-GGR-3.1/1.0'}});
      if(!r.ok)throw new Error('HTTP '+r.status+' '+url);
      return Buffer.from(await r.arrayBuffer());
    }catch(error){last=error;if(attempt<attempts)await new Promise(resolve=>setTimeout(resolve,1000*attempt));}
    finally{clearTimeout(timer);}
  }
  throw last;
}
function validateGeoJSON(gj){
  if(!gj||gj.type!=='FeatureCollection'||!Array.isArray(gj.features)||!gj.features.length)throw new Error('ABS response is not a non-empty GeoJSON FeatureCollection');
  for(const [i,f] of gj.features.entries()){
    if(!f.geometry||!['Polygon','MultiPolygon'].includes(f.geometry.type))throw new Error('Feature '+i+' has no polygon geometry');
    const coords=f.geometry.coordinates.flat(Infinity);
    if(coords.length<4||coords.some(n=>!Number.isFinite(n)))throw new Error('Feature '+i+' has invalid coordinates');
  }
}
await fs.mkdir(OUT,{recursive:true});
const results=[];
const where=encodeURIComponent("STATE_NAME_2026 = 'Other Territories'");
const query=new URL(ABS_LAYER+'/query');
query.searchParams.set('where',decodeURIComponent(where));
query.searchParams.set('outFields','SAL_CODE_2026,SAL_NAME_2026,STATE_CODE_2026,STATE_NAME_2026,AUS_CODE_2026,AUS_NAME_2026,AREA_ALBERS_SQKM');
query.searchParams.set('returnGeometry','true');
query.searchParams.set('outSR','4326');
query.searchParams.set('f','geojson');
query.searchParams.set('resultRecordCount','2000');
try{
  const bytes=await get(query.toString());
  const gj=JSON.parse(bytes.toString('utf8'));
  if(gj.error)throw new Error(JSON.stringify(gj.error));
  validateGeoJSON(gj);
  const targets=gj.features.filter(f=>/christmas island|home island|west island|cocos/i.test(Object.values(f.properties||{}).join(' ')));
  const targetCollection={type:'FeatureCollection',features:targets};
  if(!targets.length)throw new Error('ABS returned Other Territories but none of the three target locality names matched. Inspect full response; no candidate file written.');
  const filename='abs-asgs-ed4-2026-other-territories-locality-candidates.geojson';
  const targetBytes=Buffer.from(JSON.stringify(targetCollection));
  await fs.writeFile(path.join(OUT,filename),targetBytes);
  const fullName='abs-asgs-ed4-2026-other-territories-query-response.geojson';
  await fs.writeFile(path.join(OUT,fullName),bytes);
  results.push({
    key:'abs_asgs_ed4_other_territories_localities',status:'downloaded_candidate',
    url:query.toString(),file:filename,sha256:sha256(targetBytes),bytes:targetBytes.length,
    source_response_file:fullName,source_response_sha256:sha256(bytes),
    feature_count:targets.length,
    features:targets.map(f=>({properties:f.properties,geometry_type:f.geometry.type})),
    licence:'CC BY 4.0 unless dataset notice states otherwise; attribution required',
    use_class:'statistical_locality_only',
    restrictions:['ABS SAL is a statistical approximation of officially recognised localities','ABS explicitly says these approximations do not match legal administrative boundaries','Do not import as ADM0/ADM1/ADM2']
  });
}catch(error){results.push({key:'abs_asgs_ed4_other_territories_localities',status:'acquisition_failed',error:String(error?.message||error)});}
try{
  const bytes=await get(GEONORGE_CAPS);
  const body=bytes.toString('utf8');
  let parsed;try{parsed=JSON.parse(body);}catch{parsed={raw_text:body};}
  const filename='geonorge-b20-bouvetoya-capabilities.json';
  await fs.writeFile(path.join(OUT,filename),JSON.stringify(parsed,null,2)+'\n');
  const codelists={};
  for(const link of (parsed._links||[]).filter(x=>/projection|format|area/.test(x.rel||''))){
    const key=(link.rel||'').split('/').pop();
    try{const listBytes=await get(link.href);codelists[key]=JSON.parse(listBytes.toString('utf8'));}
    catch(error){codelists[key]={error:String(error?.message||error)};}
  }
  const codelistFile='geonorge-b20-bouvetoya-codelists.json';
  await fs.writeFile(path.join(OUT,codelistFile),JSON.stringify(codelists,null,2)+'\n');
  results.push({
    key:'geonorge_b20_bouvetoya',status:'capabilities_retrieved',
    url:GEONORGE_CAPS,file:filename,sha256:sha256(bytes),bytes:bytes.length,codelists_file:codelistFile,codelists,
    licence:'CC BY 4.0 as listed by data.norge.no; verify current product terms and attribution',
    use_class:'official_topographic_land_data_candidate',
    next_step:'Inspect advertised format/area/projection links; complete the Geonorge order/download protocol and convert the delivered land dataset to validated GeoJSON. Do not treat coastline as a legal maritime boundary.'
  });
}catch(error){results.push({key:'geonorge_b20_bouvetoya',status:'capabilities_unavailable',error:String(error?.message||error)});}
const report={schema:'gaia-ggr3-1-acquisition-report/v1',retrieved_at:new Date().toISOString(),results,governance:{
  no_automatic_adm_promotion:true,
  geometry_validation:'Only GeoJSON structural validation is performed here. CRS, topology, positional accuracy, completeness and administrative/legal authority require separate QA.',
  license_gate:'Files remain candidates until the precise dataset licence, attribution, currency and permitted commercial reuse are reviewed.'
}};
await fs.writeFile(path.join(OUT,'acquisition-report.json'),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({report:path.relative(ROOT,path.join(OUT,'acquisition-report.json')),results:results.map(({key,status,error,feature_count,file})=>({key,status,error,feature_count,file}))},null,2));
