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

  const { reference, amount, metadata, currency, status, id, fees } = event.data ?? {};
  if (!reference || status !== "success" || !Number.isSafeInteger(amount) || amount <= 0 || currency !== "NGN") {
    return new Response("invalid payment event", { status: 400 });
  }
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  try {
    if (metadata?.type === "warehouse_registration") {
      if (amount !== 2000000 || !metadata.company_id) return new Response("invalid warehouse payment payload", { status: 400 });
      const { data: payment, error } = await admin.from("warehouse_registration_payments")
        .select("id, company_id, amount_kobo, currency, status").eq("reference", reference).maybeSingle();
      if (error) throw error;
      if (!payment) return new Response("unknown payment reference", { status: 404 });
      if (payment.company_id !== metadata.company_id || payment.amount_kobo !== amount || payment.currency !== currency) return new Response("payment metadata mismatch", { status: 400 });
      if (payment.status === "completed") return new Response("ok", { status: 200 });
      if (payment.status !== "pending") return new Response("payment is not pending", { status: 409 });
      const { error: rpcError } = await admin.rpc("mark_registration_fee_paid", { p_company_id: payment.company_id, p_paystack_ref: reference, p_amount: amount / 100 });
      if (rpcError) throw rpcError;
      const { error: updateError } = await admin.from("warehouse_registration_payments")
        .update({ status: "completed", paystack_transaction_id: String(id), paid_at: new Date().toISOString(), updated_at: new Date().toISOString() })
        .eq("id", payment.id).eq("status", "pending");
      if (updateError) throw updateError;
    } else if (metadata?.type === "warehouse_listing") {
      const { error } = await admin.rpc("mark_listing_fee_paid", { p_payment_id: metadata.payment_id, p_paystack_ref: reference });
      if (error) throw error;
      await admin.from("pending_payments").update({ status: "completed" }).eq("reference", reference);
    } else if (metadata?.type === "booking" || metadata?.type === "input_order") {
      const isBooking = metadata.type === "booking";
      const resourceId = isBooking ? metadata.booking_id : metadata.order_id;
      if (!resourceId) return new Response("missing payment resource metadata", { status: 400 });
      const purpose = isBooking ? "warehouse_booking" : "input_order";
      const { data: intent, error: intentError } = await admin.from("commercial_payment_intents")
        .select("id, user_id, purpose, resource_id, amount_kobo, currency_code, status, expires_at")
        .eq("reference", reference).maybeSingle();
      if (intentError) throw intentError;
      if (!intent) return new Response("unknown payment intent", { status: 404 });
      if (intent.status === "paid") return new Response("ok", { status: 200 });
      if (intent.status !== "pending") return new Response("payment intent is not pending", { status: 409 });
      if (intent.expires_at && new Date(intent.expires_at).getTime() < Date.now()) return new Response("payment intent expired", { status: 409 });
      if (intent.purpose !== purpose || intent.resource_id !== resourceId || intent.amount_kobo !== amount || intent.currency_code !== currency) {
        return new Response("payment intent mismatch", { status: 400 });
      }
      if (isBooking) {
        const { data: booking, error } = await admin.from("warehouse_bookings")
          .select("id, farmer_id, total_cost, payment_status, currency_code").eq("id", resourceId).maybeSingle();
        if (error) throw error;
        if (!booking || booking.farmer_id !== intent.user_id) return new Response("booking owner mismatch", { status: 403 });
        if (Math.round(Number(booking.total_cost) * 100) !== amount || (booking.currency_code || "NGN") !== currency) return new Response("booking amount or currency mismatch", { status: 400 });
        if (booking.payment_status === "paid") return new Response("ok", { status: 200 });
        const actualFee = Number.isSafeInteger(fees) && fees >= 0 ? fees / 100 : 0;
        const { error: settleError } = await admin.rpc("settle_booking", {
          p_booking_id: resourceId, p_paystack_ref: reference,
          p_gross_amount: amount / 100, p_paystack_fee: actualFee,
        });
        if (settleError) throw settleError;
      } else {
        const { data: order, error } = await admin.from("input_orders")
          .select("id, buyer_id, total_ngn, payment_status, payment_reference, currency_code").eq("id", resourceId).maybeSingle();
        if (error) throw error;
        if (!order || order.buyer_id !== intent.user_id) return new Response("input order owner mismatch", { status: 403 });
        if (order.payment_reference !== reference || Math.round(Number(order.total_ngn) * 100) !== amount || (order.currency_code || "NGN") !== currency) return new Response("input order amount, reference or currency mismatch", { status: 400 });
        if (order.payment_status === "paid") return new Response("ok", { status: 200 });
        const { error: settleError } = await admin.rpc("mark_input_order_paid", { p_order_id: resourceId, p_reference: reference, p_amount: amount / 100 });
        if (settleError) throw settleError;
      }
      const { error: intentUpdateError } = await admin.from("commercial_payment_intents")
        .update({ status: "paid", paystack_transaction_id: String(id), paid_at: new Date().toISOString() })
        .eq("id", intent.id).eq("status", "paid");
      if (intentUpdateError) throw intentUpdateError;
    } else if (metadata?.type === "organic_order" || metadata?.type === "diaspora_gift") {
      await admin.from("pending_payments").update({ status: "completed" }).eq("reference", reference).eq("status", "pending");
    } else {
      await admin.from("pending_payments").update({ status: "completed" }).eq("reference", reference).eq("status", "pending");
    }
  } catch (e) {
    console.error("webhook handler error", e instanceof Error ? e.message : "unknown");
    return new Response("handler error", { status: 500 });
  }
  return new Response("ok", { status: 200 });
});