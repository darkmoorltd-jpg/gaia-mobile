import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const BUCKET = "gaia-privacy-exports";
const PAGE_SIZE = 250;
const MAX_PAGES_PER_RUN = 4;
const encoder = new TextEncoder();

function constantTimeEqual(left: string, right: string): boolean {
  const a = encoder.encode(left);
  const b = encoder.encode(right);
  let diff = a.length ^ b.length;
  const length = Math.max(a.length, b.length);
  for (let i = 0; i < length; i++) diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  return diff === 0;
}
function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}
function expectedPath(userId: string, requestId: string): string | null {
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  return uuid.test(userId) && uuid.test(requestId) ? `${userId}/${requestId}.json.enc` : null;
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const expected = Deno.env.get("GAIA_PRIVACY_EXPORT_CLEANUP_TOKEN") ?? "";
  const supplied = req.headers.get("x-gaia-export-cleanup-token") ?? "";
  if (expected.length < 32 || !constantTimeEqual(supplied, expected)) {
    return json({ error: "unauthorized" }, 401);
  }

  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceKey) return json({ error: "cleanup_not_configured" }, 503);
  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const now = Date.now();
  let scanned = 0;
  let deleted = 0;
  let failures = 0;

  // Bounded, repeatable sweep. Never accepts a bucket or object path from the caller.
  for (let page = 0; page < MAX_PAGES_PER_RUN; page++) {
    const from = 0; // Process the oldest remaining candidates; successful audit marking removes them from the next page-zero sweep.
    const { data, error } = await admin.from("gaia_privacy_requests")
      .select("id,user_id,status,request_type,scope")
      .eq("request_type", "data_export")
      .eq("status", "completed")
      .not("scope->export_artifact->>expires_at", "is", null)
      .range(from, from + PAGE_SIZE - 1);
    if (error) {
      console.error("privacy_export_cleanup_query_failed", error.message);
      return json({ error: "cleanup_query_failed", scanned, deleted, failures }, 503);
    }
    const rows = data ?? [];
    scanned += rows.length;
    for (const row of rows) {
      const artifact = (row.scope as Record<string, unknown> | null)?.export_artifact as Record<string, unknown> | undefined;
      if (!artifact || artifact.bucket !== BUCKET || typeof artifact.expires_at !== "string") continue;
      const expiry = Date.parse(artifact.expires_at);
      const path = expectedPath(row.user_id, row.id);
      if (!path || artifact.object_path !== path || !Number.isFinite(expiry) || expiry > now) continue;
      const { error: removeError } = await admin.storage.from(BUCKET).remove([path]);
      if (removeError) {
        failures++;
        console.error("privacy_export_cleanup_remove_failed", removeError.message);
      } else {
        deleted++;
        const nextScope = {
          ...((row.scope as Record<string, unknown> | null) ?? {}),
          export_artifact_cleanup: {
            bucket: BUCKET,
            object_path: path,
            expired_at: artifact.expires_at,
            cleaned_at: new Date().toISOString(),
          },
        };
        delete (nextScope as Record<string, unknown>).export_artifact;
        const { error: auditUpdateError } = await admin.from("gaia_privacy_requests")
          .update({ scope: nextScope })
          .eq("id", row.id)
          .eq("user_id", row.user_id)
          .eq("status", "completed")
          .eq("request_type", "data_export");
        if (auditUpdateError) {
          failures++;
          console.error("privacy_export_cleanup_audit_update_failed", auditUpdateError.message);
        }
      }
    }
    if (rows.length < PAGE_SIZE) break;
  }
  return json({ ok: failures === 0, scanned, deleted, failures, bounded_pages: MAX_PAGES_PER_RUN });
});
