// Corporate Banking Payout Gateway Adapter (RazorpayX Composite Payouts & Validation API).
// Strictly server-side: never simulates transfers, balances, or beneficiary verifications.
// Required Edge Function secrets:
//   RAZORPAYX_KEY_ID, RAZORPAYX_KEY_SECRET, RAZORPAYX_ACCOUNT_NUMBER, RAZORPAYX_WEBHOOK_SECRET

import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { loadIntegration } from "./integrations.ts";

export interface PayoutGatewayConfig {
  provider: "razorpayx";
  keyId: string;
  keySecret: string;
  accountNumber: string;
  webhookSecret?: string;
}

export interface PayoutTransferRequest {
  idempotencyKey: string;
  amountPaise: number;
  employeeName: string;
  employeeCode: string;
  bankAccountNumber: string;
  bankIfsc: string;
  narration: string;
  referenceId: string;
  mode?: "NEFT" | "IMPS" | "RTGS";
}

export interface BankPayoutResult {
  payoutId: string;
  status: string;
  utr: string | null;
  failureReason: string | null;
  rawStatus: string;
}

export interface BeneficiaryVerificationResult {
  validationId: string;
  fundAccountId: string;
  status: string;
  accountStatus: string | null;
  registeredName: string | null;
  utr: string | null;
}

const enc = new TextEncoder();

async function hmacHex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(message));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

export async function verifyPayoutWebhookSignature(
  rawBody: string,
  signature: string,
  webhookSecret: string
): Promise<boolean> {
  if (!rawBody || !signature || !webhookSecret) return false;
  return safeEqual(await hmacHex(webhookSecret, rawBody), signature.toLowerCase());
}

export async function loadPayoutGatewayConfig(
  admin: SupabaseClient,
  env: (k: string) => string | undefined
): Promise<PayoutGatewayConfig | null> {
  const stored = await loadIntegration(admin, "corporate_payout", env).catch(() => null);
  if (
    stored?.provider === "razorpayx" &&
    stored.publicConfig?.key_id &&
    stored.publicConfig?.account_number &&
    stored.secrets?.key_secret
  ) {
    return {
      provider: "razorpayx",
      keyId: stored.publicConfig.key_id,
      keySecret: stored.secrets.key_secret,
      accountNumber: stored.publicConfig.account_number,
      webhookSecret: stored.secrets.webhook_secret || env("RAZORPAYX_WEBHOOK_SECRET"),
    };
  }

  const keyId = env("RAZORPAYX_KEY_ID");
  const keySecret = env("RAZORPAYX_KEY_SECRET");
  const accountNumber = env("RAZORPAYX_ACCOUNT_NUMBER");
  if (keyId && keySecret && accountNumber) {
    return {
      provider: "razorpayx",
      keyId,
      keySecret,
      accountNumber,
      webhookSecret: env("RAZORPAYX_WEBHOOK_SECRET"),
    };
  }
  return null;
}

const authHeader = (cfg: PayoutGatewayConfig) =>
  "Basic " + btoa(`${cfg.keyId}:${cfg.keySecret}`);

/** Fetches live account balance when supported by RazorpayX. Never fabricates a balance. */
export async function fetchBankAccountBalance(
  cfg: PayoutGatewayConfig
): Promise<{ supported: boolean; balanceInr: number | null }> {
  try {
    const res = await fetch(
      `https://api.razorpay.com/v1/balance?account_number=${encodeURIComponent(cfg.accountNumber)}`,
      { headers: { Authorization: authHeader(cfg) } }
    );
    if (!res.ok) return { supported: false, balanceInr: null };
    const body = await res.json().catch(() => ({}));
    if (typeof body?.balance === "number") {
      return { supported: true, balanceInr: Math.round((body.balance / 100) * 100) / 100 };
    }
    return { supported: false, balanceInr: null };
  } catch {
    return { supported: false, balanceInr: null };
  }
}

