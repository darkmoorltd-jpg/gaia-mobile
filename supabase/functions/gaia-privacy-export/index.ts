import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import manifest from "../_shared/gaia-subject-export.v1.json" with { type: "json" };

const BUCKET = "gaia-privacy-exports";
const MAX_ROWS_PER_TABLE = 5000;
const MAX_EXPORT_BYTES = 20 * 1024 * 1024;
const EXPORT_TTL_HOURS = 24;
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, x-client-info, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
};

type ExportRequest = {
  id: string;
  user_id: string;
  request_type: string;
  status: string;
  scope: Record<string, unknown> | null;
};

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store" },
});

type EncryptionKeyRing = { active_key_id: string; keys: Record<string, string> };
type ImportedKeyRing = { activeKeyId: string; keys: Map<string, CryptoKey> };

function decodeBase64(value: string): Uint8Array {
  if (typeof value !== "string" || value.length === 0 || value.length % 4 !== 0 ||
      !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)) {
    throw new Error("invalid_base64");
  }
  const binary = atob(value);
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  if (encodeBase64(bytes) !== value) throw new Error("noncanonical_base64");
  return bytes;
}
function encodeBase64(value: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < value.length; i += 0x8000) {
    binary += String.fromCharCode(...value.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}
async function loadEncryptionKeyRing(): Promise<ImportedKeyRing> {
  const raw = Deno.env.get("GAIA_PRIVACY_EXPORT_ENCRYPTION_KEYRING_JSON");
  if (!raw) throw new Error("encryption_keyring_missing");
  let parsed: EncryptionKeyRing;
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
  const keys = new Map<string, CryptoKey>();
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
async function encryptPayload(payload: Uint8Array, ring: ImportedKeyRing) {
  const key = ring.keys.get(ring.activeKeyId);
  if (!key) throw new Error("active_encryption_key_unavailable");
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv, tagLength: 128 }, key, payload);
  return { keyId: ring.activeKeyId, iv: encodeBase64(iv), ciphertext: new Uint8Array(ciphertext) };
}
async function decryptPayload(ciphertext: Uint8Array, ivB64: string, keyId: string, ring: ImportedKeyRing) {
  const key = ring.keys.get(keyId);
  if (!key) throw new Error("encryption_key_id_unknown");
  const iv = decodeBase64(ivB64);
  if (iv.length !== 12 || ciphertext.length < 16) throw new Error("invalid_encrypted_payload");
  const plaintext = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv, tagLength: 128 }, key, ciphertext,
  );
  return new Uint8Array(plaintext);
}
function validUuid(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}
function validateManifest() {
  if (manifest.execution_enabled !== true) throw new Error("manifest_execution_disabled");
  if (manifest.identity_binding?.source !== "verified_supabase_auth_jwt" ||
      manifest.identity_binding?.client_supplied_subject_id_allowed !== false) {
    throw new Error("manifest_identity_contract_invalid");
  }
  if (!Array.isArray(manifest.tables) || manifest.tables.length === 0) throw new Error("manifest_empty");
  for (const item of manifest.tables) {
    if (item.schema !== "public" || !/^[a-z][a-z0-9_]*$/.test(item.table) ||
        item.ownership?.column !== "user_id" ||
        item.ownership?.verified_target !== "auth.users.id" ||
        item.shared_record !== false ||
        !Array.isArray(item.fields) || item.fields.length === 0) {
      throw new Error("manifest_table_contract_invalid");
    }
    if (new Set(item.fields).size !== item.fields.length) throw new Error("manifest_duplicate_fields");
    if (item.fields.some((field) => manifest.global_exclusions.map((x) => x.toLowerCase()).includes(field.toLowerCase()))) {
      throw new Error("manifest_forbidden_field");
    }
  }
}
function safeObjectPath(userId: string, requestId: string) {
  return `${userId}/${requestId}.json.enc`;
}
async function collectSubjectExport(admin: ReturnType<typeof createClient>, userId: string) {
  validateManifest();
  const exportedAt = new Date().toISOString();
  const tables: Record<string, unknown[]> = {};
  for (const item of manifest.tables) {
    // The field list and ownership predicate are both server-owned. Never use client-supplied table/column names.
    const selection = item.fields.join(",");
    const result = await admin.schema(item.schema).from(item.table)
      .select(selection)
      .eq(item.ownership.column, userId)
      .limit(MAX_ROWS_PER_TABLE + 1);
    if (result.error) {
      console.error("privacy_export_table_failed", item.table, result.error.message);
      throw new Error("export_source_unavailable");
    }
    const rows = result.data ?? [];
    if (rows.length > MAX_ROWS_PER_TABLE) throw new Error("export_row_limit_exceeded");
    tables[item.table] = rows;
  }
  return {
    format: "GAIA_SUBJECT_EXPORT",
    format_version: "1.0",
    manifest_id: manifest.manifest_id,
    manifest_version: manifest.version,
    exported_at: exportedAt,
    subject: { id: userId },
    included_tables: Object.keys(tables),
    deferred_tables: manifest.deferred_tables.map((item) => ({ table: item.table, reason: item.reason })),
    tables,
    limitations: [
      "This is a scoped export of the approved manifest only, not a complete account archive.",
      "Shared conversations, financial/contractual records, identity documents and Storage objects are excluded pending separate review.",
    ],
  };
}
function adminClient() {
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) throw new Error("worker_not_configured");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const authorization = req.headers.get("authorization") ?? "";
  const match = authorization.match(/^Bearer\s+(.+)$/i);
  if (!match?.[1]) return json({ error: "unauthorized" }, 401);

  let body: { action?: unknown; request_id?: unknown };
  try { body = await req.json(); } catch { return json({ error: "invalid_json" }, 400); }
  if (!validUuid(body.request_id) || !["process", "download"].includes(String(body.action))) {
    return json({ error: "invalid_request" }, 400);
  }

  let admin: ReturnType<typeof createClient>;
  try { admin = adminClient(); } catch { return json({ error: "worker_not_configured" }, 503); }

  // Validate the bearer token against Supabase Auth. A decoded JWT or user_metadata is never trusted.
  const { data: authData, error: authError } = await admin.auth.getUser(match[1]);
  if (authError || !authData.user) return json({ error: "unauthorized" }, 401);
  const userId = authData.user.id;

  const { data: requestRow, error: requestError } = await admin.from("gaia_privacy_requests")
    .select("id,user_id,request_type,status,scope")
    .eq("id", body.request_id)
    .eq("user_id", userId)
    .eq("request_type", "data_export")
    .maybeSingle();
  if (requestError) {
    console.error("privacy_export_request_lookup_failed", requestError.message);
    return json({ error: "privacy_request_unavailable" }, 503);
  }
  if (!requestRow) return json({ error: "privacy_request_not_found" }, 404);
  const privacyRequest = requestRow as ExportRequest;

  let keyRing: ImportedKeyRing;
  try { keyRing = await loadEncryptionKeyRing(); } catch (error) {
    console.error("privacy_export_encryption_config_invalid", error instanceof Error ? error.message : "unknown");
    return json({ error: "encrypted_delivery_not_configured" }, 503);
  }

  if (body.action === "process") {
    // An administrator must first move the request to in_progress after identity review.
    // The request table's allowed statuses are pending/identity_check/in_progress/completed/rejected/cancelled.
    if (privacyRequest.status !== "in_progress") {
      return json({ error: "request_not_approved_for_processing", required_status: "in_progress" }, 409);
    }
    let payload: Record<string, unknown>;
    try { payload = await collectSubjectExport(admin, userId); } catch (error) {
      const code = error instanceof Error ? error.message : "export_failed";
      if (code === "manifest_execution_disabled") return json({ error: "export_manifest_not_approved", fail_closed: true }, 423);
      if (code === "export_row_limit_exceeded") return json({ error: code }, 413);
      console.error("privacy_export_failed", code);
      return json({ error: "export_generation_failed", fail_closed: true }, 503);
    }

    const objectPath = safeObjectPath(userId, privacyRequest.id);
    const expiresAt = new Date(Date.now() + EXPORT_TTL_HOURS * 60 * 60 * 1000).toISOString();
    const plaintext = new TextEncoder().encode(JSON.stringify(payload));
    if (plaintext.byteLength > MAX_EXPORT_BYTES) return json({ error: "export_size_limit_exceeded" }, 413);
    const encrypted = await encryptPayload(plaintext, keyRing);
    const envelope = new TextEncoder().encode(JSON.stringify({
      envelope_version: 2,
      algorithm: "AES-256-GCM",
      key_id: encrypted.keyId,
      iv: encrypted.iv,
      ciphertext: encodeBase64(encrypted.ciphertext),
    }));

    const { error: uploadError } = await admin.storage.from(BUCKET).upload(objectPath, envelope, {
      contentType: "application/vnd.gaia.encrypted-export+json",
      upsert: false,
      cacheControl: "0",
    });
    if (uploadError) {
      console.error("privacy_export_encrypted_upload_failed", uploadError.message);
      return json({ error: "encrypted_export_storage_unavailable" }, 503);
    }

    const updatedScope = {
      ...(privacyRequest.scope ?? {}),
      export_artifact: {
        bucket: BUCKET,
        object_path: objectPath,
        algorithm: "AES-256-GCM",
        key_id: encrypted.keyId,
        expires_at: expiresAt,
        manifest_id: manifest.manifest_id,
        manifest_version: manifest.version,
      },
    };
    const { data: updated, error: updateError } = await admin.from("gaia_privacy_requests")
      .update({ status: "completed", resolved_at: new Date().toISOString(), scope: updatedScope,
        resolution_note: "A limited, manifest-scoped export is ready for authenticated encrypted delivery." })
      .eq("id", privacyRequest.id).eq("user_id", userId).eq("status", "in_progress")
      .select("id,status,resolved_at").maybeSingle();
    if (updateError || !updated) {
      // Do not expose a storage URL. Remove the orphaned encrypted object if request finalization fails.
      await admin.storage.from(BUCKET).remove([objectPath]);
      console.error("privacy_export_request_finalize_failed", updateError?.message ?? "no row updated");
      return json({ error: "export_finalization_failed" }, 503);
    }
    return json({ ok: true, request_id: privacyRequest.id, status: "completed", expires_at: expiresAt,
      delivery: "authenticated_one_time_stream", encryption: "AES-256-GCM" });
  }

  if (privacyRequest.status !== "completed") return json({ error: "export_not_ready" }, 409);
  const artifact = (privacyRequest.scope as any)?.export_artifact;
  if (!artifact ||
      artifact.bucket !== BUCKET ||
      artifact.object_path !== safeObjectPath(userId, privacyRequest.id) ||
      artifact.manifest_id !== manifest.manifest_id ||
      artifact.manifest_version !== manifest.version ||
      artifact.algorithm !== "AES-256-GCM" ||
      typeof artifact.key_id !== "string" ||
      typeof artifact.expires_at !== "string") {
    return json({ error: "export_artifact_unavailable" }, 404);
  }
  const expiresAtMs = Date.parse(artifact.expires_at);
  if (!Number.isFinite(expiresAtMs)) return json({ error: "export_artifact_unavailable" }, 404);
  if (expiresAtMs <= Date.now()) return json({ error: "export_expired" }, 410);

  const { data: file, error: downloadError } = await admin.storage.from(BUCKET).download(artifact.object_path);
  if (downloadError || !file) {
    console.error("privacy_export_download_failed", downloadError?.message ?? "missing object");
    return json({ error: "export_artifact_unavailable" }, 404);
  }
  try {
    const envelope = JSON.parse(await file.text());
    if (envelope.envelope_version !== 2 || envelope.algorithm !== "AES-256-GCM" ||
        typeof envelope.key_id !== "string" || envelope.key_id !== artifact.key_id ||
        typeof envelope.iv !== "string" || typeof envelope.ciphertext !== "string") {
      throw new Error("invalid_envelope");
    }
    const plaintext = await decryptPayload(decodeBase64(envelope.ciphertext), envelope.iv, envelope.key_id, keyRing);
    return new Response(plaintext, {
      status: 200,
      headers: {
        ...corsHeaders,
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="gaia-data-export-${privacyRequest.id}.json"`,
        "Cache-Control": "no-store, private",
        "Pragma": "no-cache",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    console.error("privacy_export_decryption_failed", error instanceof Error ? error.message : "unknown");
    return json({ error: "export_decryption_failed" }, 503);
  }
});
