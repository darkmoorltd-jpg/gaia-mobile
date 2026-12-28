import test from 'node:test';
import assert from 'node:assert/strict';
import { assignFarmObservationZone } from '../src/services/agriculturalIntelligence/farmSpatialIntelligence.ts';

const square = { type: 'Polygon', coordinates: [[[0,0],[0.01,0],[0.01,0.01],[0,0.01],[0,0]]] };
const gps = (latitude:number, longitude:number, accuracyM=5) => ({ latitude, longitude, accuracyM });

test('assigns a point to a deterministic sector only inside a verified polygon', () => {
  const result = assignFarmObservationZone(square, 'verified', gps(0.008, 0.002));
  assert.equal(result.status, 'assigned');
  assert.equal(result.zoneId, 'north_west');
});

test('withholds assignment when GPS uncertainty overlaps the boundary', () => {
  const result = assignFarmObservationZone(square, 'verified', gps(0.00002, 0.005, 10));
  assert.equal(result.status, 'boundary_uncertain');
  assert.equal(result.zoneId, null);
});

test('does not assign a point outside the farm polygon', () => {
  const result = assignFarmObservationZone(square, 'verified', gps(0.005, 0.02));
  assert.equal(result.status, 'outside_boundary');
});

test('does not infer zones from unverified or invalid boundaries', () => {
  assert.equal(assignFarmObservationZone(square, 'not_submitted', gps(0.005,0.005)).status, 'boundary_unverified');
  assert.equal(assignFarmObservationZone({type:'Point',coordinates:[0,0]}, 'verified', gps(0.005,0.005)).status, 'invalid_boundary');
});

test('keeps missing or weak GPS unlocated', () => {
  assert.equal(assignFarmObservationZone(square, 'verified', null).status, 'unlocated');
  assert.equal(assignFarmObservationZone(square, 'verified', gps(0.005,0.005,45)).status, 'unlocated');
});
