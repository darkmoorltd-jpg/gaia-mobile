import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { AccessToken } from "npm:livekit-server-sdk@2.7.2";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, x-client-info, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};

function json(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}

serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json(405, { ok: false, error: "method_not_allowed" });

  try {
    const authorization = req.headers.get("Authorization");
    if (!authorization?.startsWith("Bearer ")) {
      return json(401, { ok: false, error: "authentication_required" });
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const livekitUrl = Deno.env.get("LIVEKIT_URL");
    const livekitApiKey = Deno.env.get("LIVEKIT_API_KEY");
    const livekitApiSecret = Deno.env.get("LIVEKIT_API_SECRET");
    if (!supabaseUrl || !anonKey || !serviceKey || !livekitUrl || !livekitApiKey || !livekitApiSecret) {
      console.error("LiveKit token gateway is missing required server configuration");
      return json(503, { ok: false, error: "calling_temporarily_unavailable" });
    }

    const authClient = createClient(supabaseUrl, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: authorization } },
    });
    const { data: { user }, error: authError } = await authClient.auth.getUser();
    if (authError || !user) return json(401, { ok: false, error: "invalid_session" });

    const payload = await req.json().catch(() => null);
    const signalId = typeof payload?.signal_id === "string" ? payload.signal_id : "";
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(signalId)) {
      return json(400, { ok: false, error: "valid_signal_id_required" });
    }

    const admin = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: call, error: callError } = await admin
      .from("chat_call_signals")
      .select("id,room_id,caller_id,callee_id,mode,status,created_at,answered_at,ended_at")
      .eq("id", signalId)
      .maybeSingle();

    if (callError || !call) return json(404, { ok: false, error: "call_not_found" });
    if (user.id !== call.caller_id && user.id !== call.callee_id) {
      return json(403, { ok: false, error: "not_a_call_participant" });
    }
    if (call.status !== "ringing" && call.status !== "accepted") {
      return json(409, { ok: false, error: "call_not_joinable" });
    }
    if (call.status === "ringing" && user.id === call.callee_id) {
      return json(409, { ok: false, error: "accept_call_before_joining" });
    }
    if (call.ended_at) return json(409, { ok: false, error: "call_ended" });

    const createdAt = Date.parse(call.created_at);
    if (!Number.isFinite(createdAt) || Date.now() - createdAt > 10 * 60 * 1000) {
      return json(410, { ok: false, error: "call_invitation_expired" });
    }

    const { data: memberships, error: membershipError } = await admin
      .from("chat_members")
      .select("user_id")
      .eq("room_id", call.room_id)
      .in("user_id", [call.caller_id, call.callee_id]);
    if (membershipError) {
      console.error("Unable to verify call room membership", membershipError);
      return json(503, { ok: false, error: "calling_temporarily_unavailable" });
    }
    const memberIds = new Set((memberships ?? []).map((row: { user_id: string }) => row.user_id));
    if (!memberIds.has(call.caller_id) || !memberIds.has(call.callee_id)) {
      return json(403, { ok: false, error: "call_room_membership_required" });
    }

    const roomName = `gaia-call-${call.id}`;
    const token = new AccessToken(livekitApiKey, livekitApiSecret, {
      identity: user.id,
      name: user.id,
      ttl: "10m",
    });
    token.addGrant({
      roomJoin: true,
      room: roomName,
      canPublish: true,
      canSubscribe: true,
      canPublishData: false,
    });

    return json(200, {
      ok: true,
      token: await token.toJwt(),
      url: livekitUrl,
      room: roomName,
      mode: call.mode,
      expires_in: 600,
    });
  } catch (error) {
    console.error("LiveKit token issuance failed", error);
    return json(500, { ok: false, error: "calling_temporarily_unavailable" });
  }
});
