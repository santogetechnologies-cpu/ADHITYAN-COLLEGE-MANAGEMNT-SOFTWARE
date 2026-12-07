import { supabase } from '@/lib/supabase';
import { publishAppSettingIfAdmin } from '@/lib/appSettingsClient';
import type { StaffPayrollItem, StaffPayrollRun } from '@/types/database.types';

const sb = supabase as any;
const LEDGER_SETTING_KEY = 'hr_payroll_fund_ledger';
const LOCAL_LEDGER_KEY = 'adhityan_hr_payroll_fund_ledger_v1';
const REQ_SETTING_KEY = 'hr_payroll_fund_requirements';
const LOCAL_REQ_KEY = 'adhityan_hr_payroll_fund_requirements_v1';

export interface HRPayrollRequirement {
  id: string;
  monthIso: string;
  monthYear: string;
  totalRequired: number;
  employeeCount: number;
  status: 'Submitted' | 'Funded';
  submittedBy?: string;
  submittedAt: string;
  fundedReference?: string;
  fundedAt?: string;
}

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

function readLocalLedger(): HRFundEntry[] {
  try {
    const raw = localStorage.getItem(LOCAL_LEDGER_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalLedger(entries: HRFundEntry[]): void {
  try {
    localStorage.setItem(LOCAL_LEDGER_KEY, JSON.stringify(entries.slice(0, 500)));
  } catch {
    // ignore storage quota errors
  }
}

async function readStoredLedger(): Promise<{ accountName: string; accountNumber: string; entries: HRFundEntry[] }> {
  const { data, error } = await sb
    .from('app_settings')
    .select('value')
    .eq('key', LEDGER_SETTING_KEY)
    .maybeSingle();

  let baseMeta = { ...DEFAULT_LEDGER_META };
  let baseEntries: HRFundEntry[] = [];

  if (!error && data?.value) {
    try {
      const parsed = typeof data.value === 'string' ? JSON.parse(data.value) : data.value;
      baseEntries = Array.isArray(parsed?.entries) ? parsed.entries : [];
      baseMeta = {
        accountName: parsed?.accountName || DEFAULT_LEDGER_META.accountName,
        accountNumber: parsed?.accountNumber || DEFAULT_LEDGER_META.accountNumber,
      };
    } catch {
      // ignore malformed json
    }
  }

  const localEntries = readLocalLedger();
  if (localEntries.length > 0) {
    const seenIds = new Set(baseEntries.map((e) => e.id));
    for (const le of localEntries) {
      if (!seenIds.has(le.id)) {
        seenIds.add(le.id);
        baseEntries.push(le);
      }
    }
  }

  // Merge HR Fund Allocation / Disbursement records from finance_transactions (visible to Finance & Admin)
  try {
    const { data: ftRows } = await sb
      .from('finance_transactions')
      .select('id, type, amount, description, status, created_at')
      .eq('department', 'Human Resources')
      .in('type', ['HR Fund Allocation', 'HR Payroll Disbursement'])
      .order('created_at', { ascending: false })
      .limit(200);

    if (Array.isArray(ftRows) && ftRows.length > 0) {
      const byRef = new Set(baseEntries.map((e) => e.reference));
      for (const ft of ftRows) {
        const desc = String(ft.description || '');
        const refMatch = desc.match(/Ref:\s*([^\s—]+)/i);
        const ref = refMatch ? refMatch[1] : `FT-${String(ft.id).slice(0, 8)}`;
        if (byRef.has(ref)) continue;
        byRef.add(ref);
        baseEntries.push({
          id: `ft-${ft.id}`,
          kind: ft.type === 'HR Fund Allocation' ? 'allocation' : 'disbursement',
          amount: Number(ft.amount || 0),
          reference: ref,
          remarks: desc,
          createdAt: ft.created_at || new Date().toISOString(),
        });
      }
      baseEntries.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    }
  } catch {
    // non-finance roles may not have SELECT on finance_transactions
  }

  return {
    ...baseMeta,
    entries: baseEntries,
  };
}

async function persistLedger(payload: { accountName: string; accountNumber: string; entries: HRFundEntry[] }): Promise<void> {
  writeLocalLedger(payload.entries);
  await publishAppSettingIfAdmin(
    LEDGER_SETTING_KEY,
    payload,
    'HR Payroll Operations Bank Account Fund Allocation & Disbursement Ledger'
  );
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const FINANCE_ROLES = new Set(['financier', 'finance_manager', 'accountant', 'admin', 'principal']);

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
      user_id: params.actorId && UUID_RE.test(params.actorId) ? params.actorId : null,
      user_email: params.actorEmail || 'system@adhityan.edu',
      user_role: params.actorRole || null,
      action: params.action,
      entity_type: 'hr_payroll_fund',
      entity_id: params.entityId || null,
      new_values: params.metadata || {},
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
      urgency: 'medium',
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

    if (!params.actorRole || FINANCE_ROLES.has(params.actorRole)) {
      await sb.from('finance_transactions').insert({
        type: 'HR Payroll Disbursement',
        amount,
        department: 'Human Resources',
        description: `HR Payroll Disbursement ${params.run.month_year} [Run:${params.run.id}] — Ref: ${entry.reference} — ${params.items.length} employee(s)`,
        status: 'Approved',
        urgency: 'medium',
      });
    }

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

    if (!params.actorRole || FINANCE_ROLES.has(params.actorRole)) {
      await sb.from('finance_transactions').insert({
        type: 'Payroll Failed',
        amount: entry.amount,
        department: 'Human Resources',
        description: `Blocked Payroll ${params.run.month_year} [Run:${params.run.id}] — ${entry.remarks}`,
        status: 'Rejected',
        urgency: 'high',
      });
    }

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

  async getPayrollRequirements(): Promise<HRPayrollRequirement[]> {
    let local: HRPayrollRequirement[] = [];
    try {
      const raw = localStorage.getItem(LOCAL_REQ_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) local = parsed;
      }
    } catch {
      local = [];
    }

    let remote: HRPayrollRequirement[] = [];
    try {
      const { data, error } = await sb
        .from('app_settings')
        .select('value')
        .eq('key', REQ_SETTING_KEY)
        .maybeSingle();
      if (!error && data?.value) {
        const parsed = typeof data.value === 'string' ? JSON.parse(data.value) : data.value;
        if (Array.isArray(parsed?.requirements)) remote = parsed.requirements;
      }
    } catch {
      remote = [];
    }

    const merged = new Map<string, HRPayrollRequirement>();
    for (const r of [...remote, ...local]) merged.set(r.monthIso, r);
    return Array.from(merged.values()).sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));
  },

  async submitPayrollRequirement(params: {
    monthIso: string;
    monthYear: string;
    totalRequired: number;
    employeeCount: number;
    submittedBy?: string;
  }): Promise<HRPayrollRequirement[]> {
    const amount = Math.round(Number(params.totalRequired || 0) * 100) / 100;
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new Error('Monthly payroll requirement must be greater than ₹0.');
    }
    const existing = await this.getPayrollRequirements();
    const entry: HRPayrollRequirement = {
      id: `req-${params.monthIso}`,
      monthIso: params.monthIso,
      monthYear: params.monthYear,
      totalRequired: amount,
      employeeCount: params.employeeCount,
      status: 'Submitted',
      submittedBy: params.submittedBy,
      submittedAt: new Date().toISOString(),
    };
    const next = [entry, ...existing.filter((r) => r.monthIso !== params.monthIso)];
    try {
      localStorage.setItem(LOCAL_REQ_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
    await publishAppSettingIfAdmin(REQ_SETTING_KEY, { requirements: next }, 'HR Monthly Payroll Fund Requirements');
    return next;
  },

  async markRequirementFunded(monthIso: string, reference: string): Promise<void> {
    const existing = await this.getPayrollRequirements();
    const next = existing.map((r) =>
      r.monthIso === monthIso
        ? { ...r, status: 'Funded' as const, fundedReference: reference, fundedAt: new Date().toISOString() }
        : r
    );
    try {
      localStorage.setItem(LOCAL_REQ_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
    await publishAppSettingIfAdmin(REQ_SETTING_KEY, { requirements: next }, 'HR Monthly Payroll Fund Requirements');
  },
};
