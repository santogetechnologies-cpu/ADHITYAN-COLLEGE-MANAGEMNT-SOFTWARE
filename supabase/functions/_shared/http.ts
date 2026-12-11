// Shared HTTP, timeout/retry, structured logging, and error-boundary helpers for all edge functions.
// ALLOWED_ORIGINS (comma separated, e.g. "https://erp.college.edu,http://localhost:8080")
// must be set as an Edge Function secret in production.

const BASE_HEADERS = {
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, idempotency-key, x-request-id",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
};

export function corsHeaders(req: Request): Record<string, string> {
  const allowed = (Deno.env.get("ALLOWED_ORIGINS") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const origin = req.headers.get("Origin") ?? "";
  if (allowed.length === 0) return { ...BASE_HEADERS, "Access-Control-Allow-Origin": "*" };
  if (
    allowed.includes(origin) ||
    origin === "https://adhityan-college-managemnt-software.vercel.app" ||
    origin.startsWith("http://localhost:") ||
    origin.startsWith("http://127.0.0.1:")
  ) {
    return { ...BASE_HEADERS, "Access-Control-Allow-Origin": origin };
  }
  return { ...BASE_HEADERS };
}

export function json(req: Request, status: number, body: unknown, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(req), "Content-Type": "application/json", "Cache-Control": "no-store", ...extra },
  });
}

/** Handles OPTIONS + non-POST. Returns a Response to short-circuit, or null to continue. */
export function preflight(req: Request): Response | null {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(req) });
  if (req.method !== "POST") return json(req, 405, { error: "Method not allowed. Use POST.", code: "METHOD_NOT_ALLOWED" });
  return null;
}

export async function readJson(req: Request, maxBytes = 1_000_000): Promise<Record<string, any> | null> {
  const len = Number(req.headers.get("content-length") ?? "0");
  if (len > maxBytes) return null;
  try {
    const text = await req.text();
    if (text.length > maxBytes) return null;
    const parsed = text ? JSON.parse(text) : {};
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function clientIp(req: Request): string {
  return (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() ||
    req.headers.get("cf-connecting-ip") || "unknown";
}

/** Structured JSON logger (never pass secrets, tokens, or passwords). */
export function logEvent(
  level: "info" | "warn" | "error",
  fn: string,
  event: string,
  meta: Record<string, unknown> = {}
): void {
  const payload = {
    ts: new Date().toISOString(),
    level,
    fn,
    event,
    ...meta,
  };
  const line = JSON.stringify(payload);
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
}

/** Centralized error boundary + request latency tracking. */
export function withEdgeHandler(
  fnName: string,
  handler: (req: Request, ctx: { requestId: string }) => Promise<Response>
): (req: Request) => Promise<Response> {
  return async (req: Request): Promise<Response> => {
    const requestId = req.headers.get("x-request-id")?.trim() || crypto.randomUUID();
    const start = performance.now();
    try {
      const res = await handler(req, { requestId });
      const durationMs = Math.round(performance.now() - start);
      const headers = new Headers(res.headers);
      headers.set("X-Request-Id", requestId);
      if (req.method !== "OPTIONS") {
        logEvent(res.status >= 500 ? "error" : res.status >= 400 ? "warn" : "info", fnName, "request_completed", {
          requestId,
          method: req.method,
          status: res.status,
          durationMs,
        });
      }
      return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
    } catch (err) {
      const durationMs = Math.round(performance.now() - start);
      logEvent("error", fnName, "unhandled_exception", {
        requestId,
        method: req.method,
        durationMs,
        message: (err as Error)?.message ?? "unknown error",
      });
      return json(
        req,
        500,
        { error: "Internal server error.", code: "SERVER_ERROR", request_id: requestId },
        { "X-Request-Id": requestId }
      );
    }
  };
}

/** Fetch with strict AbortController timeout so upstream hangs never exhaust worker resources. */
export async function fetchWithTimeout(
  input: string | URL | Request,
  init: RequestInit = {},
  timeoutMs = 10_000
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/** Bounded retry wrapper for transient upstream 429/5xx or network timeouts. */
export async function fetchWithRetry(
  input: string | URL | Request,
  init: RequestInit = {},
  options: { timeoutMs?: number; retries?: number; retryOnStatuses?: number[] } = {}
): Promise<Response> {
  const timeoutMs = options.timeoutMs ?? 10_000;
  const retries = options.retries ?? 1;
  const retryOn = options.retryOnStatuses ?? [429, 502, 503, 504];

  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetchWithTimeout(input, init, timeoutMs);
      if (!retryOn.includes(res.status) || attempt === retries) return res;
      await new Promise((r) => setTimeout(r, 200 * (attempt + 1)));
    } catch (err) {
      lastErr = err;
      if (attempt === retries) throw err;
      await new Promise((r) => setTimeout(r, 200 * (attempt + 1)));
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error("Upstream request failed.");
}
