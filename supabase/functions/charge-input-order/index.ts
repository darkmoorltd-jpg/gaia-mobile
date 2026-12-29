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
    if (!user.email) throw new Error("no email");

    const body = await req.json();
    const { product_id, quantity, delivery_address, buyer_name, buyer_phone, buyer_notes } = body;
    if (!product_id) throw new Error("product_id required");
    const q = Number(quantity);
    if (!Number.isFinite(q) || q <= 0) throw new Error("invalid quantity");
    const ref = `GAIA_INPUT_${crypto.randomUUID()}`;
    const { data: ord, error: ordErr } = await supabase.rpc("input_create_order", {
      p_product_id: product_id, p_quantity: q, p_delivery_address: delivery_address,
      p_buyer_name: buyer_name, p_buyer_phone: buyer_phone, p_buyer_notes: buyer_notes || null,
      p_payment_ref: ref,
    });
    if (ordErr) throw ordErr;
    if (!ord?.ok) throw new Error("order creation failed");
    const amountKobo = Math.round(Number(ord.total) * 100);
    if (!Number.isSafeInteger(amountKobo) || amountKobo < 100) throw new Error("invalid order amount");

    const { error: intentError } = await admin.from("commercial_payment_intents").insert({
      reference: ref, user_id: user.id, purpose: "input_order", resource_id: ord.order_id,
      amount_kobo: amountKobo, currency_code: "NGN",
      metadata: { order_id: ord.order_id, product_id, quantity: q }, status: "pending",
    });
    if (intentError) throw intentError;

    const secret = Deno.env.get("PAYSTACK_SECRET_KEY");
    if (!secret) throw new Error("payment provider is not configured");
    const origin = req.headers.get("origin") || "https://gaia.app";
    const initRes = await fetch("https://api.paystack.co/transaction/initialize", {
      method: "POST", headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json" },
      body: JSON.stringify({ email: user.email, amount: amountKobo, reference: ref,
        callback_url: `${origin}/input-orders?status=success&order_id=${ord.order_id}`,
        metadata: { type: "input_order", order_id: ord.order_id, product_id, quantity: q } }),
    });
    const initJson = await initRes.json();
    if (!initRes.ok || !initJson.status) {
      await admin.from("commercial_payment_intents").update({ status: "failed" }).eq("reference", ref).eq("status", "pending");
      throw new Error(initJson.message || "Paystack initialization failed");
    }
    return new Response(JSON.stringify({ ok: true, order_id: ord.order_id,
      authorization_url: initJson.data.authorization_url, reference: ref, total: ord.total }),
      { headers: { ...cors, "Content-Type": "application/json" } });
  } catch (e: any) {
    return new Response(JSON.stringify({ ok: false, error: e.message }),
      { status: 400, headers: { ...cors, "Content-Type": "application/json" } });
  }
});