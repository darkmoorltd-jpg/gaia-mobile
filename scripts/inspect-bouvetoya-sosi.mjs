#!/usr/bin/env node
/**
 * Inspect the acquired Bouvetøya SOSI archive and convert only a clearly
 * identified land/coastline layer. Requires unzip and GDAL/OGR (SOSI driver).
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const DIR=path.join(ROOT,'data/geography/acquisition/ggr3-1');
const report=JSON.parse(await fs.readFile(path.join(DIR,'acquisition-report.json'),'utf8'));
const acquired=report.results.find(x=>x.key==='geonorge_b20_bouvetoya')?.acquisition;
if(!acquired||acquired.status!=='archive_downloaded')throw new Error('No downloaded Bouvetøya archive in acquisition report');
const archive=path.join(DIR,acquired.file);
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'gaia-bouvetoya-'));
execFileSync('unzip',['-q',archive,'-d',temp]);
const files=[];
async function walk(dir){for(const entry of await fs.readdir(dir,{withFileTypes:true})){const p=path.join(dir,entry.name);if(entry.isDirectory())await walk(p);else files.push(p);}}
await walk(temp);
const formats=execFileSync('ogrinfo',['--formats'],{encoding:'utf8'});
const sosiAvailable=/SOSI/i.test(formats);
const vectorFiles=files.filter(f=>/\.(sos|gml|shp)$/i.test(f));
const inspected=[];
for(const file of vectorFiles){
  try{const info=execFileSync('ogrinfo',['-ro','-so',file],{encoding:'utf8',stdio:['ignore','pipe','pipe']});inspected.push({file:path.relative(temp,file),status:'inspected',info});}
  catch(error){inspected.push({file:path.relative(temp,file),status:'inspection_failed',error:String(error.stderr||error.message||error)});}
}
const conversionCandidates=inspected.filter(x=>x.status==='inspected'&&/coast|shore|land|area|areal|kyst|strand/i.test(x.info));
const outputFiles=[];
for(const candidate of conversionCandidates){
  const input=path.join(temp,candidate.file);
  const outName='bouvetoya-'+path.basename(candidate.file).replace(/[^a-zA-Z0-9._-]/g,'-')+'.geojson';
  const output=path.join(DIR,outName);
  try{
    const geojson=execFileSync('ogr2ogr',['-f','GeoJSON','/vsistdout/','-s_srs','EPSG:32731','-t_srs','EPSG:4326',input,'polygons'],{encoding:'utf8',stdio:['ignore','pipe','pipe']});
    const parsed=JSON.parse(geojson);
    if(parsed.type!=='FeatureCollection'||!Array.isArray(parsed.features)||!parsed.features.length)throw new Error('Converted output is not a non-empty GeoJSON FeatureCollection');
    await fs.writeFile(output,JSON.stringify(parsed));
    const stat=await fs.stat(output);
    outputFiles.push({file:outName,bytes:stat.size,feature_count:parsed.features.length,status:'converted_candidate',source_layer:'polygons',source_crs:'EPSG:32731 (Geonorge advertised projection)',target_crs:'EPSG:4326'});
  }catch(error){outputFiles.push({file:outName,status:'conversion_failed',error:String(error.stderr||error.message||error)});}
}
const result={
 schema:'gaia-bouvetoya-sosi-inspection/v1',inspected_at:new Date().toISOString(),
 archive:acquired.file,archive_sha256:acquired.sha256,
 gdal_sosi_driver_available:sosiAvailable,archive_file_count:files.length,
 archive_files:files.map(f=>path.relative(temp,f)),vector_file_count:vectorFiles.length,
 inspected,conversion_candidates:conversionCandidates.map(x=>x.file),converted_candidates:outputFiles,
 policy:'Converted files remain candidate geometry. No automatic ADM promotion. A topographic land/coastline polygon is not a maritime or legal sovereign boundary.'
};
await fs.writeFile(path.join(DIR,'bouvetoya-sosi-inspection.json'),JSON.stringify(result,null,2)+'\n');
console.log(JSON.stringify({archive_file_count:files.length,sosiAvailable,vector_file_count:vectorFiles.length,conversion_candidates:conversionCandidates.length,converted_candidates:outputFiles},null,2));
