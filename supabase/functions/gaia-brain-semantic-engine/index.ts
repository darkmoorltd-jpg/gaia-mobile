import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const MODEL_ID = "Supabase/gte-small@supabase-edge-v1";
const ENGINE_VERSION = "gaia-brain-hybrid-v6";
const MODEL = new Supabase.ai.Session("gte-small");
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}
async function sha256(input: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
}
function validVector(value: unknown): number[] {
  const vector = Array.from(value as Iterable<number>);
  if (vector.length !== 384 || vector.some((n) => !Number.isFinite(n))) throw new Error("embedding_dimension_or_value_invalid");
  return vector;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const authorization = req.headers.get("authorization") ?? "";
  const token = authorization.replace(/^Bearer\s+/i, "");
  if (!token || token === authorization) return json({ error: "unauthorized" }, 401);

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return json({ error: "invalid_json" }, 400); }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceKey) return json({ error: "worker_not_configured" }, 503);

  const supabase = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: authData, error: authError } = await supabase.auth.getUser(token);
  if (authError || !authData.user) return json({ error: "unauthorized" }, 401);

  const { data: membership, error: membershipError } = await supabase.schema("gaia_intelligence")
    .from("researcher_memberships").select("id,professional_role,domains")
    .eq("auth_user_id", authData.user.id).eq("active", true).eq("credential_status", "verified").maybeSingle();
  if (membershipError || !membership) return json({ error: "verified_researcher_required" }, 403);
  const domains = Array.isArray(membership.domains) ? membership.domains.filter((d: unknown) => typeof d === "string") : [];
  if (membership.professional_role !== "research_admin" && domains.length === 0) {
    return json({ error: "approved_research_domain_required" }, 403);
  }

  const action = body.action === "embed" ? "embed" : body.action === "search" ? "search" : null;
  if (!action) return json({ error: "unsupported_action" }, 400);

  if (action === "embed") {
    const batchSize = Math.max(1, Math.min(Number(body.batch_size) || 20, 25));
    const { data: chunks, error: loadError } = await supabase.schema("gaia_intelligence")
      .rpc("gaia_brain_embedding_batch", { p_offset: 0, p_limit: batchSize });
    if (loadError) {
      console.error("knowledge_embedding_batch_load_failed", loadError.message);
      return json({ error: "embedding_batch_load_failed" }, 500);
    }
    if (!chunks?.length) return json({ ok: true, action, model: MODEL_ID, scanned: 0, embedded: 0, has_more: false });

    let embedded = 0;
    let failed = 0;
    for (const chunk of chunks) {
      try {
        const vector = validVector(await MODEL.run(String(chunk.content), { mean_pool: true, normalize: true }));
        const { data: updated, error: updateError } = await supabase.schema("gaia_intelligence")
          .from("gaia_brain_knowledge_chunks")
          .update({ embedding: JSON.stringify(vector), embedding_model: MODEL_ID, embedding_content_sha256: chunk.content_sha256, embedding_generated_at: new Date().toISOString() })
          .eq("id", chunk.id).eq("content_sha256", chunk.content_sha256).eq("farmer_guidance_eligible", false)
          .select("id").maybeSingle();
        if (updateError) throw updateError;
        if (updated?.id) {
          embedded++;
          const { error: traceError } = await supabase.schema("gaia_intelligence").from("gaia_brain_trace_events").insert({
            knowledge_release_id: chunk.knowledge_release_id, chunk_id: chunk.id, actor_id: authData.user.id,
            event_type: "embedding_generated", details: { model: MODEL_ID, dimensions: 384, content_sha256: chunk.content_sha256 },
          });
          if (traceError) console.error("embedding_trace_insert_failed", traceError.message);
        }
      } catch (error) {
        failed++;
        console.error("knowledge_chunk_embedding_failed", chunk.id, error instanceof Error ? error.message : "unknown");
      }
    }
    return json({ ok: true, action, model: MODEL_ID, dimensions: 384, scanned: chunks.length, embedded, failed, next_offset: 0, has_more: chunks.length === batchSize });
  }

  const query = typeof body.query === "string" ? body.query.trim() : "";
  if (query.length < 3 || query.length > 1000) return json({ error: "query_length_must_be_3_to_1000_characters" }, 400);
  const domain = typeof body.domain === "string" && body.domain.trim() ? body.domain.trim().slice(0, 80) : null;
  if (domain && membership.professional_role !== "research_admin" && !domains.some((d: string) => d.toLowerCase() === domain.toLowerCase())) {
    return json({ error: "research_domain_not_authorized" }, 403);
  }
  const contextTerms = Array.isArray(body.context_terms)
    ? body.context_terms.filter((x: unknown) => typeof x === "string").map((x: string) => x.trim().slice(0, 80)).filter((x: string) => x.length > 1).slice(0, 12)
    : [];
  try {
    const vector = validVector(await MODEL.run(query, { mean_pool: true, normalize: true }));
    const { data, error } = await supabase.rpc("gaia_brain_hybrid_scientific_search", {
      p_query: query, p_query_embedding: JSON.stringify(vector), p_limit: Math.max(1, Math.min(Number(body.limit) || 8, 20)),
      p_domain: domain, p_context_terms: contextTerms,
    });
    if (error) {
      console.error("hybrid_scientific_search_failed", error.message);
      return json({ error: "scientific_search_failed" }, 500);
    }
    let calibrationProfile: any = null;
    if (domain) {
      const { data: profile, error: profileError } = await supabase.schema("gaia_intelligence")
        .from("gaia_retrieval_calibration_profiles")
        .select("id,calibration_bins,method")
        .eq("domain", domain).eq("engine_version", ENGINE_VERSION)
        .eq("embedding_model", MODEL_ID).eq("status", "active").maybeSingle();
      if (profileError) console.error("retrieval_calibration_profile_load_failed", profileError.message);
      else calibrationProfile = profile;
    }
    const calibratedResults = (data ?? []).map((row: any) => {
      const score = Number(row.semantic_similarity);
      if (!calibrationProfile || !Number.isFinite(score) || score < -1 || score > 1 || !Array.isArray(calibrationProfile.calibration_bins) || !calibrationProfile.calibration_bins.length) return row;
      const binIndex = Math.min(19, Math.max(0, Math.floor((score + 1) * 10)));
      let bin = calibrationProfile.calibration_bins.find((x: any) => Number(x.bin_index) === binIndex);
      if (!bin) bin = calibrationProfile.calibration_bins.reduce((best: any, current: any) =>
        Math.abs(Number(current.mean_score) - score) < Math.abs(Number(best.mean_score) - score) ? current : best);
      const probability = Number(bin.calibrated_probability);
      return Number.isFinite(probability)
        ? { ...row, calibrated_relevance_probability: Math.min(1, Math.max(0, probability)), calibration_profile_id: calibrationProfile.id }
        : row;
    });
    const fingerprint = await sha256(query.toLowerCase().replace(/\s+/g, " ").trim());
    if (Array.isArray(data) && data.length) {
      const events = data.slice(0, 20).map((row: any) => ({
        knowledge_release_id: row.knowledge_release_id, chunk_id: row.chunk_id, actor_id: authData.user.id,
        event_type: "retrieved", query_fingerprint: fingerprint,
        details: { model: MODEL_ID, hybrid_score: row.hybrid_score, semantic_similarity: row.semantic_similarity, domain },
      }));
      const { error: traceError } = await supabase.schema("gaia_intelligence").from("gaia_brain_trace_events").insert(events);
      if (traceError) console.error("retrieval_trace_insert_failed", traceError.message);
    }
    return json({ ok: true, action, model: MODEL_ID, engine_version: ENGINE_VERSION, language: "English only", retrieval: "hybrid_rrf", calibration: calibrationProfile ? { applied: true, profile_id: calibrationProfile.id, method: calibrationProfile.method } : { applied: false }, count: calibratedResults.length, results: calibratedResults });
  } catch (error) {
    console.error("semantic_search_embedding_failed", error instanceof Error ? error.message : "unknown");
    return json({ error: "query_embedding_failed" }, 500);
  }
});
