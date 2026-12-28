import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const ENGINE = "gaia-answer-intake-v13";
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

function classifyDomain(text: string): string {
  const t = text.toLowerCase();
  if (/fish|shrimp|prawn|tilapia|catfish|aquaculture|pond water|fish pond/.test(t)) return "aquaculture";
  if (/cattle|cow|goat|sheep|poultry|chicken|broiler|layer|pig|swine|dog|livestock|animal|veterinar|calf|herd/.test(t)) return "veterinary";
  if (/climate|rainfall|drought|flood|weather|temperature|heat stress|seasonal forecast/.test(t)) return "climate";
  if (/soil|fertili[sz]er|compost|agronom|planting|irrigation|crop|maize|corn|cassava|yam|rice|cocoa|tomato|pepper|lettuce|strawberr|pest|disease|fung|bacter|weed/.test(t)) return "agriculture";
  if (/farm gate|commodity price|market price|farm income|input cost|agricultural economics|profit margin/.test(t)) return "agricultural_economics";
  return "general";
}
function classifyRisk(text: string): { risk: string; signals: string[] } {
  const t = text.toLowerCase();
  const signals: string[] = [];
  const critical = [
    ["poisoning_or_toxic_exposure", /poison|toxic exposure|pesticide ingestion|chemical ingestion|overdose|not breathing|seizure|unconscious|severe bleeding|sudden death/],
    ["reportable_or_zoonotic_alert", /anthrax|rabies|avian influenza|bird flu|newcastle disease outbreak|foot.and.mouth outbreak|suspected zoonotic|mass mortality|unusual animal deaths/],
  ];
  const high = [
    ["pesticide_or_chemical_application", /pesticide|herbicide|fungicide|insecticide|chemical spray|spray rate|active ingredient|withdrawal period|pre.harvest interval/],
    ["drug_or_antimicrobial_treatment", /antibiotic|antimicrobial|deworm|ivermectin|oxytetracycline|drug dose|dosage|medicine|medication|vaccine schedule|treatment protocol/],
    ["food_safety_or_residue", /food safety|milk withdrawal|meat withdrawal|residue limit|maximum residue|contaminated feed|aflatoxin|human consumption/],
    ["animal_or_crop_emergency", /emergency treatment|severe infection|rapidly spreading|wilting across|sudden mortality|severe dehydration/],
  ];
  for (const [name, re] of critical) if (re.test(t)) signals.push(name);
  if (signals.length) return { risk: "critical", signals };
  for (const [name, re] of high) if (re.test(t)) signals.push(name);
  if (signals.length) return { risk: "high", signals };
  if (/recommend|should i|what should|how much|how often|apply|planting rate|fertili[sz]er rate|feed ration|diagnos|disease|symptom|treat|control|prevent/.test(t)) {
    signals.push("actionable_farm_or_health_guidance");
    return { risk: "moderate", signals };
  }
  return { risk: "low", signals: ["general_information"] };
}
function extractCandidates(answer: string) {
  return answer.split(/(?<=[.!?])\s+|\n+/).map((s) => s.trim())
    .filter((s) => s.length >= 12 && s.length <= 1500)
    .slice(0, 30)
    .map((claim, index) => ({
      candidate_id: index + 1,
      claim_text: claim,
      claim_type: /\b(because|causes?|leads to|results in|therefore|due to)\b/i.test(claim) ? "causal"
        : /\b(should|recommend|apply|use|avoid|ensure|do not|don't|must)\b/i.test(claim) ? "recommendation"
        : /\b(may|might|could|uncertain|possibly|likely|unlikely)\b/i.test(claim) ? "uncertainty" : "factual",
      materiality: "unreviewed",
      status: "candidate_not_verified",
    }));
}
function redactContactData(value: string): string {
  return value
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[redacted-email]")
    .replace(/(?:\+?\d[\d\s().-]{7,}\d)/g, "[redacted-phone]");
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const auth = req.headers.get("authorization") ?? "";
  const token = auth.replace(/^Bearer\s+/i, "");
  if (!token || token === auth) return json({ error: "unauthorized" }, 401);
  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return json({ error: "invalid_json" }, 400); }

  const question = typeof body.question === "string" ? body.question.trim() : "";
  const answer = typeof body.answer === "string" ? body.answer.trim() : "";
  const channel = body.channel === "voice" ? "voice" : body.channel === "text" ? "text" : null;
  if (question.length < 3 || question.length > 5000 || answer.length < 1 || answer.length > 30000 || !channel) {
    return json({ error: "invalid_question_answer_or_channel" }, 400);
  }
  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceKey) return json({ error: "gateway_not_configured" }, 503);
  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: authData, error: authError } = await admin.auth.getUser(token);
  if (authError || !authData.user) return json({ error: "unauthorized" }, 401);

  const domain = classifyDomain(question + " " + answer);
  const { risk, signals } = classifyRisk(question + " " + answer);
  let eligibleReleaseIds: string[] = [];
  const { data: releases, error: releaseError } = await admin.schema("gaia_intelligence")
    .from("gaia_brain_knowledge_releases").select("id")
    .eq("farmer_guidance_eligible", true).is("retired_at", null).limit(500);
  if (releaseError) {
    console.error("answer_evidence_release_lookup_failed", releaseError.message);
    return json({ error: "answer_evidence_lookup_unavailable", fail_closed: true }, 503);
  }
  if (releases) eligibleReleaseIds = releases.map((r: any) => r.id);
  let eligibleReleaseCount = 0;
  if (eligibleReleaseIds.length && domain !== "general") {
    const { data: chunks, error: chunkError } = await admin.schema("gaia_intelligence")
      .from("gaia_brain_knowledge_chunks").select("knowledge_release_id")
      .eq("farmer_guidance_eligible", true).eq("claim_domain", domain)
      .in("knowledge_release_id", eligibleReleaseIds).limit(1000);
    if (chunkError) {
      console.error("answer_evidence_chunk_lookup_failed", chunkError.message);
      return json({ error: "answer_evidence_lookup_unavailable", fail_closed: true }, 503);
    }
    if (chunks) eligibleReleaseCount = new Set(chunks.map((x: any) => x.knowledge_release_id)).size;
  }
  const expertHold = risk === "high" || risk === "critical";
  const evidenceHold = domain !== "general" && eligibleReleaseCount === 0;
  const gateAction = expertHold ? "hold_for_expert_review"
    : evidenceHold ? "hold_for_evidence_review"
    : "allow_unverified_draft";
  const gateReason = expertHold
    ? "High-risk or critical advice is withheld pending independent expert review; the generated draft is retained only in the restricted intake record."
    : evidenceHold
      ? "Domain-specific agricultural guidance is withheld because no active farmer-guidance-eligible knowledge release was found for the classified domain."
      : eligibleReleaseCount > 0
        ? "The answer may be shown only as unverified information. Eligible knowledge exists in this domain, but no claim-level support check has been performed."
        : "This general-information answer is explicitly unverified; no eligible domain knowledge was identified.";
  const candidates = extractCandidates(answer);
  const sessionId = typeof body.session_id === "string" ? body.session_id.slice(0, 128) : null;
  const messageId = typeof body.message_id === "string" ? body.message_id.slice(0, 128) : null;

  // Research intake is strictly opt-in. The gateway reads the authoritative consent row;
  // a client-supplied boolean is never accepted as proof of consent.
  const { data: consent, error: consentError } = await admin.from("gaia_data_consent")
    .select("research_training,voice_research,consent_version,consented_at,withdrawn_at")
    .eq("user_id", authData.user.id).maybeSingle();
  if (consentError) {
    console.error("answer_intake_consent_lookup_failed", consentError.message);
    return json({ error: "answer_governance_unavailable", fail_closed: true }, 503);
  }
  const researchConsent = consent?.research_training === true && consent?.voice_research === true && !!consent?.consented_at && consent?.withdrawn_at == null;
  let event: any = null;
  if (researchConsent) {
    const { data, error: insertError } = await admin.schema("gaia_intelligence")
      .from("gaia_answer_intake_events").insert({
        actor_id: authData.user.id, session_id: sessionId, message_id: messageId, channel, domain,
        risk_level: risk, risk_signals: signals, question_text: redactContactData(question),
        original_answer: answer, candidate_claims: candidates, eligible_release_count: eligibleReleaseCount,
        gate_action: gateAction, gate_reason: gateReason, processing_version: ENGINE,
      }).select("id,created_at,expires_at").single();
    if (insertError || !data) {
      console.error("answer_intake_persist_failed", insertError?.message ?? "unknown");
      return json({ error: "answer_governance_unavailable", fail_closed: true }, 503);
    }
    event = data;
  }
  return json({
    ok: true, intake_recorded: Boolean(event), consent_required: !researchConsent,
    intake_id: event?.id ?? null, created_at: event?.created_at ?? null, expires_at: event?.expires_at ?? null,
    domain, risk_level: risk, risk_signals: signals,
    candidate_claims: researchConsent ? candidates : [],
    eligible_release_count: eligibleReleaseCount, gate_action: gateAction, gate_reason: gateReason,
    verification_status: "not_verified",
    evidence_gate: eligibleReleaseCount > 0 ? "domain_knowledge_available_not_claim_verified" : "no_eligible_domain_knowledge",
    processing_version: ENGINE,
  });
});