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

test('does not blindly remove a leading zero for US national input', () => {
  assert.equal(normalizePhoneNumber('01234567', '+1', 'US').e164, '+101234567');
});
