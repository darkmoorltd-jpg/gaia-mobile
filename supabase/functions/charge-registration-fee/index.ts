import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ ok: false, error: "method not allowed" }, 405);

  let reference: string | undefined;
  let admin: ReturnType<typeof createClient> | undefined;

  try {
    const authHeader = req.headers.get("Authorization") ?? "";
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const secret = Deno.env.get("PAYSTACK_SECRET_KEY");
    if (!supabaseUrl || !anonKey || !serviceKey || !secret) {
      throw new Error("payment service is not configured");
    }

    const supabase = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    admin = createClient(supabaseUrl, serviceKey);

    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return json({ ok: false, error: "not authenticated" }, 401);
    if (!user.email) throw new Error("account email is required for payment");

    const payload = await req.json();
    const companyId = payload?.company_id;
    if (typeof companyId !== "string" || !companyId) throw new Error("company_id required");

    const { data: company, error: companyError } = await admin
      .from("warehouse_companies")
      .select("id, owner_id, registration_fee_paid_at, verification_status, company_name")
      .eq("id", companyId)
      .maybeSingle();
    if (companyError) throw companyError;
    if (!company) return json({ ok: false, error: "company not found" }, 404);
    if (company.owner_id !== user.id) return json({ ok: false, error: "not your company" }, 403);
    if (company.registration_fee_paid_at) throw new Error("registration fee already paid");
    if (!["pending", "approved"].includes(company.verification_status)) {
      throw new Error("application is not eligible for registration payment");
    }

    reference = `GAIA_REG_${companyId}_${crypto.randomUUID()}`;

    // Persist the local attempt BEFORE creating a provider transaction. This prevents
    // successful Paystack payments from arriving before a matching local reference exists.
    const { error: insertError } = await admin.from("warehouse_registration_payments").insert({
      company_id: companyId,
      owner_id: user.id,
      reference,
      amount_kobo: 2000000,
      currency: "NGN",
      status: "pending",
    });
    if (insertError) throw new Error("could not create payment attempt: " + insertError.message);

    const initRes = await fetch("https://api.paystack.co/transaction/initialize", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${secret}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        email: user.email,
        amount: 2000000,
        currency: "NGN",
        reference,
        callback_url: "https://gaia.app/warehouse-pay-fee?status=return",
        metadata: {
          type: "warehouse_registration",
          company_id: companyId,
          company_name: company.company_name,
        },
      }),
    });

    const initJson = await initRes.json();
    if (!initRes.ok || !initJson?.status || !initJson?.data?.authorization_url) {
      await admin.from("warehouse_registration_payments")
        .update({ status: "failed", updated_at: new Date().toISOString() })
        .eq("reference", reference)
        .eq("status", "pending");
      throw new Error(initJson?.message || "Paystack initialization failed");
    }

    return json({
      ok: true,
      authorization_url: initJson.data.authorization_url,
      reference,
    });
  } catch (error) {
    // If provider initialization throws before returning a response, retain a failed
    // attempt for audit and allow the owner to create a fresh reference on retry.
    if (reference && admin) {
      await admin.from("warehouse_registration_payments")
        .update({ status: "failed", updated_at: new Date().toISOString() })
        .eq("reference", reference)
        .eq("status", "pending");
    }
    return json({
      ok: false,
      error: error instanceof Error ? error.message : "payment initialization failed",
    }, 400);
  }
});