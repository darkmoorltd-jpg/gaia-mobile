import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: cors });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const authHeader = req.headers.get("Authorization") || "";
  const token = authHeader.replace(/^Bearer\s+/i, "");
  if (!token || token === authHeader) return json({ error: "unauthorized" }, 401);

  const url = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const robaseKey = Deno.env.get("ROBASE_API_KEY");
  if (!url || !anonKey || !serviceKey) return json({ error: "server_configuration_error" }, 500);

  const userClient = createClient(url, anonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: authData, error: authError } = await userClient.auth.getUser(token);
  if (authError || !authData.user) return json({ error: "unauthorized" }, 401);
  const userId = authData.user.id;
  const admin = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  let body: Record<string, unknown>;
  try {
    const raw = await req.text();
    if (raw.length > 4096) return json({ error: "request_too_large" }, 413);
    body = JSON.parse(raw);
  } catch {
    return json({ error: "invalid_json" }, 400);
  }

  const action = body.action;
  if (!["start", "verify", "resend", "capabilities"].includes(String(action))) {
    return json({ error: "invalid_action" }, 400);
  }

  // Capability discovery is authenticated but does not require the paid Robase secret.
  if (action === "capabilities") {
    const country = String(body.country_code || "").toUpperCase();
    if (!/^[A-Z]{2}$/.test(country)) return json({ error: "invalid_country_code" }, 400);
    const { data: countryRow, error: countryError } = await admin
      .from("countries").select("code").eq("code", country).maybeSingle();
    if (countryError) return json({ error: "capability_lookup_failed" }, 500);
    if (!countryRow) return json({ error: "unsupported_country" }, 400);
    const { data: rows, error: capabilityError } = await admin
      .from("gaia_phone_channel_capabilities")
      .select("channel,enabled,coverage_status")
      .eq("country_code", country)
      .eq("provider", "robase");
    if (capabilityError) return json({ error: "capability_lookup_failed" }, 500);
    const active = new Set((rows || [])
      .filter((row) => row.enabled === true && row.coverage_status === "tested")
      .map((row) => String(row.channel)));
    return json({
      country_code: country,
      channels: { sms: active.has("sms"), whatsapp: active.has("whatsapp") },
      email: { available: true, provider: "supabase_auth", separate_from_phone_verification: true },
    });
  }

  if (!robaseKey) return json({ error: "phone_verification_temporarily_unavailable", channel_setup_required: true }, 503);

  const robase = async (path: string, payload: Record<string, unknown>) => {
    const response = await fetch(`https://api.robase.dev/v1/otp/${path}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${robaseKey}`, "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(`robase_http_${response.status}`);
    return data as Record<string, unknown>;
  };

  if (action === "start" || action === "resend") {
    const phone = String(body.phone_e164 || "");
    const country = String(body.country_code || "").toUpperCase();
    const channel = String(body.channel || "");
    if (!/^\+[1-9][0-9]{6,14}$/.test(phone) || !/^[A-Z]{2}$/.test(country) ||
        !["sms", "whatsapp"].includes(channel)) {
      return json({ error: "invalid_phone_or_channel" }, 400);
    }

    const { data: countryRow } = await admin.from("countries").select("code,phone_prefix").eq("code", country).maybeSingle();
    if (!countryRow) return json({ error: "unsupported_country" }, 400);
    const expectedPrefix = String(countryRow.phone_prefix || "").replace(/\D/g, "");
    if (!expectedPrefix || !phone.startsWith("+" + expectedPrefix)) {
      return json({ error: "phone_country_mismatch" }, 400);
    }

    const { data: capability, error: capError } = await admin
      .from("gaia_phone_channel_capabilities")
      .select("enabled,coverage_status,provider")
      .eq("country_code", country)
      .eq("channel", channel)
      .eq("provider", "robase")
      .maybeSingle();
    if (capError || !capability?.enabled || capability.coverage_status !== "tested") {
      return json({ error: "channel_not_available_in_country", country_code: country, channel }, 422);
    }

    const { count } = await admin.from("gaia_phone_verification_challenges")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .gte("created_at", new Date(Date.now() - 60 * 60 * 1000).toISOString());
    if ((count || 0) >= 5) return json({ error: "rate_limited", retry_after_seconds: 3600 }, 429);

    const { data: recent } = await admin.from("gaia_phone_verification_challenges")
      .select("created_at")
      .eq("user_id", userId)
      .eq("status", "pending")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (recent && Date.now() - new Date(recent.created_at).getTime() < 60_000) {
      return json({ error: "resend_cooldown", retry_after_seconds: Math.ceil(60 - (Date.now() - new Date(recent.created_at).getTime()) / 1000) }, 429);
    }

    await admin.from("gaia_phone_verification_challenges")
      .update({ status: "superseded", updated_at: new Date().toISOString() })
      .eq("user_id", userId)
      .eq("status", "pending");

    try {
      const sent = await robase("send", {
        phone_number: phone,
        code_length: 6,
        ttl_seconds: 300,
        ...(channel === "whatsapp" ? { channel: "whatsapp" } : {}),
      });
      const otpId = String(sent.otp_id || sent.id || "");
      if (!otpId) return json({ error: "provider_invalid_response" }, 502);

      const now = new Date();
      const { data: challenge, error: insertError } = await admin
        .from("gaia_phone_verification_challenges")
        .insert({
          user_id: userId,
          phone_e164: phone,
          country_code: country,
          channel,
          provider_otp_id: otpId,
          status: "pending",
          expires_at: new Date(now.getTime() + 5 * 60_000).toISOString(),
        })
        .select("id,expires_at")
        .single();
      if (insertError) {
        // Revoke provider OTP if our local challenge could not be recorded.
        return json({ error: "challenge_persistence_failed" }, 500);
      }
      return json({ challenge_id: challenge.id, expires_at: challenge.expires_at, cooldown_seconds: 60 });
    } catch {
      return json({ error: "delivery_failed", channel, can_switch_channel: true }, 502);
    }
  }

  const challengeId = String(body.challenge_id || "");
  const code = String(body.code || "").replace(/\D/g, "");
  if (!/^[0-9a-f-]{36}$/i.test(challengeId) || !/^\d{4,8}$/.test(code)) {
    return json({ error: "invalid_challenge_or_code" }, 400);
  }

  const { data: challenge, error: challengeError } = await admin
    .from("gaia_phone_verification_challenges")
    .select("id,user_id,phone_e164,country_code,channel,provider_otp_id,status,expires_at,attempts")
    .eq("id", challengeId)
    .eq("user_id", userId)
    .maybeSingle();
  if (challengeError || !challenge) return json({ error: "challenge_not_found" }, 404);
  if (challenge.status !== "pending") return json({ error: "challenge_not_pending" }, 409);
  if (new Date(challenge.expires_at).getTime() <= Date.now()) {
    await admin.from("gaia_phone_verification_challenges").update({ status: "expired" }).eq("id", challenge.id);
    return json({ error: "code_expired" }, 410);
  }
  if (challenge.attempts >= 5) {
    await admin.from("gaia_phone_verification_challenges").update({ status: "failed" }).eq("id", challenge.id);
    return json({ error: "too_many_attempts" }, 429);
  }

  const { data: attemptData, error: attemptError } = await admin.from("gaia_phone_verification_challenges")
    .update({ attempts: challenge.attempts + 1, updated_at: new Date().toISOString() })
    .eq("id", challenge.id)
    .eq("status", "pending")
    .eq("attempts", challenge.attempts)
    .select("id")
    .maybeSingle();
  if (attemptError || !attemptData) return json({ error: "verification_state_error" }, 409);

  try {
    const verified = await robase("verify", { otp_id: challenge.provider_otp_id, code });
    if (verified.verified !== true && verified.status !== "verified") {
      return json({ error: "invalid_code", attempts_remaining: Math.max(0, 4 - challenge.attempts) }, 400);
    }

    const { data: completed, error: completeError } = await admin.rpc("gaia_complete_robase_phone_verification", {
      p_challenge_id: challenge.id,
      p_user_id: userId,
    });
    if (completeError) return json({ error: "phone_link_failed" }, 500);
    if (completed?.verified !== true) {
      const reason = String(completed?.reason || "phone_link_failed");
      return json({ error: reason === "phone_already_claimed" ? reason : "phone_link_failed" }, 409);
    }
    return json({ verified: true, phone_e164: challenge.phone_e164, country_code: challenge.country_code });
  } catch {
    return json({ error: "provider_verification_failed" }, 502);
  }
});