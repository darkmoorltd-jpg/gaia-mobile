import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizePhoneNumber } from '../src/utils/phone.ts';

test('Nigeria local format becomes E.164', () => {
  assert.deepEqual(normalizePhoneNumber('08031234567', '+234', 'NG'), {
    ok: true, e164: '+2348031234567', digits: '2348031234567',
  });
});

test('UK trunk zero is removed only for a known trunk-prefix region', () => {
  assert.equal(normalizePhoneNumber('020 7946 0018', '+44', 'GB').e164, '+442079460018');
});

test('explicit international number must match selected calling code', () => {
  assert.equal(normalizePhoneNumber('+5511999999999', '+91', 'IN').ok, false);
  assert.equal(normalizePhoneNumber('+919876543210', '+91', 'IN').e164, '+919876543210');
});

test('international 00 prefix is normalized to plus E.164', () => {
  assert.equal(normalizePhoneNumber('00442079460018', '+44', 'GB').e164, '+442079460018');
});

test('already country-prefixed national digits are not double-prefixed', () => {
  assert.equal(normalizePhoneNumber('12025550123', '+1', 'US').e164, '+12025550123');
});

test('rejects too-short and too-long E.164 digit strings', () => {
  assert.equal(normalizePhoneNumber('123456', '+1', 'US').ok, false);
  assert.equal(normalizePhoneNumber('1234567890123456', '+1', 'US').ok, false);
});

test('rejects an international number with a mismatched selected country', () => {
  assert.equal(normalizePhoneNumber('00442079460018', '+1', 'US').ok, false);
});
