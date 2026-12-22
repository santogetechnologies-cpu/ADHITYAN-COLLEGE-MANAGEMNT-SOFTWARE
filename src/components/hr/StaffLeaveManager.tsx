import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useRealtimeSubscription } from '@/hooks/useRealtimeSubscription';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { 
  Calendar, 
  Clock, 
  CheckCircle2, 
  XCircle, 
  AlertCircle, 
  UserCheck, 
  Plus, 
  RefreshCw, 
  Search,
  FileText,
  UserX,
  Settings2,
  Save
} from 'lucide-react';
import { toast } from 'sonner';
import { db } from '@/services/supabase/database';
import { supabase } from '@/lib/supabase';
import { fetchEmployeeDirectory } from '@/services/employeeDirectoryService';
import {
  DEFAULT_LEAVE_DEDUCTION_RULES,
  hrAttendanceLeaveService,
  type LeaveDeductionRules,
} from '@/services/hrAttendanceLeaveService';
import { payrollService, type PayrollSettings } from '@/services/payrollService';
import {
  computeStaffLeaveBalances,
  DEFAULT_NON_TEACHING_LEAVE_POLICY,
  isTeachingStaffRole,
  resolvePolicyForStaff,
  staffLeavePolicyService,
  type LeavePolicySettings,
  type StaffLeavePolicyConfig,
} from '@/services/staffLeavePolicyService';
import { StaffLeaveApplication, Profile } from '@/types/database.types';
import { useAuth } from '@/context/AuthContext';
import { askConfirm, askText } from '@/lib/dialogs';

const IS_UUID = (v?: string | null): v is string => !!v && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

