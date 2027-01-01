import "../../eudr-regulatory-dds/tests/index.test.ts";
import { handler } from "../../eudr-supply-chain/index.ts";
import { canonicalJson, isValidArchiveObjectPath, sha256Hex, validatePdfBytes } from "../../eudr-supply-chain/integrity.ts";

const BASE = "https://test-project.supabase.co";
const USER = "11111111-2222-3333-4444-555555555555";
const FARMER = "10000000-0000-4000-8000-000000000001";
const AGGREGATOR = "10000000-0000-4000-8000-000000000002";
const PROCESSOR = "10000000-0000-4000-8000-000000000003";
const EXPORTER = "10000000-0000-4000-8000-000000000004";
const SHIPMENT = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
const ARCHIVE = "bbbbbbbb-cccc-dddd-eeee-ffffffffffff";
const OBJECT = USER + "/" + SHIPMENT + "/01234567-89ab-cdef-0123-456789abcdef.pdf";
const PDF = new TextEncoder().encode("%PDF-1.7\nGAIA shipment evidence dossier\n%%EOF");
const LINEAGE = {
  generated_at: "2027-01-01T00:00:00.000Z",
  shipment: { id: SHIPMENT, shipment_ref: "GAIA-TEST-001", total_quantity_kg: 100 },
  shipment_lines: [{ batch_id: "batch-1", quantity_kg: 100 }],
  farm_origins: [{ farm_id: "farm-1" }],
  transformations: [],
  custody_events: [],
  shipment_events: [],
};

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}
function equal(actual: unknown, expected: unknown, message: string) {
  if (actual !== expected) throw new Error(message + ": expected " + String(expected) + ", received " + String(actual));
}
function setEnv() {
  Deno.env.set("SUPABASE_URL", BASE);
  Deno.env.set("SUPABASE_ANON_KEY", "test-anon-key");
  Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "test-service-role-key");
}
type MockOptions = {
  userId?: string;
  lineage?: unknown;
  lineageError?: string;
  pdf?: Uint8Array;
  archiveRows?: unknown[];
  signedUrl?: string;
  registerError?: string;
};
function installFetch(options: MockOptions = {}) {
  const original = globalThis.fetch;
  const calls: { method: string; path: string; body: string; query: string }[] = [];
  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const req = input instanceof Request ? input : null;
    const url = new URL(req ? req.url : String(input));
    const method = (init?.method || req?.method || "GET").toUpperCase();
    const rawBody = init?.body ?? (req ? await req.clone().text() : "");
    const body = typeof rawBody === "string" ? rawBody : rawBody ? new TextDecoder().decode(rawBody as ArrayBuffer) : "";
    calls.push({ method, path: url.pathname, body, query: url.search });
    if (url.pathname === "/auth/v1/user") {
      return Response.json({ id: options.userId ?? USER, aud: "authenticated", role: "authenticated", email: "eudr-test@example.invalid", app_metadata: {}, user_metadata: {} });
    }
    if (url.pathname.endsWith("/rpc/eudr_get_shipment_lineage_service")) {
      if (options.lineageError) return Response.json({ message: options.lineageError, code: "P0001" }, { status: 400 });
      return Response.json(options.lineage ?? LINEAGE);
    }
    if (url.pathname.endsWith("/rpc/eudr_register_shipment_dossier_archive_service")) {
      if (options.registerError) return Response.json({ message: options.registerError, code: "P0001" }, { status: 400 });
      return Response.json(ARCHIVE);
    }
    if (url.pathname.endsWith("/rpc/eudr_record_custody_event_service")) return Response.json("custody-event-id");
    if (url.pathname.endsWith("/rpc/eudr_record_batch_transformation_service")) return Response.json("transformation-id");
    if (url.pathname.endsWith("/rpc/eudr_create_shipment_service")) return Response.json(SHIPMENT);
    if (url.pathname.endsWith("/rpc/eudr_record_shipment_dossier_archive_access_service")) {
      return new Response(null, { status: 204 });
    }
    if (url.pathname.includes("/storage/v1/object/upload/sign/")) {
      return Response.json({ url: "/object/upload/sign/eudr-shipment-dossiers/" + OBJECT + "?token=signed-upload-token" });
    }
    if (url.pathname.includes("/storage/v1/object/authenticated/eudr-shipment-dossiers/") ||
        url.pathname.includes("/storage/v1/object/eudr-shipment-dossiers/")) {
      if (method === "GET") return new Response((options.pdf ?? PDF).slice().buffer as ArrayBuffer, { status: 200, headers: { "Content-Type": "application/pdf" } });
      if (method === "DELETE") return Response.json({ message: "removed" });
    }
    if (url.pathname.includes("/storage/v1/object/sign/eudr-shipment-dossiers/")) {
      return Response.json({ signedURL: options.signedUrl ?? "/object/sign/eudr-shipment-dossiers/private.pdf?token=short-lived" });
    }
    if (url.pathname.endsWith("/eudr_shipment_dossier_archives")) {
      return Response.json(options.archiveRows ?? []);
    }
    return Response.json({ message: "unmocked request: " + method + " " + url.pathname }, { status: 404 });
  };
  return { calls, restore: () => { globalThis.fetch = original; } };
}
async function invoke(action: string, payload: Record<string, unknown> = {}) {
  const req = new Request(BASE + "/functions/v1/eudr-supply-chain", {
    method: "POST",
    headers: { Authorization: "Bearer test-user-jwt", "Content-Type": "application/json", apikey: "test-anon-key" },
    body: JSON.stringify({ action, ...payload }),
  });
  const response = await handler(req);
  return { response, data: await response.json() as Record<string, unknown> };
}


