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
    if (!body || typeof body !== "object" || Array.isArray(body)) return json({ error: "invalid_json" }, 400);
  } catch {
    return json({ error: "invalid_json" }, 400);
  }

  const action = body.action;
  if (!["start", "verify", "resend", "capabilities"].includes(String(action))) {
    return json({ error: "invalid_action" }, 400);
  }

  // Best-effort expiry and retention maintenance. RPC is service-role-only.
  await admin.rpc("gaia_cleanup_robase_phone_challenges");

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

  if (!robaseKey) {
    return json({ error: "phone_verification_temporarily_unavailable", channel_setup_required: true }, 503);
  }

  const robase = async (path: "send" | "verify", payload: Record<string, unknown>) => {
    const response = await fetch(`https://api.robase.dev/v1/otp/${path}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${robaseKey}`, "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(12_000),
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

    const { data: reservation, error: reserveError } = await admin.rpc(
      "gaia_reserve_robase_phone_challenge",
      { p_user_id: userId, p_phone_e164: phone, p_country_code: country, p_channel: channel },
    );
    if (reserveError) return json({ error: "challenge_reservation_failed" }, 500);
    if (reservation?.ok !== true) {
      const reason = String(reservation?.reason || "challenge_reservation_failed");
      const status = reason === "resend_cooldown" || reason.endsWith("_rate_limited") ? 429
        : reason === "phone_already_claimed" ? 409
        : reason === "verification_in_progress" ? 409
        : reason === "channel_not_available_in_country" ? 422
        : reason === "unsupported_country" || reason === "phone_country_mismatch" || reason === "invalid_input" ? 400
        : 500;
      return json({
        error: reason,
        ...(reservation?.retry_after_seconds ? { retry_after_seconds: reservation.retry_after_seconds } : {}),
      }, status);
    }

    const challengeId = String(reservation.challenge_id || "");
    try {
      const sent = await robase("send", {
        phone_number: phone,
        code_length: 6,
        ttl_seconds: 300,
        ...(channel === "whatsapp" ? { channel: "whatsapp" } : {}),
      });
      const otpId = String(sent.otp_id || sent.id || "");
      if (!otpId) throw new Error("robase_missing_otp_id");

      const { data: finalized, error: finalizeError } = await admin.rpc(
        "gaia_finalize_robase_phone_dispatch",
        { p_challenge_id: challengeId, p_user_id: userId, p_provider_otp_id: otpId },
      );
      if (finalizeError || finalized !== true) {
        await admin.rpc("gaia_fail_robase_phone_dispatch", {
          p_challenge_id: challengeId, p_user_id: userId,
        });
        return json({ error: "challenge_persistence_failed" }, 500);
      }

      return json({
        challenge_id: challengeId,
        expires_at: reservation.expires_at,
        cooldown_seconds: 60,
      });
    } catch {
      await admin.rpc("gaia_fail_robase_phone_dispatch", {
        p_challenge_id: challengeId, p_user_id: userId,
      });
      return json({ error: "delivery_failed", channel, can_switch_channel: true }, 502);
    }
  }

  const challengeId = String(body.challenge_id || "");
  const code = String(body.code || "");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(challengeId) ||
      (code !== "" && !/^\d{4,8}$/.test(code))) {
    return json({ error: "invalid_challenge_or_code" }, 400);
  }

  const { data: claim, error: claimError } = await admin.rpc(
    "gaia_claim_robase_phone_attempt",
    { p_challenge_id: challengeId, p_user_id: userId },
  );
  if (claimError) return json({ error: "verification_state_error" }, 500);
  if (claim?.ok !== true) {
    const reason = String(claim?.reason || "challenge_not_pending");
    const status = reason === "challenge_not_found" ? 404
      : reason === "code_expired" ? 410
      : reason === "too_many_attempts" ? 429
      : 409;
    return json({ error: reason }, status);
  }

  try {
    if (claim.provider_verified !== true) {
      if (!/^\d{4,8}$/.test(code)) return json({ error: "invalid_challenge_or_code" }, 400);
      const verified = await robase("verify", {
        otp_id: String(claim.provider_otp_id),
        code,
      });
      if (verified.verified !== true && verified.status !== "verified") {
        await admin.rpc("gaia_settle_robase_phone_attempt", {
          p_challenge_id: challengeId, p_user_id: userId, p_result: "invalid",
        });
        return json({
          error: "invalid_code",
          attempts_remaining: Number(claim.attempts_remaining || 0),
        }, 400);
      }

      const { data: marked, error: markError } = await admin.rpc(
        "gaia_mark_robase_phone_provider_verified",
        { p_challenge_id: challengeId, p_user_id: userId },
      );
      if (markError || marked !== true) {
        return json({ error: "verification_state_error" }, 500);
      }
    }

    const { data: completed, error: completeError } = await admin.rpc(
      "gaia_complete_robase_phone_verification",
      { p_challenge_id: challengeId, p_user_id: userId },
    );
    if (completeError) {
      // Keep provider_verified state so the next request can retry linking without replaying the OTP.
      return json({ error: "phone_link_failed" }, 500);
    }
    if (completed?.verified !== true) {
      const reason = String(completed?.reason || "phone_link_failed");
      return json({
        error: reason === "phone_already_claimed" ? reason : "phone_link_failed",
      }, 409);
    }
    return json({
      verified: true,
      phone_e164: String(claim.phone_e164),
      country_code: String(claim.country_code),
    });
  } catch {
    await admin.rpc("gaia_settle_robase_phone_attempt", {
      p_challenge_id: challengeId, p_user_id: userId, p_result: "transient",
    });
    return json({ error: "provider_verification_failed" }, 502);
  }
});
