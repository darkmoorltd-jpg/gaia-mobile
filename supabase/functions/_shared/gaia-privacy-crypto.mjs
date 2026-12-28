/**
 * Runtime-neutral AES-256-GCM primitives shared by the Supabase Edge Function
 * and executable Node test harness. Requires Web Crypto, atob and btoa.
 */
export function decodeBase64(value) {
  if (typeof value !== "string" || value.length === 0 || value.length % 4 !== 0 ||
      !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)) {
    throw new Error("invalid_base64");
  }
  const binary = atob(value);
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  if (encodeBase64(bytes) !== value) throw new Error("noncanonical_base64");
  return bytes;
}
export function encodeBase64(value) {
  let binary = "";
  for (let i = 0; i < value.length; i += 0x8000) {
    binary += String.fromCharCode(...value.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}
export async function loadEncryptionKeyRing(raw) {
  if (!raw) throw new Error("encryption_keyring_missing");
  let parsed;
  try { parsed = JSON.parse(raw); } catch { throw new Error("encryption_keyring_invalid_json"); }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed) ||
      typeof parsed.active_key_id !== "string" || !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/.test(parsed.active_key_id) ||
      !parsed.keys || typeof parsed.keys !== "object" || Array.isArray(parsed.keys)) {
    throw new Error("encryption_keyring_invalid_shape");
  }
  const ids = Object.keys(parsed.keys);
  if (ids.length < 1 || ids.length > 8 || !ids.includes(parsed.active_key_id)) {
    throw new Error("encryption_keyring_invalid_ids");
  }
  const keys = new Map();
  for (const id of ids) {
    if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/.test(id) || typeof parsed.keys[id] !== "string") {
      throw new Error("encryption_keyring_invalid_key_entry");
    }
    const bytes = decodeBase64(parsed.keys[id]);
    if (bytes.length !== 32) throw new Error("encryption_key_must_be_32_bytes");
    keys.set(id, await crypto.subtle.importKey("raw", bytes, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]));
  }
  return { activeKeyId: parsed.active_key_id, keys };
}
export async function encryptPayload(payload, ring) {
  const key = ring.keys.get(ring.activeKeyId);
  if (!key) throw new Error("active_encryption_key_unavailable");
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv, tagLength: 128 }, key, payload);
  return { keyId: ring.activeKeyId, iv: encodeBase64(iv), ciphertext: new Uint8Array(ciphertext) };
}
export async function decryptPayload(ciphertext, ivB64, keyId, ring) {
  const key = ring.keys.get(keyId);
  if (!key) throw new Error("encryption_key_id_unknown");
  const iv = decodeBase64(ivB64);
  if (iv.length !== 12 || ciphertext.length < 16) throw new Error("invalid_encrypted_payload");
  const plaintext = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv, tagLength: 128 }, key, ciphertext,
  );
  return new Uint8Array(plaintext);
}
