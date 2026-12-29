import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

serve(async (req) => {
  if (req.method !== "POST") return new Response("method not allowed", { status: 405 });
  const raw = await req.text();
  const sig = req.headers.get("x-paystack-signature");
  const secret = Deno.env.get("PAYSTACK_SECRET_KEY");
  if (!sig || !secret) return new Response("missing signature or configuration", { status: 400 });

  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-512" }, false, ["sign"]);
  const digest = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(raw));
  const expected = Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
  if (!safeEqual(expected, sig.toLowerCase())) return new Response("invalid signature", { status: 401 });

  let event: any;
  try { event = JSON.parse(raw); } catch { return new Response("invalid payload", { status: 400 }); }
  if (event.event !== "charge.success") return new Response("ignored", { status: 200 });

  const { reference, amount, metadata, currency, status, id } = event.data ?? {};
  if (!reference) return new Response("missing reference", { status: 400 });
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  try {
    if (metadata?.type === "warehouse_registration") {
      if (currency !== "NGN" || amount !== 2000000 || status !== "success" || !metadata.company_id) {
        return new Response("invalid warehouse payment payload", { status: 400 });
      }
      const { data: payment, error: lookupError } = await admin
        .from("warehouse_registration_payments")
        .select("id, company_id, amount_kobo, currency, status")
        .eq("reference", reference).maybeSingle();
      if (lookupError) throw lookupError;
      if (!payment) return new Response("unknown payment reference", { status: 404 });
      if (payment.company_id !== metadata.company_id || payment.amount_kobo !== amount || payment.currency !== currency) {
        return new Response("payment metadata mismatch", { status: 400 });
      }
      if (payment.status === "completed") return new Response("ok", { status: 200 });
      if (payment.status !== "pending") return new Response("payment is not pending", { status: 409 });

      const { error: rpcError } = await admin.rpc("mark_registration_fee_paid", {
        p_company_id: payment.company_id, p_paystack_ref: reference, p_amount: amount / 100,
      });
      if (rpcError) throw rpcError;
      const { error: updateError } = await admin.from("warehouse_registration_payments")
        .update({ status: "completed", paystack_transaction_id: String(id), paid_at: new Date().toISOString(), updated_at: new Date().toISOString() })
        .eq("id", payment.id).eq("status", "pending");
      if (updateError) throw updateError;
      console.log("warehouse registration payment reconciled", reference);
    } else if (metadata?.type === "warehouse_listing") {
      const { error } = await admin.rpc("mark_listing_fee_paid", { p_payment_id: metadata.payment_id, p_paystack_ref: reference });
      if (error) throw error;
      await admin.from("pending_payments").update({ status: "completed" }).eq("reference", reference);
    } else if (metadata?.type === "booking") {
      const paystackFee = Math.min((amount / 100) * 0.015 + 100, 2000);
      const { error } = await admin.rpc("settle_booking", {
        p_booking_id: metadata.booking_id, p_paystack_ref: reference,
        p_gross_amount: amount / 100, p_paystack_fee: paystackFee,
      });
      if (error) throw error;
      await admin.from("pending_payments").update({ status: "completed" }).eq("reference", reference);
    } else if (metadata?.type === "input_order") {
      if (currency !== "NGN" || status !== "success" || !metadata.order_id || !Number.isInteger(amount) || amount <= 0) {
        return new Response("invalid input order payment payload", { status: 400 });
      }

      // Match the signed Paystack event to the exact order and server-created
      // reference. Never trust metadata alone to identify a payable order.
      const { data: order, error: orderError } = await admin
        .from("input_orders")
        .select("id, total_ngn, payment_status, payment_reference, currency_code")
        .eq("id", metadata.order_id)
        .maybeSingle();
      if (orderError) throw orderError;
      if (!order) return new Response("input order not found", { status: 404 });
      if (order.payment_reference !== reference) return new Response("input order reference mismatch", { status: 400 });
      if ((order.currency_code || "NGN") !== currency) return new Response("input order currency mismatch", { status: 400 });
      if (Math.round(Number(order.total_ngn) * 100) !== amount) return new Response("input order amount mismatch", { status: 400 });
      if (order.payment_status === "paid") return new Response("ok", { status: 200 });
      if (order.payment_status !== "pending") return new Response("input order is not payable", { status: 409 });

      const { data: settled, error: settleError } = await admin.rpc("mark_input_order_paid", {
        p_order_id: order.id,
        p_reference: reference,
        p_amount: amount / 100,
      });
      if (settleError) throw settleError;
      if (settled !== true) {
        const { data: refreshed, error: refreshError } = await admin
          .from("input_orders").select("payment_status").eq("id", order.id).single();
        if (refreshError) throw refreshError;
        if (refreshed.payment_status !== "paid") throw new Error("input order settlement did not complete");
      }
    } else if (metadata?.type === "organic_order" || metadata?.type === "diaspora_gift") {
      await admin.from("pending_payments").update({ status: "completed" }).eq("reference", reference).eq("status", "pending");
    } else {
      // Preserve existing non-warehouse reconciliation behavior.
      await admin.from("pending_payments").update({ status: "completed" }).eq("reference", reference).eq("status", "pending");
    }
  } catch (e) {
    console.error("webhook handler error", e instanceof Error ? e.message : "unknown");
    return new Response("handler error", { status: 500 });
  }
  return new Response("ok", { status: 200 });
});