// Corporate Bulk Salary Disbursement Edge Function
// Actions:
//   status             -> checks whether authorized corporate banking payout API is configured + live balance if supported
//   verify_beneficiary -> verifies employee bank account via RazorpayX Fund Account Validation API
//   initiate_bulk      -> initiates real bank transfers for selected approved payroll items (no simulation)
//   verify_payout      -> verifies a payout status & UTR directly with the bank API and settles atomically

import { json, preflight, readJson, withEdgeHandler } from "../_shared/http.ts";
import { authenticate, requireRole, rateLimit, audit } from "../_shared/auth.ts";
import {
  fetchBankAccountBalance,
  initiateBankPayout,
  loadPayoutGatewayConfig,
  verifyBankPayout,
  verifyBeneficiaryBankAccount,
} from "../_shared/payoutGateway.ts";

const env = (k: string) => Deno.env.get(k);
const MAX_SINGLE_PAYOUT_INR = 500_000;
const MAX_BULK_TRANSFERS = 50;

function mapBankStatus(raw: string): "Queued" | "Processing" | "Verified" | "Failed" | "Reversed" {
  const s = (raw || "").toLowerCase();
  if (s === "processed") return "Verified";
  if (s === "reversed") return "Reversed";
  if (s === "failed" || s === "rejected" || s === "cancelled") return "Failed";
  if (s === "processing") return "Processing";
  return "Queued";
}

function maskAcc(acc: string): string {
  const clean = acc.trim();
  if (clean.length <= 4) return clean || "****";
  return `${"*".repeat(clean.length - 4)}${clean.slice(-4)}`;
}

