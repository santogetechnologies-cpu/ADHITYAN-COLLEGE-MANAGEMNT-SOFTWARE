import { useCallback, useEffect, useState } from 'react';
import { Bell, Building2, Calendar, CheckCircle2, CreditCard, FileText, Loader2, Send } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useAuth } from '@/context/AuthContext';
import { useRealtimeSubscription } from '@/hooks/useRealtimeSubscription';
import { supabase } from '@/lib/supabase';
import { corporatePayoutService, maskAccountNumber, type CorporateTransferRecord } from '@/services/corporatePayoutService';
import { hrBankVerificationService, type StaffBankVerification } from '@/services/hrBankVerificationService';
import { hrPayrollNotificationService, type StaffPortalNotification } from '@/services/hrPayrollNotificationService';
import { db } from '@/services/supabase/database';
import {
  computeStaffLeaveBalances,
  DEFAULT_NON_TEACHING_LEAVE_POLICY,
  DEFAULT_TEACHING_LEAVE_POLICY,
  isTeachingStaffRole,
  resolvePolicyForStaff,
  staffLeavePolicyService,
  type LeavePolicySettings,
} from '@/services/staffLeavePolicyService';
import type { StaffLeaveApplication, StaffPayrollItem } from '@/types/database.types';
import { toast } from 'sonner';

const inr = (n: number | null | undefined) => `₹${Math.round(Number(n || 0)).toLocaleString('en-IN')}`;

interface StaffPayrollSelfServiceProps {
  variant?: 'topbar' | 'sidebar';
  collapsed?: boolean;
  onSelect?: () => void;
}

