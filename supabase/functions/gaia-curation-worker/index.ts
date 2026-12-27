import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "https://darkmoor.ai",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-gaia-worker-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function constantTimeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const aa = enc.encode(a);
  const bb = enc.encode(b);
  let diff = aa.length ^ bb.length;
  const n = Math.max(aa.length, bb.length);
  for (let i = 0; i < n; i++) diff |= (aa[i] ?? 0) ^ (bb[i] ?? 0);
  return diff === 0;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const workerSecret = Deno.env.get("GAIA_CURATION_WORKER_SECRET");
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!workerSecret || !supabaseUrl || !serviceKey) {
    console.error("Curation worker is missing required server configuration.");
    return json({ error: "worker_not_configured" }, 503);
  }

  const supplied = req.headers.get("x-gaia-worker-secret") ?? "";
  if (!constantTimeEqual(supplied, workerSecret)) return json({ error: "unauthorized" }, 401);

  let requestedLimit = 25;
  try {
    const body = await req.json().catch(() => ({}));
    if (body?.limit !== undefined) requestedLimit = Number(body.limit);
  } catch {
    return json({ error: "invalid_json" }, 400);
  }
  if (!Number.isInteger(requestedLimit) || requestedLimit < 1 || requestedLimit > 50) {
    return json({ error: "limit_must_be_1_to_50" }, 400);
  }

  const supabase = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const workerId = `edge-curator-${crypto.randomUUID()}`;
  const requeued = await supabase.rpc("gaia_requeue_stale_curation_claims");
  if (requeued.error) {
    console.error("Stale-claim recovery failed:", requeued.error.message);
    return json({ error: "stale_claim_recovery_failed" }, 500);
  }

  const claimed = await supabase.rpc("gaia_claim_curation_batch", {
    p_limit: requestedLimit,
    p_worker_id: workerId,
  });
  if (claimed.error) {
    console.error("Curation claim failed:", claimed.error.message);
    return json({ error: "claim_failed" }, 500);
  }

  const rows = claimed.data ?? [];
  const totals = { claimed: rows.length, ready_for_expert_review: 0, needs_review: 0, duplicate: 0, failed: 0 };
  for (const item of rows) {
    try {
      const eventResult = await supabase
        .from("gaia_agricultural_data_events")
        .select("id,dedupe_key,duplicate_of_event_id,privacy_status,quality_status,quality_reasons,quality_score")
        .eq("id", item.event_id)
        .maybeSingle();
      if (eventResult.error || !eventResult.data) throw new Error("event_lookup_failed");
      const event = eventResult.data;

      let outcome = "ready_for_expert_review";
      let reason = "Automated structural and provenance triage completed; expert verification is still required.";

      if (event.duplicate_of_event_id) {
        outcome = "duplicate";
        reason = "Duplicate relationship was already identified during event ingestion.";
      } else if (event.dedupe_key) {
        const duplicate = await supabase
          .from("gaia_agricultural_data_events")
          .select("id")
          .eq("dedupe_key", event.dedupe_key)
          .neq("id", item.event_id)
          .order("created_at", { ascending: true })
          .limit(1)
          .maybeSingle();
        if (duplicate.error) throw new Error("dedupe_lookup_failed");
        if (duplicate.data?.id) {
          const linked = await supabase
            .from("gaia_agricultural_data_events")
            .update({ duplicate_of_event_id: duplicate.data.id, quality_status: "needs_review" })
            .eq("id", item.event_id);
          if (linked.error) throw new Error("duplicate_link_failed");
          outcome = "duplicate";
          reason = "Cross-event exact deduplication linked this event to an earlier event.";
        }
      }

      if (outcome !== "duplicate") {
        const reasons = Array.isArray(event.quality_reasons) ? event.quality_reasons : [];
        if (
          event.privacy_status === "restricted" ||
          event.quality_status === "needs_review" ||
          reasons.length > 0 ||
          Number(event.quality_score ?? 0) < 65
        ) {
          outcome = "needs_review";
          reason = "Quality or privacy flags require manual review; automated processing cannot clear them.";
        }
      }

      const finished = await supabase.rpc("gaia_finish_curation_item", {
        p_queue_id: item.queue_id,
        p_worker_id: workerId,
        p_outcome: outcome,
        p_reason: reason,
      });
      if (finished.error || finished.data !== true) throw new Error("finish_claim_failed");
      totals[outcome as keyof typeof totals]++;
    } catch (error) {
      const message = error instanceof Error ? error.message : "unknown_worker_error";
      console.error("Curation item failed:", item.queue_id, message);
      const finished = await supabase.rpc("gaia_finish_curation_item", {
        p_queue_id: item.queue_id,
        p_worker_id: workerId,
        p_outcome: "failed",
        p_reason: message,
      });
      if (!finished.error && finished.data === true) totals.failed++;
    }
  }

  return json({ ok: true, worker_id: workerId, stale_claims_recovered: requeued.data ?? 0, ...totals });
});
