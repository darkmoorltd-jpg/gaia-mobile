import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildComparableStationTrends,
  type LongitudinalCase,
  type LongitudinalObservation,
  type LongitudinalEvidence,
} from '../src/services/agriculturalIntelligence/farmLongitudinalComparison.ts';

const cases: LongitudinalCase[] = [
  {id:'c1',farm_id:'f1',status:'completed',crop_context:{growthStage:'vegetative'},created_at:'2026-01-01T00:00:00Z'},
  {id:'c2',farm_id:'f1',status:'completed',crop_context:{growthStage:'vegetative'},created_at:'2026-01-08T00:00:00Z'},
  {id:'c3',farm_id:'f1',status:'completed',crop_context:{growthStage:'flowering'},created_at:'2026-01-15T00:00:00Z'},
  {id:'c4',farm_id:'f1',status:'failed',crop_context:{growthStage:'vegetative'},created_at:'2026-01-20T00:00:00Z'},
];
const defaultFingerprint='sha256:'+'a'.repeat(64);
const provenanceFor=(version:string)=>version && /^sha256:[0-9a-f]{64}$/.test(version)
 ? {status:'verified',fingerprint:version} : {status:'unverifiable',fingerprint:null};
const observation=(id:string,caseId:string,version=defaultFingerprint,status='candidate'):LongitudinalObservation=>({
 id,case_id:caseId,domain:'pest',specialist_id:'PestID',specialist_version:version || null,model_provenance:provenanceFor(version),status,
 predictions:[{taxonId:'spodoptera-frugiperda',label:'Fall armyworm',confidence:0.8}],
 evidence_ids:['e-'+id],observed_at:caseId==='c1'?'2026-01-01T00:01:00Z':'2026-01-08T00:01:00Z',
});
const evidence=(id:string,caseId:string,stationId='r1c1',boundary='boundary-a'):LongitudinalEvidence=>({
 id,case_id:caseId,captured_at:'2026-01-01T00:00:30Z',
 quality:{repeatableSampling:{status:'matched',stationId,protocolVersion:'uaia-grid-3x3-v1',boundarySignature:boundary,planSignature:'plan-'+boundary}},
});

test('groups only same station, growth stage, model version and boundary protocol',()=>{
 const result=buildComparableStationTrends(cases.slice(0,2),[observation('o1','c1'),observation('o2','c2')],[evidence('e-o1','c1'),evidence('e-o2','c2')]);
 assert.equal(result.trends.length,1);
 assert.equal(result.trends[0].inspection_count,2);
 assert.equal(result.trends[0].interpretation,'repeated_at_station');
 assert.equal(result.trends[0].specialist_version,defaultFingerprint);
});

test('separates growth stages and model versions instead of mixing trends',()=>{
 const rows=[
  observation('o1','c1',defaultFingerprint),
  observation('o2','c2',defaultFingerprint),
  observation('o3','c2','sha256:'+'b'.repeat(64)),
  observation('o4','c3',defaultFingerprint),
 ];
 const ev=[evidence('e-o1','c1'),evidence('e-o2','c2'),evidence('e-o3','c2'),evidence('e-o4','c3')];
 const result=buildComparableStationTrends(cases.slice(0,3),rows,ev);
 assert.equal(result.trends.length,3);
 assert.equal(result.trends.filter(item=>item.inspection_count===2).length,1);
 assert.equal(result.trends.filter(item=>item.inspection_count===1).length,2);
});

test('excludes missing stage, missing model version, unmatched GPS and incomplete cases',()=>{
 const rows=[
  observation('o1','c1',defaultFingerprint),
  observation('o2','c3',''),
  observation('o5','c2',defaultFingerprint),
  observation('o3','c4',defaultFingerprint),
  observation('o4','c1',defaultFingerprint,'not_detected'),
  observation('o6','c1',defaultFingerprint),
 ];
 const ev=[
  evidence('e-o1','c1','r1c1'),
  evidence('e-o2','c3','r1c1'),
  evidence('e-o5','c2','r1c1'),
  evidence('e-o3','c4','r1c1'),
  evidence('e-o4','c1','r1c1'),
  {id:'e-o6',case_id:'c1',captured_at:'2026-01-01T00:00:30Z',quality:{repeatableSampling:{status:'off_station',stationId:null,protocolVersion:'uaia-grid-3x3-v1',boundarySignature:'boundary-a',planSignature:'plan-boundary-a'}}},
 ];
 const result=buildComparableStationTrends([
  cases[0],{...cases[1],crop_context:{}},cases[2],cases[3],
 ],rows,ev);
 assert.equal(result.excluded.missing_growth_stage,1);
 assert.equal(result.excluded.missing_model_version,1);
 assert.equal(result.excluded.incomplete_inspections,1);
 assert.equal(result.excluded.unsupported_observation_status,1);
 assert.equal(result.excluded.unmatched_station_evidence,1);
});

test('does not compare observations from changed boundary signatures',()=>{
 const result=buildComparableStationTrends(cases.slice(0,2),[
  observation('o1','c1'),observation('o2','c2'),
 ],[evidence('e-o1','c1','r1c1','boundary-a'),evidence('e-o2','c2','r1c1','boundary-b')]);
 assert.equal(result.trends.length,2);
 assert.ok(result.trends.every(item=>item.inspection_count===1));
});

test('deduplicates multiple frames from one inspection and never computes a health score',()=>{
 const result=buildComparableStationTrends(cases.slice(0,2),[
  observation('o1','c1'),observation('o2','c2'),
 ],[
  evidence('e-o1','c1'),evidence('e-o1-extra','c1'),evidence('e-o2','c2'),
 ]);
 assert.equal(result.trends[0].inspection_count,2);
 assert.equal('healthScore' in result,false);
});

test('soil visual-class trends do not require crop growth stage',()=>{
 const soilCases: LongitudinalCase[] = [
  {id:'s1',farm_id:'f1',status:'completed',crop_context:{},created_at:'2026-02-01T00:00:00Z'},
  {id:'s2',farm_id:'f1',status:'completed',crop_context:null,created_at:'2026-02-08T00:00:00Z'},
 ];
 const soilObservation=(id:string,caseId:string):LongitudinalObservation=>({
  id,case_id:caseId,domain:'soil',specialist_id:'SoilID',specialist_version:defaultFingerprint,model_provenance:provenanceFor(defaultFingerprint),
  status:'candidate',predictions:[{label:'loamy soil',confidence:0.7}],
  evidence_ids:['e-'+id],observed_at:'2026-02-01T00:01:00Z',
 });
 const result=buildComparableStationTrends(soilCases,[soilObservation('s-o1','s1'),soilObservation('s-o2','s2')],[
  evidence('e-s-o1','s1'),evidence('e-s-o2','s2'),
 ]);
 assert.equal(result.trends.length,1);
 assert.equal(result.trends[0].crop_stage,'not_applicable');
 assert.equal(result.trends[0].inspection_count,2);
});

test('rejects legacy aliases and unverifiable model claims from strict trends',()=>{
 const legacy=observation('legacy','c1','pests_102class');
 const forged=observation('forged','c2',defaultFingerprint);
 forged.model_provenance={status:'unverifiable',fingerprint:null};
 const result=buildComparableStationTrends(cases.slice(0,2),[legacy,forged],[
  evidence('e-legacy','c1'),evidence('e-forged','c2'),
 ]);
 assert.equal(result.trends.length,0);
 assert.equal(result.excluded.missing_model_version,2);
});