/** Verifies beneficiary bank account via RazorpayX Fund Account Validation (Penny Drop). */
export async function verifyBeneficiaryBankAccount(
  cfg: PayoutGatewayConfig,
  params: {
    employeeName: string;
    employeeCode: string;
    bankAccountNumber: string;
    bankIfsc: string;
  }
): Promise<BeneficiaryVerificationResult> {
  const contactRes = await fetch("https://api.razorpay.com/v1/contacts", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: authHeader(cfg) },
    body: JSON.stringify({
      name: params.employeeName.slice(0, 50),
      type: "employee",
      reference_id: params.employeeCode.slice(0, 40),
    }),
  });
  const contact = await contactRes.json().catch(() => ({}));
  if (!contactRes.ok || !contact?.id) {
    throw new Error(contact?.error?.description || `Failed to register beneficiary contact (${contactRes.status}).`);
  }

  const faRes = await fetch("https://api.razorpay.com/v1/fund_accounts", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: authHeader(cfg) },
    body: JSON.stringify({
      contact_id: contact.id,
      account_type: "bank_account",
      bank_account: {
        name: params.employeeName.slice(0, 120),
        ifsc: params.bankIfsc.toUpperCase().trim(),
        account_number: params.bankAccountNumber.trim(),
      },
    }),
  });
  const fa = await faRes.json().catch(() => ({}));
  if (!faRes.ok || !fa?.id) {
    throw new Error(fa?.error?.description || `Failed to create bank fund account (${faRes.status}).`);
  }

  const valRes = await fetch("https://api.razorpay.com/v1/fund_accounts/validations", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: authHeader(cfg) },
    body: JSON.stringify({
      account_number: cfg.accountNumber,
      fund_account: { id: fa.id },
      amount: 100,
      currency: "INR",
      notes: { employee_code: params.employeeCode },
    }),
  });
  const val = await valRes.json().catch(() => ({}));
  if (!valRes.ok || !val?.id) {
    throw new Error(val?.error?.description || `Bank account validation failed (${valRes.status}).`);
  }

  return {
    validationId: String(val.id),
    fundAccountId: String(fa.id),
    status: String(val.status || "created"),
    accountStatus: val?.results?.account_status ? String(val.results.account_status) : null,
    registeredName: val?.results?.registered_name ? String(val.results.registered_name) : null,
    utr: val?.utr ? String(val.utr) : null,
  };
}

/** Initiates a real bank transfer via RazorpayX Composite Payout API. */
export async function initiateBankPayout(
  cfg: PayoutGatewayConfig,
  req: PayoutTransferRequest
): Promise<BankPayoutResult> {
  const payload = {
    account_number: cfg.accountNumber,
    amount: req.amountPaise,
    currency: "INR",
    mode: req.mode || (req.amountPaise >= 200_000_00 ? "RTGS" : "NEFT"),
    purpose: "salary",
    fund_account: {
      account_type: "bank_account",
      bank_account: {
        name: req.employeeName.slice(0, 120),
        ifsc: req.bankIfsc.toUpperCase().trim(),
        account_number: req.bankAccountNumber.trim(),
      },
      contact: {
        name: req.employeeName.slice(0, 50),
        type: "employee",
        reference_id: req.employeeCode.slice(0, 40),
      },
    },
    queue_if_low_balance: false,
    reference_id: req.referenceId.slice(0, 40),
    narration: req.narration.slice(0, 30),
  };

  const res = await fetch("https://api.razorpay.com/v1/payouts", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: authHeader(cfg),
      "X-Payout-Idempotency": req.idempotencyKey,
    },
    body: JSON.stringify(payload),
  });

  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body?.id) {
    const desc = body?.error?.description || `Bank payout API rejected transfer (${res.status}).`;
    throw new Error(desc);
  }

  return {
    payoutId: String(body.id),
    status: String(body.status || "queued"),
    utr: body.utr ? String(body.utr) : null,
    failureReason: body.failure_reason ? String(body.failure_reason) : null,
    rawStatus: String(body.status || "queued"),
  };
}

/** Verifies an existing bank payout directly against RazorpayX Payouts API. */
export async function verifyBankPayout(
  cfg: PayoutGatewayConfig,
  payoutId: string
): Promise<BankPayoutResult> {
  const res = await fetch(`https://api.razorpay.com/v1/payouts/${encodeURIComponent(payoutId)}`, {
    method: "GET",
    headers: {
      Authorization: authHeader(cfg),
    },
  });

  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body?.id) {
    const desc = body?.error?.description || `Bank verification failed (${res.status}).`;
    throw new Error(desc);
  }

  return {
    payoutId: String(body.id),
    status: String(body.status || "processing"),
    utr: body.utr ? String(body.utr) : null,
    failureReason: body.failure_reason ? String(body.failure_reason) : null,
    rawStatus: String(body.status || "processing"),
  };
}
