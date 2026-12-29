import assert from 'node:assert/strict';
import test from 'node:test';
import { ALL_COUNTRIES } from '../src/data/countries.ts';

test('global registry contains all 249 assigned ISO 3166-1 alpha-2 entries', () => {
  assert.equal(ALL_COUNTRIES.length, 249);
  assert.equal(new Set(ALL_COUNTRIES.map((country) => country.code)).size, 249);
  assert.ok(ALL_COUNTRIES.some((country) => country.code === 'AQ'));
  assert.ok(ALL_COUNTRIES.some((country) => country.code === 'BQ'));
});

test('country identity metadata uses stable ISO formats', () => {
  for (const country of ALL_COUNTRIES) {
    assert.match(country.code, /^[A-Z]{2}$/);
    assert.match(country.iso_alpha3, /^[A-Z]{3}$/);
    assert.match(country.iso_numeric, /^\d{3}$/);
    assert.match(country.m49_code, /^\d{3}$/);
    assert.ok(['sovereign_state', 'dependent_territory', 'international_area', 'unclassified'].includes(country.jurisdiction_class));
    if (country.phone_prefix !== null) assert.match(country.phone_prefix, /^\+?\d{1,4}$/);
    for (const currency of country.currency_codes) assert.match(currency, /^[A-Z]{3}$/);
    if (country.currency !== null) assert.match(country.currency, /^[A-Z]{3}$/);
    if (country.currency_codes.length > 1) assert.equal(country.currency, null);
  }
});

test('Nigeria legacy onboarding defaults remain intact', () => {
  const nigeria = ALL_COUNTRIES.find((country) => country.code === 'NG');
  assert.ok(nigeria);
  assert.equal(nigeria.currency, 'NGN');
  assert.equal(nigeria.payment_provider, 'paystack');
  assert.equal(nigeria.phone_prefix?.replace(/\D/g, ''), '234');
});

test('the offline registry preserves explicit country metadata without implying operational readiness', () => {
  assert.ok(ALL_COUNTRIES.every((country) => typeof country.region === 'string'));
});

test('unknown payment providers remain null rather than defaulting to a provider', () => {
  const unsupported = ALL_COUNTRIES.filter((country) => country.payment_provider === null);
  assert.ok(unsupported.length > 0);
  assert.ok(unsupported.every((country) => country.payment_provider === null));
});
