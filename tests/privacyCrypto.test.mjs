import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import test from 'node:test';

globalThis.crypto ??= webcrypto;
const { decodeBase64, encodeBase64, loadEncryptionKeyRing, encryptPayload, decryptPayload } =
  await import('../supabase/functions/_shared/gaia-privacy-crypto.mjs');

const b64 = (bytes) => encodeBase64(new Uint8Array(bytes));
const keyA = b64(new Uint8Array(32).fill(0x11));
const keyB = b64(new Uint8Array(32).fill(0x22));
const ringConfig = (active, keys) => JSON.stringify({ active_key_id: active, keys });
const bytes = (value) => new TextEncoder().encode(value);
const text = (value) => new TextDecoder().decode(value);

test('AES-GCM round-trip encrypts with the active key and uses fresh IVs', async () => {
  const ring = await loadEncryptionKeyRing(ringConfig('key-a', { 'key-a': keyA }));
  const first = await encryptPayload(bytes('GAIA privacy export'), ring);
  const second = await encryptPayload(bytes('GAIA privacy export'), ring);
  assert.equal(first.keyId, 'key-a');
  assert.equal(text(await decryptPayload(first.ciphertext, first.iv, first.keyId, ring)), 'GAIA privacy export');
  assert.notEqual(first.iv, second.iv);
});

test('rotation keeps old artifacts decryptable while new encryption uses the new active key', async () => {
  const oldRing = await loadEncryptionKeyRing(ringConfig('key-a', { 'key-a': keyA }));
  const oldArtifact = await encryptPayload(bytes('created-before-rotation'), oldRing);
  const rotated = await loadEncryptionKeyRing(ringConfig('key-b', { 'key-a': keyA, 'key-b': keyB }));
  const newArtifact = await encryptPayload(bytes('created-after-rotation'), rotated);
  assert.equal(newArtifact.keyId, 'key-b');
  assert.equal(text(await decryptPayload(oldArtifact.ciphertext, oldArtifact.iv, oldArtifact.keyId, rotated)), 'created-before-rotation');
  assert.equal(text(await decryptPayload(newArtifact.ciphertext, newArtifact.iv, newArtifact.keyId, rotated)), 'created-after-rotation');
});

test('retiring a key makes its artifact fail closed; retained-key recovery succeeds', async () => {
  const oldOnly = await loadEncryptionKeyRing(ringConfig('key-a', { 'key-a': keyA }));
  const artifact = await encryptPayload(bytes('recover-me'), oldOnly);
  const withBoth = await loadEncryptionKeyRing(ringConfig('key-b', { 'key-a': keyA, 'key-b': keyB }));
  const retired = await loadEncryptionKeyRing(ringConfig('key-b', { 'key-b': keyB }));
  await assert.rejects(decryptPayload(artifact.ciphertext, artifact.iv, artifact.keyId, retired), /encryption_key_id_unknown/);
  assert.equal(text(await decryptPayload(artifact.ciphertext, artifact.iv, artifact.keyId, withBoth)), 'recover-me');
});

test('ciphertext, authentication tag, wrong key and IV tampering are rejected', async () => {
  const ring = await loadEncryptionKeyRing(ringConfig('key-a', { 'key-a': keyA, 'key-b': keyB }));
  const artifact = await encryptPayload(bytes('integrity-check'), ring);
  const changedCiphertext = artifact.ciphertext.slice(); changedCiphertext[0] ^= 1;
  await assert.rejects(decryptPayload(changedCiphertext, artifact.iv, 'key-a', ring));
  const changedTag = artifact.ciphertext.slice(); changedTag[changedTag.length - 1] ^= 1;
  await assert.rejects(decryptPayload(changedTag, artifact.iv, 'key-a', ring));
  await assert.rejects(decryptPayload(artifact.ciphertext, artifact.iv, 'key-b', ring));
  await assert.rejects(decryptPayload(artifact.ciphertext, encodeBase64(new Uint8Array(11)), 'key-a', ring), /invalid_encrypted_payload/);
  await assert.rejects(decryptPayload(new Uint8Array(15), artifact.iv, 'key-a', ring), /invalid_encrypted_payload/);
});

test('malformed key rings, invalid key sizes and excessive key count are rejected', async () => {
  await assert.rejects(loadEncryptionKeyRing(undefined), /encryption_keyring_missing/);
  await assert.rejects(loadEncryptionKeyRing('{'), /encryption_keyring_invalid_json/);
  await assert.rejects(loadEncryptionKeyRing(JSON.stringify([])), /encryption_keyring_invalid_shape/);
  await assert.rejects(loadEncryptionKeyRing(ringConfig('missing', { 'key-a': keyA })), /encryption_keyring_invalid_ids/);
  await assert.rejects(loadEncryptionKeyRing(ringConfig('key-a', { 'key-a': b64(new Uint8Array(16)) })), /encryption_key_must_be_32_bytes/);
  const eightPlus = Object.fromEntries(Array.from({length:9}, (_,i)=>['key-'+i,keyA]));
  await assert.rejects(loadEncryptionKeyRing(ringConfig('key-0', eightPlus)), /encryption_keyring_invalid_ids/);
  await assert.throws(() => decodeBase64('not-base64!'), /invalid_base64/);
  await assert.throws(() => decodeBase64('AB=='), /noncanonical_base64/);
});

test('envelope key ID and request metadata mismatch is rejected by the worker contract', async () => {
  const source = await (await import('node:fs/promises')).readFile(
    new URL('../supabase/functions/gaia-privacy-export/index.ts', import.meta.url), 'utf8');
  assert.match(source, /envelope\.key_id !== artifact\.key_id/);
  assert.match(source, /artifact\.key_id/);
});
