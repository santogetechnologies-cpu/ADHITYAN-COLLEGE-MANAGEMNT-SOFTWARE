import { supabase } from '@/lib/supabase';
import type { StaffPayrollItem, StaffPayrollRun } from '@/types/database.types';
import { hrPayrollFundService, hasSufficientHRFunds } from './hrPayrollFundService';
import type { BankRow } from './payrollService';

const sb = supabase as any;
const TRANSFERS_SETTING_KEY = 'corporate_payroll_transfers';

export type BankTransferStatus = 'Queued' | 'Processing' | 'Verified' | 'Failed';

export interface CorporateTransferRecord {
  id: string;
  runId: string;
  monthYear: string;
  itemId: string;
  userId?: string;
  employeeCode: string;
  employeeName: string;
  department?: string;
  bankAccountMasked: string;
  bankIfsc: string;
  amount: number;
  payoutId?: string;
  utr?: string | null;
  bankStatus: BankTransferStatus;
  attempt: number;
  lastError?: string;
  createdAt: string;
  updatedAt: string;
  verifiedAt?: string;
}

export interface PayoutGatewayStatus {
  configured: boolean;
  provider: string | null;
  accountMasked: string | null;
  bankBalanceSupported?: boolean;
  bankBalanceInr?: number | null;
  maxSinglePayoutInr?: number;
  error?: string;
}

/** Masks a bank account number leaving only the last 4 digits visible. */
export function maskAccountNumber(accountNo?: string | null): string {
  const clean = (accountNo || '').trim();
  if (clean.length <= 4) return clean || '****';
  return `${'*'.repeat(clean.length - 4)}${clean.slice(-4)}`;
}

/** Prevents duplicate bank payouts for employees already queued, processing, or verified in a run. */
export function canInitiateTransfer(
  records: CorporateTransferRecord[],
  runId: string,
  itemId: string
): { allowed: boolean; reason?: string; nextAttempt: number } {
  const existing = records.find((r) => r.runId === runId && r.itemId === itemId);
  if (!existing) return { allowed: true, nextAttempt: 1 };
  if (existing.bankStatus === 'Verified') {
    return {
      allowed: false,
      reason: `Already verified paid (UTR: ${existing.utr || existing.payoutId || 'Confirmed'}).`,
      nextAttempt: existing.attempt,
    };
  }
  if (existing.bankStatus === 'Queued' || existing.bankStatus === 'Processing') {
    return {
      allowed: false,
      reason: `Transfer already in progress (${existing.payoutId}). Verify status with bank instead.`,
      nextAttempt: existing.attempt,
    };
  }
  return { allowed: true, nextAttempt: existing.attempt + 1 };
}

/** Maps raw RazorpayX payout status to internal bank verification state. */
export function mapBankStatus(rawStatus: string): BankTransferStatus {
  const s = (rawStatus || '').toLowerCase();
  if (s === 'processed') return 'Verified';
  if (s === 'failed' || s === 'rejected' || s === 'reversed' || s === 'cancelled') return 'Failed';
  if (s === 'processing') return 'Processing';
  return 'Queued';
}

async function readTransferRecords(): Promise<CorporateTransferRecord[]> {
  const { data, error } = await sb
    .from('app_settings')
    .select('setting_value')
    .eq('setting_key', TRANSFERS_SETTING_KEY)
    .maybeSingle();

  if (error || !data?.setting_value) return [];
  try {
    const parsed = typeof data.setting_value === 'string'
      ? JSON.parse(data.setting_value)
      : data.setting_value;
    return Array.isArray(parsed?.records) ? parsed.records : [];
  } catch {
    return [];
  }
}

async function persistTransferRecords(records: CorporateTransferRecord[]): Promise<void> {
  const { error } = await sb
    .from('app_settings')
    .upsert(
      {
        setting_key: TRANSFERS_SETTING_KEY,
        setting_value: JSON.stringify({ records: records.slice(0, 500) }),
        description: 'Corporate Banking Payout Transfer & Verification Ledger',
      },
      { onConflict: 'setting_key' }
    );
  if (error) throw new Error(error.message || 'Failed to save transfer ledger.');
}