Deno.test("four-party workflow binds every write to the authenticated party, never caller-supplied actor IDs", async () => {
  const scenarios = [
    { userId: FARMER, action: "record_event", rpc: "eudr_record_custody_event_service", actorField: "p_recorded_by", payload: { batch_id: "batch-1", supplier_id: "farmer-supplier", event_type: "origin_created", source_type: "supplier_submitted", occurred_at: "2027-01-01T00:00:00Z", p_recorded_by: EXPORTER } },
    { userId: AGGREGATOR, action: "record_event", rpc: "eudr_record_custody_event_service", actorField: "p_recorded_by", payload: { batch_id: "batch-1", supplier_id: "aggregator-supplier", event_type: "received", source_type: "operator_recorded", occurred_at: "2027-01-01T01:00:00Z", p_recorded_by: FARMER } },
    { userId: PROCESSOR, action: "record_transformation", rpc: "eudr_record_batch_transformation_service", actorField: "p_operator_id", payload: { transformation_type: "processing", occurred_at: "2027-01-01T02:00:00Z", lines: [{ batch_id: "batch-1", direction: "input", quantity_kg: 100 }, { batch_id: "batch-2", direction: "output", quantity_kg: 95 }], p_operator_id: FARMER } },
    { userId: EXPORTER, action: "create_shipment", rpc: "eudr_create_shipment_service", actorField: "p_actor_id", payload: { shipment_ref: "GAIA-TEST-001", exporter_supplier_id: "exporter-supplier", commodity: "cocoa", destination_country: "DE", lines: [{ batch_id: "batch-2", quantity_kg: 90 }], p_actor_id: FARMER } },
  ];
  for (const scenario of scenarios) {
    setEnv();
    const mock = installFetch({ userId: scenario.userId });
    try {
      const { response } = await invoke(scenario.action, scenario.payload);
      equal(response.status, 201, scenario.action + " status for " + scenario.userId);
      const call = mock.calls.find((entry) => entry.path.endsWith("/rpc/" + scenario.rpc));
      assert(call, scenario.action + " RPC missing");
      equal(JSON.parse(call.body)[scenario.actorField], scenario.userId, scenario.action + " authenticated actor binding");
    } finally { mock.restore(); }
  }
});

