import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import type { CorporateTransferRecord, PayoutGatewayStatus } from '@/services/corporatePayoutService';
import { buildMonthlyBreakdown, type HRFundLedger } from '@/services/hrPayrollFundService';
import type { StaffPayrollRun } from '@/types/database.types';
import { AlertTriangle, Building2, CheckCircle2, Landmark, RefreshCw, ShieldAlert, ShieldCheck, Wallet } from 'lucide-react';

interface CorporateTreasuryPanelProps {
  ledger: HRFundLedger | null;
  payrollRuns: StaffPayrollRun[];
  transfers: CorporateTransferRecord[];
  gatewayStatus: PayoutGatewayStatus;
  onOpenAllocate: (suggestedAmount?: number, suggestedRef?: string) => void;
  onRefresh: () => void;
}

const inr = (n: number | null | undefined) =>
  `₹${Math.round(Number(n || 0)).toLocaleString('en-IN')}`;

/** Corporate banking-style treasury & real-time payroll reconciliation panel for Finance. */
export function CorporateTreasuryPanel({
  ledger,
  payrollRuns,
  transfers,
  gatewayStatus,
  onOpenAllocate,
  onRefresh,
}: CorporateTreasuryPanelProps) {
  const approvedRuns = payrollRuns.filter((r) => r.status === 'Approved');
  const approvedRequirement = approvedRuns.reduce((s, r) => s + Number(r.total_net_disbursed || 0), 0);
  const totalRequirement = payrollRuns
    .filter((r) => r.status === 'Draft' || r.status === 'Approved')
    .reduce((s, r) => s + Number(r.total_net_disbursed || 0), 0);
  const shortfall = Math.max(0, Math.round((approvedRequirement - (ledger?.availableBalance ?? 0)) * 100) / 100);

  const totalDeductions = payrollRuns
    .filter((r) => r.status !== 'Cancelled')
    .reduce((s, r) => s + Number(r.total_deductions || 0), 0);

  const monthlyRows = buildMonthlyBreakdown(ledger?.entries || []);
  const failedTransfers = transfers.filter((t) => t.bankStatus === 'Failed');
  const pendingTransfers = transfers.filter((t) => t.bankStatus === 'Queued' || t.bankStatus === 'Processing');
  const verifiedTransfers = transfers.filter((t) => t.bankStatus === 'Verified');

  return (
    <div className="space-y-5">
      {/* Corporate Banking Treasury Strip */}
      <div className="rounded-2xl bg-gradient-to-br from-slate-950 via-slate-900 to-indigo-950 text-white p-6 shadow-lg border border-slate-800">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs uppercase tracking-wider text-indigo-300 font-semibold">
              <Landmark className="w-4 h-4" />
              Institution Corporate Payroll Treasury
            </div>
            <h3 className="text-xl font-bold tracking-tight">
              {ledger?.accountName || 'HR Payroll Operations A/C'}
              <span className="ml-2 font-mono text-xs font-normal text-slate-300 bg-white/10 px-2 py-0.5 rounded">
                {ledger?.accountNumber || 'HR-PAY-001'}
              </span>
            </h3>
            <p className="text-xs text-slate-300">
              Real-time sync of Finance fund allocations, bank-verified employee disbursements, failed attempts &amp; remaining balance.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {gatewayStatus.bankBalanceSupported && typeof gatewayStatus.bankBalanceInr === 'number' && (
              <Badge className="bg-sky-500/20 text-sky-200 border border-sky-400/40 font-mono">
                Live Bank Bal: {inr(gatewayStatus.bankBalanceInr)}
              </Badge>
            )}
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
            <Button size="sm" variant="secondary" className="h-8 text-xs bg-white/10 text-white hover:bg-white/20 border-0" onClick={onRefresh}>
              <RefreshCw className="w-3.5 h-3.5 mr-1" />
              Refresh
            </Button>
            {approvedRequirement > 0 && (
              <Button
                size="sm"
                className="h-8 text-xs bg-emerald-600 hover:bg-emerald-500 text-white font-semibold"
                onClick={() =>
                  onOpenAllocate(
                    shortfall > 0 ? shortfall : approvedRequirement,
                    `FIN-HR-${approvedRuns[0]?.month_year?.replace(/\s+/g, '-') || 'PAYROLL'}`
                  )
                }
              >
                <Wallet className="w-3.5 h-3.5 mr-1.5" />
                Transfer Approved ({inr(shortfall > 0 ? shortfall : approvedRequirement)})
              </Button>
            )}
            <Button size="sm" className="h-8 text-xs bg-indigo-500 hover:bg-indigo-400 text-white font-semibold" onClick={() => onOpenAllocate()}>
              <Wallet className="w-3.5 h-3.5 mr-1.5" />
              Allocate Salary Funds
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-2.5 mt-5">
          <div className="rounded-xl bg-white/5 border border-white/10 p-3">
            <p className="text-[11px] text-slate-300">Total Allocated</p>
            <p className="text-base font-bold font-mono mt-1">{inr(ledger?.allocatedTotal)}</p>
          </div>
          <div className="rounded-xl bg-white/5 border border-white/10 p-3">
            <p className="text-[11px] text-slate-300">Total Required</p>
            <p className="text-base font-bold font-mono text-sky-300 mt-1">{inr(totalRequirement)}</p>
          </div>
          <div className="rounded-xl bg-white/5 border border-white/10 p-3">
            <p className="text-[11px] text-slate-300">Amount Paid</p>
            <p className="text-base font-bold font-mono text-emerald-300 mt-1">{inr(ledger?.spentTotal)}</p>
          </div>
          <div className="rounded-xl bg-white/5 border border-white/10 p-3">
            <p className="text-[11px] text-slate-300">Pending Bank</p>
            <p className="text-base font-bold font-mono text-amber-300 mt-1">
              {inr(pendingTransfers.reduce((s, p) => s + p.amount, 0))}
            </p>
          </div>
          <div className="rounded-xl bg-white/5 border border-white/10 p-3">
            <p className="text-[11px] text-slate-300">Failed</p>
            <p className="text-base font-bold font-mono text-rose-300 mt-1">
              {failedTransfers.length} ({inr(failedTransfers.reduce((s, f) => s + f.amount, 0))})
            </p>
          </div>
          <div className="rounded-xl bg-white/5 border border-white/10 p-3">
            <p className="text-[11px] text-slate-300">Deductions</p>
            <p className="text-base font-bold font-mono text-slate-200 mt-1">{inr(totalDeductions)}</p>
          </div>
          <div className="rounded-xl bg-white/10 border border-white/15 p-3">
            <p className="text-[11px] text-slate-200">Available Balance</p>
            <p
              className={`text-base font-bold font-mono mt-1 ${
                (ledger?.availableBalance ?? 0) >= totalRequirement ? 'text-emerald-300' : 'text-rose-300'
              }`}
            >
              {inr(ledger?.availableBalance)}
            </p>
          </div>
        </div>
      </div>

      {/* Real-time Employee-Wise Bank Transfer & Verification Feed */}
      <Card className="border-slate-200 shadow-sm">
        <CardHeader className="pb-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="text-sm font-bold flex items-center gap-2">
                <Building2 className="w-4 h-4 text-indigo-600" />
                Employee-Wise Bank Transfers &amp; Verification ({transfers.length})
              </CardTitle>
              <CardDescription className="text-xs">
                {verifiedTransfers.length} verified • {failedTransfers.length} failed • Live bank payout IDs and UTRs.
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {transfers.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">
              No corporate bank transfers initiated yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-[10px] uppercase text-slate-500 border-y">
                  <tr>
                    <th className="p-2.5 text-left">Month</th>
                    <th className="p-2.5 text-left">Employee</th>
                    <th className="p-2.5 text-left">Beneficiary Bank</th>
                    <th className="p-2.5 text-right">Amount</th>
                    <th className="p-2.5 text-left">Bank Status</th>
                    <th className="p-2.5 text-left">UTR / Payout ID</th>
                  </tr>
                </thead>
                <tbody>
                  {transfers.slice(0, 50).map((t) => (
                    <tr key={`${t.runId}-${t.itemId}`} className="border-b last:border-0 hover:bg-slate-50/70">
                      <td className="p-2.5 font-medium text-slate-700">{t.monthYear}</td>
                      <td className="p-2.5">
                        <div className="font-semibold text-slate-900">{t.employeeName}</div>
                        <div className="font-mono text-[10px] text-slate-500">{t.employeeCode}</div>
                      </td>
                      <td className="p-2.5 font-mono text-[11px] text-slate-600">
                        {t.bankAccountMasked} • {t.bankIfsc}
                      </td>
                      <td className="p-2.5 text-right font-mono font-bold text-slate-900">{inr(t.amount)}</td>
                      <td className="p-2.5">
                        <Badge
                          variant={
                            t.bankStatus === 'Verified'
                              ? 'default'
                              : t.bankStatus === 'Failed'
                              ? 'destructive'
                              : 'secondary'
                          }
                          className="text-[10px]"
                        >
                          {t.bankStatus === 'Verified' && <CheckCircle2 className="w-3 h-3 mr-1" />}
                          {t.bankStatus === 'Failed' && <AlertTriangle className="w-3 h-3 mr-1" />}
                          {t.bankStatus} (Try #{t.attempt})
                        </Badge>
                        {t.lastError && <p className="text-[10px] text-rose-600 mt-0.5">{t.lastError}</p>}
                      </td>
                      <td className="p-2.5 font-mono text-[11px] text-slate-700">
                        {t.isSimulation && (
                          <Badge variant="outline" className="mr-1.5 text-[9px] border-amber-300 bg-amber-50 text-amber-800">
                            SIM-TEST
                          </Badge>
                        )}
                        {t.utr ? `UTR: ${t.utr}` : t.payoutId || '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Monthly Summary & Treasury Ledger */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card className="border-slate-200 shadow-sm">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-bold">Monthly Payroll Debits</CardTitle>
          </CardHeader>
          <CardContent>
            {monthlyRows.length === 0 ? (
              <p className="text-xs text-slate-500 py-4 text-center">No monthly payroll activity yet.</p>
            ) : (
              <table className="w-full text-xs">
                <thead className="text-[10px] uppercase text-slate-500 border-b">
                  <tr>
                    <th className="p-2 text-left">Month</th>
                    <th className="p-2 text-right">Employees</th>
                    <th className="p-2 text-right">Debited</th>
                    <th className="p-2 text-right">Failed</th>
                  </tr>
                </thead>
                <tbody>
                  {monthlyRows.map((m) => (
                    <tr key={m.monthYear} className="border-b last:border-0">
                      <td className="p-2 font-semibold">{m.monthYear}</td>
                      <td className="p-2 text-right">{m.employeeCount}</td>
                      <td className="p-2 text-right font-mono font-bold text-emerald-700">{inr(m.disbursedTotal)}</td>
                      <td className="p-2 text-right font-mono text-rose-700">
                        {m.failedCount > 0 ? `${m.failedCount} (${inr(m.failedAmount)})` : '0'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </CardContent>
        </Card>

        <Card className="border-slate-200 shadow-sm">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-bold">Treasury Credit / Debit / Blocked Log</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 max-h-72 overflow-y-auto">
            {!ledger || ledger.entries.length === 0 ? (
              <p className="text-xs text-slate-500 py-4 text-center">No treasury entries yet.</p>
            ) : (
              ledger.entries.slice(0, 20).map((e) => (
                <div key={e.id} className="rounded-lg border p-2.5 text-xs flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <Badge
                        variant={e.kind === 'allocation' ? 'default' : e.kind === 'disbursement' ? 'secondary' : 'destructive'}
                        className="text-[10px]"
                      >
                        {e.kind === 'allocation' ? 'CREDIT' : e.kind === 'disbursement' ? 'DEBIT' : 'BLOCKED'}
                      </Badge>
                      <span className="font-mono font-semibold text-slate-900">{e.reference}</span>
                    </div>
                    <p className="text-slate-600 mt-1">{e.remarks}</p>
                  </div>
                  <span className="font-mono font-bold text-slate-900 shrink-0">
                    {e.kind === 'allocation' ? '+' : e.kind === 'disbursement' ? '-' : ''}
                    {inr(e.amount)}
                  </span>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
