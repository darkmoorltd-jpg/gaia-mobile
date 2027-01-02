import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyForestRisk } from '../src/utils/forestRisk.ts';

const validSource = {
  hasSource: true,
  qualityStatus: 'valid',
  truncated: false,
};

test('high-confidence GLAD alerts produce elevated screening priority', () => {
  const result = classifyForestRisk({
    ...validSource,
    alerts: [{ umd_glad_landsat_alerts__confidence: 'high' }],
  });
  assert.equal(result.level, 'ELEVATED SCREENING PRIORITY');
  assert.equal(result.high, 1);
});

test('nominal and low alerts produce watch, not confirmed deforestation', () => {
  const result = classifyForestRisk({
    ...validSource,
    alerts: [
      { umd_glad_landsat_alerts__confidence: 'nominal' },
      { umd_glad_landsat_alerts__confidence: 'low' },
    ],
  });
  assert.equal(result.level, 'WATCH');
  assert.equal(result.nominal, 1);
  assert.equal(result.low, 1);
});

test('unknown-only alerts are insufficiently classified', () => {
  const result = classifyForestRisk({
    ...validSource,
    alerts: [{ umd_glad_landsat_alerts__confidence: 'unknown' }],
  });
  assert.equal(result.level, 'INSUFFICIENT CLASSIFICATION');
  assert.equal(result.returned, 1);
});

test('alert records recover missing or understated provider aggregate counts', () => {
  const result = classifyForestRisk({
    ...validSource,
    confidenceCounts: { high: 0, nominal: 0, low: 0, unknown: 0 },
    reportedReturned: 0,
    alerts: [{ umd_glad_landsat_alerts__confidence: 'high' }],
  });
  assert.equal(result.level, 'ELEVATED SCREENING PRIORITY');
  assert.equal(result.returned, 1);
});

test('truncated queries never receive a low-risk classification', () => {
  const result = classifyForestRisk({
    ...validSource,
    truncated: true,
    alerts: [],
  });
  assert.equal(result.level, 'INSUFFICIENT EVIDENCE');
});

test('missing or invalid evidence is not treated as zero disturbance', () => {
  const missing = classifyForestRisk({
    hasSource: false,
    qualityStatus: 'valid',
    truncated: false,
  });
  const invalid = classifyForestRisk({
    hasSource: true,
    qualityStatus: 'invalid',
    truncated: false,
  });
  assert.equal(missing.level, 'INSUFFICIENT EVIDENCE');
  assert.equal(invalid.level, 'INSUFFICIENT EVIDENCE');
});

test('a valid complete query with no alerts is reported as no alerts returned', () => {
  const result = classifyForestRisk({
    ...validSource,
    alerts: [],
    reportedReturned: 0,
  });
  assert.equal(result.level, 'NO ALERTS RETURNED');
  assert.equal(result.returned, 0);
});