export function StaffLeaveManager() {
  const { user } = useAuth();
  const [leaves, setLeaves] = useState<StaffLeaveApplication[]>([]);
  const [staffProfiles, setStaffProfiles] = useState<Profile[]>([]);
  const [activeTeachers, setActiveTeachers] = useState<Array<{
    id: string;
    employeeCode: string;
    name: string;
    department: string;
    subjects: string[];
  }>>([]);
  const [approveModalLeave, setApproveModalLeave] = useState<StaffLeaveApplication | null>(null);
  const [approveSubId, setApproveSubId] = useState<string>('');
  const [selectedFormSubId, setSelectedFormSubId] = useState<string>('');
  const [subSearch, setSubSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<string>('All');
  const [categoryFilter, setCategoryFilter] = useState<'all' | 'non_teaching' | 'teaching'>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [policyConfig, setPolicyConfig] = useState<StaffLeavePolicyConfig>({
    teachingByDepartment: {},
    nonTeachingPolicy: DEFAULT_NON_TEACHING_LEAVE_POLICY,
  });
  const [nonTeachingDraft, setNonTeachingDraft] = useState<LeavePolicySettings>(DEFAULT_NON_TEACHING_LEAVE_POLICY);
  const [nonTeachingPolicyOpen, setNonTeachingPolicyOpen] = useState(false);
  const [savingNonTeachingPolicy, setSavingNonTeachingPolicy] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [deductionRules, setDeductionRules] = useState<LeaveDeductionRules>(DEFAULT_LEAVE_DEDUCTION_RULES);
  const [lopTypesText, setLopTypesText] = useState(DEFAULT_LEAVE_DEDUCTION_RULES.lopLeaveTypes.join(', '));
  const [payrollSettings, setPayrollSettings] = useState<PayrollSettings | null>(null);
  const [savingRules, setSavingRules] = useState(false);

  // New leave form state
  const [formData, setFormData] = useState({
    staff_profile_id: '',
    staff_name: '',
    department: 'Medical Laboratory Technology',
    leave_type: 'Casual Leave (CL)',
    start_date: new Date().toISOString().split('T')[0],
    end_date: new Date().toISOString().split('T')[0],
    total_days: 1,
    reason: '',
    substitute_teacher_name: '',
  });

  const loadLeaves = useCallback(async () => {
    try {
      setLoading(true);
      const [leavesData, directory, timetables, rulesData, pSettings, leavePolicyCfg] = await Promise.all([
        db.getStaffLeaveApplications(),
        fetchEmployeeDirectory().catch(() => []),
        db.getTimetables().catch(() => []),
        hrAttendanceLeaveService.getLeaveDeductionRules().catch(() => DEFAULT_LEAVE_DEDUCTION_RULES),
        payrollService.settings().catch(() => null),
        staffLeavePolicyService.getConfig().catch(() => null),
      ]);
      setLeaves(leavesData || []);
      setStaffProfiles(directory as any[]);
      setDeductionRules(rulesData);
      setLopTypesText((rulesData.lopLeaveTypes || []).join(', '));
      setPayrollSettings(pSettings);
      if (leavePolicyCfg) {
        setPolicyConfig(leavePolicyCfg);
        setNonTeachingDraft(leavePolicyCfg.nonTeachingPolicy);
      }

      const subjectMap = new Map<string, Set<string>>();
      for (const tt of timetables || []) {
        const key = (tt as any).teacher_id || '';
        const subj = (tt as any).subject || '';
        if (key && subj) {
          if (!subjectMap.has(key)) subjectMap.set(key, new Set());
          subjectMap.get(key)!.add(subj);
        }
      }

      const teachers = ((directory || []) as any[])
        .filter((p) => p.role === 'teacher' || p.role === 'hod')
        .map((p) => ({
          id: p.id,
          employeeCode: p.employee_id || p.employee_code || p.id.slice(0, 8).toUpperCase(),
          name: p.full_name || p.email || 'Faculty',
          department: p.department || 'General',
          subjects: Array.from(subjectMap.get(p.id) || []),
        }));
      setActiveTeachers(teachers);
    } catch (err) {
      console.warn('Failed to load staff leaves:', err);
      setLeaves([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadLeaves();
  }, [loadLeaves]);

  useRealtimeSubscription({
    table: 'staff_leave_applications',
    onChange: () => { void loadLeaves(); },
    onReconnect: () => { void loadLeaves(); },
  });

  const handleUpdateStatus = async (id: string, newStatus: string) => {
    try {
      const approverId = IS_UUID(user?.id) ? user.id : undefined;
      let reason: string | undefined;
      if (newStatus === 'Rejected') {
        reason = (await askText('Reason for rejecting this leave', { title: 'Reject leave', required: true, minLength: 3, confirmLabel: 'Reject', destructive: true })) ?? undefined;
        if (!reason) return;
      }
      await db.updateStaffLeaveStatus(id, newStatus, approverId, reason?.trim());
      toast.success(newStatus === 'Rejected' ? 'Leave rejected' : 'Leave approved');
      await loadLeaves();
    } catch (err: any) {
      toast.error(err?.message || 'The leave could not be updated.');
      await loadLeaves();
    }
  };

  const assignSubstituteToTimetable = async (
    leaveApp: { user_id?: string | null; staff_name?: string | null; start_date?: string; end_date?: string },
    substituteId: string
  ): Promise<number> => {
    const sub = activeTeachers.find((t) => t.id === substituteId);
    if (!sub) return 0;

    const sb = supabase as any;
    let query = sb.from('timetables').select('id, class_name, subject, day, start_time');
    if (leaveApp.user_id && IS_UUID(leaveApp.user_id)) {
      query = query.eq('teacher_id', leaveApp.user_id);
    } else if (leaveApp.staff_name) {
      query = query.ilike('teacher_name', leaveApp.staff_name);
    } else {
      return 0;
    }

    const { data: slots } = await query;
    const slotIds = ((slots || []) as any[]).map((s) => s.id).filter(Boolean);
    if (slotIds.length > 0) {
      await sb
        .from('timetables')
        .update({ teacher_id: sub.id, teacher_name: sub.name })
        .in('id', slotIds);
    }

    if (IS_UUID(sub.id)) {
      await db.createNotification({
        user_id: sub.id,
        title: 'Substitute Teaching Assignment',
        message: `You have been assigned as substitute for ${leaveApp.staff_name || 'faculty'} (${leaveApp.start_date || ''} to ${leaveApp.end_date || ''}). ${slotIds.length} timetable slot(s) updated.`,
        type: 'info',
        link: '/dashboard',
      }).catch(() => null);
    }

    await sb.from('audit_logs').insert({
      user_id: IS_UUID(user?.id) ? user?.id : null,
      user_email: user?.email || 'system@adhityan.edu',
      user_role: user?.role || 'hr_manager',
      action: 'substitute_teacher_assigned',
      entity_type: 'timetables',
      entity_id: sub.id,
      new_values: {
        substitute_name: sub.name,
        substitute_emp_id: sub.employeeCode,
        original_staff: leaveApp.staff_name,
        updated_slots: slotIds.length,
      },
    }).catch(() => null);

    return slotIds.length;
  };

  const handleConfirmApproveWithSub = async () => {
    if (!approveModalLeave) return;
    try {
      setSubmitting(true);
      const approverId = IS_UUID(user?.id) ? user.id : undefined;
      await db.updateStaffLeaveStatus(approveModalLeave.id, 'Approved', approverId);

      let updatedSlots = 0;
      if (approveSubId) {
        const sub = activeTeachers.find((t) => t.id === approveSubId);
        if (sub) {
          const subLabel = `${sub.employeeCode} • ${sub.name} (${sub.department})`;
          await (supabase as any)
            .from('staff_leave_applications')
            .update({ substitute_teacher_name: subLabel })
            .eq('id', approveModalLeave.id);
          updatedSlots = await assignSubstituteToTimetable(approveModalLeave, approveSubId);
        }
      }

      toast.success(
        approveSubId
          ? `Leave approved, substitute assigned & ${updatedSlots} timetable slot(s) updated`
          : 'Leave approved'
      );
      setApproveModalLeave(null);
      setApproveSubId('');
      await loadLeaves();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to approve leave.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setSubmitting(true);
      const targetUserId = IS_UUID(formData.staff_profile_id)
        ? formData.staff_profile_id
        : (IS_UUID(user?.id) ? user.id : undefined);
      const approverId = IS_UUID(user?.id) ? user.id : undefined;

      const newLeave: Partial<StaffLeaveApplication> = {
        staff_name: formData.staff_name,
        department: formData.department,
        leave_type: formData.leave_type,
        start_date: formData.start_date,
        end_date: formData.end_date,
        total_days: Number(formData.total_days) || 1,
        reason: formData.reason,
        substitute_teacher_name: formData.substitute_teacher_name,
        status: 'Approved',
        approved_by: approverId,
        user_id: targetUserId
      };

      const days = Number(formData.total_days);
      const span = Math.floor((new Date(formData.end_date).getTime() - new Date(formData.start_date).getTime()) / 86400000) + 1;
      if (!(span >= 1) || !(days >= 1) || days > span) {
        toast.error(`Days must be between 1 and ${Math.max(span, 1)} for these dates.`);
        return;
      }
      const result = await db.submitStaffLeaveApplication(newLeave);
      if (!result) { toast.error('The leave could not be recorded (check the balance and your permissions).'); return; }
      let updatedSlots = 0;
      if (selectedFormSubId) {
        updatedSlots = await assignSubstituteToTimetable(
          {
            user_id: targetUserId || null,
            staff_name: formData.staff_name,
            start_date: formData.start_date,
            end_date: formData.end_date,
          },
          selectedFormSubId
        );
      }
      setLeaves(prev => [result, ...prev]);
      toast.success(
        selectedFormSubId
          ? `Leave recorded, substitute assigned & ${updatedSlots} timetable slot(s) updated`
          : 'Leave recorded'
      );
      setSelectedFormSubId('');
      setDialogOpen(false);
      setFormData({
        staff_profile_id: '',
        staff_name: '',
        department: 'Medical Laboratory Technology',
        leave_type: 'Casual Leave (CL)',
        start_date: new Date().toISOString().split('T')[0],
        end_date: new Date().toISOString().split('T')[0],
        total_days: 1,
        reason: '',
        substitute_teacher_name: '',
      });
    } catch (err: any) {
      toast.error(err?.message || 'Failed to record leave');
    } finally {
      setSubmitting(false);
    }
  };

  const roleByUserId = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of staffProfiles as any[]) {
      if (p?.id && p?.role) map.set(p.id, String(p.role));
    }
    return map;
  }, [staffProfiles]);

  const isLeaveFromTeachingStaff = useCallback(
    (l: StaffLeaveApplication) => {
      const role = l.user_id ? roleByUserId.get(l.user_id) : undefined;
      return isTeachingStaffRole(role);
    },
    [roleByUserId]
  );

  const leaveBalancesByStaff = useMemo(() => {
    const grouped = new Map<string, StaffLeaveApplication[]>();
    for (const l of leaves) {
      const key = String(l.user_id || l.staff_name || '');
      if (!key) continue;
      if (!grouped.has(key)) grouped.set(key, []);
      grouped.get(key)!.push(l);
    }
    const out = new Map<string, ReturnType<typeof computeStaffLeaveBalances>>();
    grouped.forEach((apps, key) => {
      const sample = apps[0];
      const role = sample?.user_id ? roleByUserId.get(sample.user_id) : undefined;
      const pol = resolvePolicyForStaff(policyConfig, role, sample?.department);
      out.set(key, computeStaffLeaveBalances(pol, apps));
    });
    return out;
  }, [leaves, roleByUserId, policyConfig]);

  const handleSaveNonTeachingPolicy = async () => {
    setSavingNonTeachingPolicy(true);
    try {
      const saved = await staffLeavePolicyService.saveNonTeachingPolicy(
        {
          casualLeaveAnnual: Math.max(0, Number(nonTeachingDraft.casualLeaveAnnual || 0)),
          medicalLeaveAnnual: Math.max(0, Number(nonTeachingDraft.medicalLeaveAnnual || 0)),
          earnedLeaveAnnual: Math.max(0, Number(nonTeachingDraft.earnedLeaveAnnual || 0)),
          earnedLeaveAccrualPerMonth: Math.max(0, Number(nonTeachingDraft.earnedLeaveAccrualPerMonth || 0)),
          maxCarryForward: Math.max(0, Number(nonTeachingDraft.maxCarryForward || 0)),
          maxConsecutiveDays: Math.max(1, Number(nonTeachingDraft.maxConsecutiveDays || 1)),
          requireAdvanceNoticeDays: Math.max(0, Number(nonTeachingDraft.requireAdvanceNoticeDays || 0)),
        },
        user?.name || user?.email || 'HR Manager'
      );
      setPolicyConfig(saved);
      setNonTeachingDraft(saved.nonTeachingPolicy);
      toast.success('Non-teaching staff leave policy saved to Supabase.');
    } catch (err: any) {
      toast.error(err?.message || 'Failed to save non-teaching leave policy.');
    } finally {
      setSavingNonTeachingPolicy(false);
    }
  };

  const filteredLeaves = useMemo(() => {
    return leaves.filter(l => {
      const matchStatus = statusFilter === 'All' || l.status === statusFilter;
      const isTeaching = isLeaveFromTeachingStaff(l);
      const matchCategory =
        categoryFilter === 'all' ||
        (categoryFilter === 'teaching' && isTeaching) ||
        (categoryFilter === 'non_teaching' && !isTeaching);
      const matchSearch = !searchQuery || 
        l.staff_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        l.department.toLowerCase().includes(searchQuery.toLowerCase()) ||
        l.leave_type.toLowerCase().includes(searchQuery.toLowerCase());
      return matchStatus && matchCategory && matchSearch;
    });
  }, [leaves, statusFilter, categoryFilter, searchQuery, isLeaveFromTeachingStaff]);

  return (
    <div className="space-y-6">
      {/* Top Banner */}
      <div className="bg-white p-5 border border-slate-200/80 rounded-2xl shadow-xs flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center space-x-2">
            <h2 className="text-xl font-bold text-slate-900 tracking-tight">Staff Leave & Substitute Faculty Desk</h2>
            <Badge variant="outline" className="text-xs font-semibold bg-blue-50 text-blue-700 border-blue-200">
              Zero Lecture Leakage Guarantee
            </Badge>
          </div>
          <p className="text-xs text-slate-500">
            Track Casual (CL), Medical (ML), Earned (EL), and On-Duty (OD) applications with designated lecture proxies.
          </p>
        </div>

        <div className="flex items-center space-x-2">
          <Button variant="outline" size="sm" onClick={loadLeaves} className="h-9 text-xs">
            <RefreshCw className="w-3.5 h-3.5 mr-1.5" /> Refresh
          </Button>

          <Button
            size="sm"
            onClick={() => setDialogOpen(true)}
            className="h-9 text-xs font-semibold bg-[#1D61E7] hover:bg-blue-700 text-white shadow-xs"
          >
            <Plus className="w-3.5 h-3.5 mr-1.5" /> Record Leave Application
          </Button>
        </div>
      </div>

      {/* Non-Teaching Leave Quotas Overview Strip (Live from Supabase) */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
        <div className="p-3 bg-white border border-slate-200 rounded-xl">
          <span className="text-[10px] uppercase font-bold text-slate-500 block">Casual Leave (CL)</span>
          <div className="text-base font-bold text-slate-900">{policyConfig.nonTeachingPolicy.casualLeaveAnnual} Days / Year</div>
          <span className="text-[10px] text-slate-400">Non-teaching quota</span>
        </div>
        <div className="p-3 bg-white border border-slate-200 rounded-xl">
          <span className="text-[10px] uppercase font-bold text-slate-500 block">Medical Leave (ML)</span>
          <div className="text-base font-bold text-emerald-700">{policyConfig.nonTeachingPolicy.medicalLeaveAnnual} Days / Year</div>
          <span className="text-[10px] text-slate-400">Non-teaching quota</span>
        </div>
        <div className="p-3 bg-white border border-slate-200 rounded-xl">
          <span className="text-[10px] uppercase font-bold text-slate-500 block">Earned Leave (EL)</span>
          <div className="text-base font-bold text-blue-700">{policyConfig.nonTeachingPolicy.earnedLeaveAnnual} Days / Year</div>
          <span className="text-[10px] text-slate-400">{policyConfig.nonTeachingPolicy.earnedLeaveAccrualPerMonth}/mo accrual</span>
        </div>
        <div className="p-3 bg-white border border-slate-200 rounded-xl">
          <span className="text-[10px] uppercase font-bold text-slate-500 block">Max Carry Forward</span>
          <div className="text-base font-bold text-amber-700">{policyConfig.nonTeachingPolicy.maxCarryForward} Days</div>
          <span className="text-[10px] text-slate-400">Teaching managed by HOD</span>
        </div>
      </div>

      {/* Non-Teaching Staff Leave Policy & Earned Leave Configuration (HR Managed) */}
      <Card className="bg-white border-blue-200/80 shadow-2xs">
        <CardHeader className="py-3 px-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <CardTitle className="text-sm font-bold flex items-center gap-2 text-slate-900">
              <Settings2 className="w-4 h-4 text-blue-700" />
              Non-Teaching Staff Leave Policy &amp; Earned Leave Settings
            </CardTitle>
            <CardDescription className="text-xs">
              Managed by HR Manager for all non-teaching staff. Teaching staff leave policies are managed per department by their HOD.
            </CardDescription>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-8 text-xs shrink-0"
            onClick={() => setNonTeachingPolicyOpen((v) => !v)}
          >
            {nonTeachingPolicyOpen ? 'Hide Policy' : 'Configure Policy'}
          </Button>
        </CardHeader>
        {nonTeachingPolicyOpen && (
          <CardContent className="pt-3 pb-4 px-4 border-t border-slate-100 space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="space-y-1">
                <span className="text-[11px] font-medium text-slate-600">Casual Leave / Year</span>
                <Input
                  type="number"
                  min={0}
                  value={nonTeachingDraft.casualLeaveAnnual}
                  onChange={(e) => setNonTeachingDraft((p) => ({ ...p, casualLeaveAnnual: Number(e.target.value) }))}
                  className="h-8 text-xs"
                />
              </div>
              <div className="space-y-1">
                <span className="text-[11px] font-medium text-slate-600">Medical Leave / Year</span>
                <Input
                  type="number"
                  min={0}
                  value={nonTeachingDraft.medicalLeaveAnnual}
                  onChange={(e) => setNonTeachingDraft((p) => ({ ...p, medicalLeaveAnnual: Number(e.target.value) }))}
                  className="h-8 text-xs"
                />
              </div>
              <div className="space-y-1">
                <span className="text-[11px] font-medium text-slate-600">Earned Leave / Year</span>
                <Input
                  type="number"
                  min={0}
                  value={nonTeachingDraft.earnedLeaveAnnual}
                  onChange={(e) => setNonTeachingDraft((p) => ({ ...p, earnedLeaveAnnual: Number(e.target.value) }))}
                  className="h-8 text-xs"
                />
              </div>
              <div className="space-y-1">
                <span className="text-[11px] font-medium text-slate-600">EL Accrual / Month</span>
                <Input
                  type="number"
                  min={0}
                  step={0.25}
                  value={nonTeachingDraft.earnedLeaveAccrualPerMonth}
                  onChange={(e) => setNonTeachingDraft((p) => ({ ...p, earnedLeaveAccrualPerMonth: Number(e.target.value) }))}
                  className="h-8 text-xs"
                />
              </div>
              <div className="space-y-1">
                <span className="text-[11px] font-medium text-slate-600">Max Carry Forward</span>
                <Input
                  type="number"
                  min={0}
                  value={nonTeachingDraft.maxCarryForward}
                  onChange={(e) => setNonTeachingDraft((p) => ({ ...p, maxCarryForward: Number(e.target.value) }))}
                  className="h-8 text-xs"
                />
              </div>
              <div className="space-y-1">
                <span className="text-[11px] font-medium text-slate-600">Max Consecutive Days</span>
                <Input
                  type="number"
                  min={1}
                  value={nonTeachingDraft.maxConsecutiveDays}
                  onChange={(e) => setNonTeachingDraft((p) => ({ ...p, maxConsecutiveDays: Number(e.target.value) }))}
                  className="h-8 text-xs"
                />
              </div>
              <div className="space-y-1">
                <span className="text-[11px] font-medium text-slate-600">Advance Notice (Days)</span>
                <Input
                  type="number"
                  min={0}
                  value={nonTeachingDraft.requireAdvanceNoticeDays}
                  onChange={(e) => setNonTeachingDraft((p) => ({ ...p, requireAdvanceNoticeDays: Number(e.target.value) }))}
                  className="h-8 text-xs"
                />
              </div>
            </div>
            <div className="flex justify-end">
              <Button
                type="button"
                size="sm"
                className="h-8 text-xs bg-[#1D61E7] hover:bg-blue-700 text-white"
                disabled={savingNonTeachingPolicy}
                onClick={() => void handleSaveNonTeachingPolicy()}
              >
                <Save className="w-3.5 h-3.5 mr-1.5" />
                {savingNonTeachingPolicy ? 'Saving...' : 'Save Non-Teaching Policy'}
              </Button>
            </div>
          </CardContent>
        )}
      </Card>

      {/* Leave & Permission Salary Deduction Rules */}
      <Card className="bg-white border-slate-200/80 shadow-2xs">
        <CardHeader className="pb-3 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <CardTitle className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Settings2 className="w-4 h-4 text-[#1D61E7]" />
              Leave &amp; Permission Salary Deduction Rules
            </CardTitle>
            <CardDescription className="text-xs text-slate-500">
              Automatically applied during Monthly Payroll calculation for Absent/LOP days, Half-days, and excess Permission hours.
            </CardDescription>
          </div>
          <Button
            size="sm"
            disabled={savingRules}
            onClick={async () => {
              try {
                setSavingRules(true);
                const types = lopTypesText
                  .split(',')
                  .map((s) => s.trim())
                  .filter(Boolean);
                const saved = await hrAttendanceLeaveService.saveLeaveDeductionRules(
                  { ...deductionRules, lopLeaveTypes: types.length > 0 ? types : ['LOP', 'Loss of Pay', 'Unpaid'] },
                  payrollSettings
                );
                setDeductionRules(saved);
                setLopTypesText(saved.lopLeaveTypes.join(', '));
                toast.success('Leave & permission salary deduction rules saved to Supabase.');
              } catch (err: any) {
                toast.error(err?.message || 'Failed to save deduction rules.');
              } finally {
                setSavingRules(false);
              }
            }}
            className="h-8 text-xs bg-[#1D61E7] text-white"
          >
            <Save className="w-3.5 h-3.5 mr-1.5" /> {savingRules ? 'Saving...' : 'Save Deduction Rules'}
          </Button>
        </CardHeader>
        <CardContent className="pt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
          <div className="space-y-1">
            <label className="font-semibold text-slate-700">Full-Day Leave / Absent (% of daily pay)</label>
            <Input
              type="number"
              min={0}
              max={200}
              value={deductionRules.fullDayDeductionPct}
              onChange={(e) => setDeductionRules((prev) => ({ ...prev, fullDayDeductionPct: Number(e.target.value || 0) }))}
              className="h-8 text-xs font-mono"
            />
          </div>
          <div className="space-y-1">
            <label className="font-semibold text-slate-700">Half-Day Leave (% of daily pay)</label>
            <Input
              type="number"
              min={0}
              max={100}
              value={deductionRules.halfDayDeductionPct}
              onChange={(e) => setDeductionRules((prev) => ({ ...prev, halfDayDeductionPct: Number(e.target.value || 0) }))}
              className="h-8 text-xs font-mono"
            />
          </div>
          <div className="space-y-1">
            <label className="font-semibold text-slate-700">Free Permission Hours / Month</label>
            <Input
              type="number"
              min={0}
              max={40}
              step={0.5}
              value={deductionRules.permissionFreeHours}
              onChange={(e) => setDeductionRules((prev) => ({ ...prev, permissionFreeHours: Number(e.target.value || 0) }))}
              className="h-8 text-xs font-mono"
            />
          </div>
          <div className="space-y-1">
            <label className="font-semibold text-slate-700">Excess Permission Ded. (% / hr)</label>
            <Input
              type="number"
              min={0}
              max={100}
              step={0.5}
              value={deductionRules.permissionHourlyDeductionPct}
              onChange={(e) => setDeductionRules((prev) => ({ ...prev, permissionHourlyDeductionPct: Number(e.target.value || 0) }))}
              className="h-8 text-xs font-mono"
            />
          </div>
          <div className="space-y-1">
            <label className="font-semibold text-slate-700">LOP Leave Types (comma-separated)</label>
            <Input
              value={lopTypesText}
              onChange={(e) => setLopTypesText(e.target.value)}
              placeholder="LOP, Loss of Pay, Unpaid"
              className="h-8 text-xs"
            />
          </div>
        </CardContent>
      </Card>

      {/* Main Table Card */}
      <Card className="bg-white border-slate-200/80 shadow-2xs">
        <CardHeader className="pb-3 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center space-x-2">
            <div className="flex space-x-1">
              {['All', 'Pending_HOD', 'Approved', 'Rejected'].map((status) => (
                <button
                  key={status}
                  type="button"
                  onClick={() => setStatusFilter(status)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                    statusFilter === status
                      ? 'bg-[#1D61E7] text-white shadow-xs'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {status === 'Pending_HOD' ? 'Pending' : status}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[11px]">
              {(
                [
                  { id: 'all', label: 'All Staff' },
                  { id: 'non_teaching', label: 'Non-Teaching' },
                  { id: 'teaching', label: 'Teaching' },
                ] as const
              ).map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategoryFilter(cat.id)}
                  className={`px-2 py-1 rounded-md font-medium transition-colors ${
                    categoryFilter === cat.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>
            <div className="relative w-full md:w-64">
              <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-400" />
              <Input
                placeholder="Search faculty / dept / leave type..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9 h-8 text-xs bg-slate-50/50"
              />
            </div>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px] font-bold tracking-wider">
                <tr>
                  <th className="p-3">Faculty / Staff Member</th>
                  <th className="p-3">Department</th>
                  <th className="p-3">Leave Type</th>
                  <th className="p-3">Date Range</th>
                  <th className="p-3">Days</th>
                  <th className="p-3">Substitute Teacher</th>
                  <th className="p-3">Status</th>
                  <th className="p-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredLeaves.map((l) => {
                  const isTeaching = isLeaveFromTeachingStaff(l);
                  const bal = leaveBalancesByStaff.get(String(l.user_id || l.staff_name || ''));
                  return (
                  <tr key={l.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="p-3">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-bold text-slate-900">{l.staff_name}</span>
                        <Badge
                          variant="outline"
                          className={`text-[9px] px-1.5 py-0 h-4 ${
                            isTeaching
                              ? 'bg-teal-50 text-teal-700 border-teal-200'
                              : 'bg-indigo-50 text-indigo-700 border-indigo-200'
                          }`}
                        >
                          {isTeaching ? 'Teaching' : 'Non-Teaching'}
                        </Badge>
                      </div>
                      <div className="text-[10px] text-slate-500 line-clamp-1">{l.reason}</div>
                      {bal && (
                        <div className="text-[10px] text-slate-500 mt-0.5">
                          Bal: CL {bal.casual.remaining}/{bal.casual.entitled} • ML {bal.medical.remaining}/{bal.medical.entitled} • EL {bal.earned.remaining}/{bal.earned.entitled}
                        </div>
                      )}
                    </td>
                    <td className="p-3 text-slate-600">{l.department}</td>
                    <td className="p-3">
                      <Badge variant="outline" className="text-[10px] font-semibold bg-slate-50 text-slate-700">
                        {l.leave_type}
                      </Badge>
                    </td>
                    <td className="p-3 font-mono text-slate-600 text-[11px]">
                      {l.start_date} to {l.end_date}
                    </td>
                    <td className="p-3 font-bold text-slate-800">
                      {l.total_days} {l.total_days === 1 ? 'day' : 'days'}
                    </td>
                    <td className="p-3 text-slate-700">
                      {l.substitute_teacher_name ? (
                        <div className="flex items-center text-emerald-700 font-medium text-[11px]">
                          <UserCheck className="w-3.5 h-3.5 mr-1 text-emerald-600 shrink-0" />
                          <span className="line-clamp-1">{l.substitute_teacher_name}</span>
                        </div>
                      ) : (
                        <span className="text-amber-600 text-[11px]">No proxy assigned</span>
                      )}
                    </td>
                    <td className="p-3">
                      <Badge
                        className={`text-[10px] font-semibold ${
                          l.status === 'Approved'
                            ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                            : l.status === 'Rejected'
                            ? 'bg-rose-100 text-rose-800 border-rose-200'
                            : 'bg-amber-100 text-amber-800 border-amber-200'
                        }`}
                      >
                        {l.status === 'Pending_HOD' ? 'Pending Approval' : l.status}
                      </Badge>
                    </td>
                    <td className="p-3 text-right">
                      {l.status === 'Pending_HOD' ? (
                        <div className="flex items-center justify-end space-x-1.5">
                          <Button
                            size="sm"
                            onClick={() => {
                              setApproveModalLeave(l);
                              setApproveSubId('');
                            }}
                            className="h-7 px-2.5 text-[11px] bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
                          >
                            <CheckCircle2 className="w-3 h-3 mr-1" />
                            Approve
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleUpdateStatus(l.id, 'Rejected')}
                            className="h-7 px-2 text-[11px] text-rose-600 hover:bg-rose-50 border-rose-200 font-semibold"
                          >
                            <XCircle className="w-3 h-3 mr-1" />
                            Reject
                          </Button>
                        </div>
                      ) : (
                        <span className="text-[10px] text-slate-400">
                          {l.approved_by ? `By ${l.approved_by}` : 'Processed'}
                        </span>
                      )}
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Record Leave Application Modal */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-md bg-white p-6 rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center space-x-2">
              <Calendar className="w-4 h-4 text-primary" />
              <span>Record Faculty Leave Application</span>
            </DialogTitle>
          </DialogHeader>

          <form onSubmit={handleCreateLeave} className="space-y-3 pt-2 text-xs">
            {staffProfiles.length > 0 && (
              <div className="space-y-1">
                <label className="font-semibold text-slate-700">Quick Select Staff Member (Optional)</label>
                <select
                  value={formData.staff_profile_id}
                  onChange={(e) => {
                    const prof = staffProfiles.find(p => p.id === e.target.value);
                    if (prof) {
                      setFormData(prev => ({
                        ...prev,
                        staff_profile_id: prof.id,
                        staff_name: prof.name || prof.email,
                        department: prof.department || prev.department
                      }));
                    } else {
                      setFormData(prev => ({ ...prev, staff_profile_id: '' }));
                    }
                  }}
                  className="w-full h-8 px-2 text-xs border border-slate-200 rounded-lg bg-white"
                >
                  <option value="">-- Choose registered faculty / staff member --</option>
                  {staffProfiles.map((p: any) => {
                    const empId = p.employeeId || p.staff_id || p.login_id || `EMP-${String(p.id).slice(0, 6).toUpperCase()}`;
                    return (
                      <option key={p.id} value={p.id}>
                        {empId} — {p.name || p.email} ({String(p.role || 'staff').toUpperCase()} - {p.department || 'General'})
                      </option>
                    );
                  })}
                </select>
              </div>
            )}

            <div className="space-y-1">
              <label className="font-semibold text-slate-700">Staff / Faculty Name *</label>
              <Input
                required
                placeholder="e.g. Dr. Ramesh Kumar"
                value={formData.staff_name}
                onChange={(e) => setFormData({ ...formData, staff_name: e.target.value })}
                className="h-8 text-xs"
              />
            </div>

            <div className="space-y-1">
              <label className="font-semibold text-slate-700">Department</label>
              <select
                value={formData.department}
                onChange={(e) => setFormData({ ...formData, department: e.target.value })}
                className="w-full h-8 px-2 text-xs border border-slate-200 rounded-lg bg-white"
              >
                <option value="Medical Laboratory Technology">Medical Laboratory Technology</option>
                <option value="Dialysis Technology">Dialysis Technology</option>
                <option value="Radiology & Imaging Technology">Radiology & Imaging Technology</option>
                <option value="Operation Theatre & Anaesthesia">Operation Theatre & Anaesthesia</option>
                <option value="Cardiac Care Technology">Cardiac Care Technology</option>
                <option value="Physician Assistant">Physician Assistant</option>
                <option value="Administration & Finance">Administration & Finance</option>
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="font-semibold text-slate-700">Leave Type</label>
                <select
                  value={formData.leave_type}
                  onChange={(e) => setFormData({ ...formData, leave_type: e.target.value })}
                  className="w-full h-8 px-2 text-xs border border-slate-200 rounded-lg bg-white"
                >
                  <option value="Casual Leave (CL)">Casual Leave (CL)</option>
                  <option value="Medical Leave (ML)">Medical Leave (ML)</option>
                  <option value="Earned Leave (EL)">Earned Leave (EL)</option>
                  <option value="On Duty (OD)">On Duty (OD)</option>
                  <option value="Loss of Pay (LOP)">Loss of Pay (LOP)</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-slate-700">Total Days</label>
                <Input
                  type="number"
                  min="0.5"
                  step="0.5"
                  required
                  value={formData.total_days}
                  onChange={(e) => setFormData({ ...formData, total_days: Number(e.target.value) })}
                  className="h-8 text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="font-semibold text-slate-700">Start Date</label>
                <Input
                  type="date"
                  required
                  value={formData.start_date}
                  onChange={(e) => setFormData({ ...formData, start_date: e.target.value })}
                  className="h-8 text-xs"
                />
              </div>
              <div className="space-y-1">
                <label className="font-semibold text-slate-700">End Date</label>
                <Input
                  type="date"
                  required
                  value={formData.end_date}
                  onChange={(e) => setFormData({ ...formData, end_date: e.target.value })}
                  className="h-8 text-xs"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="font-semibold text-slate-700">Substitute Faculty Assignment (Search Active Teachers)</label>
              <Input
                placeholder="Search by Employee ID, name, department, or subject..."
                value={subSearch}
                onChange={(e) => setSubSearch(e.target.value)}
                className="h-8 text-xs"
              />
              <select
                value={selectedFormSubId}
                onChange={(e) => {
                  const subId = e.target.value;
                  setSelectedFormSubId(subId);
                  const t = activeTeachers.find((x) => x.id === subId);
                  setFormData({
                    ...formData,
                    substitute_teacher_name: t ? `${t.employeeCode} • ${t.name} (${t.department})` : '',
                  });
                }}
                className="w-full h-8 px-2.5 text-xs border border-slate-200 rounded-lg bg-white"
              >
                <option value="">-- Select Substitute Teacher (Optional) --</option>
                {activeTeachers
                  .filter((t) => {
                    if (formData.staff_profile_id && t.id === formData.staff_profile_id) return false;
                    const q = subSearch.trim().toLowerCase();
                    if (!q) return true;
                    return (
                      t.employeeCode.toLowerCase().includes(q) ||
                      t.name.toLowerCase().includes(q) ||
                      t.department.toLowerCase().includes(q) ||
                      t.subjects.some((s) => s.toLowerCase().includes(q))
                    );
                  })
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.employeeCode} • {t.name} • {t.department}{t.subjects.length > 0 ? ` • [${t.subjects.join(', ')}]` : ''}
                    </option>
                  ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="font-semibold text-slate-700">Reason for Leave</label>
              <textarea
                rows={2}
                required
                placeholder="Enter justification..."
                value={formData.reason}
                onChange={(e) => setFormData({ ...formData, reason: e.target.value })}
                className="w-full p-2 text-xs border border-slate-200 rounded-lg bg-white"
              />
            </div>

            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setDialogOpen(false)} className="h-8 text-xs">
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={submitting} className="h-8 text-xs bg-[#1D61E7] text-white">
                {submitting ? 'Recording...' : 'Approve & Sanction'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Approve Leave & Assign Substitute Teacher Modal */}
      <Dialog open={Boolean(approveModalLeave)} onOpenChange={(o) => !o && setApproveModalLeave(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">Approve Leave &amp; Assign Substitute Teacher</DialogTitle>
          </DialogHeader>
          {approveModalLeave && (
            <div className="space-y-3 text-xs">
              <div className="rounded-lg border bg-slate-50 p-3 space-y-1">
                <p className="font-semibold text-slate-900">{approveModalLeave.staff_name} ({approveModalLeave.department})</p>
                <p className="text-slate-600">{approveModalLeave.leave_type} • {approveModalLeave.start_date} to {approveModalLeave.end_date}</p>
                <p className="text-slate-500 italic">{approveModalLeave.reason}</p>
              </div>
              <div className="space-y-1.5">
                <label className="font-semibold text-slate-700">Search &amp; Select Substitute Teacher (Auto-updates Timetable)</label>
                <Input
                  placeholder="Search by Employee ID, name, department, or subject..."
                  value={subSearch}
                  onChange={(e) => setSubSearch(e.target.value)}
                  className="h-8 text-xs"
                />
                <select
                  value={approveSubId}
                  onChange={(e) => setApproveSubId(e.target.value)}
                  className="w-full h-9 px-2.5 text-xs border border-slate-200 rounded-lg bg-white"
                >
                  <option value="">-- Approve without timetable reassignment --</option>
                  {activeTeachers
                    .filter((t) => {
                      if (approveModalLeave.user_id && t.id === approveModalLeave.user_id) return false;
                      const q = subSearch.trim().toLowerCase();
                      if (!q) return true;
                      return (
                        t.employeeCode.toLowerCase().includes(q) ||
                        t.name.toLowerCase().includes(q) ||
                        t.department.toLowerCase().includes(q) ||
                        t.subjects.some((s) => s.toLowerCase().includes(q))
                      );
                    })
                    .map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.employeeCode} • {t.name} • {t.department}{t.subjects.length > 0 ? ` • [${t.subjects.join(', ')}]` : ''}
                      </option>
                    ))}
                </select>
                <p className="text-[11px] text-slate-500">
                  Selecting a substitute updates matching timetable slots and notifies the faculty member automatically.
                </p>
              </div>
            </div>
          )}
          <DialogFooter className="pt-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setApproveModalLeave(null)} className="h-8 text-xs">
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={submitting}
              onClick={() => void handleConfirmApproveWithSub()}
              className="h-8 text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
            >
              {submitting ? 'Approving...' : 'Approve Leave & Sync Timetable'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

