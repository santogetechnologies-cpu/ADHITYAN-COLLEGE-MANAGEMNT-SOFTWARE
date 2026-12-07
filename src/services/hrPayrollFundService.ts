import { supabase } from '@/lib/supabase';
import type { StaffPayrollItem, StaffPayrollRun } from '@/types/database.types';

const sb = supabase as any;
const LEDGER_SETTING_KEY = 'hr_payroll_fund_ledger';

export interface EmployeeBreakdownRow {
  user_id?: string;
  employee_code: string;
  employee_name: string;
  department?: string;
  gross: number;
  deductions: number;
  net: number;
}

export interface HRFundEntry {
  id: string;
  kind: 'allocation' | 'disbursement' | 'failed';
  amount: number;
  reference: string;
  monthYear?: string;
  runId?: string;
  groupLabel?: string;
  actorEmail?: string;
  remarks?: string;
  createdAt: string;
  employeeBreakdown?: EmployeeBreakdownRow[];
}

export interface HRFundLedger {
  accountName: string;
  accountNumber: string;
  allocatedTotal: number;
  spentTotal: number;
  availableBalance: number;
  entries: HRFundEntry[];
}

export interface PayrollSalaryGroup {
  signature: string;
  label: string;
  basicPay: number;
  daAmount: number;
  hraAmount: number;
  specialAllowance: number;
  epfEmployee: number;
  employeeCount: number;
  totalGross: number;
  totalDeductions: number;
  totalNet: number;
  items: StaffPayrollItem[];
}

export interface MonthlyFundSummary {
  monthYear: string;
  disbursedTotal: number;
  failedCount: number;
  failedAmount: number;
  employeeCount: number;
  runsCount: number;
}

const DEFAULT_LEDGER_META = {
  accountName: 'HR Payroll Operations A/C',
  accountNumber: 'HR-PAY-001',
};

/** Computes allocated, spent, and available balances from ledger entries. */
export function computeLedgerTotals(entries: HRFundEntry[]): {
  allocatedTotal: number;
  spentTotal: number;
  availableBalance: number;
} {
  let allocatedTotal = 0;
  let spentTotal = 0;
  for (const entry of entries) {
    const amt = Number(entry.amount || 0);
    if (!Number.isFinite(amt) || amt <= 0) continue;
    if (entry.kind === 'allocation') allocatedTotal += amt;
    if (entry.kind === 'disbursement') spentTotal += amt;
  }
  const availableBalance = Math.max(0, Math.round((allocatedTotal - spentTotal) * 100) / 100);
  return {
    allocatedTotal: Math.round(allocatedTotal * 100) / 100,
    spentTotal: Math.round(spentTotal * 100) / 100,
    availableBalance,
  };
}

/** Returns true when available HR payroll balance covers the required disbursement. */
export function hasSufficientHRFunds(availableBalance: number, requiredAmount: number): boolean {
  if (!Number.isFinite(availableBalance) || !Number.isFinite(requiredAmount)) return false;
  if (requiredAmount <= 0) return false;
  return availableBalance + 0.01 >= requiredAmount;
}

/** Groups payroll items with identical base salary structures for bulk processing. */
export function groupPayrollItemsByStructure(
  items: StaffPayrollItem[],
  staffMeta?: Record<string, { department?: string | null; designation?: string | null }>
): PayrollSalaryGroup[] {
  const groups = new Map<string, PayrollSalaryGroup>();

  for (const item of items) {
    const anyItem = item as any;
    const basicPay = Math.round(Number(item.basic_earned ?? anyItem.basic_pay ?? 0));
    const daAmount = Math.round(Number(item.da_earned ?? anyItem.da_amount ?? 0));
    const hraAmount = Math.round(Number(item.hra_earned ?? anyItem.hra_amount ?? 0));
    const specialAllowance = Math.round(Number(item.special_allowance ?? 0));
    const epfEmployee = Math.round(Number(item.epf_deduction ?? anyItem.epf_employee ?? 0));

    const signature = `${basicPay}|${daAmount}|${hraAmount}|${specialAllowance}|${epfEmployee}`;
    const existing = groups.get(signature);
    const gross = Number(item.gross_salary || 0);
    const deductions = Number(item.total_deductions || 0);
    const net = Number(item.net_salary || 0);

    if (existing) {
      existing.employeeCount += 1;
      existing.totalGross = Math.round((existing.totalGross + gross) * 100) / 100;
      existing.totalDeductions = Math.round((existing.totalDeductions + deductions) * 100) / 100;
      existing.totalNet = Math.round((existing.totalNet + net) * 100) / 100;
      existing.items.push(item);
    } else {
      const dept = item.user_id ? staffMeta?.[item.user_id]?.department : null;
      const label = `Basic ₹${basicPay.toLocaleString('en-IN')} + Allow ₹${(daAmount + hraAmount + specialAllowance).toLocaleString('en-IN')}${dept ? ` (${dept})` : ''}`;
      groups.set(signature, {
        signature,
        label,
        basicPay,
        daAmount,
        hraAmount,
        specialAllowance,
        epfEmployee,
        employeeCount: 1,
        totalGross: Math.round(gross * 100) / 100,
        totalDeductions: Math.round(deductions * 100) / 100,
        totalNet: Math.round(net * 100) / 100,
        items: [item],
      });
    }
  }

  return Array.from(groups.values()).sort((a, b) => b.totalNet - a.totalNet);
}

