// Server-side Forgot Password OTP validation & dispatch.
// Accepts ONLY emails that:
//   1) Match an active Admin-created profile in public.profiles
//   2) Exist in Supabase Auth (auth.users)
//   3) Have email_confirmed_at !== null
import { createClient } from "npm:@supabase/supabase-js@2";
import { clientIp, json, preflight, readJson, withEdgeHandler } from "../_shared/http.ts";
import { rateLimit, serviceClient } from "../_shared/auth.ts";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

Deno.serve(withEdgeHandler("auth-forgot-password-otp", async (req) => {
  const pre = preflight(req);
  if (pre) return pre;

  const body = await readJson(req, 4_096);
  if (!body) {
    return json(req, 400, { error: "Invalid request payload.", code: "VALIDATION_ERROR" });
  }

  const cleanEmail = String(body.email ?? "").trim().toLowerCase();
  if (!cleanEmail || !EMAIL_RE.test(cleanEmail)) {
    return json(req, 400, { error: "Please enter a valid email address.", code: "INVALID_EMAIL" });
  }

  const admin = serviceClient();
  const ip = clientIp(req);
  if (
    !(await rateLimit(admin, `fp:ip:${ip}`, 20, 600)) ||
    !(await rateLimit(admin, `fp:email:${cleanEmail}`, 6, 600))
  ) {
    return json(
      req,
      429,
      { error: "Too many requests. Please wait a minute before requesting another code.", code: "RATE_LIMITED" },
      { "Retry-After": "60" }
    );
  }

  // 1. Check Admin-created profile
  const { data: profile, error: profileErr } = await admin
    .from("profiles")
    .select("id, email, role, status")
    .ilike("email", cleanEmail)
    .maybeSingle();

  if (profileErr || !profile || (profile.status ?? "active") !== "active") {
    return json(req, 404, {
      error: "This email is not registered.",
      code: "EMAIL_NOT_REGISTERED",
    });
  }

  // 2. Verify matching Supabase Auth user and email_confirmed_at
  const { data: authData, error: authErr } = await admin.auth.admin.getUserById(profile.id);
  const authUser = authData?.user;
  if (authErr || !authUser || (authUser.email ?? "").trim().toLowerCase() !== cleanEmail) {
    return json(req, 404, {
      error: "This email is not registered.",
      code: "EMAIL_NOT_REGISTERED",
    });
  }

  if (!authUser.email_confirmed_at) {
    return json(req, 403, {
      error: "Email address is not verified.",
      code: "EMAIL_NOT_VERIFIED",
    });
  }

  // 3. Dispatch recovery OTP via Supabase Auth
  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
  const anon = createClient(supabaseUrl, anonKey, { auth: { persistSession: false } });
  const redirectTo = typeof body.redirectTo === "string" && body.redirectTo ? body.redirectTo : undefined;

  const { error: resetErr } = await anon.auth.resetPasswordForEmail(
    cleanEmail,
    redirectTo ? { redirectTo } : undefined
  );

  if (resetErr) {
    const status = (resetErr as any)?.status === 429 ? 429 : 400;
    return json(req, status, {
      error: resetErr.message || "Unable to send verification OTP.",
      code: status === 429 ? "RATE_LIMITED" : "OTP_SEND_FAILED",
    });
  }

  return json(req, 200, {
    success: true,
    message: "Verification OTP sent to your registered email address.",
  });
}));
