import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { PortalSvgBackground } from '@/components/ui/PortalSvgBackground';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { 
  Users, 
  DollarSign, 
  Calendar, 
  Briefcase, 
  GraduationCap, 
  UserPlus, 
  RefreshCw, 
  Search, 
  CheckCircle2, 
  ShieldCheck, 
  FileText,
  Building,
  CreditCard,
  Mail,
  Phone
} from 'lucide-react';
import { db } from '@/services/supabase/database';
import { supabase } from '@/lib/supabase';
import { StaffServiceRecord } from '@/types/database.types';
import { useAuth } from '@/context/AuthContext';
import { CorporatePayrollConsole } from '../hr/CorporatePayrollConsole';
import { PayrollRulesConfig } from '../hr/PayrollRulesConfig';
import { StaffAttendanceManager } from '../hr/StaffAttendanceManager';
import { hrBankVerificationService, type StaffBankVerification } from '@/services/hrBankVerificationService';
import { hrPayrollNotificationService } from '@/services/hrPayrollNotificationService';
import { validateServiceRecordInput } from '@/lib/payrollValidation';
import { StaffLeaveManager } from '../hr/StaffLeaveManager';
import { toast } from 'sonner';
import { InstitutionName } from '@/lib/institution';
import { useCollegeCourses } from '@/hooks/useCollegeCourses';
import { invalidateRequestCache } from '@/lib/requestCache';

const NON_ACADEMIC_STAFF_DEPARTMENTS = [
  'Human Resources & Admin',
  'Campus Finance & Accounts',
];

