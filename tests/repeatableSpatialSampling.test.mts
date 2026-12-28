import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createFarmSamplingPlan, matchPointToSamplingStation, areSamplingPlansComparable,
} from '../src/services/agriculturalIntelligence/repeatableSpatialSampling.ts';

const square={type:'Polygon',coordinates:[[[0,0],[0.009,0],[0.009,0.009],[0,0.009],[0,0]]]};
const concave={type:'Polygon',coordinates:[[[0,0],[0.009,0],[0.009,0.003],[0.003,0.003],[0.003,0.009],[0,0.009],[0,0]]]};
const gps=(latitude:number,longitude:number,accuracyM=4)=>({latitude,longitude,accuracyM});

test('creates deterministic stations for the same verified farm boundary',()=>{
  const a=createFarmSamplingPlan(square,'verified');
  const b=createFarmSamplingPlan(JSON.stringify(square),'verified');
  assert.ok(a); assert.ok(b);
  assert.deepEqual(a,b);
  assert.equal(a.stations.length,9);
  assert.equal(a.protocolVersion,'uaia-grid-3x3-v1');
});

test('excludes grid cells outside concave farm geometry',()=>{
  const plan=createFarmSamplingPlan(concave,'verified');
  assert.ok(plan);
  assert.ok(plan.excludedCells>0);
  assert.ok(plan.stations.length<9);
});

test('does not generate a plan from unverified or invalid boundaries',()=>{
  assert.equal(createFarmSamplingPlan(square,'pending'),null);
  assert.equal(createFarmSamplingPlan({type:'Point',coordinates:[0,0]},'verified'),null);
});

test('matches a fresh accurate fix to its stable station ID',()=>{
  const plan=createFarmSamplingPlan(square,'verified');
  assert.ok(plan);
  const station=plan.stations.find(item=>item.id==='r1c1')!;
  const result=matchPointToSamplingStation(plan,gps(station.latitude,station.longitude));
  assert.equal(result.status,'matched');
  assert.equal(result.stationId,'r1c1');
});

test('withholds station matching for missing, weak, ambiguous and off-station GPS',()=>{
  const plan=createFarmSamplingPlan(square,'verified');
  assert.ok(plan);
  assert.equal(matchPointToSamplingStation(plan,null).status,'unlocated');
  assert.equal(matchPointToSamplingStation(plan,gps(0.0015,0.0015,22)).status,'weak_gps');
  assert.equal(matchPointToSamplingStation(plan,gps(0.0045,0.0055,4)).status,'off_station');
});

test('withholds a station match when GPS uncertainty cannot distinguish close stations',()=>{
  const small={type:'Polygon',coordinates:[[[0,0],[0.0006,0],[0.0006,0.0006],[0,0.0006],[0,0]]]};
  const plan=createFarmSamplingPlan(small,'verified');
  assert.ok(plan);
  const result=matchPointToSamplingStation(plan,gps(0.0001,0.0003,10));
  assert.equal(result.status,'ambiguous');
});

test('does not claim comparability after a farm boundary changes',()=>{
  const original=createFarmSamplingPlan(square,'verified');
  const changed=createFarmSamplingPlan({type:'Polygon',coordinates:[[[0,0],[0.010,0],[0.010,0.009],[0,0.009],[0,0]]]},'verified');
  assert.ok(original); assert.ok(changed);
  assert.equal(areSamplingPlansComparable(original,original),true);
  assert.equal(areSamplingPlansComparable(original,changed),false);
  assert.equal(areSamplingPlansComparable(original,null),false);
});
