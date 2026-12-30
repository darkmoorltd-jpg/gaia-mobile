import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};

function reply(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), { status, headers: cors });
}

const phonePattern = /^\+234[789][0-9]{9}$/;
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function findOrphanedIntakeUser(admin: any, intakeId: string, agentId: string, phone: string) {
  // Recovery only: Auth user creation may succeed while the following DB bind
  // fails. Search pages for this intake marker; never use this path to reset a password.
  for (let page = 1; page <= 100; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw error;
    const match = (data?.users || []).find((u: any) =>
      u.phone === phone &&
      u.app_metadata?.gaia_agent_created === true &&
      u.app_metadata?.created_by_agent_id === agentId &&
      u.app_metadata?.created_for_intake_id === intakeId
    );
    if (match) return match;
    if (!data?.users || data.users.length < 1000) return null;
  }
  return null;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply(405, { error: "METHOD_NOT_ALLOWED" });

  const url = Deno.env.get("SUPABASE_URL");
  const anon = Deno.env.get("SUPABASE_ANON_KEY");
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anon || !service) return reply(500, { error: "SERVER_CONFIGURATION_ERROR" });

  const authHeader = req.headers.get("Authorization") || "";
  if (!authHeader.startsWith("Bearer ")) return reply(401, { error: "AUTHENTICATION_REQUIRED" });

  const caller = createClient(url, anon, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: authData, error: authError } = await caller.auth.getUser();
  if (authError || !authData.user) return reply(401, { error: "INVALID_AGENT_SESSION" });

  const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
  const agentId = authData.user.id;
  const { data: agent, error: agentError } = await admin
    .from("agents").select("user_id,status").eq("user_id", agentId).maybeSingle();
  if (agentError || !agent || String(agent.status).toLowerCase() !== "active") {
    return reply(403, { error: "ACTIVE_AGENT_REQUIRED" });
  }

  let input: any;
  try { input = await req.json(); } catch { return reply(400, { error: "INVALID_JSON" }); }
  const intakeId = String(input?.intake_id || "").trim();
  const phone = String(input?.phone || "").trim();
  const email = String(input?.email || "").trim().toLowerCase();
  const password = String(input?.password || "");
  if (!/^[0-9a-f-]{36}$/i.test(intakeId)) return reply(400, { error: "INTAKE_REFERENCE_REQUIRED" });
  if (input?.farmer_authorized !== true) return reply(403, { error: "FARMER_CONSENT_REQUIRED" });

  const { data: intake, error: intakeError } = await admin
    .from("identity_agent_assisted_intakes")
    .select("id,agent_user_id,country_code,residence_country_code,status,payload,farmer_authorized,consent_version,created_auth_user_id")
    .eq("id", intakeId).eq("agent_user_id", agentId).maybeSingle();
  if (intakeError || !intake) return reply(404, { error: "AGENT_INTAKE_NOT_FOUND" });
  if (intake.country_code !== "NG" || intake.residence_country_code !== "NG") {
    return reply(403, { error: "AGENT_REGISTRATION_NIGERIA_ONLY" });
  }
  if (intake.status !== "awaiting_farmer_claim" || intake.farmer_authorized !== true || !intake.consent_version) {
    return reply(409, { error: "INTAKE_NOT_READY_FOR_ACCOUNT_CREATION" });
  }
  const intakePhone = String(intake.payload?.phone || "");
  if (!phone || phone !== intakePhone || !phonePattern.test(phone)) {
    return reply(409, { error: "ACCOUNT_PHONE_DOES_NOT_MATCH_INTAKE" });
  }
  if (email && (!emailPattern.test(email) || email.length > 254)) {
    return reply(400, { error: "EMAIL_INVALID" });
  }

  // A bound account is a terminal idempotent success. Never let an Agent retry
  // reset the farmer's password, even if the farmer has not claimed yet.
  if (intake.created_auth_user_id) {
    const { data: existingData, error: existingError } = await admin.auth.admin.getUserById(intake.created_auth_user_id);
    const existing = existingData?.user;
    if (existingError || !existing) return reply(409, { error: "BOUND_FARMER_ACCOUNT_NOT_FOUND" });
    const meta = existing.app_metadata || {};
    if (
      existing.phone !== phone ||
      meta.gaia_agent_created !== true ||
      meta.created_by_agent_id !== agentId ||
      meta.created_for_intake_id !== intakeId
    ) return reply(409, { error: "BOUND_FARMER_ACCOUNT_MISMATCH" });
    return reply(200, {
      success: true,
      user_id: existing.id,
      account_created: true,
      idempotent_retry: true,
      phone_verification_required: !existing.phone_confirmed_at,
      email_verification_required: !!existing.email && !existing.email_confirmed_at,
      must_change_password: meta.must_change_password === true,
    });
  }

  if (password.length < 12 || password.length > 128) {
    return reply(400, { error: "PASSWORD_POLICY: use 12 to 128 characters" });
  }

  // Create the Auth account only once. If Auth created it but a transient
  // database failure interrupted binding, recover by intake metadata after the
  // Auth uniqueness error. Never reset an existing user's password on retry.
  const attributes: Record<string, unknown> = {
    phone,
    password,
    phone_confirm: false,
    app_metadata: {
      role: "farmer",
      gaia_agent_created: true,
      created_by_agent_id: agentId,
      created_for_intake_id: intakeId,
      must_change_password: true,
      country_code: "NG",
      phone_e164: phone,
      phone_country_iso: "NG",
    },
    user_metadata: {
      role: "farmer",
      country_code: "NG",
      phone_e164: phone,
      phone_country_iso: "NG",
      first_name: String(input?.first_name || "").trim(),
      middle_name: String(input?.middle_name || "").trim(),
      last_name: String(input?.last_name || "").trim(),
      full_name: [input?.first_name, input?.middle_name, input?.last_name].filter(Boolean).join(" ").trim(),
      account_created_through: "agent_assisted_nigeria_phase1",
    },
  };
  if (email) {
    attributes.email = email;
    attributes.email_confirm = false;
  }

  const { data: created, error: createError } = await admin.auth.admin.createUser(attributes as any);
  let existing: any = created?.user || null;
  if (createError || !existing) {
    try {
      existing = await findOrphanedIntakeUser(admin, intakeId, agentId, phone);
    } catch {
      return reply(503, { error: "ACCOUNT_LOOKUP_UNAVAILABLE" });
    }
    if (!existing) {
      return reply(409, {
        error: "FARMER_ACCOUNT_CREATION_FAILED",
        message: createError?.message || "Could not create farmer account. Check whether the phone or email is already registered.",
      });
    }
  }
  if (email && String(existing.email || "").toLowerCase() !== email) {
    return reply(409, { error: "INTAKE_ACCOUNT_EMAIL_MISMATCH" });
  }

  const { data: boundIntake, error: bindIntakeError } = await admin
    .from("identity_agent_assisted_intakes")
    .update({ created_auth_user_id: existing.id })
    .eq("id", intakeId).eq("agent_user_id", agentId).is("created_auth_user_id", null)
    .select("id").maybeSingle();

  if (bindIntakeError || !boundIntake) {
    // If another concurrent request won the bind, return the canonical binding.
    const { data: refreshed, error: refreshError } = await admin
      .from("identity_agent_assisted_intakes")
      .select("created_auth_user_id")
      .eq("id", intakeId).eq("agent_user_id", agentId).maybeSingle();
    if (refreshError || refreshed?.created_auth_user_id !== existing.id) {
      return reply(409, { error: "INTAKE_ACCOUNT_BIND_FAILED", message: "The account exists but the intake link needs safe recovery. Retry without changing the password." });
    }
  }

  return reply(201, {
    success: true,
    user_id: existing.id,
    account_created: true,
    phone_verification_required: !existing.phone_confirmed_at,
    email_verification_required: !!existing.email && !existing.email_confirmed_at,
    must_change_password: existing.app_metadata?.must_change_password === true,
    message: "Farmer account created and linked. The farmer must verify the phone and replace the initial password.",
  });
});
