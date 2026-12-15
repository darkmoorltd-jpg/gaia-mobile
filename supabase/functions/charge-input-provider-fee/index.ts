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

    // Ask the RPC what to charge
    const { data: init, error: initErr } = await supabase.rpc("initiate_input_provider_payment");
    if (initErr) throw initErr;
    if (!init?.ok) throw new Error(init?.error || "init failed");

    // Unique reference per attempt (append timestamp)
    const ref = `${init.reference}_${Date.now()}`;
    const secret = Deno.env.get("PAYSTACK_SECRET_KEY")!;
    const origin = req.headers.get("origin") || "https://gaia.app";

    const initRes = await fetch("https://api.paystack.co/transaction/initialize", {
      method: "POST",
      headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        email: init.email,
        amount: Math.round(Number(init.amount) * 100),
        reference: ref,
        callback_url: `${origin}/input-provider-dashboard?paid=1`,
        metadata: { type: "input_provider_subscription", tier_id: init.tier_id },
      }),
    });
    const initJson = await initRes.json();
    if (!initJson.status) throw new Error(initJson.message || "Paystack init failed");

    await admin.from("pending_payments").upsert({
      reference: ref,
      user_id: user.id,
      amount: Number(init.amount),
      currency: "NGN",
      purpose: "input_provider_subscription",
      metadata: { tier_id: init.tier_id },
      status: "pending",
    }, { onConflict: "reference" });

    return new Response(JSON.stringify({ ok: true, authorization_url: initJson.data.authorization_url, reference: ref, amount: init.amount, tier_id: init.tier_id }),
      { headers: { ...cors, "Content-Type": "application/json" } });
  } catch (e: any) {
    return new Response(JSON.stringify({ ok: false, error: e.message }),
      { status: 400, headers: { ...cors, "Content-Type": "application/json" } });
  }
});
