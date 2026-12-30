import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowUpRight,
  Building2,
  CheckCircle2,
  Download,
  History,
  Landmark,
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
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/hooks/use-toast';
import { useRealtimeSubscription } from '@/hooks/useRealtimeSubscription';
import { exportToCSV } from '@/lib/exportUtils';
import { validatePayrollRulesInput } from '@/lib/payrollValidation';
import { supabase } from '@/lib/supabase';
import {
  canInitiateTransfer,
  corporatePayoutService,
  maskAccountNumber,
  type CorporateTransferRecord,
  type PayoutGatewayStatus,
} from '@/services/corporatePayoutService';
import {
  computeMonthlyStaffPayrollPreview,
  DEFAULT_LEAVE_DEDUCTION_RULES,
  getMonthDaysCount,
  hrAttendanceLeaveService,
  type LeaveDeductionRules,
  type MonthlyStaffPayrollPreview,
  type StaffAttendanceRecord,
} from '@/services/hrAttendanceLeaveService';
import {
  hrPayrollRulesService,
  resolveEffectivePayrollRule,
  type PayrollRuleVersion,
} from '@/services/hrPayrollRulesService';
import { hrBankVerificationService, type StaffBankVerification } from '@/services/hrBankVerificationService';
import {
  hasSufficientHRFunds,
  hrPayrollFundService,
  type HRFundLedger,
  type HRPayrollRequirement,
} from '@/services/hrPayrollFundService';
import {
  hrPayrollNotificationService,
  type HRPayrollHistoryEvent,
} from '@/services/hrPayrollNotificationService';
import {
  payrollService,
  type BankRow,
  type PayrollAuditEntry,
  type PayrollSettings,
} from '@/services/payrollService';
import { db } from '@/services/supabase/database';
import type { StaffLeaveApplication, StaffPayrollItem, StaffPayrollRun, StaffServiceRecord } from '@/types/database.types';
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