/** Aggregates monthly disbursement and failed-attempt totals for Finance reporting. */
export function buildMonthlyBreakdown(entries: HRFundEntry[]): MonthlyFundSummary[] {
  const map = new Map<string, MonthlyFundSummary>();

  for (const entry of entries) {
    if (entry.kind === 'allocation') continue;
    const monthYear = entry.monthYear || entry.createdAt.slice(0, 7);
    const existing = map.get(monthYear) || {
      monthYear,
      disbursedTotal: 0,
      failedCount: 0,
      failedAmount: 0,
      employeeCount: 0,
      runsCount: 0,
    };

    if (entry.kind === 'disbursement') {
      existing.disbursedTotal = Math.round((existing.disbursedTotal + Number(entry.amount || 0)) * 100) / 100;
      existing.employeeCount += entry.employeeBreakdown?.length || 0;
      existing.runsCount += 1;
    } else if (entry.kind === 'failed') {
      existing.failedCount += 1;
      existing.failedAmount = Math.round((existing.failedAmount + Number(entry.amount || 0)) * 100) / 100;
    }

    map.set(monthYear, existing);
  }

  return Array.from(map.values()).sort((a, b) => b.monthYear.localeCompare(a.monthYear));
}

async function readStoredLedger(): Promise<{ accountName: string; accountNumber: string; entries: HRFundEntry[] }> {
  const { data, error } = await sb
    .from('app_settings')
    .select('setting_value')
    .eq('setting_key', LEDGER_SETTING_KEY)
    .maybeSingle();

  if (error || !data?.setting_value) {
    return { ...DEFAULT_LEDGER_META, entries: [] };
  }

  try {
    const parsed = typeof data.setting_value === 'string'
      ? JSON.parse(data.setting_value)
      : data.setting_value;
    const entries = Array.isArray(parsed?.entries) ? parsed.entries : [];
    return {
      accountName: parsed?.accountName || DEFAULT_LEDGER_META.accountName,
      accountNumber: parsed?.accountNumber || DEFAULT_LEDGER_META.accountNumber,
      entries,
    };
  } catch {
    return { ...DEFAULT_LEDGER_META, entries: [] };
  }
}

async function persistLedger(payload: { accountName: string; accountNumber: string; entries: HRFundEntry[] }): Promise<void> {
  const { error } = await sb
    .from('app_settings')
    .upsert(
      {
        setting_key: LEDGER_SETTING_KEY,
        setting_value: JSON.stringify(payload),
        description: 'HR Payroll Operations Bank Account Fund Allocation & Disbursement Ledger',
      },
      { onConflict: 'setting_key' }
    );
  if (error) {
    throw new Error(error.message || 'Failed to save HR payroll fund ledger.');
  }
}

async function writeAuditLog(params: {
  actorId?: string | null;
  actorEmail?: string | null;
  actorRole?: string | null;
  action: string;
  entityId?: string;
  metadata?: Record<string, unknown>;
}) {
  try {
    await sb.from('audit_logs').insert({
      actor_id: params.actorId || null,
      actor_email: params.actorEmail || null,
      actor_role: params.actorRole || null,
      action: params.action,
      entity_type: 'hr_payroll_fund',
      entity_id: params.entityId || null,
      metadata: params.metadata || {},
    });
  } catch {
    // Audit logging must not crash UI if secondary permissions restrict inserts
  }
}

