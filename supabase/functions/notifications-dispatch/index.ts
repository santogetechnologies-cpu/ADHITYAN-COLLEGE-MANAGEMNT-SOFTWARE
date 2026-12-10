// Drains the e-mail/SMS outbox and (optionally) runs the daily fee reminders.
// Deploy:   supabase functions deploy notifications-dispatch --no-verify-jwt
// Secrets:  DISPATCH_SECRET (any long random string) and INTEGRATION_ENC_KEY (24+ characters; encrypts provider keys saved in the app).
//           Provider keys (Resend/SendGrid/Brevo, Twilio, WhatsApp, Razorpay) are entered in the app under Settings → Integrations.
//           Legacy fallback: RESEND_API_KEY + MAIL_FROM, TWILIO_ACCOUNT_SID + TWILIO_AUTH_TOKEN + TWILIO_FROM (+ TWILIO_WHATSAPP_FROM).
// Schedule: call it every 5 minutes (Supabase Dashboard → Edge Functions → Schedule, or any cron) with header  x-dispatch-secret: <DISPATCH_SECRET>.
//           POST {"task":"reminders"} once a day if you do not use the pg_cron schedule from migration 077.
// A channel without its secrets is simply not sent (rows stay queued, nothing is lost).
import { serviceClient } from "../_shared/auth.ts";
import { loadChannelConfig, safeEqual, sendEmail, sendSms, sendWhatsApp, verifyWhatsAppWebhookSignature } from "../_shared/channels.ts";
import { logEvent, withEdgeHandler } from "../_shared/http.ts";

const jsonRes = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

Deno.serve(withEdgeHandler("notifications-dispatch", async (req, ctx) => {
  const admin = serviceClient();

  // 1. Meta WhatsApp Webhook Verification (GET hub.mode=subscribe&hub.verify_token=...&hub.challenge=...)
  if (req.method === "GET") {
    const url = new URL(req.url);
    const mode = url.searchParams.get("hub.mode") ?? "";
    const verifyToken = url.searchParams.get("hub.verify_token") ?? "";
    const challenge = url.searchParams.get("hub.challenge") ?? "";
    const cfg = await loadChannelConfig(admin, (k) => Deno.env.get(k));
    const expectedToken = cfg.whatsapp?.provider === "meta_whatsapp" ? (cfg.whatsapp.webhookVerifyToken ?? "") : "";
    if (mode === "subscribe" && expectedToken && verifyToken && safeEqual(verifyToken, expectedToken)) {
      return new Response(challenge, { status: 200, headers: { "Content-Type": "text/plain" } });
    }
    return new Response("Forbidden", { status: 403 });
  }

  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });

  // 2. Meta WhatsApp Webhook Events (POST with X-Hub-Signature-256)
  const waSig = req.headers.get("x-hub-signature-256");
  if (waSig !== null) {
    const raw = await req.text();
    if (raw.length > 200_000) return new Response("Too large", { status: 413 });
    const cfg = await loadChannelConfig(admin, (k) => Deno.env.get(k));
    const appSecret = cfg.whatsapp?.provider === "meta_whatsapp" ? (cfg.whatsapp.appSecret ?? "") : "";
    if (!appSecret) return new Response("Not configured", { status: 503 });
    if (!(await verifyWhatsAppWebhookSignature(raw, waSig, appSecret))) {
      logEvent("warn", "notifications-dispatch", "bad_whatsapp_signature", { requestId: ctx.requestId });
      return new Response("Forbidden", { status: 403 });
    }
    logEvent("info", "notifications-dispatch", "whatsapp_webhook_verified", { requestId: ctx.requestId });
    return jsonRes(200, { received: true });
  }

  // 3. Scheduled Outbox / Fee Reminders Dispatch (requires DISPATCH_SECRET)
  const secret = Deno.env.get("DISPATCH_SECRET") ?? "";
  if (secret.length < 16) return jsonRes(503, { error: "DISPATCH_SECRET is not configured (min 16 characters).", code: "NOT_CONFIGURED" });
  if (!safeEqual(req.headers.get("x-dispatch-secret") ?? "", secret)) return jsonRes(401, { error: "Unauthorized.", code: "UNAUTHORIZED" });

  let task = "outbox";
  try { const b = await req.json(); if (b?.task === "reminders") task = "reminders"; } catch { /* empty body = outbox */ }

  if (task === "reminders") {
    const { data, error } = await admin.rpc("fee_reminders_auto");
    if (error) {
      logEvent("error", "notifications-dispatch", "reminders_failed", { requestId: ctx.requestId, message: error.message });
      return jsonRes(500, { error: "Could not run reminders.", code: "SERVER_ERROR" });
    }
    return jsonRes(200, data);
  }

  const cfg = await loadChannelConfig(admin, (k) => Deno.env.get(k));
  const channels = [cfg.email ? "email" : null, cfg.sms ? "sms" : null, cfg.whatsapp ? "whatsapp" : null].filter(Boolean) as string[];
  if (!channels.length) return jsonRes(200, { sent: 0, failed: 0, note: "No channel is configured; messages stay queued." });

  const { data: settings } = await admin.from("institutional_settings").select("institution_name").limit(1).maybeSingle();
  const institution = settings?.institution_name ?? "Your institution";
  const { data: rows, error } = await admin.rpc("outbox_claim", { p_limit: 40, p_channels: channels });
  if (error) {
    logEvent("error", "notifications-dispatch", "outbox_claim_failed", { requestId: ctx.requestId, message: error.message });
    return jsonRes(500, { error: "Could not read the queue.", code: "SERVER_ERROR" });
  }

  let sent = 0, failed = 0;
  for (const r of rows ?? []) {
    try {
      if (r.channel === "email" && cfg.email) await sendEmail(cfg.email, r.to_address, r.subject ?? "Notification", r.body, institution);
      else if (r.channel === "sms" && cfg.sms) await sendSms(cfg.sms, r.to_address, r.body);
      else if (r.channel === "whatsapp" && cfg.whatsapp) await sendWhatsApp(cfg.whatsapp, r.to_address, r.body);
      else throw new Error("channel not configured");
      await admin.rpc("outbox_complete", { p_id: r.id, p_ok: true });
      sent++;
    } catch (e) {
      failed++;
      await admin.rpc("outbox_complete", { p_id: r.id, p_ok: false, p_error: (e as Error).message });
    }
  }
  logEvent("info", "notifications-dispatch", "outbox_processed", { requestId: ctx.requestId, sent, failed });
  return jsonRes(200, { sent, failed });
}));
