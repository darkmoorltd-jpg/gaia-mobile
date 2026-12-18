import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { AccessToken } from "npm:livekit-server-sdk@2.7.2";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });

  try {
    const authHeader = req.headers.get("Authorization") ?? "";
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: authHeader } } },
    );
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error("not authenticated");

    const body = await req.json();
    const { call_id } = body;
    if (!call_id) throw new Error("call_id required");

    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const { data: callRow, error: cErr } = await admin.from("call_history").select("*").eq("id", call_id).single();
    if (cErr || !callRow) throw new Error("call not found");
    if (callRow.caller_id !== user.id && callRow.receiver_id !== user.id && !callRow.is_group) {
      throw new Error("not a participant of this call");
    }

    const apiKey = Deno.env.get("LIVEKIT_API_KEY")!;
    const apiSecret = Deno.env.get("LIVEKIT_API_SECRET")!;
    if (!apiKey || !apiSecret) throw new Error("LiveKit credentials not configured");

    const { data: profile } = await admin.from("user_profiles")
      .select("first_name,last_name,avatar_url").eq("user_id", user.id).maybeSingle();
    const displayName = ((profile?.first_name || "") + " " + (profile?.last_name || "")).trim() || user.email || "User";

    const at = new AccessToken(apiKey, apiSecret, {
      identity: user.id,
      name: displayName,
      ttl: "2h",
    });
    at.addGrant({
      roomJoin: true,
      room: callRow.livekit_room,
      canPublish: callRow.call_type === "video",
      canSubscribe: true,
      canPublishData: true,
    });
    const token = await at.toJwt();

    return new Response(
      JSON.stringify({
        ok: true,
        token,
        room: callRow.livekit_room,
        url: Deno.env.get("LIVEKIT_URL") || "",
        call_type: callRow.call_type,
      }),
      { headers: { ...cors, "Content-Type": "application/json" } },
    );
  } catch (e: any) {
    return new Response(
      JSON.stringify({ ok: false, error: e.message }),
      { status: 400, headers: { ...cors, "Content-Type": "application/json" } },
    );
  }
});
