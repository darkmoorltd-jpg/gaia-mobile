import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type" };

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const authHeader = req.headers.get("Authorization") ?? "";
    const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: authHeader } } });
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error("not authenticated");

    const { booking_id } = await req.json();
    if (!booking_id) throw new Error("booking_id required");
    const { data: booking, error: bErr } = await admin.from("warehouse_bookings")
      .select("id, farmer_id, total_cost, payment_status, unit_id, currency_code")
      .eq("id", booking_id).single();
    if (bErr || !booking) throw new Error("booking not found");
    if (booking.farmer_id !== user.id) throw new Error("not your booking");
    if (booking.payment_status === "paid") throw new Error("already paid");
    if (!Number.isFinite(Number(booking.total_cost)) || Number(booking.total_cost) <= 0) throw new Error("invalid total");
    if ((booking.currency_code || "NGN") !== "NGN") throw new Error("unsupported booking currency");

    const amountKobo = Math.round(Number(booking.total_cost) * 100);
    if (amountKobo < 100) throw new Error("amount too small");
    await admin.from("commercial_payment_intents").update({ status: "expired" })
      .eq("purpose", "warehouse_booking").eq("resource_id", booking.id)
      .eq("status", "pending").lt("expires_at", new Date().toISOString());
    const ref = `GAIA_STOR_${booking.id.slice(0,8)}_${crypto.randomUUID()}`;
    const { error: intentError } = await admin.from("commercial_payment_intents").insert({
      reference: ref, user_id: user.id, purpose: "warehouse_booking", resource_id: booking.id,
      amount_kobo: amountKobo, currency_code: "NGN", metadata: { booking_id: booking.id }, status: "pending",
    });
    if (intentError) throw intentError;

    const secret = Deno.env.get("PAYSTACK_SECRET_KEY");
    if (!secret) throw new Error("payment provider is not configured");
    const origin = req.headers.get("origin") || "https://gaia.app";
    const initRes = await fetch("https://api.paystack.co/transaction/initialize", {
      method: "POST",
      headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json" },
      body: JSON.stringify({ email: user.email, amount: amountKobo, reference: ref,
        callback_url: `${origin}/warehouse-network?status=success`,
        metadata: { type: "booking", booking_id: booking.id } }),
    });
    const initJson = await initRes.json();
    if (!initRes.ok || !initJson.status) {
      await admin.from("commercial_payment_intents").update({ status: "failed" }).eq("reference", ref).eq("status", "pending");
      throw new Error(initJson.message || "Paystack initialization failed");
    }
    return new Response(JSON.stringify({ ok: true, authorization_url: initJson.data.authorization_url, reference: ref }),
      { headers: { ...cors, "Content-Type": "application/json" } });
  } catch (e: any) {
    return new Response(JSON.stringify({ ok: false, error: e.message }),
      { status: 400, headers: { ...cors, "Content-Type": "application/json" } });
  }
});