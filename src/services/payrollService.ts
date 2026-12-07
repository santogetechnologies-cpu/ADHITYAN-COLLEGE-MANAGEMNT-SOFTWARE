import { supabase } from '@/lib/supabase';
import type { StaffPayrollRun } from '@/types/database.types';

const sb: any = supabase;
const call = async (fn: string, args: Record<string, unknown>) => {
  const { data, error } = await sb.rpc(fn, args);
  if (error) throw new Error(error.message);
  if (!data?.success) throw new Error(data?.error || 'The server refused the request.');
  return data;
};

export interface PayrollSettings {
  configured: boolean;
  epf_rate_pct: number;
  epf_wage_ceiling: number | null;
  esi_rate_pct: number;
  esi_gross_limit: number | null;
  professional_tax_monthly: number;
  lop_leave_types: string[];
}

export interface PayrollAuditEntry {
  id: string;
  user_email: string;
  user_role: string | null;
  action: string;
  entity_type: string | null;
  entity_id: string | null;
  new_values: any;
  created_at: string;
}

export interface FinancePayrollTx {
  id: string;
  amount: number;
  description: string;
  status: string;
  created_at: string;
}

export const payrollService = {
  async settings(): Promise<PayrollSettings | null> {
    const { data, error } = await sb.from('payroll_settings').select('*').eq('id', true).maybeSingle();
    if (error) throw new Error(error.message);
    return data;
  },

  configure: (s: { epf: number; epfCeiling: number | null; esi: number; esiLimit: number | null; pt: number }) =>
    call('payroll_configure', { p_epf_rate: s.epf, p_epf_ceiling: s.epfCeiling, p_esi_rate: s.esi, p_esi_limit: s.esiLimit, p_pt: s.pt }),

  createRun: (month: string) => call('payroll_run_create', { p_month: month }),
  approve: (run: string) => call('payroll_run_approve', { p_run: run }),
  disburse: (run: string, reference: string) => call('payroll_run_disburse', { p_run: run, p_reference: reference }),
  cancel: (run: string, reason: string) => call('payroll_run_cancel', { p_run: run, p_reason: reason }),

  async bankRows(userIds: string[]): Promise<Record<string, { bank_name: string | null; bank_account_no: string | null; bank_ifsc: string | null; pan_number: string | null; pf_uan_number: string | null }>> {
    if (!userIds.length) return {};
    const { data, error } = await sb
      .from('staff_service_records')
      .select('user_id, bank_name, bank_account_no, bank_ifsc, pan_number, pf_uan_number')
      .in('user_id', userIds);
    if (error) throw new Error(error.message);
    return Object.fromEntries((data || []).map((r: any) => [r.user_id, r]));
  },

  async financeTransactions(): Promise<FinancePayrollTx[]> {
    const { data, error } = await sb
      .from('finance_transactions')
      .select('id, amount, description, status, created_at')
      .ilike('type', '%payroll%')
      .order('created_at', { ascending: false })
      .limit(100);
    if (error) return [];
    return data || [];
  },

  /**
   * Idempotently records a disbursed payroll run in finance_transactions
   * so Finance dashboards and Payroll runs remain 100% reconciled without duplicates.
   */
  async syncFinanceTransaction(run: StaffPayrollRun, reference: string): Promise<{ synced: boolean; duplicate: boolean }> {
    const marker = `[Run:${run.id}]`;
    const { data: existing } = await sb
      .from('finance_transactions')
      .select('id')
      .ilike('description', `%${marker}%`)
      .limit(1);

    if (Array.isArray(existing) && existing.length > 0) {
      return { synced: true, duplicate: true };
    }

    const { error } = await sb.from('finance_transactions').insert({
      type: 'Payroll',
      amount: Number(run.total_net_disbursed || 0),
      department: 'All Departments',
      description: `Payroll Run ${run.month_year} (${run.total_employees} staff) ${marker} (Ref: ${reference.trim()})`,
      status: 'Approved',
      urgency: 'high',
    });
    if (error) throw new Error(error.message || 'Failed to sync payroll transaction with Finance.');
    return { synced: true, duplicate: false };
  },

  async auditHistory(): Promise<PayrollAuditEntry[]> {
    const { data, error } = await sb
      .from('audit_logs')
      .select('id, user_email, user_role, action, entity_type, entity_id, new_values, created_at')
      .in('entity_type', ['staff_payroll_runs', 'payroll_settings', 'staff_service_records'])
      .order('created_at', { ascending: false })
      .limit(50);
    if (error) return [];
    return data || [];
  },
};