export function StaffPayrollSelfService({
  variant = 'topbar',
  collapsed = false,
  onSelect,
}: StaffPayrollSelfServiceProps = {}) {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [savingBank, setSavingBank] = useState(false);
  const [submittingLeave, setSubmittingLeave] = useState(false);

  const [notifications, setNotifications] = useState<StaffPortalNotification[]>([]);
  const [bankVerif, setBankVerif] = useState<StaffBankVerification | null>(null);
  const [myLeaves, setMyLeaves] = useState<StaffLeaveApplication[]>([]);
  const [myTransfers, setMyTransfers] = useState<CorporateTransferRecord[]>([]);
  const [myPayslips, setMyPayslips] = useState<StaffPayrollItem[]>([]);
  const isTeaching = isTeachingStaffRole(user?.role);
  const [leavePolicy, setLeavePolicy] = useState<LeavePolicySettings>(
    isTeaching ? DEFAULT_TEACHING_LEAVE_POLICY : DEFAULT_NON_TEACHING_LEAVE_POLICY
  );

  const [bankForm, setBankForm] = useState({
    accountHolderName: user?.name || '',
    bankName: '',
    bankAccountNo: '',
    bankIfsc: '',
  });

  const [leaveForm, setLeaveForm] = useState({
    leave_type: 'Casual Leave (CL)',
    start_date: new Date().toISOString().slice(0, 10),
    end_date: new Date().toISOString().slice(0, 10),
    reason: '',
  });
  const [showLeaveForm, setShowLeaveForm] = useState(false);

  const loadSelfService = useCallback(async () => {
    if (!user?.id) return;
    try {
      setLoading(true);
      const [notifs, verifs, leaves, transfers, srRes, slipsRes, policyCfg] = await Promise.all([
        hrPayrollNotificationService.getNotificationsForUser(user.id).catch(() => []),
        hrBankVerificationService.getAll().catch(() => ({})),
        db.getStaffLeaveApplications().catch(() => []),
        corporatePayoutService.getTransferRecords().catch(() => []),
        supabase.from('staff_service_records').select('*').eq('user_id', user.id).maybeSingle(),
        supabase.from('staff_payroll_items').select('*').eq('user_id', user.id).order('created_at', { ascending: false }).limit(24),
        staffLeavePolicyService.getConfig().catch(() => null),
      ]);

      setNotifications(notifs);
      if (policyCfg) {
        setLeavePolicy(resolvePolicyForStaff(policyCfg, user.role, user.department));
      }
      const sr = srRes.data as any;
      const v = verifs[user.id] || (sr?.employee_code ? verifs[sr.employee_code] : null) || null;
      setBankVerif(v);
      setBankForm({
        accountHolderName: v?.accountHolderName || user.name || '',
        bankName: v?.bankName || sr?.bank_name || '',
        bankAccountNo: v?.bankAccountNo || sr?.bank_account_no || '',
        bankIfsc: v?.bankIfsc || sr?.bank_ifsc || '',
      });
      setMyLeaves((leaves || []).filter((l: StaffLeaveApplication) => l.user_id === user.id));
      setMyTransfers((transfers || []).filter((t) => t.userId === user.id));
      setMyPayslips((slipsRes.data as StaffPayrollItem[]) || []);
    } finally {
      setLoading(false);
    }
  }, [user?.id, user?.name, user?.role, user?.department]);

  useEffect(() => {
    void loadSelfService();
  }, [loadSelfService]);

  useRealtimeSubscription({
    table: 'staff_leave_applications',
    onChange: () => { void loadSelfService(); },
    onReconnect: () => { void loadSelfService(); },
  });

  const unreadCount = notifications.filter((n) => !n.read).length;

  const handleOpen = async () => {
    onSelect?.();
    setOpen(true);
    await loadSelfService();
    if (user?.id && unreadCount > 0) {
      await hrPayrollNotificationService.markAllRead(user.id).catch(() => null);
      setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    }
  };

  const handleSubmitBank = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.id) return;
    const ifsc = bankForm.bankIfsc.trim().toUpperCase();
    if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc)) {
      toast.error('Enter a valid 11-character IFSC code (e.g. SBIN0001234).');
      return;
    }
    if (bankForm.bankAccountNo.trim().length < 6) {
      toast.error('Enter a valid bank account number.');
      return;
    }
    try {
      setSavingBank(true);
      await hrBankVerificationService.upsert({
        userId: user.id,
        employeeCode: bankVerif?.employeeCode || `EMP-${user.id.slice(0, 6).toUpperCase()}`,
        accountHolderName: bankForm.accountHolderName.trim() || user.name || 'Staff Member',
        bankName: bankForm.bankName.trim(),
        bankAccountNo: bankForm.bankAccountNo.trim(),
        bankIfsc: ifsc,
        verified: false,
        method: 'Pending HR Verification',
        submittedByStaff: true,
        submittedAt: new Date().toISOString(),
      });
      toast.success('Bank details submitted to HR for verification.');
      await loadSelfService();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to submit bank details.');
    } finally {
      setSavingBank(false);
    }
  };

  const handleSubmitLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.id) return;
    const start = new Date(leaveForm.start_date);
    const end = new Date(leaveForm.end_date);
    const diff = Math.max(1, Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)) + 1);
    try {
      setSubmittingLeave(true);
      await db.createStaffLeaveApplication({
        user_id: user.id,
        staff_name: user.name || user.email || 'Staff Member',
        department: (user as any).department || 'General',
        leave_type: leaveForm.leave_type,
        start_date: leaveForm.start_date,
        end_date: leaveForm.end_date,
        total_days: diff,
        reason: leaveForm.reason.trim(),
        status: 'Pending_HOD',
      });
      toast.success('Leave request submitted to HR & Principal for approval.');
      setLeaveForm((prev) => ({ ...prev, reason: '' }));
      setShowLeaveForm(false);
      await loadSelfService();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to submit leave request.');
    } finally {
      setSubmittingLeave(false);
    }
  };

  return (
    <>
      {variant === 'sidebar' ? (
        <button
          type="button"
          onClick={() => void handleOpen()}
          title={collapsed ? 'My Payroll, Bank & Leave' : undefined}
          className={
            collapsed
              ? 'group relative mx-auto flex h-10 w-10 items-center justify-center rounded-xl text-slate-300 transition-colors hover:bg-white/[0.08] hover:text-white'
              : 'group relative flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-[13px] font-medium text-slate-300 transition-colors hover:bg-white/[0.08] hover:text-white'
          }
        >
          <CreditCard className="h-[18px] w-[18px] shrink-0 text-sky-300/85 group-hover:text-white" />
          {!collapsed && <span className="min-w-0 flex-1 truncate">My Payroll, Bank &amp; Leave</span>}
          {unreadCount > 0 && !collapsed && (
            <Badge className="bg-emerald-500 text-white text-[10px] px-1.5 py-0">
              {unreadCount}
            </Badge>
          )}
          {unreadCount > 0 && collapsed && (
            <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-emerald-400" />
          )}
        </button>
      ) : (
        <div className="bg-white border-b border-slate-200 px-4 py-2 flex items-center justify-end gap-2">
          <Button size="sm" variant="outline" onClick={() => void handleOpen()} className="h-8 text-xs gap-1.5">
            <CreditCard className="w-3.5 h-3.5 text-[#1D61E7]" />
            <span>My Payroll, Bank &amp; Leave</span>
            {unreadCount > 0 && (
              <Badge className="bg-emerald-600 text-white text-[10px] px-1.5 py-0 ml-1">
                {unreadCount} new
              </Badge>
            )}
          </Button>
        </div>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto bg-white">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2">
              <Building2 className="w-4 h-4 text-[#1D61E7]" />
              Staff Payroll, Bank Verification &amp; Leave Self-Service
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Submit bank details for HR verification, request leave, and view salary credited notifications &amp; payslips.
            </DialogDescription>
          </DialogHeader>

          {loading ? (
            <div className="p-8 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin" /> Loading your payroll details...
            </div>
          ) : (
            <Tabs defaultValue="notifications" className="space-y-4">
              <TabsList className="grid w-full grid-cols-4 h-9">
                <TabsTrigger value="notifications" className="text-xs">
                  <Bell className="w-3.5 h-3.5 mr-1" /> Alerts ({notifications.length})
                </TabsTrigger>
                <TabsTrigger value="bank" className="text-xs">
                  <CreditCard className="w-3.5 h-3.5 mr-1" /> Bank Details
                </TabsTrigger>
                <TabsTrigger value="leave" className="text-xs">
                  <Calendar className="w-3.5 h-3.5 mr-1" /> Leave ({myLeaves.length})
                </TabsTrigger>
                <TabsTrigger value="payslips" className="text-xs">
                  <FileText className="w-3.5 h-3.5 mr-1" /> Salary History
                </TabsTrigger>
              </TabsList>

              <TabsContent value="notifications" className="space-y-2">
                {notifications.length === 0 ? (
                  <p className="text-xs text-slate-500 py-6 text-center">No salary or verification notifications yet.</p>
                ) : (
                  notifications.map((n) => (
                    <div key={n.id} className="rounded-lg border p-3 text-xs bg-emerald-50/40 border-emerald-200 space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-slate-900 flex items-center gap-1.5">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> {n.title}
                        </span>
                        <span className="text-[10px] font-mono text-slate-500">{new Date(n.createdAt).toLocaleString()}</span>
                      </div>
                      <p className="text-slate-700">{n.message}</p>
                    </div>
                  ))
                )}
              </TabsContent>

              <TabsContent value="bank" className="space-y-3">
                <div className="flex items-center justify-between rounded-lg border bg-slate-50 px-3 py-2 text-xs">
                  <span>Current Verification Status:</span>
                  <Badge className={bankVerif?.verified ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}>
                    {bankVerif?.method || 'Unverified'}
                  </Badge>
                </div>
                <form onSubmit={handleSubmitBank} className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="space-y-1">
                    <Label className="text-xs">Account Holder Name</Label>
                    <Input required value={bankForm.accountHolderName} onChange={(e) => setBankForm({ ...bankForm, accountHolderName: e.target.value })} className="h-8 text-xs" />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Bank Name</Label>
                    <Input required value={bankForm.bankName} onChange={(e) => setBankForm({ ...bankForm, bankName: e.target.value })} className="h-8 text-xs" />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Bank Account Number</Label>
                    <Input required value={bankForm.bankAccountNo} onChange={(e) => setBankForm({ ...bankForm, bankAccountNo: e.target.value })} className="h-8 text-xs font-mono" />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">IFSC Code</Label>
                    <Input required value={bankForm.bankIfsc} onChange={(e) => setBankForm({ ...bankForm, bankIfsc: e.target.value.toUpperCase() })} className="h-8 text-xs font-mono" />
                  </div>
                  <div className="sm:col-span-2 flex justify-end">
                    <Button type="submit" size="sm" disabled={savingBank} className="h-8 text-xs bg-[#1D61E7] text-white">
                      <Send className="w-3.5 h-3.5 mr-1.5" /> {savingBank ? 'Submitting...' : 'Submit Bank Details to HR'}
                    </Button>
                  </div>
                </form>
              </TabsContent>

              <TabsContent value="leave" className="space-y-4">
                {(() => {
                  const balances = computeStaffLeaveBalances(leavePolicy, myLeaves);
                  return (
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                          {balances.year} Leave Balances ({isTeaching ? 'Teaching Staff Policy' : 'Non-Teaching Staff Policy'})
                        </p>
                        <Badge variant="outline" className="text-[10px] bg-slate-50 text-slate-600">
                          EL Accrual: {leavePolicy.earnedLeaveAccrualPerMonth}/mo
                        </Badge>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        {balances.buckets.map((bucket) => (
                          <div
                            key={bucket.key}
                            className="rounded-xl border border-slate-200 bg-white p-3 space-y-1"
                          >
                            <p className="text-[11px] font-medium text-slate-500">{bucket.label}</p>
                            <p className="text-lg font-bold text-slate-900">
                              {bucket.remaining}{' '}
                              <span className="text-xs font-normal text-slate-500">
                                / {bucket.entitled} left
                              </span>
                            </p>
                            <p className="text-[10px] text-slate-500">
                              Used: <span className="font-semibold text-slate-700">{bucket.used}</span>
                              {bucket.pending > 0 && (
                                <>
                                  {' '}• Pending: <span className="font-semibold text-amber-700">{bucket.pending}</span>
                                </>
                              )}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })()}

                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-slate-50/70 px-3 py-2.5">
                  <div className="text-xs text-slate-600">
                    {isTeaching ? (
                      <>
                        Requests are routed to your <span className="font-semibold text-slate-800">Department HOD{user?.department ? ` (${user.department})` : ''}</span> and <span className="font-semibold text-slate-800">Principal</span> for approval.
                      </>
                    ) : (
                      <>
                        Requests are routed to <span className="font-semibold text-slate-800">HR Manager</span> for review and approval.
                      </>
                    )}
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => setShowLeaveForm((prev) => !prev)}
                    className="h-8 text-xs bg-[#1D61E7] text-white"
                  >
                    <Calendar className="w-3.5 h-3.5 mr-1.5" />
                    {showLeaveForm ? 'Close Leave Form' : 'Apply Leave'}
                  </Button>
                </div>

                {showLeaveForm && (
                <form onSubmit={handleSubmitLeave} className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs border rounded-xl p-3 bg-slate-50/50">
                  <div className="space-y-1">
                    <Label htmlFor="staff-leave-type" className="text-xs">Leave Type</Label>
                    <select
                      id="staff-leave-type"
                      value={leaveForm.leave_type}
                      onChange={(e) => setLeaveForm({ ...leaveForm, leave_type: e.target.value })}
                      className="w-full h-8 px-2 text-xs border rounded-lg bg-white"
                    >
                      <option value="Casual Leave (CL)">Casual Leave (CL)</option>
                      <option value="Medical Leave (ML)">Medical Leave (ML)</option>
                      <option value="Earned Leave (EL)">Earned Leave (EL)</option>
                      <option value="On Duty (OD)">On Duty (OD)</option>
                      <option value="Loss of Pay (LOP)">Loss of Pay (LOP)</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="staff-leave-start" className="text-xs">Start Date</Label>
                    <Input id="staff-leave-start" type="date" required value={leaveForm.start_date} onChange={(e) => setLeaveForm({ ...leaveForm, start_date: e.target.value })} className="h-8 text-xs bg-white" />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="staff-leave-end" className="text-xs">End Date</Label>
                    <Input id="staff-leave-end" type="date" required value={leaveForm.end_date} onChange={(e) => setLeaveForm({ ...leaveForm, end_date: e.target.value })} className="h-8 text-xs bg-white" />
                  </div>
                  <div className="sm:col-span-2 space-y-1">
                    <Label htmlFor="staff-leave-reason" className="text-xs">Reason</Label>
                    <Input id="staff-leave-reason" required placeholder="Enter leave reason..." value={leaveForm.reason} onChange={(e) => setLeaveForm({ ...leaveForm, reason: e.target.value })} className="h-8 text-xs bg-white" />
                  </div>
                  <div className="flex items-end">
                    <Button type="submit" size="sm" disabled={submittingLeave} className="w-full h-8 text-xs bg-[#1D61E7] text-white">
                      {submittingLeave ? 'Submitting...' : 'Submit Leave Request'}
                    </Button>
                  </div>
                </form>
                )}

                <div className="max-h-56 overflow-y-auto border rounded-lg">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 border-b text-[10px] uppercase text-slate-500">
                      <tr>
                        <th className="p-2 text-left">Type</th>
                        <th className="p-2 text-left">Dates</th>
                        <th className="p-2 text-left">Reason</th>
                        <th className="p-2 text-left">Status</th>
                        <th className="p-2 text-left">Approval Details</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {myLeaves.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="p-4 text-center text-slate-500">
                            No leave applications submitted yet. Click Apply Leave above to submit a request.
                          </td>
                        </tr>
                      ) : (
                        myLeaves.map((l) => {
                          const st = String(l.status || 'Pending_HOD');
                          const badgeClass =
                            st === 'Approved'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : st === 'Rejected'
                              ? 'bg-rose-50 text-rose-700 border-rose-200'
                              : st === 'Pending_Principal'
                              ? 'bg-blue-50 text-blue-700 border-blue-200'
                              : 'bg-amber-50 text-amber-700 border-amber-200';
                          const statusLabel =
                            st === 'Pending_HOD' || st === 'Submitted'
                              ? 'Pending HOD Approval'
                              : st === 'Pending_Principal'
                              ? 'HOD Approved • Pending Principal'
                              : st;
                          const decisionDetail =
                            st === 'Rejected'
                              ? (l.rejection_reason ? `Rejected: ${l.rejection_reason}` : 'Declined')
                              : st === 'Approved'
                              ? `Confirmed${l.substitute_teacher_name ? ` • Sub: ${l.substitute_teacher_name}` : ' by Principal'}`
                              : st === 'Pending_Principal'
                              ? 'Approved by HOD; awaiting Principal final confirmation'
                              : 'Awaiting HOD review';
                          return (
                            <tr key={l.id}>
                              <td className="p-2 font-medium">{l.leave_type}</td>
                              <td className="p-2 font-mono text-[11px]">{l.start_date} to {l.end_date} ({l.total_days}d)</td>
                              <td className="p-2 text-slate-600 max-w-[160px] truncate" title={l.reason}>{l.reason}</td>
                              <td className="p-2"><Badge variant="outline" className={`text-[10px] ${badgeClass}`}>{statusLabel}</Badge></td>
                              <td className="p-2 text-[11px] text-slate-600">{decisionDetail}</td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </TabsContent>

              <TabsContent value="payslips" className="space-y-3">
                {myTransfers.length === 0 && myPayslips.length === 0 ? (
                  <p className="text-xs text-slate-500 py-6 text-center">No salary payments recorded for your account yet.</p>
                ) : (
                  <div className="overflow-x-auto border rounded-lg">
                    <table className="w-full text-xs">
                      <thead className="bg-slate-50 border-b text-[10px] uppercase text-slate-500">
                        <tr>
                          <th className="p-2 text-left">Month</th>
                          <th className="p-2 text-left">Bank A/C</th>
                          <th className="p-2 text-right">Amount</th>
                          <th className="p-2 text-left">Status</th>
                          <th className="p-2 text-left">Reference</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {myTransfers.map((t) => (
                          <tr key={t.id}>
                            <td className="p-2 font-medium">{t.monthYear}</td>
                            <td className="p-2 font-mono text-[11px]">{maskAccountNumber(t.bankAccountMasked)}</td>
                            <td className="p-2 text-right font-mono font-bold text-emerald-700">{inr(t.amount)}</td>
                            <td className="p-2"><Badge className="text-[10px]">{t.bankStatus}</Badge></td>
                            <td className="p-2 font-mono text-[10px]">{t.utr || t.payoutId}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </TabsContent>
            </Tabs>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
