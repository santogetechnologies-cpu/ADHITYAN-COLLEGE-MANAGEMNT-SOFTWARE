import { useEffect, useMemo, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter
} from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { CheckCircle2, XCircle, Loader2, CalendarClock, ArrowRight, Settings2, Save } from 'lucide-react';
import { StaffLeaveApplication } from '@/types/database';
import { toast } from 'sonner';
import { useAuth } from '@/context/AuthContext';
import {
  computeStaffLeaveBalances,
  DEFAULT_TEACHING_LEAVE_POLICY,
  resolvePolicyForStaff,
  staffLeavePolicyService,
  type LeavePolicySettings,
} from '@/services/staffLeavePolicyService';

interface HodTeacherLeavesTabProps {
  department: string;
  leaves: StaffLeaveApplication[];
  onDecide: (leaveId: string, decision: 'Approve' | 'Reject', reason?: string) => Promise<void>;
}

const STATUS_LABELS: Record<string, { label: string; cls: string }> = {
  Pending_HOD: { label: 'Awaiting HOD', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
  Pending: { label: 'Awaiting HOD', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
  Pending_Principal: { label: 'HOD Approved → Principal', cls: 'bg-blue-50 text-blue-700 border-blue-200' },
  Approved: { label: 'Confirmed (Principal Approved)', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  Rejected: { label: 'Rejected', cls: 'bg-rose-50 text-rose-700 border-rose-200' },
};

export function HodTeacherLeavesTab({ department, leaves, onDecide }: HodTeacherLeavesTabProps) {
  const { user } = useAuth();
  const [filter, setFilter] = useState<'all' | 'pending' | 'forwarded' | 'decided'>('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejectId, setRejectId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  const [policyOpen, setPolicyOpen] = useState(false);
  const [policy, setPolicy] = useState<LeavePolicySettings>(DEFAULT_TEACHING_LEAVE_POLICY);
  const [savingPolicy, setSavingPolicy] = useState(false);
  const [policyError, setPolicyError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    staffLeavePolicyService
      .getConfig()
      .then((cfg) => {
        if (!active) return;
        setPolicy(resolvePolicyForStaff(cfg, 'teacher', department));
        setPolicyError(null);
      })
      .catch((err: any) => {
        if (!active) return;
        setPolicyError(err?.message || null);
      });
    return () => {
      active = false;
    };
  }, [department]);

  const handleSavePolicy = async () => {
    setSavingPolicy(true);
    setPolicyError(null);
    try {
      const saved = await staffLeavePolicyService.saveTeachingDepartmentPolicy(
        department,
        {
          casualLeaveAnnual: Math.max(0, Number(policy.casualLeaveAnnual || 0)),
          medicalLeaveAnnual: Math.max(0, Number(policy.medicalLeaveAnnual || 0)),
          earnedLeaveAnnual: Math.max(0, Number(policy.earnedLeaveAnnual || 0)),
          earnedLeaveAccrualPerMonth: Math.max(0, Number(policy.earnedLeaveAccrualPerMonth || 0)),
          maxCarryForward: Math.max(0, Number(policy.maxCarryForward || 0)),
          maxConsecutiveDays: Math.max(1, Number(policy.maxConsecutiveDays || 1)),
          requireAdvanceNoticeDays: Math.max(0, Number(policy.requireAdvanceNoticeDays || 0)),
        },
        user?.name || user?.email || 'HOD'
      );
      setPolicy(resolvePolicyForStaff(saved, 'teacher', department));
      toast.success(`Teaching leave policy saved for ${department}.`);
    } catch (err: any) {
      const msg = err?.message || 'Could not save department leave policy.';
      setPolicyError(msg);
      toast.error(msg);
    } finally {
      setSavingPolicy(false);
    }
  };

  const balancesByUser = useMemo(() => {
    const grouped = new Map<string, StaffLeaveApplication[]>();
    for (const l of leaves) {
      const key = String(l.user_id || l.staff_name || '');
      if (!key) continue;
      if (!grouped.has(key)) grouped.set(key, []);
      grouped.get(key)!.push(l);
    }
    const out = new Map<string, ReturnType<typeof computeStaffLeaveBalances>>();
    grouped.forEach((apps, key) => {
      out.set(key, computeStaffLeaveBalances(policy, apps));
    });
    return out;
  }, [leaves, policy]);

  const filtered = useMemo(() => {
    return leaves.filter((l) => {
      if (filter === 'pending') return l.status === 'Pending_HOD' || l.status === 'Pending';
      if (filter === 'forwarded') return l.status === 'Pending_Principal';
      if (filter === 'decided') return l.status === 'Approved' || l.status === 'Rejected';
      return true;
    });
  }, [leaves, filter]);

  const handleApprove = async (id: string) => {
    setBusyId(id);
    try {
      await onDecide(id, 'Approve');
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmReject = async () => {
    if (!rejectId || rejectReason.trim().length < 3) return;
    setBusyId(rejectId);
    try {
      await onDecide(rejectId, 'Reject', rejectReason.trim());
      setRejectId(null);
      setRejectReason('');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      <Card className="border-blue-200 bg-blue-50/50">
        <CardContent className="p-4 flex flex-wrap items-center gap-2 text-xs text-blue-900">
          <span className="font-bold">Two-Level Approval Workflow:</span>
          <Badge variant="outline" className="bg-white">1. Teacher Applies</Badge>
          <ArrowRight className="w-3.5 h-3.5" />
          <Badge variant="outline" className="bg-amber-100 border-amber-300 text-amber-900">2. HOD Approves</Badge>
          <ArrowRight className="w-3.5 h-3.5" />
          <Badge variant="outline" className="bg-blue-100 border-blue-300 text-blue-900">3. Principal Final Approval</Badge>
          <ArrowRight className="w-3.5 h-3.5" />
          <Badge variant="outline" className="bg-emerald-100 border-emerald-300 text-emerald-900">4. Leave Confirmed</Badge>
        </CardContent>
      </Card>

      {/* Department Teaching Leave Policy & Earned Leave Settings */}
      <Card className="border-teal-200/80">
        <CardHeader className="py-3 px-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <CardTitle className="text-sm font-bold flex items-center gap-2 text-slate-900">
                <Settings2 className="w-4 h-4 text-teal-700" />
                Department Leave Policy &amp; Earned Leave ({department})
              </CardTitle>
              <CardDescription className="text-xs">
                CL: {policy.casualLeaveAnnual}/yr • ML: {policy.medicalLeaveAnnual}/yr • EL: {policy.earnedLeaveAnnual}/yr ({policy.earnedLeaveAccrualPerMonth}/mo) • Teaching staff only
              </CardDescription>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-8 text-xs"
              onClick={() => setPolicyOpen((v) => !v)}
            >
              {policyOpen ? 'Hide Settings' : 'Configure Policy'}
            </Button>
          </div>
        </CardHeader>
        {policyOpen && (
          <CardContent className="pt-0 pb-4 px-4 space-y-3 border-t border-slate-100">
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 pt-3 text-xs">
              <div className="space-y-1">
                <Label htmlFor="hod-cl-annual" className="text-[11px]">Casual Leave / Year</Label>
                <Input
                  id="hod-cl-annual"
                  type="number"
                  min={0}
                  value={policy.casualLeaveAnnual}
                  onChange={(e) => setPolicy((p) => ({ ...p, casualLeaveAnnual: Number(e.target.value) }))}
                  className="h-8 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="hod-ml-annual" className="text-[11px]">Medical Leave / Year</Label>
                <Input
                  id="hod-ml-annual"
                  type="number"
                  min={0}
                  value={policy.medicalLeaveAnnual}
                  onChange={(e) => setPolicy((p) => ({ ...p, medicalLeaveAnnual: Number(e.target.value) }))}
                  className="h-8 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="hod-el-annual" className="text-[11px]">Earned Leave / Year</Label>
                <Input
                  id="hod-el-annual"
                  type="number"
                  min={0}
                  value={policy.earnedLeaveAnnual}
                  onChange={(e) => setPolicy((p) => ({ ...p, earnedLeaveAnnual: Number(e.target.value) }))}
                  className="h-8 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="hod-el-accrual" className="text-[11px]">EL Accrual / Month</Label>
                <Input
                  id="hod-el-accrual"
                  type="number"
                  min={0}
                  step={0.25}
                  value={policy.earnedLeaveAccrualPerMonth}
                  onChange={(e) => setPolicy((p) => ({ ...p, earnedLeaveAccrualPerMonth: Number(e.target.value) }))}
                  className="h-8 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="hod-carry-fwd" className="text-[11px]">Max Carry Forward</Label>
                <Input
                  id="hod-carry-fwd"
                  type="number"
                  min={0}
                  value={policy.maxCarryForward}
                  onChange={(e) => setPolicy((p) => ({ ...p, maxCarryForward: Number(e.target.value) }))}
                  className="h-8 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="hod-max-days" className="text-[11px]">Max Consecutive Days</Label>
                <Input
                  id="hod-max-days"
                  type="number"
                  min={1}
                  value={policy.maxConsecutiveDays}
                  onChange={(e) => setPolicy((p) => ({ ...p, maxConsecutiveDays: Number(e.target.value) }))}
                  className="h-8 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="hod-notice-days" className="text-[11px]">Advance Notice (Days)</Label>
                <Input
                  id="hod-notice-days"
                  type="number"
                  min={0}
                  value={policy.requireAdvanceNoticeDays}
                  onChange={(e) => setPolicy((p) => ({ ...p, requireAdvanceNoticeDays: Number(e.target.value) }))}
                  className="h-8 text-xs"
                />
              </div>
            </div>
            {policyError && (
              <p className="text-[11px] text-rose-700 bg-rose-50 border border-rose-200 rounded px-2.5 py-1.5">
                {policyError}
              </p>
            )}
            <div className="flex justify-end">
              <Button
                type="button"
                size="sm"
                className="h-8 text-xs bg-teal-700 hover:bg-teal-800 text-white"
                disabled={savingPolicy}
                onClick={() => void handleSavePolicy()}
              >
                {savingPolicy ? <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" /> : <Save className="w-3.5 h-3.5 mr-1.5" />}
                Save Department Policy
              </Button>
            </div>
          </CardContent>
        )}
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <CardTitle className="text-lg font-bold flex items-center gap-2">
                <CalendarClock className="w-5 h-5 text-teal-700" />
                Teacher Leave Requests ({filtered.length})
              </CardTitle>
              <CardDescription className="text-xs">
                Department-scoped faculty leave requests for {department}
              </CardDescription>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {[
                { id: 'all', label: 'All' },
                { id: 'pending', label: 'Awaiting HOD' },
                { id: 'forwarded', label: 'With Principal' },
                { id: 'decided', label: 'Completed' },
              ].map((t) => (
                <Button
                  key={t.id}
                  size="sm"
                  variant={filter === t.id ? 'default' : 'outline'}
                  className="h-8 text-xs"
                  onClick={() => setFilter(t.id as any)}
                >
                  {t.label}
                </Button>
              ))}
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {filtered.length === 0 ? (
            <div className="text-center py-10 text-sm text-muted-foreground">
              No teacher leave requests match this filter.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="bg-slate-50 text-xs">
                    <TableHead>Teacher</TableHead>
                    <TableHead>Leave Type</TableHead>
                    <TableHead>Dates & Days</TableHead>
                    <TableHead>Remaining Balance</TableHead>
                    <TableHead>Reason</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">HOD Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.map((l) => {
                    const canDecide = l.status === 'Pending_HOD' || l.status === 'Pending';
                    const st = STATUS_LABELS[l.status] || { label: l.status, cls: 'bg-slate-50 text-slate-700' };
                    const bal = balancesByUser.get(String(l.user_id || l.staff_name || ''));
                    return (
                      <TableRow key={l.id} className="text-xs">
                        <TableCell>
                          <p className="font-semibold text-slate-900">{l.staff_name}</p>
                          <p className="text-[11px] text-slate-500">{l.department}</p>
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline" className="text-[10px]">{l.leave_type}</Badge>
                        </TableCell>
                        <TableCell>
                          <p className="font-medium text-slate-800">{l.total_days} Day(s)</p>
                          <p className="text-[11px] text-slate-500">{l.start_date} to {l.end_date}</p>
                        </TableCell>
                        <TableCell>
                          {bal ? (
                            <div className="space-y-0.5 text-[11px] whitespace-nowrap">
                              <p className="text-slate-700">CL: <span className="font-semibold">{bal.casual.remaining}</span>/{bal.casual.entitled}</p>
                              <p className="text-slate-700">ML: <span className="font-semibold">{bal.medical.remaining}</span>/{bal.medical.entitled}</p>
                              <p className="text-slate-700">EL: <span className="font-semibold">{bal.earned.remaining}</span>/{bal.earned.entitled}</p>
                            </div>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </TableCell>
                        <TableCell className="max-w-[240px]">
                          <p className="text-slate-700 line-clamp-2">{l.reason}</p>
                          {l.rejection_reason && (
                            <p className="text-[11px] text-rose-600 mt-0.5">Note: {l.rejection_reason}</p>
                          )}
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline" className={`text-[10px] ${st.cls}`}>
                            {st.label}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right">
                          {canDecide ? (
                            <div className="flex items-center justify-end gap-1.5">
                              <Button
                                size="sm"
                                className="h-7 px-2.5 text-[11px] bg-teal-700 hover:bg-teal-800 text-white"
                                disabled={busyId === l.id}
                                onClick={() => handleApprove(l.id)}
                              >
                                {busyId === l.id ? (
                                  <Loader2 className="w-3 h-3 animate-spin mr-1" />
                                ) : (
                                  <CheckCircle2 className="w-3 h-3 mr-1" />
                                )}
                                Approve & Forward
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 px-2 text-[11px] text-rose-600 border-rose-200 hover:bg-rose-50"
                                disabled={busyId === l.id}
                                onClick={() => {
                                  setRejectId(l.id);
                                  setRejectReason('');
                                }}
                              >
                                <XCircle className="w-3 h-3 mr-1" />
                                Reject
                              </Button>
                            </div>
                          ) : (
                            <span className="text-[11px] text-slate-400">
                              {l.status === 'Pending_Principal' ? 'Forwarded to Principal' : 'Completed'}
                            </span>
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={!!rejectId} onOpenChange={(o) => !o && setRejectId(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Reject Teacher Leave Request</DialogTitle>
            <DialogDescription className="text-xs">
              Provide a clear reason for rejecting this leave request. The teacher will be notified.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-2">
            <Label htmlFor="hod-reject-teacher-reason" className="text-xs font-semibold">
              Rejection Reason *
            </Label>
            <Textarea
              id="hod-reject-teacher-reason"
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="Enter reason (minimum 3 characters)..."
              rows={3}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setRejectId(null)}>
              Cancel
            </Button>
            <Button
              size="sm"
              variant="destructive"
              disabled={rejectReason.trim().length < 3 || !!busyId}
              onClick={handleConfirmReject}
            >
              {busyId ? <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" /> : null}
              Confirm Rejection
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
