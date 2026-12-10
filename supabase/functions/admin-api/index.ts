// POST /functions/v1/admin-api   body: { action: string, ...params }
// Single authenticated entry point for operational/admin actions.
import { json, logEvent, preflight, readJson, withEdgeHandler } from "../_shared/http.ts";
import { authenticate, rateLimit } from "../_shared/auth.ts";
import { handleAdminUserOperation } from "../_shared/admin_backend.ts";

Deno.serve(withEdgeHandler("admin-api", async (req, ctx) => {
  const pre = preflight(req); if (pre) return pre;
  const auth = await authenticate(req);
  if (!auth.ok) return auth.response;

  if (!(await rateLimit(auth.admin, `admin-api:${auth.caller.id}`, 120, 60))) {
    return json(req, 429, { error: "Too many requests. Please slow down.", code: "RATE_LIMITED" }, { "Retry-After": "60" });
  }

  const body = await readJson(req, 2_000_000);
  if (!body) return json(req, 400, { error: "Invalid JSON body.", code: "VALIDATION_ERROR" });
  const token = (req.headers.get("Authorization") ?? "").slice(7).trim();

  try {
    const result = await handleAdminUserOperation(auth.caller, body, token);
    logEvent(result.status >= 500 ? "error" : "info", "admin-api", "action_completed", {
      requestId: ctx.requestId,
      callerId: auth.caller.id,
      role: auth.caller.role,
      action: String(body.action ?? ""),
      status: result.status,
    });
    return json(req, result.status, result.body);
  } catch (err) {
    logEvent("error", "admin-api", "action_exception", {
      requestId: ctx.requestId,
      callerId: auth.caller.id,
      action: String(body.action ?? ""),
      message: (err as Error)?.message ?? "unknown",
    });
    return json(req, 500, { error: "Operation failed.", code: "SERVER_ERROR" });
  }
}));
