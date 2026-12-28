import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const MODEL_ID = "Supabase/gte-small@supabase-edge-v1";
const MODEL = new Supabase.ai.Session("gte-small");
const corsHeaders = {
  "Access-Control-Allow-Origin": "https://darkmoor.ai",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}
function sha256(input: string): Promise<string> {
  return crypto.subtle.digest("SHA-256", new TextEncoder().encode(input))
    .then((digest) => Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join(""));
}
function buildInput(claim: Record<string, unknown>): string {
  const parts = [
    `Scientific claim: ${claim.claim_text ?? ""}`,
    `Evidence excerpt: ${claim.supporting_excerpt ?? ""}`,
    `Domain: ${claim.domain ?? ""}`,
    `Claim type: ${claim.claim_type ?? ""}`,
    `Entities: ${JSON.stringify(claim.entities ?? [])}`,
    `Study design: ${claim.study_design ?? ""}`,
    `Sample size: ${claim.sample_size ?? ""}`,
    `Methods: ${claim.methods_summary ?? ""}`,
    `Limitations: ${claim.limitations ?? ""}`,
  ];
  // gte-small accepts at most 512 tokens. This conservative character cap avoids
  // routinely exceeding that limit; exact tokenization remains model-controlled.
  return parts.join("\n").slice(0, 1800);
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const authorization = req.headers.get("authorization") ?? "";
  const token = authorization.replace(/^Bearer\s+/i, "");
  if (!token || token === authorization) return json({ error: "unauthorized" }, 401);

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return json({ error: "invalid_json" }, 400); }
  if (body.confirm_english_only !== true) {
    return json({ error: "english_only_confirmation_required", model_language: "English only" }, 400);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceKey) return json({ error: "worker_not_configured" }, 503);

  const supabase = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: authData, error: authError } = await supabase.auth.getUser(token);
  if (authError || !authData.user) return json({ error: "unauthorized" }, 401);

  const { data: membership, error: membershipError } = await supabase
    .schema("gaia_intelligence").from("researcher_memberships")
    .select("id,professional_role,domains")
    .eq("auth_user_id", authData.user.id)
    .eq("active", true).eq("credential_status", "verified").maybeSingle();
  if (membershipError || !membership) return json({ error: "verified_researcher_required" }, 403);

  const isAdmin = membership.professional_role === "research_admin";
  const domains = Array.isArray(membership.domains) ? membership.domains.filter((d: unknown) => typeof d === "string") : [];
  if (!isAdmin && domains.length === 0) return json({ error: "approved_research_domain_required" }, 403);

  const batchSize = Math.max(1, Math.min(Number(body.batch_size) || 20, 25));
  const scanOffset = Math.max(0, Math.min(Number(body.scan_offset) || 0, 1000000));
  let claimQuery = supabase.schema("gaia_intelligence").from("research_claims")
    .select("id,source_id,claim_text,supporting_excerpt,domain,claim_type,entities,study_design,sample_size,methods_summary,limitations")
    .eq("review_status", "verified")
    .order("created_at", { ascending: true })
    .range(scanOffset, scanOffset + 499);
  if (!isAdmin) claimQuery = claimQuery.in("domain", domains);

  const { data: claims, error: claimsError } = await claimQuery;
  if (claimsError) {
    console.error("semantic_claim_load_failed", claimsError.message);
    return json({ error: "claim_load_failed" }, 500);
  }
  if (!claims?.length) return json({
    ok: true, model: MODEL_ID, scanned: 0, embedded: 0, unchanged: 0,
    skipped_unverified_source: 0, reason: "no_verified_claims_in_scope",
  });

  const sourceIds = [...new Set(claims.map((c: any) => c.source_id))];
  const { data: sources, error: sourcesError } = await supabase.schema("gaia_intelligence")
    .from("research_sources").select("id,verification_status")
    .in("id", sourceIds).eq("verification_status", "verified");
  if (sourcesError) return json({ error: "source_verification_lookup_failed" }, 500);
  const verifiedSourceIds = new Set((sources ?? []).map((s: any) => s.id));
  const eligible = claims.filter((c: any) => verifiedSourceIds.has(c.source_id));
  const skippedUnverified = claims.length - eligible.length;
  if (!eligible.length) return json({
    ok: true, model: MODEL_ID, scanned: claims.length, embedded: 0, unchanged: 0,
    skipped_unverified_source: skippedUnverified,
  });

  const claimIds = eligible.map((c: any) => c.id);
  const { data: existing, error: existingError } = await supabase.schema("gaia_intelligence")
    .from("research_claim_embeddings").select("claim_id,input_sha256")
    .eq("model_id", MODEL_ID).in("claim_id", claimIds);
  if (existingError) return json({ error: "existing_embedding_lookup_failed" }, 500);
  const hashes = new Map((existing ?? []).map((row: any) => [row.claim_id, row.input_sha256]));

  const rows: Record<string, unknown>[] = [];
  const changed = [];
  for (const claim of eligible) {
    const inputHash = await sha256(buildInput(claim as Record<string, unknown>));
    if (hashes.get(claim.id) !== inputHash) changed.push({ claim, inputHash });
  }
  const work = changed.slice(0, batchSize);
  const unchanged = eligible.length - changed.length;
  for (const item of work) {
    const claim = item.claim;
    const input = buildInput(claim as Record<string, unknown>);
    const inputHash = item.inputHash;
    try {
      const output = await MODEL.run(input, { mean_pool: true, normalize: true });
      const embedding = Array.from(output as Iterable<number>);
      if (embedding.length !== 384 || embedding.some((n) => !Number.isFinite(n))) {
        throw new Error("embedding_dimension_or_value_invalid");
      }
      rows.push({
        claim_id: claim.id,
        source_id: claim.source_id,
        model_id: MODEL_ID,
        dimensions: 384,
        input_sha256: inputHash,
        embedding: JSON.stringify(embedding),
        language_code: "en",
        input_token_limit: 512,
        generated_at: new Date().toISOString(),
      });
    } catch (error) {
      console.error("semantic_embedding_failed", claim.id, error instanceof Error ? error.message : "unknown");
    }
  }

  if (rows.length) {
    const { error: upsertError } = await supabase.schema("gaia_intelligence")
      .from("research_claim_embeddings")
      .upsert(rows, { onConflict: "claim_id,model_id" });
    if (upsertError) {
      console.error("semantic_embedding_upsert_failed", upsertError.message);
      return json({ error: "embedding_persistence_failed", generated: rows.length }, 500);
    }
  }

  return json({
    ok: true, model: MODEL_ID, dimensions: 384, language: "English only",
    scanned: claims.length, scan_offset: scanOffset, has_more_claim_pages: claims.length === 500,
    eligible_verified_source: eligible.length, embedded: rows.length,
    unchanged, pending_changed: Math.max(0, changed.length - work.length),
    skipped_unverified_source: skippedUnverified,
    failed: work.length - rows.length,
    note: "Embeddings support semantic retrieval only. They do not classify scientific agreement or contradiction.",
  });
});
