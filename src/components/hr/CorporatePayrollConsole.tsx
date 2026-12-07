import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Building2,
  CheckCircle2,
  Download,
  Edit3,
  History,
  Landmark,
  Layers,
  Loader2,
  Printer,
  RefreshCw,
  RotateCcw,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/hooks/use-toast';
import { useRealtimeSubscription } from '@/hooks/useRealtimeSubscription';
import { askText } from '@/lib/dialogs';
import { exportToCSV } from '@/lib/exportUtils';
import { reconcilePayrollRun, validatePayrollRulesInput } from '@/lib/payrollValidation';
import { supabase } from '@/lib/supabase';
import {
  canInitiateTransfer,
  corporatePayoutService,
  maskAccountNumber,
  type CorporateTransferRecord,
  type PayoutGatewayStatus,
} from '@/services/corporatePayoutService';
import {
  groupPayrollItemsByStructure,
  hasSufficientHRFunds,
  hrPayrollFundService,
  type HRFundLedger,
} from '@/services/hrPayrollFundService';
import {
  payrollService,
  type BankRow,
  type PayrollAuditEntry,
  type PayrollSettings,
} from '@/services/payrollService';
import { db } from '@/services/supabase/database';
import type { StaffPayrollItem, StaffPayrollRun, StaffServiceRecord } from '@/types/database.types';
import { PrintablePayslip } from './PrintablePayslip';

const inr = (n: number | null | undefined) =>
  `₹${Math.round(Number(n || 0)).toLocaleString('en-IN')}`;

const lastMonths = () => {
  const out: string[] = [];
  const d = new Date();
  for (let i = 0; i < 12; i++) {
    const m = new Date(d.getFullYear(), d.getMonth() - i, 1);
    out.push(`${m.getFullYear()}-${String(m.getMonth() + 1).padStart(2, '0')}`);
  }
  return out;
};

const monthLabelFromIso = (iso: string) => {
  const [y, m] = iso.split('-').map(Number);
  return new Date(y, (m || 1) - 1, 1).toLocaleString('en-US', { month: 'long', year: 'numeric' });
};