async function extractInvokeError(err: any, fallback: string): Promise<string> {
  try {
    if (err?.context && typeof err.context.json === 'function') {
      const payload = await err.context.json();
      if (payload?.error) return String(payload.error);
    }
  } catch {
    // ignore parse failure
  }
  return err?.message || fallback;
}

export const corporatePayoutService = {
  async getTransferRecords(runId?: string): Promise<CorporateTransferRecord[]> {
    try {
      let query = sb
        .from('corporate_payroll_payouts')
        .select('*')
        .order('updated_at', { ascending: false })
        .limit(500);
      if (runId) query = query.eq('payroll_run_id', runId);
      const { data, error } = await query;
      if (!error && Array.isArray(data) && data.length > 0) {
        return data.map((row: any) => ({
          id: row.id,
          runId: row.payroll_run_id,
          monthYear: '',
          itemId: row.payroll_item_id,
          userId: row.user_id || undefined,
          employeeCode: row.employee_code,
          employeeName: row.employee_name,
          bankAccountMasked: row.bank_account_masked,
          bankIfsc: row.bank_ifsc,
          amount: Number(row.amount || 0),
          payoutId: row.provider_payout_id || undefined,
          utr: row.utr || null,
          bankStatus: (row.status === 'Reversed' ? 'Failed' : row.status) as BankTransferStatus,
          attempt: Number(row.attempt_count || 1),
          lastError: row.failure_reason || undefined,
          createdAt: row.created_at,
          updatedAt: row.updated_at,
          verifiedAt: row.verified_at || undefined,
        }));
      }
    } catch {
      // Fall back to app_settings ledger if migration not yet applied
    }
    const all = await readTransferRecords();
    return runId ? all.filter((r) => r.runId === runId) : all;
  },

  async checkGatewayStatus(): Promise<PayoutGatewayStatus> {
    try {
      const { data, error } = await supabase.functions.invoke('corporate-payout', {
        body: { action: 'status' },
      });
      if (error) {
        return {
          configured: false,
          provider: null,
          accountMasked: null,
          error: await extractInvokeError(error, 'Corporate payout API unreachable.'),
        };
      }
      return {
        configured: Boolean(data?.configured),
        provider: data?.provider ?? null,
        accountMasked: data?.accountMasked ?? null,
        bankBalanceSupported: Boolean(data?.bankBalanceSupported),
        bankBalanceInr: typeof data?.bankBalanceInr === 'number' ? data.bankBalanceInr : null,
        maxSinglePayoutInr: typeof data?.maxSinglePayoutInr === 'number' ? data.maxSinglePayoutInr : undefined,
      };
    } catch (e: any) {
      return {
        configured: false,
        provider: null,
        accountMasked: null,
        error: e?.message || 'Corporate payout service unavailable.',
      };
    }
  },

  async verifyBeneficiaryBank(params: {
    serviceRecordId: string;
    employeeName: string;
    employeeCode: string;
    bankAccountNumber: string;
    bankIfsc: string;
  }): Promise<{ validationId: string; status: string; accountStatus: string | null; registeredName: string | null }> {
    const { data, error } = await supabase.functions.invoke('corporate-payout', {
      body: { action: 'verify_beneficiary', ...params },
    });
    if (error) {
      throw new Error(await extractInvokeError(error, 'Beneficiary bank verification failed.'));
    }
    return data?.result;
  },

  async adjustDraftItem(
    itemId: string,
    payload: { special_allowance: number; tds_deduction: number; other_deductions: number }
  ): Promise<StaffPayrollItem> {
    const { data, error } = await sb.rpc('payroll_item_adjust', {
      p_item_id: itemId,
      p_special_allowance: payload.special_allowance,
      p_tds_deduction: payload.tds_deduction,
      p_other_deductions: payload.other_deductions,
    });
    if (error) throw new Error(error.message || 'Failed to adjust payroll item.');
    return data as StaffPayrollItem;
  },

  async schedulePayrollRun(runId: string, scheduledForIso: string): Promise<StaffPayrollRun> {
    const { data, error } = await sb.rpc('payroll_run_schedule', {
      p_run_id: runId,
      p_scheduled_for: scheduledForIso,
    });
    if (error) throw new Error(error.message || 'Failed to schedule payroll run.');
    return data as StaffPayrollRun;
  },

  async initiateBulkTransfers(params: {
    run: StaffPayrollRun;
    selectedItems: StaffPayrollItem[];
    bankMap: Record<string, BankRow>;
    actorId?: string | null;
    actorEmail?: string | null;
    actorRole?: string | null;
  }): Promise<{
    initiatedCount: number;
    verifiedCount: number;
    failedCount: number;
    records: CorporateTransferRecord[];
  }> {
    if (params.run.status !== 'Approved') {
      throw new Error('Payroll run must be Approved before initiating corporate bank transfers.');
    }
    if (params.selectedItems.length === 0) {
      throw new Error('Select at least one employee to disburse.');
    }

    const existingRecords = await readTransferRecords();
    const ledger = await hrPayrollFundService.getLedger();

    const eligible: Array<{ item: StaffPayrollItem; bank: BankRow; attempt: number }> = [];
    for (const item of params.selectedItems) {
      const guard = canInitiateTransfer(existingRecords, params.run.id, item.id);
      if (!guard.allowed) {
        throw new Error(`${item.employee_name}: ${guard.reason}`);
      }
      const bank = item.user_id ? params.bankMap[item.user_id] : undefined;
      if (!bank?.bank_account_no || !bank?.bank_ifsc) {
        throw new Error(`Missing bank account or IFSC for ${item.employee_name} (${item.employee_code}).`);
      }
      eligible.push({ item, bank, attempt: guard.nextAttempt });
    }

    const totalRequired = Math.round(
      eligible.reduce((s, x) => s + Number(x.item.net_salary || 0), 0) * 100
    ) / 100;

    if (!hasSufficientHRFunds(ledger.availableBalance, totalRequired)) {
      await hrPayrollFundService.recordFailedPayment({
        run: params.run,
        requiredAmount: totalRequired,
        availableBalance: ledger.availableBalance,
        reason: `Blocked corporate payout (${eligible.length} staff): insufficient HR payroll funds`,
        reference: 'INSUFFICIENT-FUNDS',
        actorId: params.actorId,
        actorEmail: params.actorEmail,
        actorRole: params.actorRole,
      });
      throw new Error(
        `Insufficient HR Payroll Funds. Available ₹${ledger.availableBalance.toLocaleString('en-IN')}, required ₹${totalRequired.toLocaleString('en-IN')}.`
      );
    }

    const { data, error } = await supabase.functions.invoke('corporate-payout', {
      body: {
        action: 'initiate_bulk',
        runId: params.run.id,
        transfers: eligible.map(({ item, bank, attempt }) => ({
          itemId: item.id,
          amount: Number(item.net_salary || 0),
          bankAccountNumber: bank.bank_account_no,
          bankIfsc: bank.bank_ifsc,
          employeeName: item.employee_name,
          employeeCode: item.employee_code,
          attempt,
        })),
      },
    });

    if (error) {
      const msg = await extractInvokeError(error, 'Corporate banking payout API rejected request.');
      await hrPayrollFundService.recordFailedPayment({
        run: params.run,
        requiredAmount: totalRequired,
        availableBalance: ledger.availableBalance,
        reason: msg,
        reference: 'BANK-API-REJECTED',
        actorId: params.actorId,
        actorEmail: params.actorEmail,
        actorRole: params.actorRole,
      }).catch(() => null);
      throw new Error(msg);
    }

    const apiResults: any[] = Array.isArray(data?.results) ? data.results : [];
    const now = new Date().toISOString();
    const updatedMap = new Map(existingRecords.map((r) => [`${r.runId}:${r.itemId}`, r]));

    let initiatedCount = 0;
    let verifiedCount = 0;
    let failedCount = 0;
    const verifiedItems: StaffPayrollItem[] = [];

    for (const { item, bank, attempt } of eligible) {
      const res = apiResults.find((r) => r.itemId === item.id);
      const status: BankTransferStatus = res?.ok ? mapBankStatus(res.status) : 'Failed';
      if (status === 'Verified') {
        verifiedCount += 1;
        verifiedItems.push(item);
      } else if (status === 'Failed') {
        failedCount += 1;
      } else {
        initiatedCount += 1;
      }

      const rec: CorporateTransferRecord = {
        id: updatedMap.get(`${params.run.id}:${item.id}`)?.id || `tx-${Date.now()}-${item.id.slice(0, 6)}`,
        runId: params.run.id,
        monthYear: params.run.month_year,
        itemId: item.id,
        userId: item.user_id || undefined,
        employeeCode: item.employee_code,
        employeeName: item.employee_name,
        department: item.department || undefined,
        bankAccountMasked: maskAccountNumber(bank.bank_account_no),
        bankIfsc: bank.bank_ifsc || '',
        amount: Number(item.net_salary || 0),
        payoutId: res?.payoutId,
        utr: res?.utr || null,
        bankStatus: status,
        attempt,
        lastError: res?.error,
        createdAt: updatedMap.get(`${params.run.id}:${item.id}`)?.createdAt || now,
        updatedAt: now,
        verifiedAt: status === 'Verified' ? now : undefined,
      };
      updatedMap.set(`${params.run.id}:${item.id}`, rec);
    }

    const nextRecords = Array.from(updatedMap.values()).sort((a, b) =>
      b.updatedAt.localeCompare(a.updatedAt)
    );
    await persistTransferRecords(nextRecords);

    if (verifiedItems.length > 0) {
      const utrs = verifiedItems
        .map((i) => updatedMap.get(`${params.run.id}:${i.id}`)?.utr || updatedMap.get(`${params.run.id}:${i.id}`)?.payoutId)
        .filter(Boolean)
        .slice(0, 3)
        .join(', ');
      await hrPayrollFundService.recordDisbursement({
        run: params.run,
        items: verifiedItems,
        reference: utrs || `BANK-${Date.now()}`,
        groupLabel: `${verifiedItems.length} Bank-Verified Employee(s)`,
        actorId: params.actorId,
        actorEmail: params.actorEmail,
        actorRole: params.actorRole,
      });
    }

    return { initiatedCount, verifiedCount, failedCount, records: nextRecords };
  },

  async verifyTransferWithBank(params: {
    run: StaffPayrollRun;
    item: StaffPayrollItem;
    record: CorporateTransferRecord;
    actorId?: string | null;
    actorEmail?: string | null;
    actorRole?: string | null;
  }): Promise<CorporateTransferRecord> {
    if (!params.record.payoutId) {
      throw new Error('No bank payout ID exists for this employee transfer.');
    }
    const { data, error } = await supabase.functions.invoke('corporate-payout', {
      body: { action: 'verify_payout', payoutId: params.record.payoutId },
    });
    if (error) {
      throw new Error(await extractInvokeError(error, 'Could not verify transfer with bank.'));
    }

    const result = data?.result;
    const nextStatus = mapBankStatus(result?.status);
    const now = new Date().toISOString();

    const all = await readTransferRecords();
    const updated: CorporateTransferRecord = {
      ...params.record,
      bankStatus: nextStatus,
      utr: result?.utr || params.record.utr || null,
      lastError: result?.failureReason || (nextStatus === 'Failed' ? 'Bank payout failed or reversed' : undefined),
      updatedAt: now,
      verifiedAt: nextStatus === 'Verified' ? now : params.record.verifiedAt,
    };

    const nextRecords = all.map((r) =>
      r.runId === updated.runId && r.itemId === updated.itemId ? updated : r
    );
    await persistTransferRecords(nextRecords);

    if (nextStatus === 'Verified' && params.record.bankStatus !== 'Verified') {
      await hrPayrollFundService.recordDisbursement({
        run: params.run,
        items: [params.item],
        reference: updated.utr || updated.payoutId || `UTR-${Date.now()}`,
        groupLabel: `Verified Payout (${params.item.employee_code})`,
        actorId: params.actorId,
        actorEmail: params.actorEmail,
        actorRole: params.actorRole,
      });
    } else if (nextStatus === 'Failed' && params.record.bankStatus !== 'Failed') {
      const ledger = await hrPayrollFundService.getLedger();
      await hrPayrollFundService.recordFailedPayment({
        run: params.run,
        requiredAmount: Number(params.item.net_salary || 0),
        availableBalance: ledger.availableBalance,
        reason: updated.lastError || 'Bank payout failed during verification',
        reference: updated.payoutId || 'BANK-FAILED',
        actorId: params.actorId,
        actorEmail: params.actorEmail,
        actorRole: params.actorRole,
      });
    }

    return updated;
  },
};