Deno.test("canonical JSON and SHA-256 are deterministic across key order", async () => {
  equal(canonicalJson({ z: 1, a: { y: 2, b: 3 } }), canonicalJson({ a: { b: 3, y: 2 }, z: 1 }), "canonical JSON");
  equal(await sha256Hex("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad", "SHA-256 known vector");
});

Deno.test("archive object path accepts only actor/shipment UUID PDF namespace", () => {
  assert(isValidArchiveObjectPath(USER, SHIPMENT, OBJECT), "valid path rejected");
  assert(!isValidArchiveObjectPath(USER, SHIPMENT, OBJECT.replace(".pdf", "Xpdf")), "invalid extension accepted");
  assert(!isValidArchiveObjectPath("99999999-2222-3333-4444-555555555555", SHIPMENT, OBJECT), "cross-owner path accepted");
  assert(!isValidArchiveObjectPath(USER, "99999999-bbbb-cccc-dddd-eeeeeeeeeeee", OBJECT), "cross-shipment path accepted");
  assert(!isValidArchiveObjectPath(USER, SHIPMENT, USER + "/" + SHIPMENT + "/../../escape.pdf"), "path traversal accepted");
  assert(!isValidArchiveObjectPath(USER, "shipment.*", USER + "/shipment.*/01234567-89ab-cdef-0123-456789abcdef.pdf"), "regex metacharacters in shipment id accepted");
});

Deno.test("PDF validation rejects empty, oversized and non-PDF payloads", () => {
  equal(validatePdfBytes(new Uint8Array()), "empty", "empty PDF");
  equal(validatePdfBytes(new TextEncoder().encode("not a PDF")), "invalid_signature", "invalid PDF signature");
  equal(validatePdfBytes(new Uint8Array(10 * 1024 * 1024 + 1)), "too_large", "oversized PDF");
  equal(validatePdfBytes(PDF), null, "valid PDF");
});

Deno.test("prepare archive creates owner-scoped path and canonical lineage digest", async () => {
  setEnv();
  const mock = installFetch();
  try {
    const { response, data } = await invoke("prepare_dossier_archive", { shipment_id: SHIPMENT });
    equal(response.status, 200, "prepare status: " + JSON.stringify(data) + " calls: " + JSON.stringify(mock.calls));
    assert(isValidArchiveObjectPath(USER, SHIPMENT, String(data.object_path)), "prepared object path is outside owner/shipment UUID namespace");
    equal(data.upload_token, "signed-upload-token", "signed upload token");
    const stable = { ...LINEAGE };
    delete (stable as Record<string, unknown>).generated_at;
    equal(data.snapshot_sha256_hex, await sha256Hex(canonicalJson(stable)), "lineage snapshot hash");
    assert(mock.calls.some((c) => c.path.includes("/storage/v1/object/upload/sign/")), "signed upload URL not requested");
  } finally { mock.restore(); }
});

Deno.test("finalize archives PDF hash and matching lineage snapshot hash", async () => {
  setEnv();
  const mock = installFetch();
  try {
    const stable = { ...LINEAGE };
    delete (stable as Record<string, unknown>).generated_at;
    const snapshotHash = await sha256Hex(canonicalJson(stable));
    const { response, data } = await invoke("finalize_dossier_archive", {
      shipment_id: SHIPMENT, object_path: OBJECT, snapshot_sha256_hex: snapshotHash, filename: "GAIA-test.pdf",
    });
    equal(response.status, 201, "finalize status");
    equal(data.archive_id, ARCHIVE, "archive id");
    equal(data.sha256_hex, await sha256Hex(PDF), "PDF digest");
    equal(data.snapshot_sha256_hex, snapshotHash, "snapshot digest");
    const register = mock.calls.find((c) => c.path.endsWith("/rpc/eudr_register_shipment_dossier_archive_service"));
    assert(register, "archive registry RPC not called");
    const body = JSON.parse(register.body);
    equal(body.p_actor_id, USER, "registry actor");
    equal(body.p_shipment_id, SHIPMENT, "registry shipment");
    equal(body.p_sha256_hex, await sha256Hex(PDF), "registry PDF hash");
  } finally { mock.restore(); }
});

Deno.test("finalize rejects invalid PDF bytes before archive registration", async () => {
  setEnv();
  const mock = installFetch({ pdf: new TextEncoder().encode("not a PDF") });
  try {
    const stable = { ...LINEAGE };
    delete (stable as Record<string, unknown>).generated_at;
    const { response, data } = await invoke("finalize_dossier_archive", {
      shipment_id: SHIPMENT, object_path: OBJECT, snapshot_sha256_hex: await sha256Hex(canonicalJson(stable)),
    });
    equal(response.status, 415, "invalid PDF status");
    equal(data.error, "archive_pdf_signature_invalid", "invalid PDF error");
    assert(!mock.calls.some((c) => c.path.endsWith("/rpc/eudr_register_shipment_dossier_archive_service")), "invalid PDF reached registry");
  } finally { mock.restore(); }
});

Deno.test("finalize rejects changed lineage snapshot and cleans staged object", async () => {
  setEnv();
  const mock = installFetch();
  try {
    const { response, data } = await invoke("finalize_dossier_archive", {
      shipment_id: SHIPMENT, object_path: OBJECT, snapshot_sha256_hex: "0".repeat(64),
    });
    equal(response.status, 409, "changed snapshot status");
    equal(data.error, "shipment_lineage_changed_retry_archive", "changed snapshot error");
    assert(mock.calls.some((c) => c.method === "DELETE" && c.path.includes("/storage/v1/object/")), "staged object was not removed");
    assert(!mock.calls.some((c) => c.path.endsWith("/rpc/eudr_register_shipment_dossier_archive_service")), "changed snapshot reached registry");
  } finally { mock.restore(); }
});

Deno.test("non-owner shipment lineage is returned as not found", async () => {
  setEnv();
  const mock = installFetch({ lineageError: "shipment_not_found_or_forbidden" });
  try {
    const { response, data } = await invoke("get_shipment_lineage", { shipment_id: SHIPMENT });
    equal(response.status, 404, "non-owner lineage status");
    equal(data.error, "shipment_not_found_or_forbidden", "non-owner lineage response");
  } finally { mock.restore(); }
});

Deno.test("archive retrieval scopes the query to the authenticated owner before signing", async () => {
  setEnv();
  const mock = installFetch({ archiveRows: [] });
  try {
    const { response, data } = await invoke("get_dossier_archive", { archive_id: ARCHIVE });
    equal(response.status, 404, "cross-owner archive status");
    equal(data.error, "archive_not_found_or_forbidden", "cross-owner archive response");
    const query = mock.calls.find((c) => c.path.endsWith("/eudr_shipment_dossier_archives"))?.query || "";
    assert(query.includes("owner_id=eq." + USER), "archive query lacks authenticated owner filter");
    assert(!mock.calls.some((c) => c.path.includes("/storage/v1/object/sign/")), "signed URL issued to non-owner");
  } finally { mock.restore(); }
});

Deno.test("archive retrieval issues short-lived URL and appends access-link audit event", async () => {
  setEnv();
  const mock = installFetch({ archiveRows: [{ id: ARCHIVE, shipment_id: SHIPMENT, object_path: OBJECT, filename: "GAIA-test.pdf", sha256_hex: "a".repeat(64) }] });
  try {
    const { response, data } = await invoke("get_dossier_archive", { archive_id: ARCHIVE });
    equal(response.status, 200, "archive retrieval status");
    equal(data.expires_in_seconds, 180, "signed URL expiry");
    assert(String(data.url).includes("short-lived"), "signed URL missing");
    const access = mock.calls.find((c) => c.path.endsWith("/rpc/eudr_record_shipment_dossier_archive_access_service"));
    assert(access, "archive access event not recorded");
    equal(JSON.parse(access.body).p_event_type, "access_link_issued", "access event type");
  } finally { mock.restore(); }
});