/** Direct Monthly Eligible Employee Salary & Transfer Console for HR. */
export function CorporatePayrollConsole() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { toast } = useToast();
  const canConfigure = user?.role === 'hr_manager' || user?.role === 'admin' || user?.role === 'finance_manager';

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [month, setMonth] = useState(lastMonths()[0]);

  const [staffRecords, setStaffRecords] = useState<StaffServiceRecord[]>([]);
  const [bankMap, setBankMap] = useState<Record<string, BankRow>>({});
  const [settings, setSettings] = useState<PayrollSettings | null>(null);
  const [fundLedger, setFundLedger] = useState<HRFundLedger | null>(null);
  const [allTransfers, setAllTransfers] = useState<CorporateTransferRecord[]>([]);
  const [leaveRules, setLeaveRules] = useState<LeaveDeductionRules>(DEFAULT_LEAVE_DEDUCTION_RULES);
  const [monthAttendance, setMonthAttendance] = useState<StaffAttendanceRecord[]>([]);
  const [approvedLeaves, setApprovedLeaves] = useState<StaffLeaveApplication[]>([]);
  const [bankVerifications, setBankVerifications] = useState<Record<string, StaffBankVerification>>({});
  const [profileNameMap, setProfileNameMap] = useState<Record<string, string>>({});
  const [auditLogs, setAuditLogs] = useState<PayrollAuditEntry[]>([]);
  const [ruleVersions, setRuleVersions] = useState<PayrollRuleVersion[]>([]);
  const [breakdownItem, setBreakdownItem] = useState<MonthlyStaffPayrollPreview | null>(null);
  const [fundRequirements, setFundRequirements] = useState<HRPayrollRequirement[]>([]);
  const [setupHistory, setSetupHistory] = useState<HRPayrollHistoryEvent[]>([]);

  const [selectedCodes, setSelectedCodes] = useState<Set<string>>(new Set());
  const [simulationMode, setSimulationMode] = useState(false);
  const [simulationOutcome, setSimulationOutcome] = useState<'Verified' | 'Processing' | 'Failed'>('Verified');
  const [historyEmpFilter, setHistoryEmpFilter] = useState<string>('ALL');
  const [gatewayStatus, setGatewayStatus] = useState<PayoutGatewayStatus>({
    configured: false,
    provider: null,
    accountMasked: null,
  });

  const [slip, setSlip] = useState<StaffPayrollItem | null>(null);
  const [slipBank, setSlipBank] = useState<BankRow | null>(null);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [rules, setRules] = useState({
    epf: '',
    epfCeiling: '',
    esi: '',
    esiLimit: '',
    pt: '',
    lopTypes: 'LOP, Loss of Pay, Unpaid',
  });

  const monthRunId = `direct-${month}`;
  const monthLabel = monthLabelFromIso(month);

  const loadAll = useCallback(async () => {
    try {
      const [s, sr, audits, ledger, gw, allTr, lRules, att, leaves, verifs, profilesRes, rVersions, reqs, histEvents] = await Promise.all([
        payrollService.settings().catch(() => null),
        db.getStaffServiceRecords().catch(() => []),
        payrollService.auditHistory().catch(() => []),
        hrPayrollFundService.getLedger().catch(() => null),
        corporatePayoutService.checkGatewayStatus(),
        corporatePayoutService.getTransferRecords().catch(() => []),
        hrAttendanceLeaveService.getLeaveDeductionRules().catch(() => DEFAULT_LEAVE_DEDUCTION_RULES),
        hrAttendanceLeaveService.getMonthlyAttendance(month).catch(() => []),
        db.getStaffLeaveApplications().catch(() => []),
        hrBankVerificationService.getAll().catch(() => ({})),
        supabase.from('profiles').select('id, name').not('role', 'in', '("student","parent")'),
        hrPayrollRulesService.getRuleVersions().catch(() => []),
        hrPayrollFundService.getPayrollRequirements().catch(() => []),
        hrPayrollNotificationService.getHistoryEvents().catch(() => []),
      ]);

      setSettings(s);
      setStaffRecords(sr || []);
      setAuditLogs(audits || []);
      setFundLedger(ledger);
      setGatewayStatus(gw);
      setAllTransfers(allTr || []);
      setLeaveRules(lRules);
      setMonthAttendance(att || []);
      setApprovedLeaves((leaves || []).filter((l: StaffLeaveApplication) => l.status === 'Approved'));
      setBankVerifications(verifs || {});
      setRuleVersions(rVersions || []);
      setFundRequirements(reqs || []);
      setSetupHistory(histEvents || []);

      const pMap: Record<string, string> = {};
      for (const p of profilesRes.data || []) {
        if ((p as any).id) pMap[(p as any).id] = (p as any).name || '';
      }
      setProfileNameMap(pMap);

      const bMap: Record<string, BankRow> = {};
      for (const rec of sr || []) {
        if (rec.user_id) {
          bMap[rec.user_id] = {
            user_id: rec.user_id,
            bank_name: rec.bank_name ?? null,
            bank_account_no: rec.bank_account_no ?? null,
            bank_ifsc: rec.bank_ifsc ?? null,
            pan_number: rec.pan_number ?? null,
            pf_uan_number: rec.pf_uan_number ?? null,
          };
        }
      }
      setBankMap(bMap);
      setSelectedCodes(new Set());
    } finally {
      setLoading(false);
    }
  }, [month]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    const onAttUpdated = (ev: Event) => {
      const detail = (ev as CustomEvent)?.detail;
      if (!detail?.monthIso || detail.monthIso === month) {
        void loadAll();
      }
    };
    window.addEventListener('adhityan:hr-attendance-updated', onAttUpdated);
    return () => window.removeEventListener('adhityan:hr-attendance-updated', onAttUpdated);
  }, [loadAll, month]);

  useRealtimeSubscription({ table: 'staff_service_records', onChange: () => void loadAll() });
  useRealtimeSubscription({ table: 'staff_leave_applications', onChange: () => void loadAll() });
  useRealtimeSubscription({ table: 'app_settings', onChange: () => void loadAll() });

  const effectiveRule = useMemo(() => {
    const days = getMonthDaysCount(month);
    const monthEndIso = `${month}-${String(days).padStart(2, '0')}`;
    return resolveEffectivePayrollRule(ruleVersions, monthEndIso);
  }, [ruleVersions, month]);

  const monthlyEmployees = useMemo<MonthlyStaffPayrollPreview[]>(() => {
    return staffRecords
      .filter((sr) => sr.status === 'Active' && Number(sr.basic_pay || 0) > 0)
      .map((sr) =>
        computeMonthlyStaffPayrollPreview({
          record: sr,
          employeeName: (sr.user_id ? profileNameMap[sr.user_id] : '') || sr.designation || sr.employee_code,
          monthIso: month,
          settings,
          rules: leaveRules,
          attendanceRecords: monthAttendance,
          approvedLeaves,
          ruleVersion: effectiveRule,
        })
      );
  }, [staffRecords, profileNameMap, month, settings, leaveRules, monthAttendance, approvedLeaves, effectiveRule]);

  const isBankVerified = useCallback(
    (userId?: string | null, employeeCode?: string) => {
      const key = userId || employeeCode || '';
      const verif = bankVerifications[key];
      const sr = staffRecords.find((r) => (userId && r.user_id === userId) || r.employee_code === employeeCode);
      const hasAcc = Boolean(sr?.bank_account_no && sr?.bank_ifsc);
      return Boolean(verif?.verified && hasAcc);
    },
    [bankVerifications, staffRecords]
  );

  const monthTransfers = useMemo(
    () => allTransfers.filter((t) => t.runId === monthRunId || t.monthYear === monthLabel),
    [allTransfers, monthRunId, monthLabel]
  );

  const transferByEmp = useMemo(() => {
    const map = new Map<string, CorporateTransferRecord>();
    for (const t of monthTransfers) {
      map.set(t.employeeCode, t);
    }
    return map;
  }, [monthTransfers]);

  const toVirtualRunAndItems = useCallback(
    (list: MonthlyStaffPayrollPreview[]): { run: StaffPayrollRun; items: StaffPayrollItem[] } => {
      const totalGross = list.reduce((s, p) => s + p.monthlyGross, 0);
      const totalDed = list.reduce((s, p) => s + p.totalDeductions, 0);
      const totalNet = list.reduce((s, p) => s + p.finalNetPayable, 0);
      const run: StaffPayrollRun = {
        id: monthRunId,
        month_year: monthLabel,
        total_gross_disbursed: totalGross,
        total_deductions: totalDed,
        total_net_disbursed: totalNet,
        total_employees: list.length,
        run_date: new Date().toISOString().slice(0, 10),
        status: 'Approved',
        created_at: new Date().toISOString(),
      };
      const items: StaffPayrollItem[] = list.map((p) => {
        const worked = Math.max(0, p.daysInMonth - p.effectiveLopDays);
        return {
          id: `${monthRunId}-${p.employeeCode}`,
          payroll_run_id: monthRunId,
          user_id: p.userId || undefined,
          employee_code: p.employeeCode,
          employee_name: p.employeeName,
          department: p.department,
          designation: p.designation,
          month_year: monthLabel,
          days_in_month: p.daysInMonth,
          days_worked: worked,
          lop_days: p.effectiveLopDays,
          basic_earned: p.basicPay,
          da_earned: p.daAmount,
          hra_earned: p.hraAmount,
          special_allowance: p.specialAllowance,
          gross_salary: p.monthlyGross,
          epf_deduction: p.epfDeduction,
          esi_deduction: p.esiDeduction,
          pt_deduction: p.ptDeduction,
          tds_deduction: p.tdsDeduction,
          other_deductions: p.otherDeductions + p.leaveAndPermissionDeduction,
          total_deductions: p.totalDeductions,
          net_salary: p.finalNetPayable,
          payslip_number: `PS-${month.replace('-', '')}-${p.employeeCode}`,
          status: 'Approved',
          created_at: new Date().toISOString(),
        };
      });
      return { run, items };
    },
    [month, monthLabel, monthRunId]
  );

  const eligibleEmployees = useMemo(
    () =>
      monthlyEmployees.filter((p) => {
        const verified = isBankVerified(p.userId, p.employeeCode);
        const itemId = `${monthRunId}-${p.employeeCode}`;
        const guard = canInitiateTransfer(monthTransfers, monthRunId, itemId);
        return verified && guard.allowed && p.finalNetPayable > 0;
      }),
    [monthlyEmployees, isBankVerified, monthRunId, monthTransfers]
  );

  const dashboardMetrics = useMemo(() => {
    const allocated = fundLedger?.allocatedTotal ?? 0;
    const paid = fundLedger?.spentTotal ?? 0;
    const remaining = fundLedger?.availableBalance ?? 0;
    const totalPayable = monthlyEmployees.reduce((s, p) => s + p.finalNetPayable, 0);
    const verifiedPaidThisMonth = monthlyEmployees
      .filter((p) => transferByEmp.get(p.employeeCode)?.bankStatus === 'Verified')
      .reduce((s, p) => s + p.finalNetPayable, 0);
    const pendingPayments = Math.max(0, totalPayable - verifiedPaidThisMonth);
    const selectedTotal = monthlyEmployees
      .filter((p) => selectedCodes.has(p.employeeCode))
      .reduce((s, p) => s + p.finalNetPayable, 0);
    return {
      allocated,
      paid,
      remaining,
      totalPayable,
      verifiedPaidThisMonth,
      pendingPayments,
      selectedTotal,
    };
  }, [fundLedger, monthlyEmployees, transferByEmp, selectedCodes]);

  const act = async (fn: () => Promise<any>, okMsg: string) => {
    setBusy(true);
    try {
      await fn();
      toast({ title: okMsg });
      await loadAll();
    } catch (e: any) {
      toast({ title: 'Action blocked', description: e?.message || 'Operation failed', variant: 'destructive' });
    } finally {
      setBusy(false);
    }
  };

  const toggleSelect = (code: string) => {
    setSelectedCodes((prev) => {
      const next = new Set(prev);
      if (next.has(code)) next.delete(code);
      else next.add(code);
      return next;
    });
  };

  const handlePayEmployees = async (overrideList?: MonthlyStaffPayrollPreview[]) => {
    const rawTargets = overrideList ?? monthlyEmployees.filter((p) => selectedCodes.has(p.employeeCode));
    const targets = rawTargets.filter((p) => {
      const itemId = `${monthRunId}-${p.employeeCode}`;
      return (
        isBankVerified(p.userId, p.employeeCode) &&
        canInitiateTransfer(monthTransfers, monthRunId, itemId).allowed &&
        p.finalNetPayable > 0
      );
    });

    if (rawTargets.length > 0 && targets.length === 0) {
      toast({
        title: 'No eligible verified accounts selected',
        description: 'Only employees with HR-Verified Bank Accounts and unpaid status can receive transfers.',
        variant: 'destructive',
      });
      return;
    }
    if (targets.length === 0) {
      toast({ title: 'Select employees first', description: 'Choose at least one eligible employee to pay.', variant: 'destructive' });
      return;
    }

    if (!gatewayStatus.configured && !simulationMode) {
      toast({
        title: 'Bank API Not Integrated',
        description: 'Enable Test Simulation Mode above to test salary transfers, or connect the Bank Payout Edge Function.',
        variant: 'destructive',
      });
      return;
    }

    const { run, items } = toVirtualRunAndItems(targets);
    const useSimulation = !gatewayStatus.configured && simulationMode;

    await act(async () => {
      const res = useSimulation
        ? await corporatePayoutService.simulateTestTransfers({
            run,
            selectedItems: items,
            bankMap,
            outcome: simulationOutcome,
            actorId: user?.id,
            actorEmail: user?.email,
            actorRole: user?.role,
          })
        : await corporatePayoutService.initiateBulkTransfers({
            run,
            selectedItems: items,
            bankMap,
            actorId: user?.id,
            actorEmail: user?.email,
            actorRole: user?.role,
          });
      if (res.failedCount > 0 && res.verifiedCount === 0 && res.initiatedCount === 0) {
        throw new Error(
          useSimulation
            ? `[SIMULATION] ${res.failedCount} simulated transfer(s) marked Failed.`
            : `${res.failedCount} transfer(s) rejected by bank API.`
        );
      }
    }, useSimulation ? `[SIMULATION] Processed ${targets.length} transfer(s) (${simulationOutcome})` : `Transferred salary to ${targets.length} employee(s)`);
  };

  const handleResolveSimPending = async (p: MonthlyStaffPayrollPreview, rec: CorporateTransferRecord, outcome: 'Verified' | 'Failed') => {
    const { run, items } = toVirtualRunAndItems([p]);
    await act(
      () =>
        corporatePayoutService.resolveSimulatedTransfer({
          run,
          item: items[0],
          record: rec,
          outcome,
          actorId: user?.id,
          actorEmail: user?.email,
          actorRole: user?.role,
        }),
      `[SIMULATION] Marked ${p.employeeCode} as ${outcome}`
    );
  };

  const handleVerifyBankStatus = async (p: MonthlyStaffPayrollPreview, rec: CorporateTransferRecord) => {
    const { run, items } = toVirtualRunAndItems([p]);
    await act(
      () =>
        corporatePayoutService.verifyTransferWithBank({
          run,
          item: items[0],
          record: rec,
          actorId: user?.id,
          actorEmail: user?.email,
          actorRole: user?.role,
        }),
      `Verified bank transfer status for ${p.employeeCode}`
    );
  };

  const openRules = () => {
    setRules({
      epf: String(settings?.epf_rate_pct ?? 12),
      epfCeiling: settings?.epf_wage_ceiling == null ? '' : String(settings.epf_wage_ceiling),
      esi: String(settings?.esi_rate_pct ?? 0.75),
      esiLimit: settings?.esi_gross_limit == null ? '' : String(settings.esi_gross_limit),
      pt: String(settings?.professional_tax_monthly ?? 200),
      lopTypes: (leaveRules.lopLeaveTypes || ['LOP', 'Loss of Pay', 'Unpaid']).join(', '),
    });
    setRulesOpen(true);
  };

  const saveRules = async () => {
    const epf = Number(rules.epf);
    const epfCeiling = rules.epfCeiling.trim() === '' ? null : Number(rules.epfCeiling);
    const esi = Number(rules.esi);
    const esiLimit = rules.esiLimit.trim() === '' ? null : Number(rules.esiLimit);
    const pt = Number(rules.pt);
    const err = validatePayrollRulesInput({ epf, epfCeiling, esi, esiLimit, pt });
    if (err) {
      toast({ title: 'Invalid rules', description: err, variant: 'destructive' });
      return;
    }
    const lopTypes = rules.lopTypes
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    await act(async () => {
      await hrAttendanceLeaveService.saveLeaveDeductionRules(
        { ...leaveRules, lopLeaveTypes: lopTypes.length ? lopTypes : ['LOP'] },
        {
          configured: true,
          epf_rate_pct: epf,
          epf_wage_ceiling: epfCeiling,
          esi_rate_pct: esi,
          esi_gross_limit: esiLimit,
          professional_tax_monthly: pt,
          lop_leave_types: lopTypes,
        }
      );
      setRulesOpen(false);
    }, 'Statutory payroll rules saved');
  };

  const openSlip = (p: MonthlyStaffPayrollPreview) => {
    const { items } = toVirtualRunAndItems([p]);
    setSlip(items[0]);
    setSlipBank(p.userId ? bankMap[p.userId] ?? null : null);
  };

  const monthlyHistorySummary = useMemo(() => {
    const byMonth = new Map<string, { monthYear: string; count: number; paid: number; failed: number }>();
    for (const t of allTransfers) {
      const m = t.monthYear || 'Other';
      const cur = byMonth.get(m) || { monthYear: m, count: 0, paid: 0, failed: 0 };
      cur.count += 1;
      if (t.bankStatus === 'Verified') cur.paid += Number(t.amount || 0);
      if (t.bankStatus === 'Failed') cur.failed += Number(t.amount || 0);
      byMonth.set(m, cur);
    }
    return Array.from(byMonth.values());
  }, [allTransfers]);

  if (loading) {
    return (
      <div className="flex items-center justify-center p-12 text-slate-500">
        <Loader2 className="w-5 h-5 animate-spin mr-2" /> Loading HR Payroll &amp; Employee Eligibility...
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Payroll Dashboard Header & KPI Strip */}
      <div className="rounded-2xl border bg-gradient-to-br from-slate-900 via-slate-800 to-indigo-950 text-white p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-indigo-300 text-xs font-semibold uppercase tracking-wider">
              <Landmark className="w-4 h-4" />
              HR Payroll Bank Account ({fundLedger?.accountNumber || 'HR-PAYROLL-01'})
            </div>
            <h2 className="text-xl font-bold tracking-tight">
              Monthly Staff Salary &amp; Disbursement
            </h2>
            <p className="text-xs text-slate-300">
              Automatically applies Daily Staff Attendance &amp; Leave/Permission Deductions to eligible verified employees.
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
                  Bank API Connected ({gatewayStatus.accountMasked || 'Live'})
                </>
              ) : (
                <>
                  <ShieldAlert className="w-3.5 h-3.5 mr-1.5" />
                  Bank Payout API Not Integrated
                </>
              )}
            </Badge>
            <Button
              size="sm"
              variant="secondary"
              className="h-8 text-xs bg-white/10 text-white hover:bg-white/20 border-0"
              onClick={() => void loadAll()}
            >
              <RefreshCw className="w-3.5 h-3.5 mr-1.5" />
              Sync
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mt-5">
          <div className="rounded-xl bg-white/5 border border-white/10 p-3.5">
            <p className="text-[11px] text-slate-300 flex items-center gap-1.5">
              <Wallet className="w-3.5 h-3.5 text-indigo-300" /> Payroll Budget Received
            </p>
            <p className="text-lg font-bold font-mono mt-1">{inr(dashboardMetrics.allocated)}</p>
          </div>
          <div className="rounded-xl bg-white/5 border border-white/10 p-3.5">
            <p className="text-[11px] text-slate-300">Total Salary Paid</p>
            <p className="text-lg font-bold font-mono text-sky-300 mt-1">{inr(dashboardMetrics.paid)}</p>
          </div>
          <div className="rounded-xl bg-white/5 border border-white/10 p-3.5">
            <p className="text-[11px] text-slate-300">Pending Payments ({monthLabel})</p>
            <p className="text-lg font-bold font-mono text-amber-300 mt-1">{inr(dashboardMetrics.pendingPayments)}</p>
          </div>
          <div className="rounded-xl bg-white/10 border border-white/15 p-3.5">
            <p className="text-[11px] text-slate-200">Remaining Bank Balance</p>
            <p
              className={`text-lg font-bold font-mono mt-1 ${
                hasSufficientHRFunds(dashboardMetrics.remaining, dashboardMetrics.pendingPayments || 1)
                  ? 'text-emerald-300'
                  : 'text-rose-300'
              }`}
            >
              {inr(dashboardMetrics.remaining)}
            </p>
          </div>
        </div>
      </div>

      {!gatewayStatus.configured && (
        <div
          className={`rounded-xl border px-4 py-3 text-xs space-y-2 ${
            simulationMode
              ? 'border-indigo-300 bg-indigo-50 text-indigo-950'
              : 'border-amber-300 bg-amber-50 text-amber-950'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className={`w-4 h-4 shrink-0 mt-0.5 ${simulationMode ? 'text-indigo-700' : 'text-amber-700'}`} />
              <div>
                <p className="font-semibold">
                  {simulationMode
                    ? 'TEST SIMULATION MODE ACTIVE — For Workflow Testing Only (No Real Bank Transfers)'
                    : 'Bank Payout API Not Integrated — Enable Test Simulation Mode to Test Transfers'}
                </p>
                <p className={simulationMode ? 'text-indigo-800 mt-0.5' : 'text-amber-800 mt-0.5'}>
                  {simulationMode
                    ? 'Simulated payouts generate SIM-TEST-* references and update HR balance & payment history for testing.'
                    : 'Actual bank transfers activate only after authorized Bank API integration.'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 shrink-0">
              {simulationMode && (
                <Select value={simulationOutcome} onValueChange={(v) => setSimulationOutcome(v as any)}>
                  <SelectTrigger className="h-8 w-40 text-xs bg-white">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Verified">Simulate: Success</SelectItem>
                    <SelectItem value="Processing">Simulate: Pending</SelectItem>
                    <SelectItem value="Failed">Simulate: Failed</SelectItem>
                  </SelectContent>
                </Select>
              )}
              <label className="flex items-center gap-2 font-semibold cursor-pointer bg-white/80 px-2.5 py-1.5 rounded-lg border">
                <Switch checked={simulationMode} onCheckedChange={setSimulationMode} />
                <span>Test Simulation Mode</span>
              </label>
            </div>
          </div>
        </div>
      )}

      {/* Full-Width Eligible Employee List & Transfer Amount */}
      <div className="rounded-xl border bg-white p-4 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-bold text-slate-900">
                {monthLabel} — Eligible Employee Salary &amp; Transfer List
              </h3>
              <Badge variant="outline" className="text-[10px] bg-blue-50 text-blue-700 border-blue-200">
                Rule: {effectiveRule.name} (Effective {effectiveRule.effectiveFrom})
              </Badge>
            </div>
            <p className="text-xs text-slate-500">
              {monthlyEmployees.length} active staff • {eligibleEmployees.length} verified &amp; ready • Total Net Payable {inr(dashboardMetrics.totalPayable)}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Select value={month} onValueChange={setMonth}>
              <SelectTrigger className="h-8 w-36 text-xs">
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

            {canConfigure && (
              <Button
                size="sm"
                variant="outline"
                className="h-8 text-xs border-indigo-200 text-indigo-700"
                disabled={busy || dashboardMetrics.totalPayable <= 0}
                onClick={() =>
                  void act(async () => {
                    await hrPayrollFundService.submitPayrollRequirement({
                      monthIso: month,
                      monthYear: monthLabel,
                      totalRequired: dashboardMetrics.totalPayable,
                      employeeCount: monthlyEmployees.length,
                      submittedBy: user?.email || 'hr_manager',
                    });
                    await hrPayrollNotificationService.recordHistoryEvent({
                      category: 'fund_request',
                      summary: `Submitted ${monthLabel} payroll requirement (${inr(dashboardMetrics.totalPayable)} for ${monthlyEmployees.length} staff) to Finance`,
                      actorEmail: user?.email || 'hr_manager',
                    });
                  }, `Submitted ${monthLabel} requirement (${inr(dashboardMetrics.totalPayable)}) to Finance`)
                }
              >
                {fundRequirements.find((r) => r.monthIso === month)?.status === 'Funded'
                  ? 'Finance Funded'
                  : fundRequirements.find((r) => r.monthIso === month)?.status === 'Submitted'
                  ? 'Resubmit to Finance'
                  : 'Submit to Finance'}
              </Button>
            )}

            <Button
              size="sm"
              variant="outline"
              className="h-8 text-xs"
              onClick={() =>
                navigate(
                  `/hr/salary-payment?month=${month}${selectedCodes.size > 0 ? `&selected=${Array.from(selectedCodes).join(',')}` : ''}`
                )
              }
            >
              Dedicated Payment Page
            </Button>

            {canConfigure && (
              <Button size="sm" variant="outline" className="h-8 text-xs" onClick={openRules}>
                <Settings2 className="w-3.5 h-3.5 mr-1" />
                Statutory Rules
              </Button>
            )}

            <Button
              size="sm"
              className="h-8 text-xs bg-indigo-600 hover:bg-indigo-700 text-white"
              disabled={busy || selectedCodes.size === 0}
              onClick={() => void handlePayEmployees()}
            >
              <ArrowUpRight className="w-3.5 h-3.5 mr-1" />
              {simulationMode && !gatewayStatus.configured ? 'Sim Pay Selected' : 'Pay Selected'} ({selectedCodes.size} • {inr(dashboardMetrics.selectedTotal)})
            </Button>

            <Button
              size="sm"
              className="h-8 text-xs bg-emerald-600 hover:bg-emerald-700 text-white"
              disabled={busy || eligibleEmployees.length === 0}
              onClick={() => void handlePayEmployees(eligibleEmployees)}
            >
              <CheckCircle2 className="w-3.5 h-3.5 mr-1" />
              {simulationMode && !gatewayStatus.configured ? 'Sim Pay All Eligible' : 'Pay All Eligible'} ({eligibleEmployees.length})
            </Button>

            {monthlyEmployees.length > 0 && (
              <Button
                size="sm"
                variant="outline"
                className="h-8 text-xs"
                onClick={() =>
                  exportToCSV(
                    `monthly-payroll-${month}`,
                    [
                      'Emp Code',
                      'Name',
                      'Department',
                      'Monthly Gross',
                      'Present',
                      'Absent/LOP',
                      'Half-day',
                      'Permission Hrs',
                      'Attendance Deduction',
                      'EPF',
                      'ESI',
                      'Prof Tax',
                      'TDS',
                      'Other Ded',
                      'Total Deductions',
                      'Transfer Amount (Net)',
                      'Bank Verified',
                      'Transfer Status',
                      'Reference',
                    ],
                    monthlyEmployees.map((p) => {
                      const tr = transferByEmp.get(p.employeeCode);
                      return [
                        p.employeeCode,
                        p.employeeName,
                        p.department,
                        p.monthlyGross,
                        p.presentDays,
                        p.effectiveLopDays,
                        p.halfDays,
                        p.permissionHours,
                        p.leaveAndPermissionDeduction,
                        p.epfDeduction,
                        p.esiDeduction,
                        p.ptDeduction,
                        p.tdsDeduction,
                        p.otherDeductions,
                        p.totalDeductions,
                        p.finalNetPayable,
                        isBankVerified(p.userId, p.employeeCode) ? 'Verified' : 'Unverified',
                        tr?.bankStatus || 'Pending',
                        tr?.utr || tr?.payoutId || '',
                      ];
                    })
                  )
                }
              >
                <Download className="w-3.5 h-3.5 mr-1" />
                Report
              </Button>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-slate-500 uppercase text-[10px] border-y">
              <tr>
                <th className="p-2.5 w-8">
                  <input
                    type="checkbox"
                    aria-label="Select all eligible"
                    checked={eligibleEmployees.length > 0 && eligibleEmployees.every((p) => selectedCodes.has(p.employeeCode))}
                    onChange={(e) => {
                      if (e.target.checked) setSelectedCodes(new Set(eligibleEmployees.map((p) => p.employeeCode)));
                      else setSelectedCodes(new Set());
                    }}
                  />
                </th>
                <th className="p-2.5 text-left">Employee</th>
                <th className="p-2.5 text-right">Monthly Gross</th>
                <th className="p-2.5 text-right">Attendance &amp; Leave Ded.</th>
                <th className="p-2.5 text-right">Other Ded.</th>
                <th className="p-2.5 text-right">Transfer Amount</th>
                <th className="p-2.5 text-left">Bank &amp; Status</th>
                <th className="p-2.5 pr-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {monthlyEmployees.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-8 text-center text-slate-500">
                    No active employees with salary setup found. Add staff in Staff Bank &amp; Salary Setup.
                  </td>
                </tr>
              ) : (
                monthlyEmployees.map((p) => {
                  const bank = p.userId ? bankMap[p.userId] : undefined;
                  const verified = isBankVerified(p.userId, p.employeeCode);
                  const tr = transferByEmp.get(p.employeeCode);
                  const itemId = `${monthRunId}-${p.employeeCode}`;
                  const guard = canInitiateTransfer(monthTransfers, monthRunId, itemId);
                  const eligible = verified && guard.allowed && p.finalNetPayable > 0;
                  const otherDed = p.epfDeduction + p.esiDeduction + p.ptDeduction + p.tdsDeduction + p.otherDeductions;

                  return (
                    <tr key={p.employeeCode} className="border-b last:border-0 hover:bg-slate-50/70">
                      <td className="p-2.5">
                        <input
                          type="checkbox"
                          disabled={!eligible}
                          checked={selectedCodes.has(p.employeeCode)}
                          onChange={() => toggleSelect(p.employeeCode)}
                        />
                      </td>
                      <td className="p-2.5">
                        <div className="font-semibold text-slate-900">{p.employeeName}</div>
                        <div className="text-[10px] font-mono text-slate-500">
                          {p.employeeCode} • {p.department}
                        </div>
                      </td>
                      <td className="p-2.5 text-right font-mono">
                        <div className="font-semibold text-slate-900">{inr(p.monthlyGross)}</div>
                        <div className="text-[10px] text-slate-500">Basic {inr(p.basicPay)}</div>
                      </td>
                      <td className="p-2.5 text-right font-mono">
                        <div className="text-rose-600 font-semibold">-{inr(p.leaveAndPermissionDeduction)}</div>
                        <div className="text-[10px] text-slate-500">
                          P:{p.presentDays}{p.onDutyDays > 0 ? ` (OD:${p.onDutyDays})` : ''} A/LOP:{p.effectiveLopDays} HD:{p.halfDays}{p.approvedPaidLeaveDays > 0 ? ` PaidL:${p.approvedPaidLeaveDays}` : ''}
                        </div>
                      </td>
                      <td className="p-2.5 text-right font-mono text-slate-700">
                        <div>-{inr(otherDed)}</div>
                        <div className="text-[10px] text-slate-400">
                          EPF:{inr(p.epfDeduction)} PT:{inr(p.ptDeduction)}
                        </div>
                      </td>
                      <td className="p-2.5 text-right font-mono font-bold text-emerald-700 text-sm">
                        {inr(p.finalNetPayable)}
                      </td>
                      <td className="p-2.5">
                        <div className="space-y-1">
                          {bank?.bank_account_no && bank?.bank_ifsc ? (
                            <div className="text-[10px] text-slate-600 flex items-center gap-1 font-mono">
                              <Building2 className="w-3 h-3 text-slate-400 shrink-0" />
                              <span>{bank.bank_name || 'Bank'} • {maskAccountNumber(bank.bank_account_no)}</span>
                            </div>
                          ) : (
                            <span className="text-[10px] text-rose-600 font-semibold">Missing Bank/IFSC</span>
                          )}
                          <div className="flex flex-wrap items-center gap-1">
                            <Badge
                              variant="outline"
                              className={`text-[9px] px-1.5 py-0 ${
                                verified ? 'text-emerald-700 border-emerald-300 bg-emerald-50' : 'text-amber-700 border-amber-300 bg-amber-50'
                              }`}
                            >
                              {verified ? 'Verified Eligible' : 'Unverified'}
                            </Badge>
                            {tr && (
                              <Badge
                                variant={tr.bankStatus === 'Verified' ? 'default' : tr.bankStatus === 'Failed' ? 'destructive' : 'secondary'}
                                className="text-[9px] px-1.5 py-0"
                              >
                                {tr.bankStatus}
                              </Badge>
                            )}
                          </div>
                          {(tr?.utr || tr?.payoutId) && (
                            <div className="text-[10px] font-mono text-slate-500">
                              {tr.isSimulation && <span className="text-amber-700 font-semibold mr-1">[SIM]</span>}
                              {tr.utr ? `UTR: ${tr.utr}` : tr.payoutId}
                            </div>
                          )}
                        </div>
                      </td>
                      <td className="p-2.5 pr-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                        {eligible && !tr && (
                          <Button
                            size="sm"
                            className="h-7 text-[11px] bg-emerald-600 hover:bg-emerald-700 text-white"
                            disabled={busy}
                            onClick={() => void handlePayEmployees([p])}
                          >
                            <ArrowUpRight className="w-3 h-3 mr-1" />
                            {simulationMode && !gatewayStatus.configured ? 'Sim Pay' : 'Pay'}
                          </Button>
                        )}
                        {tr && (tr.bankStatus === 'Queued' || tr.bankStatus === 'Processing') && !tr.isSimulation && (
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-[11px]"
                            disabled={busy}
                            onClick={() => void handleVerifyBankStatus(p, tr)}
                          >
                            Verify Bank
                          </Button>
                        )}
                        {tr && (tr.bankStatus === 'Queued' || tr.bankStatus === 'Processing') && tr.isSimulation && (
                          <>
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 text-[11px] text-emerald-700 border-emerald-300"
                              disabled={busy}
                              onClick={() => void handleResolveSimPending(p, tr, 'Verified')}
                            >
                              Sim Success
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 text-[11px] text-rose-700 border-rose-300"
                              disabled={busy}
                              onClick={() => void handleResolveSimPending(p, tr, 'Failed')}
                            >
                              Sim Fail
                            </Button>
                          </>
                        )}
                        {tr && tr.bankStatus === 'Failed' && verified && (
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-[11px]"
                            disabled={busy}
                            onClick={() => void handlePayEmployees([p])}
                          >
                            <RotateCcw className="w-3 h-3 mr-1" />
                            Retry
                          </Button>
                        )}
                        <Button size="sm" variant="outline" className="h-7 px-2.5 text-[11px]" onClick={() => setBreakdownItem(p)}>
                          Breakdown
                        </Button>
                        <Button size="sm" variant="outline" className="h-7 px-2.5 text-[11px]" onClick={() => openSlip(p)}>
                          <Printer className="w-3 h-3 mr-1" />
                          Payslip
                        </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Payment History, Monthly Reconciliation, Funds Received & Setup History */}
      <Tabs defaultValue="history" className="rounded-xl border bg-white p-4 shadow-sm space-y-3">
        <TabsList className="grid w-full grid-cols-5 h-9">
          <TabsTrigger value="history" className="text-xs">Employee History</TabsTrigger>
          <TabsTrigger value="monthly" className="text-xs">Monthly Summary</TabsTrigger>
          <TabsTrigger value="funds" className="text-xs">Funds Received</TabsTrigger>
          <TabsTrigger value="setup" className="text-xs">Setup &amp; Bank Log</TabsTrigger>
          <TabsTrigger value="audit" className="text-xs">Audit Trail</TabsTrigger>
        </TabsList>

        <TabsContent value="history" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-700">
              All Recorded Transfers ({allTransfers.length})
            </span>
            <Select value={historyEmpFilter} onValueChange={setHistoryEmpFilter}>
              <SelectTrigger className="h-8 w-56 text-xs">
                <SelectValue placeholder="All Employees" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Employees</SelectItem>
                {Array.from(new Set(allTransfers.map((t) => `${t.employeeCode}::${t.employeeName}`))).map((key) => {
                  const [code, name] = key.split('::');
                  return (
                    <SelectItem key={code} value={code}>
                      {code} · {name}
                    </SelectItem>
                  );
                })}
              </SelectContent>
            </Select>
          </div>
          {allTransfers.length === 0 ? (
            <p className="text-xs text-slate-500 py-4 text-center">No employee salary transfers recorded yet.</p>
          ) : (
            <div className="overflow-x-auto max-h-64 overflow-y-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-[10px] uppercase text-slate-500 border-y">
                  <tr>
                    <th className="p-2 text-left">Month</th>
                    <th className="p-2 text-left">Employee</th>
                    <th className="p-2 text-right">Net Paid</th>
                    <th className="p-2 text-left">Status</th>
                    <th className="p-2 text-left">UTR / Test Ref</th>
                  </tr>
                </thead>
                <tbody>
                  {allTransfers
                    .filter((t) => historyEmpFilter === 'ALL' || t.employeeCode === historyEmpFilter)
                    .slice(0, 100)
                    .map((t) => (
                      <tr key={`${t.runId}-${t.itemId}`} className="border-b last:border-0">
                        <td className="p-2">{t.monthYear || '—'}</td>
                        <td className="p-2">
                          <span className="font-medium">{t.employeeName}</span>{' '}
                          <span className="font-mono text-[10px] text-slate-500">({t.employeeCode})</span>
                        </td>
                        <td className="p-2 text-right font-mono font-semibold">{inr(t.amount)}</td>
                        <td className="p-2">
                          <Badge variant={t.bankStatus === 'Verified' ? 'default' : t.bankStatus === 'Failed' ? 'destructive' : 'secondary'} className="text-[10px]">
                            {t.bankStatus}
                          </Badge>
                        </td>
                        <td className="p-2 font-mono text-[10px] text-slate-600">
                          {t.isSimulation && <span className="text-amber-700 font-semibold mr-1">[SIM]</span>}
                          {t.utr ? `UTR: ${t.utr}` : t.payoutId || '—'}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          )}
        </TabsContent>

        <TabsContent value="monthly" className="space-y-3">
          {monthlyHistorySummary.length === 0 ? (
            <p className="text-xs text-slate-500 py-4 text-center">No monthly salary disbursements recorded yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-[10px] uppercase text-slate-500 border-y">
                  <tr>
                    <th className="p-2 text-left">Month</th>
                    <th className="p-2 text-right">Transfers</th>
                    <th className="p-2 text-right">Verified Paid</th>
                    <th className="p-2 text-right">Failed</th>
                  </tr>
                </thead>
                <tbody>
                  {monthlyHistorySummary.map((m) => (
                    <tr key={m.monthYear} className="border-b last:border-0">
                      <td className="p-2 font-medium">{m.monthYear}</td>
                      <td className="p-2 text-right font-mono">{m.count}</td>
                      <td className="p-2 text-right font-mono text-emerald-700 font-semibold">{inr(m.paid)}</td>
                      <td className="p-2 text-right font-mono text-rose-600">{inr(m.failed)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </TabsContent>

        <TabsContent value="funds" className="space-y-2.5">
          {!fundLedger || fundLedger.entries.filter((e) => e.kind === 'allocation').length === 0 ? (
            <p className="text-xs text-slate-500 py-4 text-center">No Finance fund allocations recorded yet.</p>
          ) : (
            <div className="overflow-x-auto max-h-56 overflow-y-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-[10px] uppercase text-slate-500 border-y">
                  <tr>
                    <th className="p-2 text-left">Date</th>
                    <th className="p-2 text-left">Reference</th>
                    <th className="p-2 text-left">Remarks</th>
                    <th className="p-2 text-right">Amount Credited</th>
                  </tr>
                </thead>
                <tbody>
                  {fundLedger.entries
                    .filter((e) => e.kind === 'allocation')
                    .map((e) => (
                      <tr key={e.id} className="border-b last:border-0">
                        <td className="p-2 font-mono text-[11px]">{new Date(e.createdAt).toLocaleDateString()}</td>
                        <td className="p-2 font-mono font-semibold">{e.reference}</td>
                        <td className="p-2 text-slate-600">{e.remarks || 'Finance Allocation'}</td>
                        <td className="p-2 text-right font-mono text-emerald-700 font-bold">+{inr(e.amount)}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          )}
        </TabsContent>

        <TabsContent value="setup" className="space-y-2">
          {setupHistory.length === 0 ? (
            <p className="text-xs text-slate-500 py-4 text-center">No salary setup or bank verification events recorded yet.</p>
          ) : (
            <div className="space-y-1.5 max-h-52 overflow-y-auto">
              {setupHistory.slice(0, 30).map((ev) => (
                <div key={ev.id} className="flex items-center justify-between rounded-lg border bg-slate-50/70 px-3 py-2 text-xs">
                  <div>
                    <Badge variant="outline" className="text-[10px] mr-2">{ev.category.replace('_', ' ')}</Badge>
                    <span className="font-semibold text-slate-900">{ev.employeeName || ev.employeeCode || ''}</span>{' '}
                    <span className="text-slate-600">{ev.summary}</span>
                  </div>
                  <span className="text-[10px] font-mono text-slate-400">{new Date(ev.createdAt).toLocaleString()}</span>
                </div>
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="audit" className="space-y-2.5">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <History className="w-4 h-4 text-slate-600" />
            Payroll &amp; Bank Audit Trail
          </div>
          {auditLogs.length === 0 ? (
            <p className="text-xs text-slate-500">No audit entries recorded yet.</p>
          ) : (
            <div className="space-y-1.5 max-h-52 overflow-y-auto">
              {auditLogs.slice(0, 15).map((log) => (
                <div key={log.id} className="flex items-center justify-between rounded-lg border bg-slate-50/70 px-3 py-2 text-xs">
                  <div>
                    <span className="font-semibold text-slate-900">{log.action.replace(/_/g, ' ')}</span>
                    <span className="text-slate-500 ml-2">{log.user_email || log.user_role || 'system'}</span>
                  </div>
                  <span className="text-[11px] font-mono text-slate-400">
                    {new Date(log.created_at).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </TabsContent>
      </Tabs>

      {/* Statutory Rules Dialog */}
      <Dialog open={rulesOpen} onOpenChange={setRulesOpen}>
        <DialogContent className="max-w-md bg-white">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">Statutory Payroll Deduction Rules</DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Configure EPF, ESI, Professional Tax, and LOP leave types used in monthly salary calculations.
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div>
              <Label className="text-xs">EPF Rate (%)</Label>
              <Input type="number" step="0.1" value={rules.epf} onChange={(e) => setRules({ ...rules, epf: e.target.value })} />
            </div>
            <div>
              <Label className="text-xs">EPF Wage Ceiling (₹)</Label>
              <Input type="number" value={rules.epfCeiling} onChange={(e) => setRules({ ...rules, epfCeiling: e.target.value })} placeholder="No ceiling" />
            </div>
            <div>
              <Label className="text-xs">ESI Rate (%)</Label>
              <Input type="number" step="0.05" value={rules.esi} onChange={(e) => setRules({ ...rules, esi: e.target.value })} />
            </div>
            <div>
              <Label className="text-xs">ESI Gross Limit (₹)</Label>
              <Input type="number" value={rules.esiLimit} onChange={(e) => setRules({ ...rules, esiLimit: e.target.value })} placeholder="No limit" />
            </div>
            <div>
              <Label className="text-xs">Professional Tax (₹/mo)</Label>
              <Input type="number" value={rules.pt} onChange={(e) => setRules({ ...rules, pt: e.target.value })} />
            </div>
            <div>
              <Label className="text-xs">LOP Leave Types</Label>
              <Input value={rules.lopTypes} onChange={(e) => setRules({ ...rules, lopTypes: e.target.value })} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setRulesOpen(false)}>Cancel</Button>
            <Button size="sm" disabled={busy} onClick={() => void saveRules()}>Save Rules</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(breakdownItem)} onOpenChange={(o) => !o && setBreakdownItem(null)}>
        <DialogContent className="max-w-lg bg-white">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">
              Salary &amp; Deduction Breakdown — {breakdownItem?.employeeName} ({breakdownItem?.employeeCode})
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              {monthLabel} • Applied Rule: {breakdownItem?.effectiveRuleName} (Effective {breakdownItem?.effectiveRuleDate})
            </DialogDescription>
          </DialogHeader>
          {breakdownItem && (
            <div className="space-y-3 text-xs">
              <div className="rounded-lg border bg-slate-50 p-3 space-y-1">
                <div className="font-bold text-slate-700 uppercase text-[10px]">Earnings ({breakdownItem.workingDaysDivisor}d basis)</div>
                <div className="flex justify-between"><span>Basic Pay</span><span className="font-mono">{inr(breakdownItem.basicPay)}</span></div>
                <div className="flex justify-between"><span>DA + HRA + Special Allowance</span><span className="font-mono">{inr(breakdownItem.daAmount + breakdownItem.hraAmount + breakdownItem.specialAllowance)}</span></div>
                {breakdownItem.ruleAllowance > 0 && (
                  <div className="flex justify-between"><span>Global Rule Allowance</span><span className="font-mono text-emerald-700">+{inr(breakdownItem.ruleAllowance)}</span></div>
                )}
                {breakdownItem.overtimePay > 0 && (
                  <div className="flex justify-between"><span>Overtime ({breakdownItem.overtimeHours} hrs)</span><span className="font-mono text-emerald-700">+{inr(breakdownItem.overtimePay)}</span></div>
                )}
                <div className="flex justify-between font-bold border-t pt-1"><span>Monthly Gross</span><span className="font-mono">{inr(breakdownItem.monthlyGross)}</span></div>
              </div>

              <div className="rounded-lg border bg-rose-50/40 p-3 space-y-1">
                <div className="font-bold text-rose-800 uppercase text-[10px] flex items-center justify-between">
                  <span>Attendance, Leave &amp; Statutory Deductions</span>
                  <span className="text-[10px] font-mono text-emerald-700">
                    {breakdownItem.verifiedAttendanceDays} verified day(s) • {breakdownItem.approvedPaidLeaveDays} paid leave • {breakdownItem.onDutyDays} OD
                  </span>
                </div>
                <div className="flex justify-between"><span>Full-Day Absent / LOP ({breakdownItem.effectiveLopDays} d)</span><span className="font-mono text-rose-700">-{inr(breakdownItem.fullDayDeduction)}</span></div>
                <div className="flex justify-between"><span>Half-Day ({breakdownItem.halfDays} d)</span><span className="font-mono text-rose-700">-{inr(breakdownItem.halfDayDeduction)}</span></div>
                <div className="flex justify-between"><span>Excess Permission ({breakdownItem.permissionHours} hrs logged)</span><span className="font-mono text-rose-700">-{inr(breakdownItem.permissionDeduction)}</span></div>
                <div className="flex justify-between"><span>Late Arrivals ({breakdownItem.lateCount} late)</span><span className="font-mono text-rose-700">-{inr(breakdownItem.lateDeduction)}</span></div>
                <div className="flex justify-between"><span>EPF + ESI + Prof. Tax</span><span className="font-mono text-rose-700">-{inr(breakdownItem.epfDeduction + breakdownItem.esiDeduction + breakdownItem.ptDeduction)}</span></div>
                <div className="flex justify-between"><span>TDS + Staff Other + Rule Ded.</span><span className="font-mono text-rose-700">-{inr(breakdownItem.tdsDeduction + breakdownItem.otherDeductions + breakdownItem.ruleDeduction)}</span></div>
                <div className="flex justify-between font-bold border-t pt-1"><span>Total Deductions</span><span className="font-mono text-rose-700">-{inr(breakdownItem.totalDeductions)}</span></div>
              </div>

              <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2.5 flex justify-between items-center font-bold text-sm text-emerald-900">
                <span>Final Net Payable (Transfer Amount)</span>
                <span className="font-mono">{inr(breakdownItem.finalNetPayable)}</span>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button size="sm" variant="outline" onClick={() => setBreakdownItem(null)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(slip)} onOpenChange={(o) => !o && setSlip(null)}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto bg-white">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">Employee Payslip</DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Official monthly salary slip and deduction breakdown.
            </DialogDescription>
          </DialogHeader>
          {slip && (
            <PrintablePayslip
              item={slip}
              panNumber={slipBank?.pan_number || '—'}
              uanNumber={slipBank?.pf_uan_number || '—'}
              bankAccountNo={slipBank?.bank_account_no || '—'}
              bankIfsc={slipBank?.bank_ifsc || '—'}
              onClose={() => setSlip(null)}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