Deno.serve(withEdgeHandler("corporate-payout", async (req) => {
  const pre = preflight(req);
  if (pre) return pre;

  const auth = await authenticate(req);
  if (!auth.ok) return auth.response;
  const { caller, admin } = auth;

  const denied = requireRole(req, caller, ["admin", "hr_manager", "finance_manager"]);
  if (denied) return denied;

  const body = await readJson(req, 100_000);
  const action = String(body?.action ?? "");

  const cfg = await loadPayoutGatewayConfig(admin, env);

  if (action === "status") {
    const masked = cfg?.accountNumber ? maskAcc(cfg.accountNumber) : null;
    const bal = cfg ? await fetchBankAccountBalance(cfg) : { supported: false, balanceInr: null };
    return json(req, 200, {
      configured: Boolean(cfg),
      provider: cfg?.provider ?? null,
      accountMasked: masked,
      bankBalanceSupported: bal.supported,
      bankBalanceInr: bal.balanceInr,
      maxSinglePayoutInr: MAX_SINGLE_PAYOUT_INR,
    });
  }

  if (!cfg) {
    return json(req, 503, {
      error:
        "Corporate banking payout API is not configured. Add RAZORPAYX_KEY_ID, RAZORPAYX_KEY_SECRET, and RAZORPAYX_ACCOUNT_NUMBER in Supabase Edge Function secrets.",
      code: "NOT_CONFIGURED",
    });
  }

  if (action === "verify_beneficiary") {
    if (!(await rateLimit(admin, `payout:verify-ben:${caller.id}`, 20, 300))) {
      return json(req, 429, { error: "Too many verification requests. Wait a few minutes.", code: "RATE_LIMITED" });
    }
    const recordId = String(body?.serviceRecordId ?? "").trim();
    const employeeName = String(body?.employeeName ?? "").trim();
    const employeeCode = String(body?.employeeCode ?? "").trim();
    const bankAccountNumber = String(body?.bankAccountNumber ?? "").trim();
    const bankIfsc = String(body?.bankIfsc ?? "").trim().toUpperCase();

    if (!recordId || !bankAccountNumber || !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(bankIfsc)) {
      return json(req, 400, { error: "Valid serviceRecordId, bankAccountNumber, and IFSC are required.", code: "VALIDATION_ERROR" });
    }

    try {
      const val = await verifyBeneficiaryBankAccount(cfg, {
        employeeName: employeeName || "Staff Member",
        employeeCode: employeeCode || recordId.slice(0, 8),
        bankAccountNumber,
        bankIfsc,
      });

      const isActive = val.accountStatus === "active" || val.status === "completed";
      await admin
        .from("staff_service_records")
        .update({
          bank_verified: isActive,
          bank_verified_name: val.registeredName,
          bank_verified_at: isActive ? new Date().toISOString() : null,
          razorpayx_fund_account_id: val.fundAccountId,
        })
        .eq("id", recordId);

      await audit(admin, caller, "beneficiary_bank_verified", "staff_service_record", recordId, {
        validationId: val.validationId,
        status: val.status,
        accountStatus: val.accountStatus,
        registeredName: val.registeredName,
      });

      return json(req, 200, { success: true, result: val });
    } catch (e) {
      return json(req, 502, {
        error: (e as Error).message || "Beneficiary bank verification failed.",
        code: "BANK_API_ERROR",
      });
    }
  }

  if (action === "verify_payout") {
    if (!(await rateLimit(admin, `payout:verify-pay:${caller.id}`, 30, 300))) {
      return json(req, 429, { error: "Too many payout verification requests. Wait a few minutes.", code: "RATE_LIMITED" });
    }
    const payoutId = String(body?.payoutId ?? "").trim();
    if (!payoutId) {
      return json(req, 400, { error: "payoutId is required.", code: "VALIDATION_ERROR" });
    }
    try {
      const verified = await verifyBankPayout(cfg, payoutId);
      const mappedStatus = mapBankStatus(verified.status);

      await admin.rpc("corporate_payout_settle_webhook", {
        p_provider_payout_id: payoutId,
        p_status: mappedStatus,
        p_utr: verified.utr,
        p_failure_reason: verified.failureReason,
        p_event_id: `manual-verify:${payoutId}:${Date.now()}`,
      });

      await audit(admin, caller, "corporate_payout_verified", "staff_payroll_item", payoutId, {
        status: mappedStatus,
        utr: verified.utr,
      });
      return json(req, 200, { success: true, result: verified });
    } catch (e) {
      return json(req, 502, {
        error: (e as Error).message || "Bank verification failed.",
        code: "BANK_API_ERROR",
      });
    }
  }

  if (action === "initiate_bulk") {
    if (!(await rateLimit(admin, `payout:bulk:${caller.id}`, 10, 60))) {
      return json(req, 429, { error: "Too many payout requests. Wait a minute.", code: "RATE_LIMITED" });
    }

    const runId = String(body?.runId ?? "").trim();
    const transfers = Array.isArray(body?.transfers) ? body.transfers : [];
    if (!runId || transfers.length === 0) {
      return json(req, 400, { error: "runId and non-empty transfers array are required.", code: "VALIDATION_ERROR" });
    }
    if (transfers.length > MAX_BULK_TRANSFERS) {
      return json(req, 400, { error: `Maximum ${MAX_BULK_TRANSFERS} transfers per batch. Please paginate in smaller batches.`, code: "BATCH_TOO_LARGE" });
    }

    const { data: runRow, error: runErr } = await admin
      .from("staff_payroll_runs")
      .select("id, status, month_year")
      .eq("id", runId)
      .maybeSingle();

    if (runErr || !runRow) {
      return json(req, 404, { error: "Payroll run not found.", code: "NOT_FOUND" });
    }
    if (runRow.status !== "Approved") {
      return json(req, 400, {
        error: `Payroll run must be Approved before initiating bank transfers (current: ${runRow.status}).`,
        code: "INVALID_STATE",
      });
    }

    const results: Array<{
      itemId: string;
      ok: boolean;
      payoutId?: string;
      status: string;
      utr?: string | null;
      error?: string;
    }> = [];

    for (const item of transfers) {
      const itemId = String(item?.itemId ?? "");
      const amount = Number(item?.amount ?? 0);
      const accountNo = String(item?.bankAccountNumber ?? "").trim();
      const ifsc = String(item?.bankIfsc ?? "").trim().toUpperCase();
      const employeeName = String(item?.employeeName ?? "").trim();
      const employeeCode = String(item?.employeeCode ?? "").trim();
      const userId = item?.userId ? String(item.userId) : null;
      const attempt = Number(item?.attempt ?? 1);

      if (!itemId || !Number.isFinite(amount) || amount <= 0 || !accountNo || !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc)) {
        results.push({ itemId, ok: false, status: "failed", error: "Missing or invalid employee bank account / IFSC / net amount." });
        continue;
      }

      if (amount > MAX_SINGLE_PAYOUT_INR) {
        results.push({ itemId, ok: false, status: "failed", error: `Amount exceeds single-transfer limit of ₹${MAX_SINGLE_PAYOUT_INR.toLocaleString("en-IN")}.` });
        continue;
      }

      // Duplicate payment guard at DB level
      const { data: existingPayout } = await admin
        .from("corporate_payroll_payouts")
        .select("id, status, provider_payout_id")
        .eq("payroll_run_id", runId)
        .eq("payroll_item_id", itemId)
        .maybeSingle();

      if (existingPayout && !["Failed", "Reversed"].includes(existingPayout.status)) {
        results.push({
          itemId,
          ok: false,
          status: existingPayout.status.toLowerCase(),
          error: `Duplicate prevented: transfer already ${existingPayout.status} (${existingPayout.provider_payout_id || "pending"}).`,
        });
        continue;
      }

      const idempotencyKey = `${runId}-${itemId}-a${attempt}`;

      try {
        const res = await initiateBankPayout(cfg, {
          idempotencyKey,
          amountPaise: Math.round(amount * 100),
          employeeName: employeeName || "Staff Member",
          employeeCode: employeeCode || itemId.slice(0, 8),
          bankAccountNumber: accountNo,
          bankIfsc: ifsc,
          narration: `Salary ${runRow.month_year}`,
          referenceId: `${runId.slice(0, 12)}-${itemId.slice(0, 12)}`,
        });

        const mapped = mapBankStatus(res.status);
        await admin.from("corporate_payroll_payouts").upsert(
          {
            payroll_run_id: runId,
            payroll_item_id: itemId,
            user_id: userId,
            employee_code: employeeCode || "STAFF",
            employee_name: employeeName || "Staff Member",
            amount,
            bank_account_masked: maskAcc(accountNo),
            bank_ifsc: ifsc,
            provider: cfg.provider,
            provider_payout_id: res.payoutId,
            utr: res.utr,
            transfer_mode: amount >= 200_000 ? "RTGS" : "NEFT",
            status: mapped,
            attempt_count: attempt,
            idempotency_key: idempotencyKey,
            failure_reason: res.failureReason,
            initiated_by: caller.id,
            verified_at: mapped === "Verified" ? new Date().toISOString() : null,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "payroll_run_id,payroll_item_id" }
        );

        if (mapped === "Verified") {
          await admin.rpc("corporate_payout_settle_webhook", {
            p_provider_payout_id: res.payoutId,
            p_status: "Verified",
            p_utr: res.utr,
            p_failure_reason: null,
            p_event_id: `sync:${res.payoutId}`,
          });
        }

        results.push({
          itemId,
          ok: true,
          payoutId: res.payoutId,
          status: res.status,
          utr: res.utr,
        });
      } catch (e) {
        const errMsg = (e as Error).message || "Bank transfer rejected";
        await admin.from("corporate_payroll_payouts").upsert(
          {
            payroll_run_id: runId,
            payroll_item_id: itemId,
            user_id: userId,
            employee_code: employeeCode || "STAFF",
            employee_name: employeeName || "Staff Member",
            amount,
            bank_account_masked: maskAcc(accountNo),
            bank_ifsc: ifsc,
            provider: cfg.provider,
            transfer_mode: amount >= 200_000 ? "RTGS" : "NEFT",
            status: "Failed",
            attempt_count: attempt,
            idempotency_key: idempotencyKey,
            failure_reason: errMsg,
            initiated_by: caller.id,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "payroll_run_id,payroll_item_id" }
        );

        results.push({ itemId, ok: false, status: "failed", error: errMsg });
      }
    }

    await audit(admin, caller, "corporate_bulk_payout_initiated", "staff_payroll_run", runId, {
      attempted: transfers.length,
      succeeded: results.filter((r) => r.ok).length,
      failed: results.filter((r) => !r.ok).length,
    });

    return json(req, 200, { success: true, results });
  }

  return json(req, 400, { error: "Unsupported action.", code: "VALIDATION_ERROR" });
}));