export const hrPayrollFundService = {
  async getLedger(): Promise<HRFundLedger> {
    const stored = await readStoredLedger();
    const totals = computeLedgerTotals(stored.entries);
    return {
      ...stored,
      ...totals,
    };
  },

  async allocateFunds(params: {
    amount: number;
    reference: string;
    remarks?: string;
    actorId?: string | null;
    actorEmail?: string | null;
    actorRole?: string | null;
  }): Promise<HRFundLedger> {
    const cleanRef = (params.reference || '').trim();
    const amount = Math.round(Number(params.amount || 0) * 100) / 100;
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new Error('Allocation amount must be greater than ₹0.');
    }
    if (cleanRef.length < 3) {
      throw new Error('Bank transfer reference must be at least 3 characters.');
    }

    const stored = await readStoredLedger();
    const dup = stored.entries.find(
      (e) => e.kind === 'allocation' && e.reference.toLowerCase() === cleanRef.toLowerCase()
    );
    if (dup) {
      throw new Error(`Duplicate fund allocation reference "${cleanRef}" already exists.`);
    }

    const entry: HRFundEntry = {
      id: `alloc-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      kind: 'allocation',
      amount,
      reference: cleanRef,
      actorEmail: params.actorEmail || undefined,
      remarks: params.remarks?.trim() || 'Finance transfer to HR Payroll Operations A/C',
      createdAt: new Date().toISOString(),
    };

    const nextEntries = [entry, ...stored.entries];
    await persistLedger({ ...stored, entries: nextEntries });

    await sb.from('finance_transactions').insert({
      type: 'HR Fund Allocation',
      amount,
      department: 'Human Resources',
      description: `Finance → HR Payroll A/C (${stored.accountNumber}) allocation Ref: ${cleanRef}${params.remarks ? ` — ${params.remarks.trim()}` : ''}`,
      status: 'Approved',
      urgency: 'normal',
    });

    await writeAuditLog({
      actorId: params.actorId,
      actorEmail: params.actorEmail,
      actorRole: params.actorRole,
      action: 'hr_fund_allocated',
      entityId: entry.id,
      metadata: { amount, reference: cleanRef, remarks: entry.remarks },
    });

    const totals = computeLedgerTotals(nextEntries);
    return { ...stored, ...totals, entries: nextEntries };
  },

  async recordDisbursement(params: {
    run: StaffPayrollRun;
    items: StaffPayrollItem[];
    reference: string;
    groupLabel?: string;
    staffMeta?: Record<string, { department?: string | null }>;
    actorId?: string | null;
    actorEmail?: string | null;
    actorRole?: string | null;
  }): Promise<HRFundLedger> {
    const stored = await readStoredLedger();
    const totalsBefore = computeLedgerTotals(stored.entries);
    const amount = Math.round(
      params.items.reduce((sum, item) => sum + Number(item.net_salary || 0), 0) * 100
    ) / 100;

    if (!hasSufficientHRFunds(totalsBefore.availableBalance, amount)) {
      throw new Error(
        `Insufficient HR payroll funds. Available ₹${totalsBefore.availableBalance.toLocaleString('en-IN')}, required ₹${amount.toLocaleString('en-IN')}.`
      );
    }

    const breakdown: EmployeeBreakdownRow[] = params.items.map((item) => ({
      user_id: item.user_id || undefined,
      employee_code: item.employee_code || 'STAFF',
      employee_name: item.employee_name || 'Staff Member',
      department: item.user_id ? params.staffMeta?.[item.user_id]?.department || undefined : undefined,
      gross: Number(item.gross_salary || 0),
      deductions: Number(item.total_deductions || 0),
      net: Number(item.net_salary || 0),
    }));

    const entry: HRFundEntry = {
      id: `disb-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      kind: 'disbursement',
      amount,
      reference: params.reference.trim(),
      monthYear: params.run.month_year,
      runId: params.run.id,
      groupLabel: params.groupLabel,
      actorEmail: params.actorEmail || undefined,
      remarks: `Disbursed ${params.items.length} employee(s) for ${params.run.month_year}`,
      createdAt: new Date().toISOString(),
      employeeBreakdown: breakdown,
    };

    const nextEntries = [entry, ...stored.entries];
    await persistLedger({ ...stored, entries: nextEntries });

    await writeAuditLog({
      actorId: params.actorId,
      actorEmail: params.actorEmail,
      actorRole: params.actorRole,
      action: 'hr_fund_disbursed',
      entityId: params.run.id,
      metadata: {
        amount,
        reference: entry.reference,
        monthYear: params.run.month_year,
        employeeCount: breakdown.length,
        groupLabel: params.groupLabel || 'All Eligible Staff',
      },
    });

    const totals = computeLedgerTotals(nextEntries);
    return { ...stored, ...totals, entries: nextEntries };
  },

  async recordFailedPayment(params: {
    run: StaffPayrollRun;
    requiredAmount: number;
    availableBalance: number;
    reason: string;
    reference: string;
    actorId?: string | null;
    actorEmail?: string | null;
    actorRole?: string | null;
  }): Promise<HRFundLedger> {
    const stored = await readStoredLedger();
    const entry: HRFundEntry = {
      id: `fail-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      kind: 'failed',
      amount: Math.round(Number(params.requiredAmount || 0) * 100) / 100,
      reference: (params.reference || 'BLOCKED').trim(),
      monthYear: params.run.month_year,
      runId: params.run.id,
      actorEmail: params.actorEmail || undefined,
      remarks: `${params.reason} (Available: ₹${params.availableBalance.toLocaleString('en-IN')})`,
      createdAt: new Date().toISOString(),
    };

    const nextEntries = [entry, ...stored.entries];
    await persistLedger({ ...stored, entries: nextEntries });

    await sb.from('finance_transactions').insert({
      type: 'Payroll Failed',
      amount: entry.amount,
      department: 'Human Resources',
      description: `Blocked Payroll ${params.run.month_year} [Run:${params.run.id}] — ${entry.remarks}`,
      status: 'Rejected',
      urgency: 'high',
    });

    await writeAuditLog({
      actorId: params.actorId,
      actorEmail: params.actorEmail,
      actorRole: params.actorRole,
      action: 'hr_fund_payment_blocked',
      entityId: params.run.id,
      metadata: {
        requiredAmount: entry.amount,
        availableBalance: params.availableBalance,
        reason: params.reason,
        reference: entry.reference,
      },
    });

    const totals = computeLedgerTotals(nextEntries);
    return { ...stored, ...totals, entries: nextEntries };
  },
};
