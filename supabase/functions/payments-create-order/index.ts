// POST { items: [{ student_fee_id, amount }] } -> { order_id, gateway_order_id, key_id, amount_paise }
// Authenticated student/parent. The server prices and validates everything; idempotent against duplicate clicks/retries.
import { json, logEvent, preflight, readJson, withEdgeHandler } from "../_shared/http.ts";
import { audit, authenticate, rateLimit } from "../_shared/auth.ts";
import { createGatewayOrder, loadGatewayConfig } from "../_shared/gateway.ts";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

Deno.serve(withEdgeHandler("payments-create-order", async (req, ctx) => {
  const pre = preflight(req); if (pre) return pre;
  const auth = await authenticate(req);
  if (!auth.ok) return auth.response;
  const { caller, admin } = auth;
  if (!["student", "parent"].includes(caller.role)) {
    return json(req, 403, { error: "Only students and parents can pay online.", code: "FORBIDDEN" });
  }

  const body = await readJson(req, 20_000);
  const storeOrder = body?.store_order_id ? String(body.store_order_id).trim() : null;
  if (!body || (!storeOrder && !Array.isArray(body.items))) {
    return json(req, 400, { error: "items (fees) or store_order_id is required.", code: "VALIDATION_ERROR" });
  }
  if (storeOrder && !UUID_RE.test(storeOrder)) {
    return json(req, 400, { error: "Invalid store_order_id.", code: "VALIDATION_ERROR" });
  }
  if (!storeOrder) {
    if (body.items.length === 0 || body.items.length > 50) {
      return json(req, 400, { error: "Provide between 1 and 50 fee items.", code: "VALIDATION_ERROR" });
    }
    for (const item of body.items) {
      const feeId = String(item?.student_fee_id ?? "");
      const amt = Number(item?.amount ?? 0);
      if (!UUID_RE.test(feeId) || !Number.isFinite(amt) || amt <= 0) {
        return json(req, 400, { error: "Each fee item must include a valid student_fee_id and positive amount.", code: "VALIDATION_ERROR" });
      }
    }
  }

  const cfg = await loadGatewayConfig(admin, (k) => Deno.env.get(k));
  if (!cfg) return json(req, 503, { error: "Online payment is not configured.", code: "NOT_CONFIGURED" });
  if (!(await rateLimit(admin, `pay:create:${caller.id}`, 10, 300))) {
    return json(req, 429, { error: "Too many attempts. Wait a few minutes.", code: "RATE_LIMITED" }, { "Retry-After": "60" });
  }

  // Idempotency guard: if an identical pending order was just created within 45s (e.g. double-click), reuse it
  const idempotencyKey = req.headers.get("idempotency-key")?.trim() || (typeof body.idempotency_key === "string" ? body.idempotency_key.trim() : "");
  if (storeOrder) {
    const { data: existingStoreOrder } = await admin
      .from("payment_orders")
      .select("id, gateway_order_id, amount_paise, status, created_at")
      .eq("created_by", caller.id)
      .eq("store_order_id", storeOrder)
      .eq("status", "Pending")
      .not("gateway_order_id", "is", null)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (existingStoreOrder?.gateway_order_id && Date.now() - new Date(existingStoreOrder.created_at).getTime() < 300_000) {
      return json(req, 200, {
        success: true,
        idempotent_replay: true,
        order_id: existingStoreOrder.id,
        gateway_order_id: existingStoreOrder.gateway_order_id,
        key_id: cfg.keyId,
        amount_paise: existingStoreOrder.amount_paise,
      });
    }
  }

  const { data: order, error } = storeOrder
    ? await admin.rpc("payment_order_create_store", { p_actor: caller.id, p_store_order: storeOrder })
    : await admin.rpc("payment_order_create", { p_actor: caller.id, p_items: body.items });
  if (error) {
    logEvent("error", "payments-create-order", "rpc_failed", { requestId: ctx.requestId, callerId: caller.id, message: error.message });
    return json(req, 500, { error: "Could not create the order.", code: "SERVER_ERROR" });
  }
  if (!order?.success) return json(req, 400, { error: order?.error ?? "Order refused.", code: order?.code ?? "REFUSED" });

  try {
    const g = await createGatewayOrder(cfg, order.amount_paise, order.order_id, {
      erp_order: order.order_id,
      ...(idempotencyKey ? { idempotency_key: idempotencyKey.slice(0, 64) } : {}),
    });
    await admin.rpc("payment_order_attach", { p_order: order.order_id, p_gateway_order_id: g.id });
    await audit(admin, caller, "payment_order_created", "payment_orders", order.order_id, {
      gateway_order_id: g.id,
      amount_paise: order.amount_paise,
    });
    return json(req, 200, {
      success: true,
      order_id: order.order_id,
      gateway_order_id: g.id,
      key_id: cfg.keyId,
      amount_paise: order.amount_paise,
    });
  } catch (e) {
    logEvent("error", "payments-create-order", "gateway_order_failed", { requestId: ctx.requestId, orderId: order.order_id, message: (e as Error).message });
    await admin.from("payment_orders").update({ status: "Failed", failure_reason: "Gateway order could not be created" }).eq("id", order.order_id);
    return json(req, 502, { error: "The payment gateway could not be reached. Nothing was charged.", code: "GATEWAY_ERROR" });
  }
}));
