import { useCallback, useEffect, useMemo, useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { AlertTriangle, CheckCircle2, Download, Edit3, History, Layers, Loader2, Printer, RefreshCw, Settings2, ShieldAlert, Wallet } from 'lucide-react';
import { db } from '@/services/supabase/database';
import { supabase } from '@/lib/supabase';
import { payrollService, type FinancePayrollTx, type PayrollAuditEntry, type PayrollSettings } from '@/services/payrollService';
import {
  hrPayrollFundService,
  groupPayrollItemsByStructure,
  hasSufficientHRFunds,
  type HRFundLedger,
} from '@/services/hrPayrollFundService';
import { StaffPayrollRun, StaffPayrollItem, StaffServiceRecord } from '@/types/database.types';
import { PrintablePayslip } from './PrintablePayslip';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/hooks/use-toast';
import { exportToCSV } from '@/lib/exportUtils';
import { askText } from '@/lib/dialogs';
import {
  reconcilePayrollRun,
  validateDisbursementReference,
  validatePayrollRulesInput,
} from '@/lib/payrollValidation';

const inr = (n: number | null | undefined) => `₹ ${Number(n || 0).toLocaleString('en-IN')}`;
const STATUS_STYLE: Record<string, string> = {
  Draft: 'bg-slate-100 text-slate-700',
  Approved: 'bg-blue-100 text-blue-800',
  Disbursed: 'bg-emerald-100 text-emerald-800',
  Cancelled: 'bg-rose-100 text-rose-700',
};
const lastMonths = () => {
  const out: string[] = [];
  const d = new Date();
  d.setDate(1);
  for (let i = 0; i < 12; i++) {
    out.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
    d.setMonth(d.getMonth() - 1);
  }
  return out;
};

const monthLabelFromIso = (isoMonth: string) => {
  const [y, m] = isoMonth.split('-').map(Number);
  if (!y || !m) return isoMonth;
  return new Date(y, m - 1, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
};

export function StaffPayrollEngine() {
  const { user } = useAuth();
  const { toast } = useToast();
  const role = user?.role ?? '';
  const canPrepare = ['admin', 'hr_manager', 'finance_manager'].includes(role);
  const canApprove = ['admin', 'principal', 'finance_manager'].includes(role);
  const canPay = ['admin', 'finance_manager', 'accountant'].includes(role);

  const [runs, setRuns] = useState<StaffPayrollRun[]>([]);
  const [selected, setSelected] = useState<StaffPayrollRun | null>(null);
  const [items, setItems] = useState<StaffPayrollItem[]>([]);
  const [staffRecords, setStaffRecords] = useState<StaffServiceRecord[]>([]);
  const [bankMap, setBankMap] = useState<Record<string, { bank_name: string | null; bank_account_no: string | null; bank_ifsc: string | null; pan_number: string | null; pf_uan_number: string | null }>>({});
  const [financeTxs, setFinanceTxs] = useState<FinancePayrollTx[]>([]);
  const [auditLogs, setAuditLogs] = useState<PayrollAuditEntry[]>([]);
  const [settings, setSettings] = useState<PayrollSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [month, setMonth] = useState(lastMonths()[0]);
  const [slip, setSlip] = useState<StaffPayrollItem | null>(null);
  const [slipBank, setSlipBank] = useState<{ pan_number?: string | null; pf_uan_number?: string | null; bank_account_no?: string | null; bank_ifsc?: string | null } | null>(null);

  const openSlip = async (i: StaffPayrollItem) => {
    setSlipBank(null);
    setSlip(i);
    if (i.user_id) {
      const cached = bankMap[i.user_id];
      if (cached) {
        setSlipBank(cached);
        return;
      }
      try {
        setSlipBank((await payrollService.bankRows([i.user_id]))[i.user_id] ?? null);
      } catch {
        /* not permitted: leave blank */
      }
    }
  };

  const [rulesOpen, setRulesOpen] = useState(false);
  const [rules, setRules] = useState({ epf: '', epfCeiling: '', esi: '', esiLimit: '', pt: '', lopTypes: 'LOP, Unpaid' });
  const [fundLedger, setFundLedger] = useState<HRFundLedger | null>(null);
  const [selectedGroupSig, setSelectedGroupSig] = useState<string>('ALL');
  const [editingItem, setEditingItem] = useState<StaffPayrollItem | null>(null);
  const [editAdj, setEditAdj] = useState({ special_allowance: '', tds_deduction: '', other_deductions: '' });

  const loadItems = useCallback(async (run: StaffPayrollRun | null) => {
    setSelected(run);
    if (!run) {
      setItems([]);
      setBankMap({});
      return;
    }
    const runItems = await db.getStaffPayrollItems(run.id);
    setItems(runItems);
    const uids = runItems.map((i) => i.user_id).filter(Boolean) as string[];
    if (uids.length > 0) {
      try {
        setBankMap(await payrollService.bankRows(uids));
      } catch {
        setBankMap({});
      }
    } else {
      setBankMap({});
    }
  }, []);

  const load = useCallback(
    async (keepId?: string) => {
      try {
        const [r, s, sr, ftx, audits, ledger] = await Promise.all([
          db.getStaffPayrollRuns(),
          payrollService.settings().catch(() => null),
          db.getStaffServiceRecords().catch(() => []),
          payrollService.financeTransactions().catch(() => []),
          payrollService.auditHistory().catch(() => []),
          hrPayrollFundService.getLedger().catch(() => null),
        ]);
        setRuns(r);
        setSettings(s);
        setStaffRecords(sr);
        setFinanceTxs(ftx);
        setAuditLogs(audits);
        setFundLedger(ledger);
        const pick = r.find((x) => x.id === keepId) ?? r[0] ?? null;
        await loadItems(pick);
      } finally {
        setLoading(false);
      }
    },
    [loadItems]
  );

  useEffect(() => {
    void load();
  }, [load]);

  const act = async (fn: () => Promise<any>, ok: string, keep?: string) => {
    setBusy(true);
    try {
      await fn();
      toast({ title: ok });
      await load(keep);
    } catch (e: any) {
      toast({ title: 'Not done', description: e.message, variant: 'destructive' });
    } finally {
      setBusy(false);
    }
  };

  const openRules = () => {
    setRules({
      epf: String(settings?.epf_rate_pct ?? ''),
      epfCeiling: settings?.epf_wage_ceiling != null ? String(settings.epf_wage_ceiling) : '',
      esi: String(settings?.esi_rate_pct ?? ''),
      esiLimit: settings?.esi_gross_limit != null ? String(settings.esi_gross_limit) : '',
      pt: String(settings?.professional_tax_monthly ?? ''),
      lopTypes: Array.isArray(settings?.lop_leave_types) && settings.lop_leave_types.length > 0
        ? settings.lop_leave_types.join(', ')
        : 'LOP, Unpaid',
    });
    setRulesOpen(true);
  };

  const saveRules = () => {
    const n = (v: string) => (v.trim() === '' ? null : Number(v));
    const parsed = {
      epf: n(rules.epf),
      epfCeiling: n(rules.epfCeiling),
      esi: n(rules.esi),
      esiLimit: n(rules.esiLimit),
      pt: n(rules.pt),
    };
    const err = validatePayrollRulesInput(parsed);
    if (err) {
      toast({ title: 'Invalid payroll rules', description: err, variant: 'destructive' });
      return;
    }
    const lopTypes = rules.lopTypes
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    void act(
      () =>
        payrollService.configure({
          epf: parsed.epf!,
          epfCeiling: parsed.epfCeiling,
          esi: parsed.esi!,
          esiLimit: parsed.esiLimit,
          pt: parsed.pt!,
          lopTypes: lopTypes.length > 0 ? lopTypes : ['LOP', 'Unpaid'],
        }),
      'Payroll rules saved'
    ).then(() => setRulesOpen(false));
  };

  const exportBank = async () => {
    if (!selected) return;
    try {
      const bank = await payrollService.bankRows(items.map((i) => i.user_id).filter(Boolean) as string[]);
      exportToCSV(
        `payroll-bank-advice-${selected.month_year.replace(' ', '-')}`,
        ['Employee code', 'Name', 'Bank', 'Account no.', 'IFSC', 'Net salary'],
        items.map((i) => {
          const b = i.user_id ? bank[i.user_id] : undefined;
          return [i.employee_code, i.employee_name, b?.bank_name, b?.bank_account_no, b?.bank_ifsc, i.net_salary];
        })
      );
    } catch (e: any) {
      toast({ title: 'Could not prepare the bank file', description: e.message, variant: 'destructive' });
    }
  };

  const totals = useMemo(
    () => ({
      gross: items.reduce((s, i) => s + Number(i.gross_salary || 0), 0),
      ded: items.reduce((s, i) => s + Number(i.total_deductions || 0), 0),
      net: items.reduce((s, i) => s + Number(i.net_salary || 0), 0),
    }),
    [items]
  );

  const reconciliation = useMemo(
    () => reconcilePayrollRun(selected, items, bankMap, staffRecords),
    [selected, items, bankMap, staffRecords]
  );

  const existingRunForMonth = useMemo(() => {
    const label = monthLabelFromIso(month).toLowerCase();
    return runs.find((r) => r.status !== 'Cancelled' && r.month_year.toLowerCase() === label);
  }, [runs, month]);

  const isSelectedSyncedToFinance = useMemo(() => {
    if (!selected) return false;
    const marker = `[run:${selected.id.toLowerCase()}]`;
    return financeTxs.some((tx) => (tx.description || '').toLowerCase().includes(marker));
  }, [selected, financeTxs]);

  const staffMetaMap = useMemo(() => {
    const map: Record<string, { department?: string | null; designation?: string | null }> = {};
    for (const sr of staffRecords) {
      if (sr.user_id) {
        map[sr.user_id] = { department: sr.department, designation: sr.designation };
      }
    }
    return map;
  }, [staffRecords]);

  const salaryGroups = useMemo(
    () => groupPayrollItemsByStructure(items, staffMetaMap),
    [items, staffMetaMap]
  );

  const filteredItems = useMemo(() => {
    if (selectedGroupSig === 'ALL') return items;
    return salaryGroups.find((g) => g.signature === selectedGroupSig)?.items ?? items;
  }, [items, salaryGroups, selectedGroupSig]);

  const openEditAdjustment = (item: StaffPayrollItem) => {
    setEditingItem(item);
    setEditAdj({
      special_allowance: String(item.special_allowance ?? 0),
      tds_deduction: String(item.tds_deduction ?? 0),
      other_deductions: String(item.other_deductions ?? 0),
    });
  };

  const handleSaveAdjustment = async () => {
    if (!selected || !editingItem || selected.status !== 'Draft') return;
    const special = Number(editAdj.special_allowance || 0);
    const tds = Number(editAdj.tds_deduction || 0);
    const other = Number(editAdj.other_deductions || 0);
    if ([special, tds, other].some((v) => !Number.isFinite(v) || v < 0)) {
      toast({ title: 'Invalid adjustment', description: 'Amounts must be 0 or positive.', variant: 'destructive' });
      return;
    }

    const nextGross = Math.round((Number(editingItem.basic_pay || 0) + Number(editingItem.da_amount || 0) + Number(editingItem.hra_amount || 0) + special) * 100) / 100;
    const nextDeductions = Math.round((Number(editingItem.epf_employee || 0) + Number(editingItem.esi_employee || 0) + Number(editingItem.professional_tax || 0) + tds + other + Number(editingItem.lop_deduction || 0)) * 100) / 100;
    const nextNet = Math.round((nextGross - nextDeductions) * 100) / 100;

    if (nextNet < 0) {
      toast({ title: 'Invalid adjustment', description: 'Deductions cannot exceed gross salary.', variant: 'destructive' });
      return;
    }

    await act(async () => {
      const sb = supabase as any;
      const { error: itemErr } = await sb
        .from('staff_payroll_items')
        .update({
          special_allowance: special,
          tds_deduction: tds,
          other_deductions: other,
          gross_salary: nextGross,
          total_deductions: nextDeductions,
          net_salary: nextNet,
        })
        .eq('id', editingItem.id);
      if (itemErr) throw itemErr;

      const updatedItems = items.map((x) =>
        x.id === editingItem.id
          ? { ...x, special_allowance: special, tds_deduction: tds, other_deductions: other, gross_salary: nextGross, total_deductions: nextDeductions, net_salary: nextNet }
          : x
      );
      const runGross = Math.round(updatedItems.reduce((s, x) => s + Number(x.gross_salary || 0), 0) * 100) / 100;
      const runDed = Math.round(updatedItems.reduce((s, x) => s + Number(x.total_deductions || 0), 0) * 100) / 100;
      const runNet = Math.round(updatedItems.reduce((s, x) => s + Number(x.net_salary || 0), 0) * 100) / 100;

      const { error: runErr } = await sb
        .from('staff_payroll_runs')
        .update({
          total_gross_disbursed: runGross,
          total_deductions: runDed,
          total_net_disbursed: runNet,
        })
        .eq('id', selected.id);
      if (runErr) throw runErr;

      await sb.from('audit_logs').insert({
        user_id: user?.id && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(user.id) ? user.id : null,
        user_email: user?.email || 'system@adhityan.edu',
        user_role: user?.role || 'hr_manager',
        action: 'payroll_item_adjusted',
        entity_type: 'staff_payroll_item',
        entity_id: editingItem.id,
        new_values: { employee_code: editingItem.employee_code, special_allowance: special, tds_deduction: tds, other_deductions: other, nextNet },
      });
      setEditingItem(null);
    }, `Updated adjustment for ${editingItem.employee_name}`, selected.id);
  };

  const handleDisburse = async () => {
    if (!selected) return;
    if (reconciliation.hasBlockingErrors) {
      toast({
        title: 'Reconciliation failed',
        description: reconciliation.errors[0] || 'Resolve payroll integrity errors before disbursing.',
        variant: 'destructive',
      });
      return;
    }
    const availableBalance = fundLedger?.availableBalance ?? 0;
    const requiredAmount = totals.net;
    if (!hasSufficientHRFunds(availableBalance, requiredAmount)) {
      await hrPayrollFundService.recordFailedPayment({
        run: selected,
        requiredAmount,
        availableBalance,
        reason: 'Insufficient HR payroll funds for bulk salary disbursement',
        reference: 'BLOCKED-FUNDS',
        actorId: user?.id,
        actorEmail: user?.email,
        actorRole: user?.role,
      }).catch(() => null);
      await load(selected.id);
      toast({
        title: 'Insufficient HR Payroll Funds',
        description: `Available ${inr(availableBalance)}, required ${inr(requiredAmount)}. Payment blocked & logged to Finance.`,
        variant: 'destructive',
      });
      return;
    }
    const ref = await askText('Enter the bank batch or UTR transaction reference (min 4 characters).', {
      title: 'Mark payroll as paid',
      required: true,
      minLength: 4,
      confirmLabel: 'Mark as paid & sync Finance',
    });
    if (!ref) return;

    const refErr = validateDisbursementReference(ref, runs, selected.id);
    if (refErr) {
      toast({ title: 'Invalid payment reference', description: refErr, variant: 'destructive' });
      return;
    }

    await act(
      async () => {
        await payrollService.disburse(selected.id, ref.trim());
        await payrollService.syncFinanceTransaction(selected, ref.trim());
        await hrPayrollFundService.recordDisbursement({
          run: selected,
          items,
          reference: ref.trim(),
          groupLabel: selectedGroupSig === 'ALL' ? 'All Eligible Staff' : salaryGroups.find((g) => g.signature === selectedGroupSig)?.label,
          staffMeta: staffMetaMap,
          actorId: user?.id,
          actorEmail: user?.email,
          actorRole: user?.role,
        });
      },
      `Marked as paid, debited HR Payroll A/C & synced with Finance (${ref.trim()})`,
      selected.id
    );
  };

  if (loading) {
    return (
      <div className="flex justify-center py-12">
        <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Payroll &amp; Finance Reconciliation</h2>
          <p className="text-xs text-slate-500">
            Server-verified from service records and approved leave. Draft → Approved (separation of duties) → Disbursed &amp; synced to Finance.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canPrepare && (
            <Button variant="outline" size="sm" onClick={openRules}>
              <Settings2 className="w-4 h-4 mr-1" />
              Payroll rules
            </Button>
          )}
          {canPrepare && (
            <>
              <Select value={month} onValueChange={setMonth}>
                <SelectTrigger className="h-9 w-36">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {lastMonths().map((m) => (
                    <SelectItem key={m} value={m}>
                      {m}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button
                size="sm"
                disabled={busy || !settings?.configured || Boolean(existingRunForMonth)}
                title={existingRunForMonth ? `Run already exists for ${existingRunForMonth.month_year}` : undefined}
                onClick={() =>
                  void act(async () => {
                    const r = await payrollService.createRun(month);
                    return r;
                  }, `Draft payroll prepared for ${month}`)
                }
              >
                {existingRunForMonth ? 'Already Prepared' : 'Prepare payroll'}
              </Button>
            </>
          )}
        </div>
      </div>

      {/* HR Payroll Fund Wallet (synced with Finance) */}
      <Card className="border-slate-200 bg-gradient-to-r from-slate-50 to-white">
        <CardContent className="p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Wallet className="w-4 h-4 text-indigo-600" />
              {fundLedger?.accountName || 'HR Payroll Operations A/C'}
              <Badge variant="outline" className="font-mono text-[10px]">{fundLedger?.accountNumber || 'HR-PAY-001'}</Badge>
            </div>
            {selected && selected.status !== 'Disbursed' && !hasSufficientHRFunds(fundLedger?.availableBalance ?? 0, totals.net) && (
              <Badge variant="destructive" className="text-[11px]">
                Insufficient funds for {selected.month_year} ({inr(totals.net)} required)
              </Badge>
            )}
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
            <div className="rounded-lg border bg-white p-2.5">
              <p className="text-slate-500">Allocated Funds</p>
              <p className="text-base font-bold font-mono text-slate-900">{inr(fundLedger?.allocatedTotal ?? 0)}</p>
            </div>
            <div className="rounded-lg border bg-white p-2.5">
              <p className="text-slate-500">Current Run Requirement</p>
              <p className="text-base font-bold font-mono text-indigo-700">{inr(totals.net)}</p>
            </div>
            <div className="rounded-lg border bg-white p-2.5">
              <p className="text-slate-500">Amount Spent</p>
              <p className="text-base font-bold font-mono text-slate-700">{inr(fundLedger?.spentTotal ?? 0)}</p>
            </div>
            <div className={`rounded-lg border p-2.5 ${hasSufficientHRFunds(fundLedger?.availableBalance ?? 0, totals.net || 1) ? 'bg-emerald-50 border-emerald-200' : 'bg-rose-50 border-rose-200'}`}>
              <p className="text-slate-600">Available HR Balance</p>
              <p className={`text-base font-bold font-mono ${hasSufficientHRFunds(fundLedger?.availableBalance ?? 0, totals.net || 1) ? 'text-emerald-700' : 'text-rose-700'}`}>
                {inr(fundLedger?.availableBalance ?? 0)}
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      {!settings?.configured && (
        <Card className="border-amber-300 bg-amber-50">
          <CardContent className="p-4 text-sm text-amber-900 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            Payroll rules (EPF, ESI, professional tax) have not been set for this institution, so payroll cannot be prepared.
            {canPrepare && (
              <Button size="sm" variant="outline" className="ml-2" onClick={openRules}>
                Set rules
              </Button>
            )}
          </CardContent>
        </Card>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-1">
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Payroll Runs ({runs.length})</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 max-h-[460px] overflow-y-auto">
            {runs.length === 0 ? (
              <p className="text-sm text-muted-foreground py-4 text-center">No payroll runs yet.</p>
            ) : (
              runs.map((r) => (
                <button
                  key={r.id}
                  onClick={() => void loadItems(r)}
                  className={`w-full text-left p-3 rounded-lg border transition-colors ${
                    selected?.id === r.id ? 'border-primary bg-primary/5' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-sm">{r.month_year}</span>
                    <Badge className={STATUS_STYLE[r.status] ?? ''} variant="outline">
                      {r.status}
                    </Badge>
                  </div>
                  <div className="text-xs text-slate-500 mt-1">
                    {r.total_employees} staff • Net {inr(r.total_net_disbursed)}
                  </div>
                  {(r as any).payment_reference && (
                    <div className="text-[11px] font-mono text-emerald-700 mt-0.5">
                      Ref: {(r as any).payment_reference}
                    </div>
                  )}
                </button>
              ))
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader className="pb-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <CardTitle className="text-base">{selected ? selected.month_year : 'Select a run'}</CardTitle>
                  {selected?.status === 'Disbursed' && (
                    <Badge
                      variant="outline"
                      className={
                        isSelectedSyncedToFinance
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200 text-[11px]'
                          : 'bg-amber-50 text-amber-800 border-amber-200 text-[11px]'
                      }
                    >
                      {isSelectedSyncedToFinance ? 'Synced to Finance' : 'Finance Sync Pending'}
                    </Badge>
                  )}
                </div>
                {selected && (
                  <CardDescription>
                    Gross {inr(totals.gross)} • Deductions {inr(totals.ded)} • Net {inr(totals.net)}
                    {(selected as any).payment_reference ? ` • Bank ref ${(selected as any).payment_reference}` : ''}
                  </CardDescription>
                )}
              </div>
              {selected && (
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={exportBank}
                    disabled={!items.length || !['Approved', 'Disbursed'].includes(selected.status)}
                  >
                    <Download className="w-4 h-4 mr-1" />
                    Bank advice
                  </Button>
                  {canApprove && selected.status === 'Draft' && (
                    <Button
                      size="sm"
                      disabled={busy || reconciliation.hasBlockingErrors}
                      onClick={() => void act(() => payrollService.approve(selected.id), 'Payroll approved', selected.id)}
                    >
                      Approve
                    </Button>
                  )}
                  {canPay && selected.status === 'Approved' && (
                    <Button size="sm" disabled={busy || reconciliation.hasBlockingErrors} onClick={() => void handleDisburse()}>
                      Mark as paid
                    </Button>
                  )}
                  {canPay && selected.status === 'Disbursed' && !isSelectedSyncedToFinance && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() =>
                        void act(
                          () => payrollService.syncFinanceTransaction(selected, (selected as any).payment_reference || 'MANUAL-SYNC'),
                          'Synced to Finance ledger',
                          selected.id
                        )
                      }
                    >
                      <RefreshCw className="w-3.5 h-3.5 mr-1" />
                      Sync to Finance
                    </Button>
                  )}
                  {canPrepare && ['Draft', 'Approved'].includes(selected.status) && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={async () => {
                        const reason = await askText('Reason for cancelling this run', {
                          title: 'Cancel payroll run',
                          required: true,
                          minLength: 3,
                          confirmLabel: 'Cancel run',
                          destructive: true,
                        });
                        if (reason) void act(() => payrollService.cancel(selected.id, reason), 'Run cancelled');
                      }}
                    >
                      Cancel run
                    </Button>
                  )}
                </div>
              )}
            </div>
          </CardHeader>

          <CardContent className="space-y-4">
            {/* Reconciliation & Data Integrity Banner */}
            {selected && items.length > 0 && (
              <div
                className={`rounded-lg border p-3 text-xs space-y-1.5 ${
                  reconciliation.hasBlockingErrors
                    ? 'bg-rose-50 border-rose-200 text-rose-800'
                    : reconciliation.warnings.length > 0
                      ? 'bg-amber-50 border-amber-200 text-amber-900'
                      : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                }`}
              >
                <div className="font-semibold flex items-center gap-1.5">
                  {reconciliation.hasBlockingErrors ? (
                    <>
                      <ShieldAlert className="w-4 h-4" /> Reconciliation Errors Detected
                    </>
                  ) : reconciliation.warnings.length > 0 ? (
                    <>
                      <AlertTriangle className="w-4 h-4" /> Totals Balanced • Review Warnings
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-4 h-4" /> Payroll Totals Reconciled ({items.length} staff • Net {inr(reconciliation.computedNet)})
                    </>
                  )}
                </div>
                {reconciliation.errors.map((e, idx) => (
                  <div key={idx}>• {e}</div>
                ))}
                {reconciliation.warnings.map((w, idx) => (
                  <div key={idx}>• {w}</div>
                ))}
              </div>
            )}

            {salaryGroups.length > 0 && (
              <div className="rounded-lg border bg-slate-50 p-3 space-y-2">
                <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
                  <span className="flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5 text-indigo-600" />
                    Salary Structure Groups ({salaryGroups.length})
                  </span>
                  <span className="text-[11px] font-normal text-slate-500">
                    Click a group to filter bulk-identical salary structures
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <Button
                    size="sm"
                    variant={selectedGroupSig === 'ALL' ? 'default' : 'outline'}
                    className="h-7 text-[11px]"
                    onClick={() => setSelectedGroupSig('ALL')}
                  >
                    All Staff ({items.length}) • {inr(totals.net)}
                  </Button>
                  {salaryGroups.map((g) => (
                    <Button
                      key={g.signature}
                      size="sm"
                      variant={selectedGroupSig === g.signature ? 'default' : 'outline'}
                      className="h-7 text-[11px]"
                      onClick={() => setSelectedGroupSig(g.signature)}
                    >
                      {g.employeeCount} staff • Basic {inr(g.basicPay)} • Net {inr(g.totalNet)}
                    </Button>
                  ))}
                </div>
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="text-slate-500 uppercase text-[10px]">
                  <tr className="border-b">
                    <th className="p-2 text-left">Employee</th>
                    <th className="p-2 text-right">Worked / LOP</th>
                    <th className="p-2 text-right">Gross</th>
                    <th className="p-2 text-right">Deductions</th>
                    <th className="p-2 text-right">Net</th>
                    <th className="p-2" />
                  </tr>
                </thead>
                <tbody>
                  {filteredItems.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="p-8 text-center text-slate-500">
                        {selected ? 'No lines in this run.' : 'Prepare a payroll run to begin.'}
                      </td>
                    </tr>
                  ) : (
                    filteredItems.map((i) => (
                      <tr key={i.id} className="border-b last:border-0">
                        <td className="p-2">
                          <div className="font-semibold text-slate-900">{i.employee_name}</div>
                          <div className="text-[10px] text-slate-500 font-mono">
                            {i.employee_code} • {i.department}
                          </div>
                        </td>
                        <td className="p-2 text-right">
                          {i.days_worked}/{i.days_in_month}d • <span className="text-rose-700">{i.lop_days} LOP</span>
                        </td>
                        <td className="p-2 text-right font-mono">{inr(i.gross_salary)}</td>
                        <td className="p-2 text-right font-mono text-rose-700">-{inr(i.total_deductions)}</td>
                        <td className="p-2 text-right font-mono font-bold">{inr(i.net_salary)}</td>
                        <td className="p-2 text-right space-x-1 whitespace-nowrap">
                          {selected?.status === 'Draft' && canPrepare && (
                            <Button size="sm" variant="ghost" className="h-7 text-[11px]" onClick={() => openEditAdjustment(i)}>
                              <Edit3 className="w-3 h-3 mr-1" />
                              Adjust
                            </Button>
                          )}
                          <Button size="sm" variant="outline" className="h-7 text-[11px]" onClick={() => void openSlip(i)}>
                            <Printer className="w-3 h-3 mr-1" />
                            Payslip
                          </Button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Audit Trail & Finance Payment History */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <History className="w-4 h-4 text-slate-600" />
            Payroll Audit Log &amp; Finance Sync History
          </CardTitle>
          <CardDescription>Immutable audit trail of rule changes, payroll runs, approvals, cancellations, and disbursements.</CardDescription>
        </CardHeader>
        <CardContent>
          {auditLogs.length === 0 ? (
            <p className="text-xs text-muted-foreground py-4 text-center">No payroll audit events recorded yet.</p>
          ) : (
            <div className="max-h-64 overflow-y-auto divide-y text-xs">
              {auditLogs.map((log) => (
                <div key={log.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-semibold capitalize">{log.action.replace(/_/g, ' ')}</span>
                    <span className="text-slate-500 ml-2">by {log.user_email || log.user_role || 'System'}</span>
                    {log.new_values && (
                      <span className="text-[11px] font-mono text-slate-500 ml-2">
                        {JSON.stringify(log.new_values).slice(0, 100)}
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] text-slate-400">{new Date(log.created_at).toLocaleString()}</span>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={!!slip} onOpenChange={(o) => !o && setSlip(null)}>
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto bg-white p-6 rounded-2xl">
          <DialogHeader className="print:hidden">
            <DialogTitle>Salary slip</DialogTitle>
          </DialogHeader>
          {slip && (
            <PrintablePayslip
              item={slip}
              panNumber={slipBank?.pan_number || undefined}
              uanNumber={slipBank?.pf_uan_number || undefined}
              bankAccountNo={slipBank?.bank_account_no ? `****${slipBank.bank_account_no.slice(-4)}` : undefined}
              bankIfsc={slipBank?.bank_ifsc || undefined}
              onClose={() => setSlip(null)}
            />
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={rulesOpen} onOpenChange={setRulesOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Payroll rules</DialogTitle>
          </DialogHeader>
          <p className="text-xs text-muted-foreground">
            Set these to your institution&apos;s actual statutory and policy values. Leave a ceiling/limit empty if it does not apply. Income tax (TDS) and other deductions are entered per employee on the service record.
          </p>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>EPF rate (%)</Label>
              <Input value={rules.epf} onChange={(e) => setRules({ ...rules, epf: e.target.value })} />
            </div>
            <div className="space-y-1">
              <Label>EPF wage ceiling (₹, optional)</Label>
              <Input value={rules.epfCeiling} onChange={(e) => setRules({ ...rules, epfCeiling: e.target.value })} />
            </div>
            <div className="space-y-1">
              <Label>ESI rate (%)</Label>
              <Input value={rules.esi} onChange={(e) => setRules({ ...rules, esi: e.target.value })} />
            </div>
            <div className="space-y-1">
              <Label>ESI applies up to gross (₹, optional)</Label>
              <Input value={rules.esiLimit} onChange={(e) => setRules({ ...rules, esiLimit: e.target.value })} />
            </div>
            <div className="space-y-1">
              <Label>Professional tax per month (₹)</Label>
              <Input value={rules.pt} onChange={(e) => setRules({ ...rules, pt: e.target.value })} />
            </div>
            <div className="space-y-1">
              <Label>Unpaid / LOP leave types (comma-separated)</Label>
              <Input value={rules.lopTypes} onChange={(e) => setRules({ ...rules, lopTypes: e.target.value })} placeholder="LOP, Unpaid" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRulesOpen(false)}>
              Cancel
            </Button>
            <Button onClick={saveRules} disabled={busy}>
              Save rules
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(editingItem)} onOpenChange={(o) => !o && setEditingItem(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit Permitted Payroll Adjustments</DialogTitle>
          </DialogHeader>
          {editingItem && (
            <div className="space-y-3 text-xs">
              <div className="rounded border bg-slate-50 p-2.5">
                <p className="font-semibold text-slate-900">{editingItem.employee_name} ({editingItem.employee_code})</p>
                <p className="text-slate-500">Basic {inr(editingItem.basic_pay)} • Current Net {inr(editingItem.net_salary)}</p>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div className="space-y-1">
                  <Label>Special Allowance (₹)</Label>
                  <Input
                    type="number"
                    min="0"
                    value={editAdj.special_allowance}
                    onChange={(e) => setEditAdj({ ...editAdj, special_allowance: e.target.value })}
                  />
                </div>
                <div className="space-y-1">
                  <Label>TDS Deduction (₹)</Label>
                  <Input
                    type="number"
                    min="0"
                    value={editAdj.tds_deduction}
                    onChange={(e) => setEditAdj({ ...editAdj, tds_deduction: e.target.value })}
                  />
                </div>
                <div className="space-y-1">
                  <Label>Other Deductions (₹)</Label>
                  <Input
                    type="number"
                    min="0"
                    value={editAdj.other_deductions}
                    onChange={(e) => setEditAdj({ ...editAdj, other_deductions: e.target.value })}
                  />
                </div>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditingItem(null)}>Cancel</Button>
            <Button onClick={() => void handleSaveAdjustment()} disabled={busy}>Save &amp; Recalculate</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
