// POST { razorpay_order_id, razorpay_payment_id, razorpay_signature } — browser checkout callback.
// Verifies HMAC-SHA256 checkout signature AND re-reads payment from Razorpay before settling. Idempotent with webhook.
import { json, logEvent, preflight, readJson, withEdgeHandler } from "../_shared/http.ts";
import { audit, authenticate, rateLimit } from "../_shared/auth.ts";
import { fetchGatewayPayment, loadGatewayConfig, verifyCheckoutSignature } from "../_shared/gateway.ts";

Deno.serve(withEdgeHandler("payments-verify", async (req, ctx) => {
  const pre = preflight(req); if (pre) return pre;
  const auth = await authenticate(req);
  if (!auth.ok) return auth.response;
  const { caller, admin } = auth;

  if (!(await rateLimit(admin, `pay:verify:${caller.id}`, 20, 300))) {
    return json(req, 429, { error: "Too many verification attempts. Wait a moment.", code: "RATE_LIMITED" }, { "Retry-After": "60" });
  }

  const b = await readJson(req, 5_000);
  const orderId = String(b?.razorpay_order_id ?? "").trim();
  const paymentId = String(b?.razorpay_payment_id ?? "").trim();
  const signature = String(b?.razorpay_signature ?? "").trim();
  if (!orderId || !paymentId || !signature) {
    return json(req, 400, { error: "razorpay_order_id, razorpay_payment_id, and razorpay_signature are required.", code: "VALIDATION_ERROR" });
  }

  const cfg = await loadGatewayConfig(admin, (k) => Deno.env.get(k));
  if (!cfg) return json(req, 503, { error: "Online payment is not configured.", code: "NOT_CONFIGURED" });
  if (!(await verifyCheckoutSignature(orderId, paymentId, signature, cfg.keySecret))) {
    logEvent("warn", "payments-verify", "bad_signature", { requestId: ctx.requestId, callerId: caller.id, orderId });
    return json(req, 400, { error: "Payment signature is invalid.", code: "BAD_SIGNATURE" });
  }

  // Ownership check: order must belong to the caller (or student_id === caller.id)
  const { data: o } = await admin.from("payment_orders").select("id, created_by, student_id").eq("gateway_order_id", orderId).maybeSingle();
  if (!o || (o.created_by !== caller.id && o.student_id !== caller.id)) {
    return json(req, 404, { error: "Order not found.", code: "NOT_FOUND" });
  }

  try {
    const p = await fetchGatewayPayment(cfg, paymentId);
    if (p.order_id !== orderId) return json(req, 400, { error: "Payment does not belong to this order.", code: "MISMATCH" });
    if (p.status !== "captured") {
      return json(req, 202, { success: false, pending: true, message: "The payment is not confirmed yet. It will be applied automatically once the bank confirms." });
    }
    const { data, error } = await admin.rpc("payment_order_settle", {
      p_gateway_order_id: orderId,
      p_gateway_payment_id: p.id,
      p_amount_paise: p.amount,
      p_event_id: `verify:${p.id}`,
      p_event_type: "verify",
      p_payload: { source: "browser-callback" },
    });
    if (error) {
      logEvent("error", "payments-verify", "settle_failed", { requestId: ctx.requestId, orderId, message: error.message });
      return json(req, 500, { error: "Could not apply the payment. Finance will reconcile it.", code: "SERVER_ERROR" });
    }
    await audit(admin, caller, "online_payment_verified", "payment_orders", o.id, { gateway_order_id: orderId, gateway_payment_id: p.id, amount_paise: p.amount });
    return json(req, data?.success ? 200 : 202, data);
  } catch (e) {
    logEvent("error", "payments-verify", "gateway_verify_failed", { requestId: ctx.requestId, orderId, message: (e as Error).message });
    return json(req, 502, { error: "Could not confirm the payment with the gateway. If money was debited it will be applied automatically.", code: "GATEWAY_ERROR" });
  }
}));
