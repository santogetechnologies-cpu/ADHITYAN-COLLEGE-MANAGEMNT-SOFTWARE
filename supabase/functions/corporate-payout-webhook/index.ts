// Corporate Banking Payout Webhook. Deploy with: supabase functions deploy corporate-payout-webhook --no-verify-jwt
// Verifies HMAC-SHA256 signature from RazorpayX (X-Razorpay-Signature) using RAZORPAYX_WEBHOOK_SECRET.

import { serviceClient } from "../_shared/auth.ts";
import { loadPayoutGatewayConfig, verifyPayoutWebhookSignature } from "../_shared/payoutGateway.ts";
import { withEdgeHandler } from "../_shared/http.ts";

Deno.serve(withEdgeHandler("corporate-payout-webhook", async (req) => {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
  const raw = await req.text();
  if (raw.length > 200_000) return new Response("Too large", { status: 413 });

  const admin = serviceClient();
  const cfg = await loadPayoutGatewayConfig(admin, (k) => Deno.env.get(k));
  const secret = cfg?.webhookSecret ?? "";
  if (!secret) return new Response("Not configured", { status: 503 });

  const sig = req.headers.get("x-razorpay-signature") ?? "";
  if (!(await verifyPayoutWebhookSignature(raw, sig, secret))) {
    return new Response("Bad signature", { status: 400 });
  }

  let event: any;
  try {
    event = JSON.parse(raw);
  } catch {
    return new Response("Bad JSON", { status: 400 });
  }

  const eventName = String(event?.event ?? "");
  const payout = event?.payload?.payout?.entity;
  const eventId = req.headers.get("x-razorpay-event-id") || `${eventName}:${payout?.id ?? event?.created_at}`;

  if (!payout?.id) {
    return new Response("ignored", { status: 200 });
  }

  const statusMap: Record<string, string> = {
    "payout.processed": "Verified",
    "payout.failed": "Failed",
    "payout.rejected": "Failed",
    "payout.reversed": "Reversed",
    "payout.queued": "Queued",
    "payout.processing": "Processing",
  };

  const nextStatus = statusMap[eventName];
  if (!nextStatus) {
    return new Response("ignored", { status: 200 });
  }

  const { error } = await admin.rpc("corporate_payout_settle_webhook", {
    p_provider_payout_id: String(payout.id),
    p_status: nextStatus,
    p_utr: payout.utr ? String(payout.utr) : null,
    p_failure_reason: payout.failure_reason ? String(payout.failure_reason) : null,
    p_event_id: eventId,
  });

  if (error) {
    console.error("corporate_payout_settle_webhook", error.message);
    return new Response("retry", { status: 500 });
  }

  return new Response("ok", { status: 200 });
}));