export default function HRManagerDashboard() {
  const { user, logout } = useAuth();
  const { collegeCourses, refresh: refreshCourses } = useCollegeCourses();
  const [searchParams, setSearchParams] = useSearchParams();
  const validHrTabs = ['payroll', 'attendance', 'leaves', 'directory'] as const;
  type HrTab = typeof validHrTabs[number];
  const urlTab = searchParams.get('tab');
  const activeTab: HrTab = urlTab && (validHrTabs as readonly string[]).includes(urlTab) ? (urlTab as HrTab) : 'payroll';
  const setActiveTab = (nextTab: HrTab) => {
    const next = new URLSearchParams(searchParams);
    if (nextTab === 'payroll') next.delete('tab');
    else next.set('tab', nextTab);
    setSearchParams(next, { replace: true });
  };
  const [staffRecords, setStaffRecords] = useState<StaffServiceRecord[]>([]);
  const [bankVerifications, setBankVerifications] = useState<Record<string, StaffBankVerification>>({});
  const [availableStaffProfiles, setAvailableStaffProfiles] = useState<
    Array<{
      id: string;
      name: string;
      email: string;
      role: string;
      department?: string;
      status?: string;
      login_id?: string;
      preferences?: Record<string, any>;
    }>
  >([]);
  const [selectedUserId, setSelectedUserId] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [deptFilter, setDeptFilter] = useState('All');
  const [addStaffOpen, setAddStaffOpen] = useState(false);
  const [savingStaff, setSavingStaff] = useState(false);

  // New staff registration form state
  const [newStaff, setNewStaff] = useState({
    employee_code: '',
    department: '',
    designation: '',
    qualification: '',
    date_of_joining: new Date().toISOString().split('T')[0],
    pan_number: '',
    pf_uan_number: '',
    bank_name: '',
    bank_account_no: '',
    bank_ifsc: '',
    account_holder_name: '',
    bank_verified: false,
    basic_pay: '' as string | number,
    da_pct: 0,
    hra_pct: 0,
    special_allowance: '' as string | number,
    monthly_tds: '' as string | number,
    other_deductions: '' as string | number,
    epf_opt_out: false,
    status: 'Active' as const
  });

  const [leavesToday, setLeavesToday] = useState(0);
  const [latestRun, setLatestRun] = useState<{ month_year: string; status: string; total_net_disbursed: number } | null>(null);

  const loadData = useCallback(async (isInitial = false) => {
    try {
      if (isInitial) setLoading(true);
      const [leavesList, payrollRuns, records, profilesRes, verifMap] = await Promise.all([
        db.getStaffLeaveApplications().catch(() => [] as any[]),
        db.getStaffPayrollRuns().catch(() => [] as any[]),
        db.getStaffServiceRecords(),
        supabase
          .from('profiles')
          .select('id, name, email, role, department, status, login_id, preferences')
          .not('role', 'in', '("student","parent")'),
        hrBankVerificationService.getAll().catch(() => ({})),
      ]);
      const today = new Date().toISOString().slice(0, 10);
      setLeavesToday(
        (leavesList || []).filter(
          (l: any) => l.status === 'Approved' && l.start_date <= today && l.end_date >= today
        ).length
      );
      setLatestRun((payrollRuns || []).find((x: any) => x.status !== 'Cancelled') ?? null);
      setStaffRecords(records || []);
      setBankVerifications(verifMap || {});
      const staffList = (profilesRes.data || []).filter(
        (p: any) => p.status !== 'inactive' && p.preferences?.status !== 'inactive'
      );
      setAvailableStaffProfiles(staffList);
      if (staffList.length > 0) {
        setSelectedUserId(prev => prev || staffList[0].id);
      }
    } catch (err) {
      console.warn('Failed to load HR staff records:', err);
      setStaffRecords([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData(true);
  }, [loadData]);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      invalidateRequestCache();
      setRefreshKey((k) => k + 1);
      await Promise.all([loadData(), refreshCourses()]);
    } finally {
      setRefreshing(false);
    }
  }, [loadData, refreshCourses]);

  const departmentOptions = useMemo(() => {
    const seen = new Map<string, string>();
    const addDept = (raw?: string | null) => {
      const name = String(raw || '').trim();
      if (!name) return;
      const key = name.toLowerCase();
      if (!seen.has(key)) seen.set(key, name);
    };
    collegeCourses.forEach((c) => addDept(c.name));
    NON_ACADEMIC_STAFF_DEPARTMENTS.forEach(addDept);
    staffRecords.forEach((r) => addDept(r.department));
    addDept(newStaff.department);
    return Array.from(seen.values());
  }, [collegeCourses, staffRecords, newStaff.department]);

  useEffect(() => {
    if (addStaffOpen && !newStaff.department && departmentOptions.length > 0) {
      setNewStaff((prev) => ({ ...prev, department: departmentOptions[0] }));
    }
  }, [addStaffOpen, newStaff.department, departmentOptions]);

  const teachingCount = availableStaffProfiles.filter(p => p.role === 'teacher' || p.role === 'hod').length;
  const nonTeachingCount = availableStaffProfiles.filter(p => !['teacher', 'hod'].includes(p.role)).length;
  const onLeaveToday = leavesToday;

  const handleSaveStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setSavingStaff(true);
      const targetUserId = selectedUserId || availableStaffProfiles[0]?.id;
      if (!targetUserId) {
        toast.error('No valid staff user profile found. Please create a staff user account first.');
        return;
      }

      const validationErr = validateServiceRecordInput({
        employee_code: newStaff.employee_code,
        basic_pay: newStaff.basic_pay,
        da_pct: newStaff.da_pct,
        hra_pct: newStaff.hra_pct,
        special_allowance: newStaff.special_allowance,
        monthly_tds: newStaff.monthly_tds,
        other_deductions: newStaff.other_deductions,
        bank_ifsc: newStaff.bank_ifsc,
        pan_number: newStaff.pan_number,
      });
      if (validationErr) {
        toast.error(validationErr);
        return;
      }

      const dupCode = staffRecords.find(
        (r) =>
          r.user_id !== targetUserId &&
          r.employee_code?.trim().toLowerCase() === newStaff.employee_code.trim().toLowerCase()
      );
      if (dupCode) {
        toast.error(`Employee code "${newStaff.employee_code}" is already assigned to another staff member.`);
        return;
      }

      const { account_holder_name, bank_verified, ...servicePayload } = newStaff;
      const res = await db.upsertStaffServiceRecord({
        ...servicePayload,
        employee_code: newStaff.employee_code.trim(),
        bank_ifsc: newStaff.bank_ifsc ? newStaff.bank_ifsc.trim().toUpperCase() : '',
        pan_number: newStaff.pan_number ? newStaff.pan_number.trim().toUpperCase() : '',
        basic_pay: Number(newStaff.basic_pay || 0),
        special_allowance: Number(newStaff.special_allowance || 0),
        monthly_tds: Math.max(0, Number(newStaff.monthly_tds || 0)),
        other_deductions: Math.max(0, Number(newStaff.other_deductions || 0)),
        user_id: targetUserId
      });

      const profile = availableStaffProfiles.find((p) => p.id === targetUserId);
      const holderName = (account_holder_name || profile?.name || res.employee_code).trim();
      const canVerify = Boolean(bank_verified && res.bank_account_no && res.bank_ifsc);
      const nextVerif = await hrBankVerificationService.upsert({
        userId: targetUserId,
        employeeCode: res.employee_code,
        accountHolderName: holderName,
        bankName: res.bank_name || undefined,
        bankAccountNo: res.bank_account_no || undefined,
        bankIfsc: res.bank_ifsc || undefined,
        verified: canVerify,
        method: canVerify ? 'HR Verified (Manual)' : 'Unverified',
        verifiedBy: canVerify ? (user?.email || 'hr_manager') : undefined,
        verifiedAt: canVerify ? new Date().toISOString() : undefined,
      }).catch(() => bankVerifications);
      setBankVerifications(nextVerif);

      await hrPayrollNotificationService.recordHistoryEvent({
        category: 'salary_setup',
        employeeCode: res.employee_code,
        employeeName: profile?.name || res.designation,
        summary: `Updated salary setup (Basic ₹${Number(res.basic_pay || 0).toLocaleString('en-IN')}) & bank details`,
        actorEmail: user?.email || 'hr_manager',
      }).catch(() => null);

      setStaffRecords(prev => [res, ...prev.filter(r => r.user_id !== res.user_id)]);
      toast.success(`Service record saved for ${res.employee_code}`);
      setNewStaff({
        employee_code: '',
        department: '',
        designation: '',
        qualification: '',
        date_of_joining: new Date().toISOString().split('T')[0],
        pan_number: '',
        pf_uan_number: '',
        bank_name: '',
        bank_account_no: '',
        bank_ifsc: '',
        account_holder_name: '',
        bank_verified: false,
        basic_pay: '',
        da_pct: 0,
        hra_pct: 0,
        special_allowance: '',
        monthly_tds: '',
        other_deductions: '',
        epf_opt_out: false,
        status: 'Active' as const
      });
      setAddStaffOpen(false);
    } catch (err: any) {
      console.error('Error creating staff service record:', err);
      toast.error(err?.message || 'Failed to create staff service record');
    } finally {
      setSavingStaff(false);
    }
  };

  const openEditStaff = (r: StaffServiceRecord) => {
    const key = r.user_id || r.employee_code;
    const verif = bankVerifications[key];
    const profile = availableStaffProfiles.find((p) => p.id === r.user_id);
    setSelectedUserId(r.user_id || '');
    setNewStaff({
      employee_code: r.employee_code || '',
      designation: r.designation || '',
      department: r.department || 'Human Resources & Admin',
      qualification: r.qualification || '',
      date_of_joining: r.date_of_joining || new Date().toISOString().split('T')[0],
      pan_number: r.pan_number || '',
      pf_uan_number: r.pf_uan_number || '',
      bank_name: r.bank_name || '',
      bank_account_no: r.bank_account_no || '',
      bank_ifsc: r.bank_ifsc || '',
      account_holder_name: verif?.accountHolderName || profile?.name || '',
      bank_verified: Boolean(verif?.verified),
      basic_pay: String(r.basic_pay ?? ''),
      da_pct: Number(r.da_pct ?? 0),
      hra_pct: Number(r.hra_pct ?? 0),
      special_allowance: String(r.special_allowance ?? ''),
      monthly_tds: String(r.monthly_tds ?? ''),
      other_deductions: String(r.other_deductions ?? ''),
      epf_opt_out: Boolean(r.epf_opt_out),
      status: (r.status as any) || 'Active',
    });
    setAddStaffOpen(true);
  };

  const openOnboardForProfile = (p: { id: string; name: string; email: string; role: string; department?: string }) => {
    const verif = bankVerifications[p.id];
    setSelectedUserId(p.id);
    setNewStaff({
      employee_code: `EMP-${p.id.slice(0, 6).toUpperCase()}`,
      designation: p.role.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
      department: p.department || 'Human Resources & Admin',
      qualification: '',
      date_of_joining: new Date().toISOString().split('T')[0],
      pan_number: '',
      pf_uan_number: '',
      bank_name: verif?.bankName || '',
      bank_account_no: verif?.bankAccountNo || '',
      bank_ifsc: verif?.bankIfsc || '',
      account_holder_name: verif?.accountHolderName || p.name || '',
      bank_verified: false,
      basic_pay: '',
      da_pct: 0,
      hra_pct: 0,
      special_allowance: '',
      monthly_tds: '',
      other_deductions: '',
      epf_opt_out: false,
      status: 'Active',
    });
    setAddStaffOpen(true);
  };

  const handleToggleBankVerification = async (r: StaffServiceRecord) => {
    const key = r.user_id || r.employee_code;
    const current = bankVerifications[key];
    const effectiveAcc = r.bank_account_no || current?.bankAccountNo || '';
    const effectiveIfsc = r.bank_ifsc || current?.bankIfsc || '';
    const effectiveBank = r.bank_name || current?.bankName || '';
    if (!effectiveAcc || !effectiveIfsc) {
      toast.error('Add bank account number and IFSC before marking verified.');
      return;
    }
    const profile = availableStaffProfiles.find((p) => p.id === r.user_id);
    const nextVerified = !current?.verified;
    try {
      if (nextVerified && (!r.bank_account_no || !r.bank_ifsc) && current?.bankAccountNo && current?.bankIfsc) {
        const synced = await db.upsertStaffServiceRecord({
          ...r,
          bank_name: effectiveBank,
          bank_account_no: effectiveAcc,
          bank_ifsc: effectiveIfsc.toUpperCase(),
        });
        setStaffRecords((prev) => [synced, ...prev.filter((x) => x.id !== synced.id)]);
      }

      const updated = await hrBankVerificationService.upsert({
        userId: r.user_id || '',
        employeeCode: r.employee_code,
        accountHolderName: current?.accountHolderName || profile?.name || r.designation || r.employee_code,
        bankName: effectiveBank || undefined,
        bankAccountNo: effectiveAcc,
        bankIfsc: effectiveIfsc.toUpperCase(),
        verified: nextVerified,
        method: nextVerified ? 'HR Verified (Manual)' : 'Unverified',
        verifiedBy: nextVerified ? (user?.email || 'hr_manager') : undefined,
        verifiedAt: nextVerified ? new Date().toISOString() : undefined,
      });
      setBankVerifications(updated);

      await hrPayrollNotificationService.recordHistoryEvent({
        category: 'bank_verification',
        employeeCode: r.employee_code,
        employeeName: profile?.name || r.designation,
        summary: nextVerified ? `Bank account verified (•••• ${effectiveAcc.slice(-4)})` : 'Bank verification revoked',
        actorEmail: user?.email || 'hr_manager',
      }).catch(() => null);

      if (nextVerified && r.user_id) {
        await hrPayrollNotificationService.pushNotification({
          id: `bank-${r.user_id}-${Date.now()}`,
          userId: r.user_id,
          employeeCode: r.employee_code,
          type: 'bank_verified',
          title: 'Bank Account Verified by HR',
          message: `Your bank account (•••• ${effectiveAcc.slice(-4)}, ${effectiveIfsc.toUpperCase()}) is verified and eligible for salary payouts.`,
          read: false,
          createdAt: new Date().toISOString(),
        }).catch(() => null);
      }

      toast.success(
        nextVerified
          ? `Bank A/C marked HR-Verified for ${r.employee_code}. (Bank API penny-drop pending integration)`
          : `Bank verification revoked for ${r.employee_code}`
      );
    } catch (err: any) {
      toast.error(err?.message || 'Failed to update bank verification status.');
    }
  };

  const pendingOnboardingProfiles = useMemo(() => {
    const onboardedUserIds = new Set(staffRecords.map((r) => r.user_id).filter(Boolean));
    return availableStaffProfiles.filter((p) => !onboardedUserIds.has(p.id));
  }, [availableStaffProfiles, staffRecords]);

  const filteredStaff = useMemo(() => {
    return staffRecords.filter(r => {
      const matchDept = deptFilter === 'All' || r.department === deptFilter;
      const matchSearch = !searchQuery ||
        r.employee_code.toLowerCase().includes(searchQuery.toLowerCase()) ||
        r.department.toLowerCase().includes(searchQuery.toLowerCase()) ||
        r.designation.toLowerCase().includes(searchQuery.toLowerCase());
      return matchDept && matchSearch;
    });
  }, [staffRecords, deptFilter, searchQuery]);

  return (
    <div className="hr-portal-root relative min-h-screen bg-[#F7F4EE] text-[#0B2340] p-4 sm:p-6 lg:p-8">
      <PortalSvgBackground variant="hr" />
      <div className="relative z-10 space-y-6">
      {/* Top Directorate Header */}
      <div className="bg-white/95 backdrop-blur-sm p-5 border border-[#7EB5E4]/40 rounded-2xl shadow-xs flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="flex items-center space-x-3">
          <div className="w-10 h-10 rounded-xl bg-[#071E47] text-white flex items-center justify-center font-bold text-sm">
            HR
          </div>
          <div>
            <div className="flex items-center space-x-2">
              <h1 className="text-xl font-bold text-slate-900 tracking-tight">
                Directorate of Human Resources & Staff Administration
              </h1>
              <Badge className="bg-blue-100 text-blue-800 text-[10px] font-bold border-blue-200">
                Institutional HRMS
              </Badge>
            </div>
            <p className="text-xs text-slate-500">
              <InstitutionName /> | Logged in as: <span className="font-semibold text-slate-700">{user?.name || 'Director of HR'}</span>
            </p>
          </div>
        </div>

        <div className="flex items-center space-x-2 w-full md:w-auto justify-end">
          <Button variant="outline" size="sm" onClick={() => void handleRefresh()} disabled={refreshing || loading} className="h-9 text-xs">
            <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${refreshing || loading ? 'animate-spin' : ''}`} />
            {refreshing ? 'Refreshing...' : 'Refresh'}
          </Button>
          <Button
            size="sm"
            onClick={() => setAddStaffOpen(true)}
            className="h-9 text-xs font-semibold bg-[#1D61E7] hover:bg-blue-700 text-white shadow-xs"
          >
            <UserPlus className="w-3.5 h-3.5 mr-1.5" /> Onboard New Staff
          </Button>
        </div>
      </div>

      {/* Institutional HR KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="group bg-white border-slate-200/80 shadow-2xs transition-all duration-200 hover:-translate-y-1.5 hover:border-[#0B2340]/45 hover:shadow-[0_14px_28px_-10px_rgba(11, 35, 64,0.20)]">
          <CardContent className="p-4 space-y-1">
            <div className="flex items-center justify-between text-slate-500">
              <span className="text-xs font-medium uppercase tracking-wider">Total Teaching Faculty</span>
              <GraduationCap className="w-4 h-4 text-primary transition-transform duration-200 group-hover:scale-110" />
            </div>
            <div className="text-2xl font-black text-slate-900">{teachingCount}</div>
            <span className="text-xs text-slate-500">Teacher accounts</span>
          </CardContent>
        </Card>

        <Card className="group bg-white border-slate-200/80 shadow-2xs transition-all duration-200 hover:-translate-y-1.5 hover:scale-[1.01] hover:border-[#1E56A0]/65 hover:shadow-[0_14px_28px_-10px_rgba(30, 86, 160,0.22)]">
          <CardContent className="p-4 space-y-1">
            <div className="flex items-center justify-between text-slate-500">
              <span className="text-xs font-medium uppercase tracking-wider">Non-Teaching Staff</span>
              <Users className="w-4 h-4 text-blue-600 transition-transform duration-200 group-hover:scale-110" />
            </div>
            <div className="text-2xl font-black text-slate-900">{nonTeachingCount}</div>
            <span className="text-xs text-slate-500">Other staff accounts</span>
          </CardContent>
        </Card>

        <Card className="group bg-white border-slate-200/80 shadow-2xs transition-all duration-200 hover:-translate-y-1.5 hover:border-[#7EB5E4]/90 hover:shadow-[0_14px_28px_-10px_rgba(126, 181, 228,0.35)]">
          <CardContent className="p-4 space-y-1">
            <div className="flex items-center justify-between text-slate-500">
              <span className="text-xs font-medium uppercase tracking-wider">Monthly Payroll Bill</span>
              <DollarSign className="w-4 h-4 text-emerald-600 transition-transform duration-200 group-hover:scale-110" />
            </div>
            <div className="text-2xl font-black text-slate-900">{latestRun ? `₹ ${Number(latestRun.total_net_disbursed).toLocaleString('en-IN')}` : '—'}</div>
            <span className="text-xs text-slate-500">{latestRun ? `${latestRun.month_year} net (${latestRun.status})` : 'No payroll run yet'}</span>
          </CardContent>
        </Card>

        <Card className="group bg-white border-slate-200/80 shadow-2xs transition-all duration-200 hover:-translate-y-1.5 hover:border-[#1E56A0]/60 hover:shadow-[0_14px_28px_-10px_rgba(11, 35, 64,0.18)]">
          <CardContent className="p-4 space-y-1">
            <div className="flex items-center justify-between text-slate-500">
              <span className="text-xs font-medium uppercase tracking-wider">Staff On Leave Today</span>
              <Calendar className="w-4 h-4 text-amber-600 transition-transform duration-200 group-hover:scale-110" />
            </div>
            <div className="text-2xl font-black text-amber-700">{onLeaveToday}</div>
            <span className="text-xs text-slate-500">Approved leave covering today</span>
          </CardContent>
        </Card>
      </div>

      {/* Main Module Tabs */}
      <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as any)} className="w-full">
        <TabsList className="bg-white border border-slate-200/80 p-1 rounded-xl mb-4 shadow-2xs flex-wrap h-auto">
          <TabsTrigger value="payroll" className="text-xs font-semibold px-4 py-2">
            <DollarSign className="w-3.5 h-3.5 mr-1.5" />
            Monthly Payroll &amp; Disbursement
          </TabsTrigger>
          <TabsTrigger value="attendance" className="text-xs font-semibold px-4 py-2">
            <CheckCircle2 className="w-3.5 h-3.5 mr-1.5" />
            Staff Attendance &amp; Reports
          </TabsTrigger>
          <TabsTrigger value="leaves" className="text-xs font-semibold px-4 py-2">
            <Calendar className="w-3.5 h-3.5 mr-1.5" />
            Leave &amp; Deduction Rules
          </TabsTrigger>
          <TabsTrigger value="directory" className="text-xs font-semibold px-4 py-2">
            <Users className="w-3.5 h-3.5 mr-1.5" />
            Staff Bank &amp; Salary Setup ({staffRecords.length})
          </TabsTrigger>
        </TabsList>

        {/* TAB 1: CORPORATE PAYROLL CONSOLE */}
        <TabsContent value="payroll">
          <CorporatePayrollConsole key={`payroll-${refreshKey}`} />
        </TabsContent>

        {/* TAB 2: DAILY STAFF ATTENDANCE */}
        <TabsContent value="attendance">
          <StaffAttendanceManager key={`att-${refreshKey}`} staffRecords={staffRecords} staffProfiles={availableStaffProfiles} />
        </TabsContent>

        {/* TAB 3: LEAVE DESK */}
        <TabsContent value="leaves">
          <StaffLeaveManager key={`leaves-${refreshKey}`} />
        </TabsContent>

        {/* TAB 4: STAFF BANK, SALARY SETUP & PAYROLL RULES */}
        <TabsContent value="directory" className="space-y-5">
          <PayrollRulesConfig key={`rules-${refreshKey}`} />
          <Card className="bg-white border-slate-200/80 shadow-2xs">
            <CardHeader className="pb-3 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <CardTitle className="text-base font-bold text-slate-900">
                  Institutional Staff Service Register
                </CardTitle>
                <CardDescription className="text-xs text-slate-500">
                  Service records, salary structures, PF/PAN identifiers, and employment statuses.
                </CardDescription>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={deptFilter}
                  onChange={(e) => setDeptFilter(e.target.value)}
                  className="h-8 px-2 text-xs border border-slate-200 rounded-lg bg-white"
                >
                  <option value="All">All Departments</option>
                  {departmentOptions.map((dept) => (
                    <option key={dept} value={dept}>{dept}</option>
                  ))}
                </select>

                <div className="relative w-56">
                  <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <Input
                    placeholder="Search code / role..."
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
                      <th className="p-3">Employee Code</th>
                      <th className="p-3">Designation & Dept</th>
                      <th className="p-3">Qualification</th>
                      <th className="p-3">Joining Date</th>
                      <th className="p-3">PAN & UAN</th>
                      <th className="p-3">Bank Details</th>
                      <th className="p-3 text-right">Basic Pay</th>
                      <th className="p-3 text-center">Status</th>
                      <th className="p-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredStaff.map((r) => (
                      <tr key={r.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="p-3 font-mono font-bold text-slate-900">
                          {r.employee_code}
                        </td>
                        <td className="p-3">
                          <div className="font-bold text-slate-900">{r.designation}</div>
                          <div className="text-[11px] text-slate-500">{r.department}</div>
                        </td>
                        <td className="p-3 text-slate-700 font-medium">
                          {r.qualification || '—'}
                        </td>
                        <td className="p-3 text-slate-600 font-mono text-[11px]">
                          {r.date_of_joining}
                        </td>
                        <td className="p-3 text-slate-600 font-mono text-[10px]">
                          <div>PAN: {r.pan_number || 'Not Set'}</div>
                          <div>UAN: {r.pf_uan_number || 'Not Set'}</div>
                        </td>
                        <td className="p-3 text-slate-600 text-[11px]">
                          {(() => {
                            const key = r.user_id || r.employee_code;
                            const verif = bankVerifications[key];
                            const effectiveAcc = r.bank_account_no || verif?.bankAccountNo || '';
                            const effectiveIfsc = r.bank_ifsc || verif?.bankIfsc || '';
                            const effectiveBank = r.bank_name || verif?.bankName || 'Bank';
                            const isVerified = Boolean(verif?.verified && effectiveAcc && effectiveIfsc);
                            const isStaffSubmitted = Boolean(verif?.method === 'Pending HR Verification' && effectiveAcc);
                            return effectiveAcc ? (
                              <>
                                <div className="font-semibold text-slate-800 flex items-center gap-1.5">
                                  {effectiveBank}
                                  {isVerified ? (
                                    <Badge className="bg-emerald-100 text-emerald-800 border-emerald-200 text-[9px] px-1.5 py-0">
                                      {verif?.method || 'HR Verified'}
                                    </Badge>
                                  ) : isStaffSubmitted ? (
                                    <Badge className="bg-blue-100 text-blue-800 border-blue-200 text-[9px] px-1.5 py-0">
                                      Staff Submitted — Verify
                                    </Badge>
                                  ) : (
                                    <Badge variant="outline" className="text-[9px] px-1.5 py-0 text-amber-700 border-amber-300">
                                      Unverified (Ineligible)
                                    </Badge>
                                  )}
                                </div>
                                {verif?.accountHolderName && (
                                  <div className="text-[10px] text-slate-600">{verif.accountHolderName}</div>
                                )}
                                <div className="text-[10px] font-mono">•••• {effectiveAcc.slice(-4)} ({effectiveIfsc || 'No IFSC'})</div>
                              </>
                            ) : (
                              <span className="text-rose-600 font-semibold">Missing Bank A/C</span>
                            );
                          })()}
                        </td>
                        <td className="p-3 text-right font-mono font-bold text-slate-900">
                          ₹ {(r.basic_pay || 0).toLocaleString('en-IN')}
                        </td>
                        <td className="p-3 text-center">
                          <Badge
                            className={`text-[10px] font-semibold ${
                              r.status === 'Active'
                                ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                                : 'bg-amber-100 text-amber-800 border-amber-200'
                            }`}
                          >
                            {r.status}
                          </Badge>
                        </td>
                        <td className="p-3 text-right space-x-1 whitespace-nowrap">
                          {(() => {
                            const key = r.user_id || r.employee_code;
                            const verif = bankVerifications[key];
                            const hasAcc = Boolean((r.bank_account_no || verif?.bankAccountNo) && (r.bank_ifsc || verif?.bankIfsc));
                            return hasAcc ? (
                              <Button
                                size="sm"
                                variant="outline"
                                className={`h-7 text-[11px] ${
                                  verif?.verified
                                    ? 'border-amber-200 text-amber-700'
                                    : 'border-emerald-200 text-emerald-700'
                                }`}
                                onClick={() => void handleToggleBankVerification(r)}
                              >
                                {verif?.verified ? 'Revoke Verification' : 'Verify & Sync'}
                              </Button>
                            ) : null;
                          })()}
                          <Button size="sm" variant="outline" className="h-7 text-[11px]" onClick={() => openEditStaff(r)}>
                            Edit Bank &amp; Pay
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>

          {pendingOnboardingProfiles.length > 0 && (
            <Card className="bg-white border-slate-200/80 shadow-2xs">
              <CardHeader className="pb-3 border-b border-slate-100">
                <CardTitle className="text-sm font-bold text-slate-900">
                  All Teaching &amp; Non-Teaching Staff Pending Salary Setup ({pendingOnboardingProfiles.length})
                </CardTitle>
                <CardDescription className="text-xs text-slate-500">
                  Existing staff accounts without a payroll service record yet. Click Setup Salary &amp; Bank to onboard.
                </CardDescription>
              </CardHeader>
              <CardContent className="p-0 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b text-slate-500 uppercase text-[10px] font-bold">
                    <tr>
                      <th className="p-3">Staff Member</th>
                      <th className="p-3">Category / Role</th>
                      <th className="p-3">Department</th>
                      <th className="p-3">Staff-Submitted Bank</th>
                      <th className="p-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {pendingOnboardingProfiles.map((p) => {
                      const isTeaching = p.role === 'teacher' || p.role === 'hod';
                      const verif = bankVerifications[p.id];
                      return (
                        <tr key={p.id} className="hover:bg-slate-50/70">
                          <td className="p-3">
                            <div className="font-bold text-slate-900">{p.name}</div>
                            <div className="text-[10px] text-slate-500">{p.email}</div>
                          </td>
                          <td className="p-3">
                            <Badge variant="outline" className="text-[10px] mr-1">
                              {isTeaching ? 'Teaching' : 'Non-Teaching'}
                            </Badge>
                            <span className="text-[11px] text-slate-600">{p.role}</span>
                          </td>
                          <td className="p-3 text-slate-600">{p.department || 'General'}</td>
                          <td className="p-3 text-[11px]">
                            {verif?.bankAccountNo ? (
                              <span className="text-blue-700 font-medium">
                                {verif.bankName} •••• {verif.bankAccountNo.slice(-4)} ({verif.bankIfsc})
                              </span>
                            ) : (
                              <span className="text-slate-400">Not submitted</span>
                            )}
                          </td>
                          <td className="p-3 text-right">
                            <Button size="sm" variant="outline" className="h-7 text-[11px] border-blue-200 text-blue-700" onClick={() => openOnboardForProfile(p)}>
                              Setup Salary &amp; Bank
                            </Button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          )}
        </TabsContent>
      </Tabs>

      {/* Onboard New Staff Modal */}
      <Dialog open={addStaffOpen} onOpenChange={setAddStaffOpen}>
        <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto bg-white p-6 rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center space-x-2">
              <UserPlus className="w-4 h-4 text-primary" />
              <span>Onboard New Staff Member & Service Record</span>
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Configure employee code, monthly salary structure, and bank verification details.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveStaff} className="space-y-3 pt-2 text-xs">
            <div className="space-y-1">
              <label className="font-semibold text-slate-700">Link Staff Account (Identity Profile)</label>
              <select
                value={selectedUserId}
                onChange={(e) => setSelectedUserId(e.target.value)}
                className="w-full h-8 px-2 text-xs border border-slate-200 rounded-lg bg-white"
                required
              >
                {availableStaffProfiles.map(p => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.role.toUpperCase()} - {p.email})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="font-semibold text-slate-700">Employee Code</label>
                <Input
                  required
                  value={newStaff.employee_code}
                  onChange={(e) => setNewStaff({ ...newStaff, employee_code: e.target.value })}
                  className="h-8 text-xs font-mono"
                />
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-slate-700">Designation</label>
                <Input
                  required
                  placeholder="e.g. Assistant Professor"
                  value={newStaff.designation}
                  onChange={(e) => setNewStaff({ ...newStaff, designation: e.target.value })}
                  className="h-8 text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="font-semibold text-slate-700">Department</label>
                <select
                  value={newStaff.department}
                  onChange={(e) => setNewStaff({ ...newStaff, department: e.target.value })}
                  className="w-full h-8 px-2 text-xs border border-slate-200 rounded-lg bg-white"
                  required
                >
                  {!newStaff.department && (
                    <option value="" disabled>Select department</option>
                  )}
                  {departmentOptions.map((dept) => (
                    <option key={dept} value={dept}>{dept}</option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-slate-700">Highest Qualification</label>
                <Input
                  required
                  placeholder="e.g. Ph.D., M.Tech"
                  value={newStaff.qualification}
                  onChange={(e) => setNewStaff({ ...newStaff, qualification: e.target.value })}
                  className="h-8 text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="font-semibold text-slate-700">Monthly Basic Pay (₹)</label>
                <Input
                  type="number"
                  required
                  placeholder="Enter basic pay"
                  value={newStaff.basic_pay}
                  onChange={(e) => setNewStaff({ ...newStaff, basic_pay: e.target.value })}
                  className="h-8 text-xs font-mono"
                />
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-slate-700">Special Allowance (₹)</label>
                <Input
                  type="number"
                  placeholder="0"
                  value={newStaff.special_allowance}
                  onChange={(e) => setNewStaff({ ...newStaff, special_allowance: e.target.value })}
                  className="h-8 text-xs font-mono"
                />
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-slate-700">Monthly income tax (TDS, ₹)</label>
                <Input type="number" min={0} placeholder="0" value={newStaff.monthly_tds} onChange={(e) => setNewStaff({ ...newStaff, monthly_tds: e.target.value })} className="h-8 text-xs font-mono" />
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-slate-700">Other monthly deductions (₹)</label>
                <Input type="number" min={0} placeholder="0" value={newStaff.other_deductions} onChange={(e) => setNewStaff({ ...newStaff, other_deductions: e.target.value })} className="h-8 text-xs font-mono" />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="font-semibold text-slate-700">PAN Number</label>
                <Input
                  placeholder="e.g. ABCDE1234F"
                  value={newStaff.pan_number}
                  onChange={(e) => setNewStaff({ ...newStaff, pan_number: e.target.value.toUpperCase() })}
                  className="h-8 text-xs font-mono"
                />
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-slate-700">PF UAN Number</label>
                <Input
                  placeholder="e.g. 100847291823"
                  value={newStaff.pf_uan_number}
                  onChange={(e) => setNewStaff({ ...newStaff, pf_uan_number: e.target.value })}
                  className="h-8 text-xs font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="font-semibold text-slate-700">DA (% of Basic)</label>
                <Input type="number" min={0} max={200} value={newStaff.da_pct} onChange={(e) => setNewStaff({ ...newStaff, da_pct: Number(e.target.value || 0) })} className="h-8 text-xs font-mono" />
              </div>
              <div className="space-y-1">
                <label className="font-semibold text-slate-700">HRA (% of Basic)</label>
                <Input type="number" min={0} max={200} value={newStaff.hra_pct} onChange={(e) => setNewStaff({ ...newStaff, hra_pct: Number(e.target.value || 0) })} className="h-8 text-xs font-mono" />
              </div>
            </div>

            {(() => {
              const b = Number(newStaff.basic_pay || 0);
              const da = Math.round((b * Number(newStaff.da_pct || 0)) / 100);
              const hra = Math.round((b * Number(newStaff.hra_pct || 0)) / 100);
              const sp = Number(newStaff.special_allowance || 0);
              const gross = Math.round(b + da + hra + sp);
              const ded = Math.round(Number(newStaff.monthly_tds || 0) + Number(newStaff.other_deductions || 0));
              const net = Math.max(0, gross - ded);
              return (
                <div className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 flex items-center justify-between text-[11px]">
                  <span>Monthly Gross: <strong className="font-mono text-slate-900">₹{gross.toLocaleString('en-IN')}</strong></span>
                  <span>Fixed Ded.: <strong className="font-mono text-rose-700">₹{ded.toLocaleString('en-IN')}</strong></span>
                  <span>Est. Net Pay: <strong className="font-mono text-emerald-700">₹{net.toLocaleString('en-IN')}</strong></span>
                </div>
              );
            })()}

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="font-semibold text-slate-700">Account Holder Name</label>
                <Input
                  placeholder="As per bank passbook"
                  value={newStaff.account_holder_name}
                  onChange={(e) => setNewStaff({ ...newStaff, account_holder_name: e.target.value })}
                  className="h-8 text-xs"
                />
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-slate-700">Bank Name</label>
                <Input
                  value={newStaff.bank_name}
                  onChange={(e) => setNewStaff({ ...newStaff, bank_name: e.target.value })}
                  className="h-8 text-xs"
                />
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-slate-700">Bank Account No.</label>
                <Input
                  placeholder="e.g. 984729184918"
                  value={newStaff.bank_account_no}
                  onChange={(e) => setNewStaff({ ...newStaff, bank_account_no: e.target.value })}
                  className="h-8 text-xs font-mono"
                />
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-slate-700">Bank IFSC Code</label>
                <Input
                  placeholder="e.g. SBIN0001234"
                  value={newStaff.bank_ifsc}
                  onChange={(e) => setNewStaff({ ...newStaff, bank_ifsc: e.target.value.toUpperCase() })}
                  className="h-8 text-xs font-mono"
                />
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-700 bg-emerald-50/60 border border-emerald-200 rounded-lg px-3 py-2 cursor-pointer">
              <input
                type="checkbox"
                checked={newStaff.bank_verified}
                onChange={(e) => setNewStaff({ ...newStaff, bank_verified: e.target.checked })}
              />
              <span>
                <strong>HR Document-Verified</strong> — Eligible for salary payment (Bank API penny-drop pending integration)
              </span>
            </label>

            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setAddStaffOpen(false)} className="h-8 text-xs">
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={savingStaff} className="h-8 text-xs bg-[#1D61E7] text-white">
                {savingStaff ? 'Saving...' : 'Register Service Record'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      </div>
    </div>
  );
}