/** Corporate banking-style bulk salary disbursement & bank verification console for HR. */
export function CorporatePayrollConsole() {
  const { user } = useAuth();
  const { toast } = useToast();
  const canPrepare = user?.role === 'hr_manager' || user?.role === 'admin';
  const canApprove = user?.role === 'admin' || user?.role === 'finance_manager' || user?.role === 'hr_manager';

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [runs, setRuns] = useState<StaffPayrollRun[]>([]);
  const [selected, setSelected] = useState<StaffPayrollRun | null>(null);
  const [items, setItems] = useState<StaffPayrollItem[]>([]);
  const [staffRecords, setStaffRecords] = useState<StaffServiceRecord[]>([]);
  const [bankMap, setBankMap] = useState<Record<string, BankRow>>({});
  const [settings, setSettings] = useState<PayrollSettings | null>(null);
  const [fundLedger, setFundLedger] = useState<HRFundLedger | null>(null);
  const [transfers, setTransfers] = useState<CorporateTransferRecord[]>([]);
  const [gatewayStatus, setGatewayStatus] = useState<PayoutGatewayStatus>({
    configured: false,
    provider: null,
    accountMasked: null,
  });
  const [auditLogs, setAuditLogs] = useState<PayrollAuditEntry[]>([]);

  const [month, setMonth] = useState(lastMonths()[0]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [selectedGroupSig, setSelectedGroupSig] = useState<string>('ALL');

  const [slip, setSlip] = useState<StaffPayrollItem | null>(null);
  const [slipBank, setSlipBank] = useState<BankRow | null>(null);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [rules, setRules] = useState({
    epf: '',
    epfCeiling: '',
    esi: '',
    esiLimit: '',
    pt: '',
    lopTypes: 'LOP, Unpaid',
  });
  const [editingItem, setEditingItem] = useState<StaffPayrollItem | null>(null);
  const [editAdj, setEditAdj] = useState({ special_allowance: '', tds_deduction: '', other_deductions: '' });

  const loadItems = useCallback(async (run: StaffPayrollRun | null) => {
    setSelected(run);
    setSelectedIds(new Set());
    if (!run) {
      setItems([]);
      setBankMap({});
      return;
    }
    const [runItems, runTransfers] = await Promise.all([
      db.getStaffPayrollItems(run.id),
      corporatePayoutService.getTransferRecords(run.id).catch(() => []),
    ]);
    setItems(runItems);
    setTransfers(runTransfers);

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

  const loadAll = useCallback(
    async (keepId?: string) => {
      try {
        const [r, s, sr, audits, ledger, gw] = await Promise.all([
          db.getStaffPayrollRuns(),
          payrollService.settings().catch(() => null),
          db.getStaffServiceRecords().catch(() => []),
          payrollService.auditHistory().catch(() => []),
          hrPayrollFundService.getLedger().catch(() => null),
          corporatePayoutService.checkGatewayStatus(),
        ]);
        setRuns(r);
        setSettings(s);
        setStaffRecords(sr);
        setAuditLogs(audits);
        setFundLedger(ledger);
        setGatewayStatus(gw);
        const pick = r.find((x) => x.id === keepId) ?? r[0] ?? null;
        await loadItems(pick);
      } finally {
        setLoading(false);
      }
    },
    [loadItems]
  );

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useRealtimeSubscription({ table: 'staff_payroll_runs', onChange: () => void loadAll(selected?.id) });
  useRealtimeSubscription({ table: 'staff_payroll_items', onChange: () => void loadItems(selected) });
  useRealtimeSubscription({ table: 'corporate_payroll_payouts', onChange: () => void loadItems(selected) });
  useRealtimeSubscription({ table: 'app_settings', onChange: () => void loadAll(selected?.id) });

  const transferByItem = useMemo(() => {
    const m = new Map<string, CorporateTransferRecord>();
    for (const t of transfers) m.set(t.itemId, t);
    return m;
  }, [transfers]);

  const staffMetaMap = useMemo(() => {
    const map: Record<string, { department?: string | null; designation?: string | null }> = {};
    for (const sr of staffRecords) {
      if (sr.user_id) map[sr.user_id] = { department: sr.department, designation: sr.designation };
    }
    return map;
  }, [staffRecords]);

  const salaryGroups = useMemo(
    () => groupPayrollItemsByStructure(items, staffMetaMap),
    [items, staffMetaMap]
  );

  const visibleItems = useMemo(() => {
    if (selectedGroupSig === 'ALL') return items;
    return salaryGroups.find((g) => g.signature === selectedGroupSig)?.items ?? items;
  }, [items, salaryGroups, selectedGroupSig]);

  const reconciliation = useMemo(
    () => reconcilePayrollRun(selected, items, bankMap, staffRecords),
    [selected, items, bankMap, staffRecords]
  );

  const totals = useMemo(
    () => ({
      gross: items.reduce((s, i) => s + Number(i.gross_salary || 0), 0),
      ded: items.reduce((s, i) => s + Number(i.total_deductions || 0), 0),
      net: items.reduce((s, i) => s + Number(i.net_salary || 0), 0),
      selectedNet: items
        .filter((i) => selectedIds.has(i.id))
        .reduce((s, i) => s + Number(i.net_salary || 0), 0),
    }),
    [items, selectedIds]
  );

  const existingRunForMonth = useMemo(() => {
    const label = monthLabelFromIso(month).toLowerCase();
    return runs.find((r) => r.status !== 'Cancelled' && r.month_year.toLowerCase() === label);
  }, [runs, month]);

  const act = async (fn: () => Promise<any>, okMsg: string, keepId?: string) => {
    setBusy(true);
    try {
      const res = await fn();
      const nextId = typeof res === 'string' ? res : keepId ?? selected?.id;
      toast({ title: okMsg });
      await loadAll(nextId);
    } catch (e: any) {
      toast({ title: 'Action blocked', description: e?.message || 'Operation failed', variant: 'destructive' });
    } finally {
      setBusy(false);
    }
  };

  const toggleItem = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectGroupForPayout = (sig: string) => {
    setSelectedGroupSig(sig);
    const pool = sig === 'ALL' ? items : salaryGroups.find((g) => g.signature === sig)?.items ?? [];
    const eligibleIds = pool
      .filter((i) => canInitiateTransfer(transfers, selected?.id || '', i.id).allowed)
      .map((i) => i.id);
    setSelectedIds(new Set(eligibleIds));
  };

  const handleInitiateBankTransfer = async (overrideItems?: StaffPayrollItem[]) => {
    if (!selected) return;
    const targets = overrideItems ?? items.filter((i) => selectedIds.has(i.id));
    if (targets.length === 0) {
      toast({ title: 'No employees selected', description: 'Select one or more eligible employees first.', variant: 'destructive' });
      return;
    }

    await act(async () => {
      const res = await corporatePayoutService.initiateBulkTransfers({
        run: selected,
        selectedItems: targets,
        bankMap,
        actorId: user?.id,
        actorEmail: user?.email,
        actorRole: user?.role,
      });
      if (res.failedCount > 0 && res.verifiedCount === 0 && res.initiatedCount === 0) {
        throw new Error(`${res.failedCount} transfer(s) rejected by bank API. Check row errors.`);
      }
    }, `Bank transfer submitted (${targets.length} employee(s))`, selected.id);
  };

  const handleVerifyWithBank = async (item: StaffPayrollItem, rec: CorporateTransferRecord) => {
    if (!selected) return;
    await act(async () => {
      const updated = await corporatePayoutService.verifyTransferWithBank({
        run: selected,
        item,
        record: rec,
        actorId: user?.id,
        actorEmail: user?.email,
        actorRole: user?.role,
      });
      if (updated.bankStatus === 'Failed') {
        throw new Error(updated.lastError || 'Bank reported transfer failed.');
      }
      const latest = await corporatePayoutService.getTransferRecords(selected.id);
      const allVerified =
        items.length > 0 &&
        items.every((it) => latest.find((r) => r.itemId === it.id)?.bankStatus === 'Verified');
      if (allVerified && selected.status === 'Approved') {
        const refList = latest.map((r) => r.utr || r.payoutId).filter(Boolean).slice(0, 2).join('/');
        await payrollService.disburse(selected.id, refList || `BANK-${Date.now()}`);
        await payrollService.syncFinanceTransaction(selected, refList || `BANK-${Date.now()}`);
      }
    }, `Bank status updated for ${item.employee_name}`, selected.id);
  };

  const openRules = () => {
    setRules({
      epf: String(settings?.epf_rate_pct ?? ''),
      epfCeiling: settings?.epf_wage_ceiling != null ? String(settings.epf_wage_ceiling) : '',
      esi: String(settings?.esi_rate_pct ?? ''),
      esiLimit: settings?.esi_gross_limit != null ? String(settings.esi_gross_limit) : '',
      pt: String(settings?.professional_tax_monthly ?? ''),
      lopTypes:
        Array.isArray(settings?.lop_leave_types) && settings.lop_leave_types.length > 0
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
      toast({ title: 'Invalid rules', description: err, variant: 'destructive' });
      return;
    }
    const lopTypes = rules.lopTypes.split(',').map((s) => s.trim()).filter(Boolean);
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
      'Statutory & leave rules saved'
    ).then(() => setRulesOpen(false));
  };

  const handleSaveAdjustment = async () => {
    if (!selected || !editingItem || selected.status !== 'Draft') return;
    const special = Number(editAdj.special_allowance || 0);
    const tds = Number(editAdj.tds_deduction || 0);
    const other = Number(editAdj.other_deductions || 0);
    if ([special, tds, other].some((v) => !Number.isFinite(v) || v < 0)) {
      toast({ title: 'Invalid amount', description: 'Adjustments cannot be negative.', variant: 'destructive' });
      return;
    }
    const nextGross = Math.round((Number(editingItem.basic_earned || 0) + Number(editingItem.da_earned || 0) + Number(editingItem.hra_earned || 0) + special) * 100) / 100;
    const nextDed = Math.round((Number(editingItem.epf_deduction || 0) + Number(editingItem.esi_deduction || 0) + Number(editingItem.pt_deduction || 0) + tds + other) * 100) / 100;
    const nextNet = Math.round((nextGross - nextDed) * 100) / 100;
    if (nextNet < 0) {
      toast({ title: 'Invalid net pay', description: 'Deductions exceed gross salary.', variant: 'destructive' });
      return;
    }

    await act(async () => {
      await corporatePayoutService.adjustDraftItem(editingItem.id, {
        special_allowance: special,
        tds_deduction: tds,
        other_deductions: other,
      });
      setEditingItem(null);
    }, `Adjusted salary line for ${editingItem.employee_name}`, selected.id);
  };

  const openSlip = async (i: StaffPayrollItem) => {
    setSlip(i);
    setSlipBank(i.user_id ? bankMap[i.user_id] ?? null : null);
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16">
        <Loader2 className="w-6 h-6 animate-spin text-slate-400" />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Corporate Banking Treasury Strip */}
      <div className="rounded-2xl bg-gradient-to-br from-slate-950 via-slate-900 to-indigo-950 text-white p-6 shadow-lg border border-slate-800">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs uppercase tracking-wider text-indigo-300 font-semibold">
              <Landmark className="w-4 h-4" />
              Corporate Bulk Salary Disbursement Desk
            </div>
            <h2 className="text-xl font-bold tracking-tight">
              {fundLedger?.accountName || 'HR Payroll Operations A/C'}
              <span className="ml-2 font-mono text-xs font-normal text-slate-300 bg-white/10 px-2 py-0.5 rounded">
                {fundLedger?.accountNumber || 'HR-PAY-001'}
              </span>
            </h2>
            <p className="text-xs text-slate-300">
              Bank-verified NEFT/IMPS/RTGS salary transfers with Finance treasury synchronization &amp; audit trail.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Badge
              className={
                gatewayStatus.configured
                  ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/40'
                  : 'bg-amber-500/20 text-amber-200 border border-amber-400/40'
              }
            >
              {gatewayStatus.configured ? (
                <>
                  <ShieldCheck className="w-3.5 h-3.5 mr-1.5" />
                  Bank API Connected ({gatewayStatus.accountMasked || 'RazorpayX'})
                </>
              ) : (
                <>
                  <ShieldAlert className="w-3.5 h-3.5 mr-1.5" />
                  Bank Payout API Not Configured
                </>
              )}
            </Badge>
            <Button
              size="sm"
              variant="secondary"
              className="h-8 text-xs bg-white/10 text-white hover:bg-white/20 border-0"
              onClick={() => void loadAll(selected?.id)}
            >
              <RefreshCw className="w-3.5 h-3.5 mr-1.5" />
              Sync
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mt-5">
          <div className="rounded-xl bg-white/5 border border-white/10 p-3.5">
            <p className="text-[11px] text-slate-300 flex items-center gap-1.5">
              <Wallet className="w-3.5 h-3.5 text-indigo-300" /> Allocated by Finance
            </p>
            <p className="text-lg font-bold font-mono mt-1">{inr(fundLedger?.allocatedTotal ?? 0)}</p>
          </div>
          <div className="rounded-xl bg-white/5 border border-white/10 p-3.5">
            <p className="text-[11px] text-slate-300">Active Batch Requirement</p>
            <p className="text-lg font-bold font-mono text-sky-300 mt-1">{inr(totals.net)}</p>
          </div>
          <div className="rounded-xl bg-white/5 border border-white/10 p-3.5">
            <p className="text-[11px] text-slate-300">Verified Bank Debits</p>
            <p className="text-lg font-bold font-mono text-slate-200 mt-1">{inr(fundLedger?.spentTotal ?? 0)}</p>
          </div>
          <div className="rounded-xl bg-white/10 border border-white/15 p-3.5">
            <p className="text-[11px] text-slate-200">Available Payroll Balance</p>
            <p
              className={`text-lg font-bold font-mono mt-1 ${
                hasSufficientHRFunds(fundLedger?.availableBalance ?? 0, totals.net || 1)
                  ? 'text-emerald-300'
                  : 'text-rose-300'
              }`}
            >
              {inr(fundLedger?.availableBalance ?? 0)}
            </p>
          </div>
        </div>
      </div>

      {!gatewayStatus.configured && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950 flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Corporate Banking Payout API Credentials Required for Live Transfers</p>
            <p className="text-amber-800 mt-0.5">
              Live bank transfers are strictly enforced without simulation. Configure <code className="font-mono">RAZORPAYX_KEY_ID</code>,{' '}
              <code className="font-mono">RAZORPAYX_KEY_SECRET</code>, and <code className="font-mono">RAZORPAYX_ACCOUNT_NUMBER</code> in Supabase Edge Function secrets to enable live NEFT/IMPS/RTGS disbursements.
            </p>
          </div>
        </div>
      )}

      {/* Split Corporate Banking Workbench */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Left Rail: Batch Preparation & Salary Structure Groups */}
        <div className="xl:col-span-4 space-y-4">
          <div className="rounded-xl border bg-white p-4 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">1. Prepare Payroll Batch</h3>
              {canPrepare && (
                <Button size="sm" variant="outline" className="h-7 text-xs" onClick={openRules}>
                  <Settings2 className="w-3.5 h-3.5 mr-1" />
                  Rules
                </Button>
              )}
            </div>
            {canPrepare && (
              <div className="flex gap-2">
                <Select value={month} onValueChange={setMonth}>
                  <SelectTrigger className="h-9 text-xs">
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
                  className="h-9 text-xs bg-slate-900 hover:bg-slate-800 text-white shrink-0"
                  disabled={busy || !settings?.configured || Boolean(existingRunForMonth)}
                  onClick={() =>
                    void act(() => payrollService.createRun(month), `Batch prepared for ${month}`)
                  }
                >
                  {existingRunForMonth ? 'Prepared' : 'Calculate Batch'}
                </Button>
              </div>
            )}
            <div className="space-y-1.5 max-h-[260px] overflow-y-auto pt-1">
              {runs.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => void loadItems(r)}
                  className={`w-full text-left rounded-lg border p-2.5 transition-colors ${
                    selected?.id === r.id
                      ? 'border-indigo-600 bg-indigo-50/70'
                      : 'border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-900">
                    <span>{r.month_year}</span>
                    <Badge
                      variant={
                        r.status === 'Disbursed'
                          ? 'default'
                          : r.status === 'Approved'
                          ? 'secondary'
                          : r.status === 'Cancelled'
                          ? 'destructive'
                          : 'outline'
                      }
                      className="text-[10px]"
                    >
                      {r.status}
                    </Badge>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-500 mt-1 font-mono">
                    <span>{r.total_employees} staff</span>
                    <span className="font-semibold text-slate-800">{inr(r.total_net_disbursed)}</span>
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Bulk Salary Structure Groups */}
          {salaryGroups.length > 0 && (
            <div className="rounded-xl border bg-white p-4 shadow-sm space-y-2.5">
              <div className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                <Layers className="w-4 h-4 text-indigo-600" />
                2. Bulk Salary Groups ({salaryGroups.length})
              </div>
              <p className="text-[11px] text-slate-500">
                Select a salary tier to auto-select all eligible employees in that group for bulk payout.
              </p>
              <div className="space-y-1.5">
                <Button
                  size="sm"
                  variant={selectedGroupSig === 'ALL' ? 'default' : 'outline'}
                  className="w-full justify-between h-8 text-xs"
                  onClick={() => selectGroupForPayout('ALL')}
                >
                  <span>All Eligible Staff ({items.length})</span>
                  <span className="font-mono">{inr(totals.net)}</span>
                </Button>
                {salaryGroups.map((g) => (
                  <Button
                    key={g.signature}
                    size="sm"
                    variant={selectedGroupSig === g.signature ? 'default' : 'outline'}
                    className="w-full justify-between h-8 text-xs"
                    onClick={() => selectGroupForPayout(g.signature)}
                  >
                    <span className="truncate mr-2">
                      {g.employeeCount} staff • Basic {inr(g.basicPay)}
                    </span>
                    <span className="font-mono shrink-0">{inr(g.totalNet)}</span>
                  </Button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right Main Ledger: Employee Transfers & Bank Verification */}
        <div className="xl:col-span-8 space-y-4">
          <div className="rounded-xl border bg-white p-4 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {selected ? `${selected.month_year} — Salary Transfer Ledger` : 'Select a Payroll Batch'}
                </h3>
                <p className="text-xs text-slate-500">
                  {selected
                    ? `${items.length} employees • Gross ${inr(totals.gross)} • Deductions -${inr(totals.ded)} • Net ${inr(totals.net)}`
                    : 'Prepare or select a monthly batch to review and disburse.'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {selected && selected.status === 'Draft' && canApprove && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy || reconciliation.hasBlockingErrors}
                    onClick={() =>
                      void act(() => payrollService.approve(selected.id), 'Batch approved for bank transfer', selected.id)
                    }
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 mr-1 text-emerald-600" />
                    Approve Batch
                  </Button>
                )}
                {selected && (selected.status === 'Draft' || selected.status === 'Approved') && canApprove && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="text-rose-600 border-rose-200 hover:bg-rose-50"
                    disabled={busy}
                    onClick={async () => {
                      const reason = await askText('Reason for cancelling payroll batch', {
                        title: 'Cancel Batch',
                        required: true,
                        minLength: 3,
                        destructive: true,
                      });
                      if (reason) {
                        void act(() => payrollService.cancel(selected.id, reason), 'Batch cancelled', selected.id);
                      }
                    }}
                  >
                    Cancel Batch
                  </Button>
                )}
                {selected && selected.status === 'Approved' && (
                  <>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={async () => {
                        const dateStr = await askText('Enter schedule date/time (YYYY-MM-DD HH:MM)', {
                          title: 'Schedule Payroll Batch',
                          required: true,
                          minLength: 10,
                          confirmLabel: 'Schedule',
                        });
                        if (dateStr) {
                          const parsed = new Date(dateStr);
                          if (Number.isNaN(parsed.getTime())) {
                            toast({ title: 'Invalid date', description: 'Use YYYY-MM-DD HH:MM format.', variant: 'destructive' });
                            return;
                          }
                          void act(
                            () => corporatePayoutService.schedulePayrollRun(selected.id, parsed.toISOString()),
                            `Batch scheduled for ${parsed.toLocaleString()}`,
                            selected.id
                          );
                        }
                      }}
                    >
                      Schedule
                    </Button>
                    <Button
                      size="sm"
                      className="bg-indigo-600 hover:bg-indigo-700 text-white"
                      disabled={busy || selectedIds.size === 0 || reconciliation.hasBlockingErrors}
                      onClick={() => void handleInitiateBankTransfer()}
                    >
                      <ArrowUpRight className="w-3.5 h-3.5 mr-1" />
                      Initiate Bank Transfer ({selectedIds.size} • {inr(totals.selectedNet)})
                    </Button>
                  </>
                )}
                {selected && items.length > 0 && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      exportToCSV(
                        `monthly-payroll-report-${selected.month_year.replace(' ', '-')}`,
                        [
                          'Emp Code',
                          'Name',
                          'Department',
                          'Days Worked',
                          'LOP Days',
                          'Basic',
                          'DA',
                          'HRA',
                          'Special Allowance',
                          'Gross Salary',
                          'EPF',
                          'ESI',
                          'Prof Tax',
                          'TDS',
                          'LOP Deduction',
                          'Total Deductions',
                          'Net Salary',
                          'Bank',
                          'Account',
                          'IFSC',
                          'Bank Status',
                          'Payout ID',
                          'UTR',
                        ],
                        items.map((i) => {
                          const b = i.user_id ? bankMap[i.user_id] : undefined;
                          const tr = transferByItem.get(i.id);
                          return [
                            i.employee_code,
                            i.employee_name,
                            i.department,
                            i.days_worked,
                            i.lop_days,
                            i.basic_earned,
                            i.da_earned,
                            i.hra_earned,
                            i.special_allowance,
                            i.gross_salary,
                            i.epf_deduction,
                            i.esi_deduction,
                            i.pt_deduction,
                            i.tds_deduction,
                            i.other_deductions,
                            i.total_deductions,
                            i.net_salary,
                            b?.bank_name || '',
                            maskAccountNumber(b?.bank_account_no),
                            b?.bank_ifsc || '',
                            tr?.bankStatus || 'Not Sent',
                            tr?.payoutId || '',
                            tr?.utr || '',
                          ];
                        })
                      )
                    }
                  >
                    <Download className="w-3.5 h-3.5 mr-1" />
                    Monthly Report
                  </Button>
                )}
              </div>
            </div>

            {selected && (reconciliation.hasBlockingErrors || reconciliation.warnings.length > 0) && (
              <div
                className={`rounded-lg border p-3 text-xs space-y-1 ${
                  reconciliation.hasBlockingErrors
                    ? 'border-rose-200 bg-rose-50 text-rose-900'
                    : 'border-amber-200 bg-amber-50 text-amber-900'
                }`}
              >
                {reconciliation.errors.map((e, idx) => (
                  <p key={idx} className="font-semibold">• {e}</p>
                ))}
                {reconciliation.warnings.map((w, idx) => (
                  <p key={idx}>• {w}</p>
                ))}
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-500 uppercase text-[10px] border-y">
                  <tr>
                    <th className="p-2.5 w-8">
                      <input
                        type="checkbox"
                        aria-label="Select all eligible"
                        checked={visibleItems.length > 0 && visibleItems.every((i) => selectedIds.has(i.id) || !canInitiateTransfer(transfers, selected?.id || '', i.id).allowed)}
                        onChange={(e) => {
                          if (e.target.checked) selectGroupForPayout(selectedGroupSig);
                          else setSelectedIds(new Set());
                        }}
                      />
                    </th>
                    <th className="p-2.5 text-left">Employee</th>
                    <th className="p-2.5 text-left">Beneficiary Bank</th>
                    <th className="p-2.5 text-right">Attendance</th>
                    <th className="p-2.5 text-right">Net Pay</th>
                    <th className="p-2.5 text-left">Bank Verification</th>
                    <th className="p-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleItems.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="p-8 text-center text-slate-500">
                        No payroll records in this selection.
                      </td>
                    </tr>
                  ) : (
                    visibleItems.map((i) => {
                      const bank = i.user_id ? bankMap[i.user_id] : undefined;
                      const tr = transferByItem.get(i.id);
                      const guard = canInitiateTransfer(transfers, selected?.id || '', i.id);
                      return (
                        <tr key={i.id} className="border-b last:border-0 hover:bg-slate-50/70">
                          <td className="p-2.5">
                            <input
                              type="checkbox"
                              disabled={!guard.allowed || selected?.status !== 'Approved'}
                              checked={selectedIds.has(i.id)}
                              onChange={() => toggleItem(i.id)}
                            />
                          </td>
                          <td className="p-2.5">
                            <div className="font-semibold text-slate-900">{i.employee_name}</div>
                            <div className="text-[10px] font-mono text-slate-500">
                              {i.employee_code} • {i.department}
                            </div>
                          </td>
                          <td className="p-2.5">
                            {bank?.bank_account_no && bank?.bank_ifsc ? (
                              <div className="text-[11px]">
                                <div className="font-medium text-slate-800 flex items-center gap-1">
                                  <Building2 className="w-3 h-3 text-slate-400" />
                                  {bank.bank_name || 'Bank'} • {maskAccountNumber(bank.bank_account_no)}
                                </div>
                                <div className="font-mono text-[10px] text-slate-500">{bank.bank_ifsc}</div>
                              </div>
                            ) : (
                              <span className="text-[11px] text-rose-600 font-semibold">Missing Bank/IFSC</span>
                            )}
                          </td>
                          <td className="p-2.5 text-right font-mono">
                            {i.days_worked}/{i.days_in_month}d
                            {Number(i.lop_days || 0) > 0 && (
                              <span className="block text-[10px] text-rose-600">{i.lop_days} LOP</span>
                            )}
                          </td>
                          <td className="p-2.5 text-right font-mono font-bold text-slate-900">
                            {inr(i.net_salary)}
                            <span className="block text-[10px] font-normal text-slate-500">
                              G:{inr(i.gross_salary)}
                            </span>
                          </td>
                          <td className="p-2.5">
                            {!tr ? (
                              <Badge variant="outline" className="text-[10px]">Not Initiated</Badge>
                            ) : (
                              <div className="space-y-0.5">
                                <Badge
                                  variant={
                                    tr.bankStatus === 'Verified'
                                      ? 'default'
                                      : tr.bankStatus === 'Failed'
                                      ? 'destructive'
                                      : 'secondary'
                                  }
                                  className="text-[10px]"
                                >
                                  {tr.bankStatus}
                                </Badge>
                                {(tr.utr || tr.payoutId) && (
                                  <div className="text-[10px] font-mono text-slate-500">
                                    {tr.utr ? `UTR: ${tr.utr}` : tr.payoutId}
                                  </div>
                                )}
                                {tr.lastError && (
                                  <div className="text-[10px] text-rose-600">{tr.lastError}</div>
                                )}
                              </div>
                            )}
                          </td>
                          <td className="p-2.5 text-right space-x-1 whitespace-nowrap">
                            {selected?.status === 'Draft' && canPrepare && (
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-7 text-[11px]"
                                onClick={() => {
                                  setEditingItem(i);
                                  setEditAdj({
                                    special_allowance: String(i.special_allowance ?? 0),
                                    tds_deduction: String(i.tds_deduction ?? 0),
                                    other_deductions: String(i.other_deductions ?? 0),
                                  });
                                }}
                              >
                                <Edit3 className="w-3 h-3 mr-1" />
                                Adjust
                              </Button>
                            )}
                            {tr && (tr.bankStatus === 'Queued' || tr.bankStatus === 'Processing') && (
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 text-[11px] border-indigo-200 text-indigo-700"
                                disabled={busy}
                                onClick={() => void handleVerifyWithBank(i, tr)}
                              >
                                <ShieldCheck className="w-3 h-3 mr-1" />
                                Verify Bank
                              </Button>
                            )}
                            {tr && tr.bankStatus === 'Failed' && selected?.status === 'Approved' && (
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 text-[11px] border-rose-200 text-rose-700"
                                disabled={busy}
                                onClick={() => void handleInitiateBankTransfer([i])}
                              >
                                <RotateCcw className="w-3 h-3 mr-1" />
                                Retry
                              </Button>
                            )}
                            <Button size="sm" variant="outline" className="h-7 text-[11px]" onClick={() => void openSlip(i)}>
                              <Printer className="w-3 h-3 mr-1" />
                              Payslip
                            </Button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Audit Trail */}
          <div className="rounded-xl border bg-white p-4 shadow-sm space-y-2.5">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <History className="w-4 h-4 text-slate-600" />
              Immutable Payroll &amp; Bank Audit Trail
            </div>
            {auditLogs.length === 0 ? (
              <p className="text-xs text-slate-500">No audit entries recorded yet.</p>
            ) : (
              <div className="space-y-1.5 max-h-52 overflow-y-auto">
                {auditLogs.slice(0, 15).map((log) => (
                  <div key={log.id} className="flex items-center justify-between rounded-lg border bg-slate-50/70 px-3 py-2 text-xs">
                    <div>
                      <span className="font-semibold text-slate-900">{log.action.replace(/_/g, ' ')}</span>
                      <span className="text-slate-500 ml-2">{log.actor_email || log.actor_role || 'system'}</span>
                    </div>
                    <span className="font-mono text-[10px] text-slate-400">
                      {new Date(log.created_at).toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Payslip Modal */}
      {slip && selected && (
        <PrintablePayslip
          item={slip}
          monthYear={selected.month_year}
          bank={slipBank}
          onClose={() => setSlip(null)}
        />
      )}

      {/* Rules Modal */}
      <Dialog open={rulesOpen} onOpenChange={setRulesOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Statutory &amp; Leave Rules Configuration</DialogTitle>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="space-y-1">
              <Label>EPF Rate (%)</Label>
              <Input value={rules.epf} onChange={(e) => setRules({ ...rules, epf: e.target.value })} />
            </div>
            <div className="space-y-1">
              <Label>EPF Wage Ceiling (₹)</Label>
              <Input value={rules.epfCeiling} onChange={(e) => setRules({ ...rules, epfCeiling: e.target.value })} />
            </div>
            <div className="space-y-1">
              <Label>ESI Rate (%)</Label>
              <Input value={rules.esi} onChange={(e) => setRules({ ...rules, esi: e.target.value })} />
            </div>
            <div className="space-y-1">
              <Label>ESI Gross Limit (₹)</Label>
              <Input value={rules.esiLimit} onChange={(e) => setRules({ ...rules, esiLimit: e.target.value })} />
            </div>
            <div className="space-y-1">
              <Label>Professional Tax (₹/mo)</Label>
              <Input value={rules.pt} onChange={(e) => setRules({ ...rules, pt: e.target.value })} />
            </div>
            <div className="space-y-1">
              <Label>Unpaid / LOP Leave Types</Label>
              <Input value={rules.lopTypes} onChange={(e) => setRules({ ...rules, lopTypes: e.target.value })} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRulesOpen(false)}>Cancel</Button>
            <Button onClick={saveRules} disabled={busy}>Save Rules</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit Draft Adjustment Modal */}
      <Dialog open={Boolean(editingItem)} onOpenChange={(o) => !o && setEditingItem(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Adjust Draft Salary Line</DialogTitle>
          </DialogHeader>
          {editingItem && (
            <div className="grid grid-cols-3 gap-2 text-xs">
              <div className="space-y-1">
                <Label>Special Allowance (₹)</Label>
                <Input type="number" min="0" value={editAdj.special_allowance} onChange={(e) => setEditAdj({ ...editAdj, special_allowance: e.target.value })} />
              </div>
              <div className="space-y-1">
                <Label>TDS Deduction (₹)</Label>
                <Input type="number" min="0" value={editAdj.tds_deduction} onChange={(e) => setEditAdj({ ...editAdj, tds_deduction: e.target.value })} />
              </div>
              <div className="space-y-1">
                <Label>Other Deductions (₹)</Label>
                <Input type="number" min="0" value={editAdj.other_deductions} onChange={(e) => setEditAdj({ ...editAdj, other_deductions: e.target.value })} />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditingItem(null)}>Cancel</Button>
            <Button onClick={() => void handleSaveAdjustment()} disabled={busy}>Save Adjustment</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
