// POST { email, password, name, role, department?, class_name?, phone? } -> { success, user }
// Admin-only account creation.
// Fixed vs previous version: the caller was recognised as admin from auth user_metadata.role,
// which every signed-in user can edit for themselves => anyone could create admin accounts.
// Now the role comes from public.profiles via _shared/auth.ts, the new role is validated against
// the known role list, and the auth user is rolled back if the profile write fails.
import { json, preflight, readJson, withEdgeHandler } from "../_shared/http.ts";
import { authenticate, requireRole, KNOWN_ROLES, audit, rateLimit } from "../_shared/auth.ts";

Deno.serve(withEdgeHandler("admin-create-user", async (req) => {
  const pre = preflight(req); if (pre) return pre;
  const auth = await authenticate(req);
  if (!auth.ok) return auth.response;
  const denied = requireRole(req, auth.caller, ["admin"]);
  if (denied) return denied;

  if (!(await rateLimit(auth.admin, `admin:create-user:${auth.caller.id}`, 20, 300))) {
    return json(req, 429, { error: "Too many account creation requests. Wait a few minutes.", code: "RATE_LIMITED" }, { "Retry-After": "60" });
  }

  const body = await readJson(req, 16_384);
  if (!body) return json(req, 400, { error: "Invalid JSON body.", code: "VALIDATION_ERROR" });
  const email = String(body.email ?? "").trim().toLowerCase();
  const name = String(body.name ?? "").trim();
  const role = String(body.role ?? "");
  const password = String(body.password ?? "");
  const rawLoginId = String(body.login_id ?? body.teacher_id ?? body.employee_id ?? "").trim();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || !name || name.length > 200) {
    return json(req, 400, { error: "A valid email and name are required.", code: "VALIDATION_ERROR" });
  }
  if (!(KNOWN_ROLES as readonly string[]).includes(role)) {
    return json(req, 400, { error: "Unknown role.", code: "VALIDATION_ERROR" });
  }
  if (password.length < 8 || password.length > 72) {
    return json(req, 400, { error: "Password must be 8-72 characters.", code: "WEAK_PASSWORD" });
  }
  if (role === "teacher" && rawLoginId.length < 3) {
    return json(req, 400, { error: "Teacher ID is required (minimum 3 characters).", code: "TEACHER_ID_REQUIRED" });
  }
  if (rawLoginId && rawLoginId.length < 3) {
    return json(req, 400, { error: "ID must be at least 3 characters.", code: "VALIDATION_ERROR" });
  }

  const admin = auth.admin;
  if (rawLoginId) {
    const { data: existingByLogin } = await admin
      .from("profiles")
      .select("id")
      .ilike("login_id", rawLoginId)
      .limit(1);
    const { data: existingByPref } = await admin
      .from("profiles")
      .select("id")
      .ilike("preferences->>employee_id", rawLoginId)
      .limit(1);
    if ((existingByLogin && existingByLogin.length > 0) || (existingByPref && existingByPref.length > 0)) {
      return json(req, 409, {
        error: `Teacher ID "${rawLoginId}" is already assigned to another account.`,
        code: "DUPLICATE_TEACHER_ID",
      });
    }
  }

  const { data: created, error: createErr } = await admin.auth.admin.createUser({
    email, password, email_confirm: true,
    user_metadata: {
      name,
      ...(rawLoginId ? { teacher_id: rawLoginId, employee_id: rawLoginId, login_id: rawLoginId } : {}),
    },                 // display only; never used for authorisation
    app_metadata: { role, erp_provisioned: true },   // not user-editable; the flag tells the sign-up trigger this account is already provisioned
  });
  if (createErr || !created?.user) {
    return json(req, 400, { error: createErr?.message ?? "Could not create user.", code: "CREATE_USER_FAILED" });
  }
  const id = created.user.id;
  const { error: profErr } = await admin.from("profiles").upsert({
    id, email, name, role,
    login_id: rawLoginId || null,
    department: body.department ?? null, class_name: body.class_name ?? null, phone: body.phone ?? null,
    ...(rawLoginId ? { preferences: { employee_id: rawLoginId, login_id: rawLoginId } } : {}),
    status: "active", updated_at: new Date().toISOString(),
  });
  if (profErr) {
    await admin.auth.admin.deleteUser(id);   // no orphan auth user without a profile
    return json(req, 500, { error: "Profile creation failed; account rolled back.", code: "PROFILE_ERROR" });
  }
  await audit(admin, auth.caller, "create_user", "profiles", id, { role, email });
  return json(req, 200, { success: true, user: { id, email, name, role, department: body.department ?? null } });
}));
