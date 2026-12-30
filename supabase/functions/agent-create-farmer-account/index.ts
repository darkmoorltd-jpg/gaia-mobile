import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function response(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return response({ error: "METHOD_NOT_ALLOWED" }, 405);

  const url = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anonKey || !serviceKey) return response({ error: "SERVER_CONFIGURATION_ERROR" }, 500);

  const authHeader = req.headers.get("Authorization") || "";
  const token = authHeader.replace(/^Bearer\s+/i, "");
  if (!token) return response({ error: "AUTH_REQUIRED" }, 401);

  const caller = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { Authorization: `Bearer ${token}` } } });
  const { data: authData, error: authError } = await caller.auth.getUser(token);
  if (authError || !authData.user) return response({ error: "AUTH_REQUIRED" }, 401);

  let input: any;
  try { input = await req.json(); } catch { return response({ error: "INVALID_JSON" }, 400); }
  const rawPhone = String(input?.phone || "").trim();\n  const phoneDigits = rawPhone.replace(/\\D/g, "");\n  const phone = rawPhone.startsWith("+234") && phoneDigits.length === 13 ? rawPhone :\n    phoneDigits.length === 11 && phoneDigits.startsWith("0") ? "+234" + phoneDigits.slice(1) :\n    phoneDigits.length === 10 && /^[789]/.test(phoneDigits) ? "+234" + phoneDigits :\n    phoneDigits.length === 13 && phoneDigits.startsWith("234") ? "+" + phoneDigits : "";
  const email = input?.email ? String(input.email).trim().toLowerCase() : undefined;
  if (!/^\+[1-9]\d{7,14}$/.test(phone)) return response({ error: "PHONE_MUST_BE_E164" }, 400);
  if (email && (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) return response({ error: "EMAIL_INVALID" }, 400);
  if (input?.country_code !== "NG") return response({ error: "AGENT_ASSISTED_REGISTRATION_NIGERIA_ONLY" }, 403);

  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: agent, error: agentError } = await admin.from("agents").select("user_id,status").eq("user_id", authData.user.id).maybeSingle();
  if (agentError || !agent || String(agent.status).toLowerCase() !== "active") return response({ error: "ACTIVE_AGENT_REQUIRED" }, 403);

  const { data: activation, error: activationError } = await admin.from("identity_country_config_activations")
    .select("configuration_id,activated_at").eq("country_code", "NG").order("activated_at", { ascending: false }).limit(1).maybeSingle();
  if (activationError || !activation) return response({ error: "NIGERIA_PHASE1_NOT_ACTIVATED" }, 409);
  const { data: config, error: configError } = await admin.from("identity_country_configurations")
    .select("id,status").eq("id", activation.configuration_id).eq("status", "approved").maybeSingle();
  if (configError || !config) return response({ error: "NIGERIA_PHASE1_NOT_ACTIVATED" }, 409);

  const digestBytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(phone));
  const phoneDigest = Array.from(new Uint8Array(digestBytes)).map((b) => b.toString(16).padStart(2, "0")).join("");
  const { error: reservationError } = await admin.rpc("identity_agent_reserve_farmer_account_creation", {
    p_agent_user_id: authData.user.id,
    p_phone_digest: phoneDigest,
  });
  if (reservationError) {
    const limited = String(reservationError.message || "").includes("RATE_LIMITED");
    return response({ error: limited ? "AGENT_ACCOUNT_CREATION_RATE_LIMITED" : "FARMER_ACCOUNT_CREATION_NOT_ALLOWED", message: limited ? "This Agent has reached the account creation limit. Try again later." : "An account creation attempt for this phone number was already made recently, or the request is not authorised." }, limited ? 429 : 409);
  }

  // Create a passwordless farmer account. The farmer controls access by completing phone OTP sign-in.
  const { data: created, error: createError } = await admin.auth.admin.createUser({
    phone,
    ...(email ? { email } : {}),
    phone_confirm: false,
    email_confirm: false,
    user_metadata: { onboarding_country: "NG", onboarding_channel: "agent_assisted" },
  });
  if (createError || !created.user) {
    // Do not reveal whether a phone or email is already registered.
    return response({ error: "FARMER_ACCOUNT_CREATE_FAILED", message: "The farmer account could not be created. Ask the farmer to sign in if they already have a GAIA account." }, 409);
  }

  const { error: otpError } = await caller.auth.signInWithOtp({ phone, options: { shouldCreateUser: false } });
  if (otpError) {
    await admin.auth.admin.deleteUser(created.user.id);
    return response({ error: "FARMER_OTP_DISPATCH_FAILED", message: "The farmer account was rolled back because the phone sign-in code could not be sent." }, 502);
  }

  return response({ farmer_user_id: created.user.id, country_code: "NG", otp_dispatched: true, account_access: "farmer_phone_otp" });
});
