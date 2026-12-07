import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUpRight,
  Building2,
  CheckCircle2,
  Landmark,
  Loader2,
  Printer,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/hooks/use-toast';
import { InstitutionName } from '@/lib/institution';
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
  type MonthlyStaffPayrollPreview,
} from '@/services/hrAttendanceLeaveService';
import { hrBankVerificationService, type StaffBankVerification } from '@/services/hrBankVerificationService';
import { hasSufficientHRFunds, hrPayrollFundService, type HRFundLedger } from '@/services/hrPayrollFundService';
import { hrPayrollRulesService, resolveEffectivePayrollRule } from '@/services/hrPayrollRulesService';
import { payrollService, type BankRow } from '@/services/payrollService';
import { db } from '@/services/supabase/database';
import type { StaffLeaveApplication, StaffPayrollItem, StaffPayrollRun, StaffServiceRecord } from '@/types/database.types';

const inr = (n: number | null | undefined) => `₹${Math.round(Number(n || 0)).toLocaleString('en-IN')}`;

const monthLabelFromIso = (iso: string) => {
  const [y, m] = iso.split('-').map(Number);
  return new Date(y, (m || 1) - 1, 1).toLocaleString('en-US', { month: 'long', year: 'numeric' });
};

export default function SalaryPaymentPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user } = useAuth();
  const { toast } = useToast();

  const initialMonth = searchParams.get('month') || new Date().toISOString().slice(0, 7);
  const preselectedParam = searchParams.get('selected') || '';

  const [month, setMonth] = useState(initialMonth);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [simulationMode, setSimulationMode] = useState(false);
  const [simulationOutcome, setSimulationOutcome] = useState<'Verified' | 'Processing' | 'Failed'>('Verified');

  const [staffRecords, setStaffRecords] = useState<StaffServiceRecord[]>([]);
  const [bankMap, setBankMap] = useState<Record<string, BankRow>>({});
  const [bankVerifications, setBankVerifications] = useState<Record<string, StaffBankVerification>>({});
  const [fundLedger, setFundLedger] = useState<HRFundLedger | null>(null);
  const [allTransfers, setAllTransfers] = useState<CorporateTransferRecord[]>([]);
  const [gatewayStatus, setGatewayStatus] = useState<PayoutGatewayStatus>({
    configured: false,
    provider: null,
    accountMasked: null,
  });
  const [employees, setEmployees] = useState<MonthlyStaffPayrollPreview[]>([]);
  const [selectedCodes, setSelectedCodes] = useState<Set<string>>(
    () => new Set(preselectedParam ? preselectedParam.split(',').filter(Boolean) : [])
  );
  const [receiptRec, setReceiptRec] = useState<CorporateTransferRecord | null>(null);

  const monthRunId = `direct-${month}`;
  const monthLabel = monthLabelFromIso(month);

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      const [s, sr, ledger, gw, allTr, lRules, att, leaves, verifs, profilesRes, rVersions] = await Promise.all([
        payrollService.settings().catch(() => null),
        db.getStaffServiceRecords().catch(() => []),
        hrPayrollFundService.getLedger().catch(() => null),
        corporatePayoutService.checkGatewayStatus(),
        corporatePayoutService.getTransferRecords().catch(() => []),
        hrAttendanceLeaveService.getLeaveDeductionRules().catch(() => DEFAULT_LEAVE_DEDUCTION_RULES),
        hrAttendanceLeaveService.getMonthlyAttendance(month).catch(() => []),
        db.getStaffLeaveApplications().catch(() => []),
        hrBankVerificationService.getAll().catch(() => ({})),
        supabase.from('profiles').select('id, name').not('role', 'in', '("student","parent")'),
        hrPayrollRulesService.getRuleVersions().catch(() => []),
      ]);

      const pMap: Record<string, string> = {};
      for (const p of profilesRes.data || []) {
        if ((p as any).id) pMap[(p as any).id] = (p as any).name || '';
      }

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

      const days = getMonthDaysCount(month);
      const effectiveRule = resolveEffectivePayrollRule(rVersions || [], `${month}-${String(days).padStart(2, '0')}`);
      const approved = (leaves || []).filter((l: StaffLeaveApplication) => l.status === 'Approved');
      const previews = (sr || [])
        .filter((r: StaffServiceRecord) => r.status === 'Active' && Number(r.basic_pay || 0) > 0)
        .map((r: StaffServiceRecord) =>
          computeMonthlyStaffPayrollPreview({
            record: r,
            employeeName: (r.user_id ? pMap[r.user_id] : '') || r.designation || r.employee_code,
            monthIso: month,
            settings: s,
            rules: lRules,
            attendanceRecords: att || [],
            approvedLeaves: approved,
            ruleVersion: effectiveRule,
          })
        );

      setStaffRecords(sr || []);
      setBankMap(bMap);
      setBankVerifications(verifs || {});
      setFundLedger(ledger);
      setGatewayStatus(gw);
      setAllTransfers(allTr || []);
      setEmployees(previews);
    } finally {
      setLoading(false);
    }
  }, [month]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const monthTransfers = useMemo(
    () => allTransfers.filter((t) => t.runId === monthRunId || t.monthYear === monthLabel),
    [allTransfers, monthRunId, monthLabel]
  );

  const transferByEmp = useMemo(() => {
    const m = new Map<string, CorporateTransferRecord>();
    for (const t of monthTransfers) m.set(t.employeeCode, t);
    return m;
  }, [monthTransfers]);

  const isBankVerified = useCallback(
    (userId?: string | null, employeeCode?: string) => {
      const key = userId || employeeCode || '';
      const verif = bankVerifications[key];
      const sr = staffRecords.find((r) => (userId && r.user_id === userId) || r.employee_code === employeeCode);
      return Boolean(verif?.verified && sr?.bank_account_no && sr?.bank_ifsc);
    },
    [bankVerifications, staffRecords]
  );

  const eligibleEmployees = useMemo(
    () =>
      employees.filter((p) => {
        const itemId = `${monthRunId}-${p.employeeCode}`;
        return (
          isBankVerified(p.userId, p.employeeCode) &&
          canInitiateTransfer(monthTransfers, monthRunId, itemId).allowed &&
          p.finalNetPayable > 0
        );
      }),
    [employees, isBankVerified, monthRunId, monthTransfers]
  );

  const selectedList = useMemo(
    () => eligibleEmployees.filter((p) => selectedCodes.has(p.employeeCode)),
    [eligibleEmployees, selectedCodes]
  );

  const selectedTotal = useMemo(
    () => selectedList.reduce((s, p) => s + p.finalNetPayable, 0),
    [selectedList]
  );

  const toVirtualRunAndItems = (list: MonthlyStaffPayrollPreview[]): { run: StaffPayrollRun; items: StaffPayrollItem[] } => {
    const run: StaffPayrollRun = {
      id: monthRunId,
      month_year: monthLabel,
      total_gross_disbursed: list.reduce((s, p) => s + p.monthlyGross, 0),
      total_deductions: list.reduce((s, p) => s + p.totalDeductions, 0),
      total_net_disbursed: list.reduce((s, p) => s + p.finalNetPayable, 0),
      total_employees: list.length,
      run_date: new Date().toISOString().slice(0, 10),
      status: 'Approved',
      created_at: new Date().toISOString(),
    };
    const items: StaffPayrollItem[] = list.map((p) => ({
      id: `${monthRunId}-${p.employeeCode}`,
      payroll_run_id: monthRunId,
      user_id: p.userId || undefined,
      employee_code: p.employeeCode,
      employee_name: p.employeeName,
      department: p.department,
      designation: p.designation,
      month_year: monthLabel,
      days_in_month: p.daysInMonth,
      days_worked: Math.max(0, p.daysInMonth - p.effectiveLopDays),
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
    }));
    return { run, items };
  };

  const executePayment = async (targets: MonthlyStaffPayrollPreview[]) => {
    if (targets.length === 0) {
      toast({ title: 'No eligible verified employees selected', variant: 'destructive' });
      return;
    }
    if (!gatewayStatus.configured && !simulationMode) {
      toast({
        title: 'Bank API Not Integrated',
        description: 'Enable Test Simulation Mode to test payments, or integrate the Bank Payout API.',
        variant: 'destructive',
      });
      return;
    }
    try {
      setBusy(true);
      const { run, items } = toVirtualRunAndItems(targets);
      const useSim = !gatewayStatus.configured && simulationMode;
      const res = useSim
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
      toast({
        title: useSim ? `[SIMULATION] Processed ${targets.length} payment(s)` : `Disbursed ${targets.length} payment(s)`,
        description: `Verified: ${res.verifiedCount}, Pending: ${res.initiatedCount}, Failed: ${res.failedCount}`,
      });
      await loadData();
    } catch (e: any) {
      toast({ title: 'Payment blocked', description: e?.message || 'Transfer failed', variant: 'destructive' });
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F4F8FE] text-slate-500 text-sm">
        <Loader2 className="w-5 h-5 animate-spin mr-2" /> Loading Salary Payment &amp; Disbursement...
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F4F8FE] p-4 sm:p-6 lg:p-8 space-y-5">
      <div className="bg-white rounded-2xl border p-5 shadow-xs flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Button variant="outline" size="sm" onClick={() => navigate(-1)} className="h-9 text-xs">
            <ArrowLeft className="w-3.5 h-3.5 mr-1.5" /> Back to HR
          </Button>
          <div>
            <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
              <Landmark className="w-5 h-5 text-[#1D61E7]" />
              Dedicated Salary Payment &amp; Disbursement ({monthLabel})
            </h1>
            <p className="text-xs text-slate-500">
              <InstitutionName /> • Verified-account disbursement, duplicate prevention, UTR tracking &amp; payment receipts
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Badge className={gatewayStatus.configured ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}>
            {gatewayStatus.configured ? (
              <><ShieldCheck className="w-3.5 h-3.5 mr-1" /> Bank API Connected</>
            ) : (
              <><ShieldAlert className="w-3.5 h-3.5 mr-1" /> Bank API Not Integrated</>
            )}
          </Badge>
          <Button variant="outline" size="sm" onClick={() => void loadData()} className="h-8 text-xs">
            <RefreshCw className="w-3.5 h-3.5 mr-1" /> Refresh
          </Button>
        </div>
      </div>

      {/* Balance & Simulation Controls */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card className="bg-white">
          <CardContent className="p-4">
            <div className="text-xs text-slate-500 flex items-center gap-1.5"><Wallet className="w-3.5 h-3.5 text-indigo-600" /> Available HR Bank Balance</div>
            <div className={`text-2xl font-black font-mono mt-1 ${hasSufficientHRFunds(fundLedger?.availableBalance ?? 0, selectedTotal || 1) ? 'text-emerald-700' : 'text-rose-700'}`}>
              {inr(fundLedger?.availableBalance ?? 0)}
            </div>
          </CardContent>
        </Card>
        <Card className="bg-white">
          <CardContent className="p-4">
            <div className="text-xs text-slate-500">Selected Payable ({selectedList.length} verified staff)</div>
            <div className="text-2xl font-black font-mono text-slate-900 mt-1">{inr(selectedTotal)}</div>
          </CardContent>
        </Card>
        <Card className="bg-white">
          <CardContent className="p-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-xs font-semibold text-slate-800">Test Simulation Mode</div>
              <div className="text-[11px] text-slate-500">For testing before Bank API integration</div>
            </div>
            <div className="flex items-center gap-2">
              {simulationMode && (
                <Select value={simulationOutcome} onValueChange={(v) => setSimulationOutcome(v as any)}>
                  <SelectTrigger className="h-8 w-32 text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Verified">Success</SelectItem>
                    <SelectItem value="Processing">Pending</SelectItem>
                    <SelectItem value="Failed">Failed</SelectItem>
                  </SelectContent>
                </Select>
              )}
              <Switch checked={simulationMode} onCheckedChange={setSimulationMode} />
            </div>
          </CardContent>
        </Card>
      </div>

      {!gatewayStatus.configured && !simulationMode && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
          <span>Bank API is not integrated yet. Live transfers are disabled until authorized Bank API integration; toggle Test Simulation Mode above to test disbursement &amp; receipts.</span>
        </div>
      )}

      {/* Payment Queue Table */}
      <Card className="bg-white">
        <CardHeader className="pb-3 border-b flex flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="text-base font-bold">Employee Payment Queue — {monthLabel}</CardTitle>
            <CardDescription className="text-xs">Only HR-verified bank accounts are eligible. Duplicate payments for already paid employees are blocked.</CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="month"
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              className="h-8 px-2 text-xs border rounded-lg"
            />
            <Button
              size="sm"
              className="h-8 text-xs bg-indigo-600 text-white"
              disabled={busy || selectedList.length === 0}
              onClick={() => void executePayment(selectedList)}
            >
              <ArrowUpRight className="w-3.5 h-3.5 mr-1" /> Pay Selected ({selectedList.length} • {inr(selectedTotal)})
            </Button>
            <Button
              size="sm"
              className="h-8 text-xs bg-emerald-600 text-white"
              disabled={busy || eligibleEmployees.length === 0}
              onClick={() => void executePayment(eligibleEmployees)}
            >
              <CheckCircle2 className="w-3.5 h-3.5 mr-1" /> Pay All Eligible ({eligibleEmployees.length})
            </Button>
          </div>
        </CardHeader>
        <CardContent className="p-0 overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-slate-500 uppercase text-[10px] border-b">
              <tr>
                <th className="p-3 w-8">
                  <input
                    type="checkbox"
                    checked={eligibleEmployees.length > 0 && eligibleEmployees.every((p) => selectedCodes.has(p.employeeCode))}
                    onChange={(e) =>
                      setSelectedCodes(e.target.checked ? new Set(eligibleEmployees.map((p) => p.employeeCode)) : new Set())
                    }
                  />
                </th>
                <th className="p-3 text-left">Employee</th>
                <th className="p-3 text-left">Verified Bank Details</th>
                <th className="p-3 text-right">Net Payable</th>
                <th className="p-3 text-left">Transaction Status &amp; Ref</th>
                <th className="p-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {employees.map((p) => {
                const bank = p.userId ? bankMap[p.userId] : undefined;
                const verified = isBankVerified(p.userId, p.employeeCode);
                const tr = transferByEmp.get(p.employeeCode);
                const itemId = `${monthRunId}-${p.employeeCode}`;
                const guard = canInitiateTransfer(monthTransfers, monthRunId, itemId);
                const eligible = verified && guard.allowed && p.finalNetPayable > 0;

                return (
                  <tr key={p.employeeCode} className="hover:bg-slate-50/70">
                    <td className="p-3">
                      <input
                        type="checkbox"
                        disabled={!eligible}
                        checked={selectedCodes.has(p.employeeCode)}
                        onChange={() =>
                          setSelectedCodes((prev) => {
                            const next = new Set(prev);
                            if (next.has(p.employeeCode)) next.delete(p.employeeCode);
                            else next.add(p.employeeCode);
                            return next;
                          })
                        }
                      />
                    </td>
                    <td className="p-3">
                      <div className="font-bold text-slate-900">{p.employeeName}</div>
                      <div className="text-[10px] font-mono text-slate-500">{p.employeeCode} • {p.department}</div>
                    </td>
                    <td className="p-3">
                      {bank?.bank_account_no ? (
                        <div className="text-[11px] space-y-0.5">
                          <div className="flex items-center gap-1 font-medium">
                            <Building2 className="w-3 h-3 text-slate-400" />
                            {bank.bank_name} • {maskAccountNumber(bank.bank_account_no)}
                          </div>
                          <div className="font-mono text-[10px] text-slate-500">
                            {bank.bank_ifsc}{' '}
                            <Badge variant="outline" className={`ml-1 text-[9px] px-1 py-0 ${verified ? 'text-emerald-700 border-emerald-300' : 'text-amber-700 border-amber-300'}`}>
                              {verified ? 'Verified' : 'Unverified'}
                            </Badge>
                          </div>
                        </div>
                      ) : (
                        <span className="text-rose-600 font-semibold">Missing Bank A/C</span>
                      )}
                    </td>
                    <td className="p-3 text-right font-mono font-bold text-emerald-700">{inr(p.finalNetPayable)}</td>
                    <td className="p-3">
                      {!tr ? (
                        <Badge variant="outline" className="text-[10px]">{verified ? 'Ready' : 'Ineligible'}</Badge>
                      ) : (
                        <div className="space-y-0.5">
                          <Badge variant={tr.bankStatus === 'Verified' ? 'default' : tr.bankStatus === 'Failed' ? 'destructive' : 'secondary'} className="text-[10px]">
                            {tr.bankStatus}
                          </Badge>
                          <div className="font-mono text-[10px] text-slate-500">
                            {tr.isSimulation && <span className="text-amber-700 font-semibold mr-1">[SIM]</span>}
                            {tr.utr ? `UTR: ${tr.utr}` : tr.payoutId}
                          </div>
                        </div>
                      )}
                    </td>
                    <td className="p-3 text-right space-x-1 whitespace-nowrap">
                      {eligible && !tr && (
                        <Button size="sm" className="h-7 text-[11px] bg-emerald-600 text-white" disabled={busy} onClick={() => void executePayment([p])}>
                          Pay
                        </Button>
                      )}
                      {tr && tr.bankStatus === 'Failed' && verified && (
                        <Button size="sm" variant="outline" className="h-7 text-[11px]" disabled={busy} onClick={() => void executePayment([p])}>
                          <RotateCcw className="w-3 h-3 mr-1" /> Retry
                        </Button>
                      )}
                      {tr && (
                        <Button size="sm" variant="outline" className="h-7 text-[11px]" onClick={() => setReceiptRec(tr)}>
                          <Printer className="w-3 h-3 mr-1" /> Receipt
                        </Button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </CardContent>
      </Card>

      {/* Printable Payment Receipt Dialog */}
      <Dialog open={Boolean(receiptRec)} onOpenChange={(o) => !o && setReceiptRec(null)}>
        <DialogContent className="max-w-md bg-white">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">Salary Payment Receipt</DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              {receiptRec?.isSimulation ? 'TEST SIMULATION RECEIPT (Not a real bank UTR)' : 'Official Salary Disbursement Receipt'}
            </DialogDescription>
          </DialogHeader>
          {receiptRec && (
            <div className="space-y-2 text-xs border rounded-xl p-4 bg-slate-50">
              <div className="flex justify-between"><span>Employee</span><strong>{receiptRec.employeeName} ({receiptRec.employeeCode})</strong></div>
              <div className="flex justify-between"><span>Month</span><span>{receiptRec.monthYear}</span></div>
              <div className="flex justify-between"><span>Bank Account</span><span className="font-mono">{receiptRec.bankAccountMasked} ({receiptRec.bankIfsc})</span></div>
              <div className="flex justify-between"><span>Amount</span><strong className="font-mono text-emerald-700">{inr(receiptRec.amount)}</strong></div>
              <div className="flex justify-between"><span>Status</span><Badge>{receiptRec.bankStatus}</Badge></div>
              <div className="flex justify-between"><span>Reference / UTR</span><span className="font-mono">{receiptRec.utr || receiptRec.payoutId}</span></div>
              <div className="flex justify-between"><span>Timestamp</span><span className="font-mono">{new Date(receiptRec.updatedAt).toLocaleString()}</span></div>
            </div>
          )}
          <DialogFooter>
            <Button size="sm" variant="outline" onClick={() => window.print()}>Print Receipt</Button>
            <Button size="sm" onClick={() => setReceiptRec(null)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
