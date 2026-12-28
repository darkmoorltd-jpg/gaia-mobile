import test from 'node:test';
import assert from 'node:assert/strict';
import { buildFarmTwinTimeline, type TwinFieldCase, type TwinSpecialistObservation } from '../src/services/agriculturalIntelligence/farmTemporalIntelligence.ts';
const cases: TwinFieldCase[] = [
 {id:'case-1',farm_id:'farm-1',session_id:'session-1',status:'completed',crop_context:{cropName:'Maize'},created_at:'2026-01-01T09:00:00.000Z',completed_at:'2026-01-01T09:05:00.000Z'},
 {id:'case-2',farm_id:'farm-1',session_id:'session-2',status:'completed',crop_context:{cropName:'Maize'},created_at:'2026-01-08T09:00:00.000Z',completed_at:'2026-01-08T09:05:00.000Z'},
 {id:'case-3',farm_id:'farm-1',session_id:'session-3',status:'failed',crop_context:{},created_at:'2026-01-09T09:00:00.000Z',completed_at:null},
];
const observation=(id:string,caseId:string,status:'candidate'|'not_detected'|'failed',label='Fall armyworm'):TwinSpecialistObservation=>({
 id,case_id:caseId,domain:'pest',specialist_id:'PestID',status,
 predictions:status==='candidate'?[{label,taxonId:'spodoptera-frugiperda',confidence:0.81}]:[],
 evidence_ids:[id+'-evidence'],observed_at:caseId==='case-1'?'2026-01-01T09:02:00.000Z':'2026-01-08T09:02:00.000Z',
 confirmation:'specialist_model_candidate',limitations:[],
});
test('groups inspections chronologically and counts linked evidence references',()=>{
 const timeline=buildFarmTwinTimeline('farm-1',cases,[observation('o1','case-1','candidate'),observation('o2','case-2','candidate')]);
 assert.equal(timeline.inspectionCount,3); assert.equal(timeline.completedInspectionCount,2);
 assert.equal(timeline.inspections[0].caseId,'case-1'); assert.equal(timeline.inspections[0].evidenceReferenceCount,1);
});
test('marks the same candidate recurring only across distinct inspections',()=>{
 const timeline=buildFarmTwinTimeline('farm-1',cases.slice(0,2),[observation('o1','case-1','candidate'),observation('o2','case-1','candidate'),observation('o3','case-2','candidate')]);
 assert.equal(timeline.recurringCandidates.length,1); assert.equal(timeline.recurringCandidates[0].observationCount,3);
 assert.equal(timeline.recurringCandidates[0].distinctInspectionCount,2);
 assert.equal(timeline.recurringCandidates[0].interpretation,'repeated_across_inspections');
});
test('does not treat non-detection or failed inference as candidate resolution',()=>{
 const timeline=buildFarmTwinTimeline('farm-1',cases.slice(0,2),[observation('o1','case-1','candidate'),observation('o2','case-2','not_detected'),observation('o3','case-2','failed')]);
 assert.equal(timeline.recurringCandidates.length,1); assert.equal(timeline.recurringCandidates[0].distinctInspectionCount,1);
});
test('ignores observations outside supplied farm cases',()=>{
 const timeline=buildFarmTwinTimeline('farm-1',cases.slice(0,1),[observation('o1','case-1','candidate'),observation('o2','case-2','candidate')]);
 assert.equal(timeline.inspections[0].observationCount,1); assert.equal(timeline.recurringCandidates[0].caseIds.length,1);
});
test('does not generate a farm health score and documents limitations',()=>{
 const timeline=buildFarmTwinTimeline('farm-1',cases,[]);
 assert.equal('healthScore' in timeline,false); assert.ok(timeline.limitations.some((item)=>item.includes('not field prevalence')));
});
