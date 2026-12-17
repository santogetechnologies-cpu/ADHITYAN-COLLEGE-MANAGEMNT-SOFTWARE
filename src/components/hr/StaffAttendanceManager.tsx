import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BadgeCheck,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Download,
  Edit3,
  FileSpreadsheet,
  Filter,
  History,
  RefreshCw,
  Save,
  Search,
  ShieldCheck,
  UserCheck,
  Users,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/context/AuthContext';
import { exportToCSV } from '@/lib/exportUtils';
import { fetchEmployeeDirectory, resolveEmployeeId } from '@/services/employeeDirectoryService';
import {
  getMonthDaysCount,
  hrAttendanceLeaveService,
  normalizeAttendanceStatus,
  type StaffAttendanceRecord,
  type StaffAttendanceStatus,
} from '@/services/hrAttendanceLeaveService';
import {
  countMonthWorkingDays,
  hrPayrollRulesService,
  resolveEffectivePayrollRule,
  type PayrollRuleVersion,
} from '@/services/hrPayrollRulesService';
import { db } from '@/services/supabase/database';
import type { StaffLeaveApplication, StaffServiceRecord } from '@/types/database.types';
import { toast } from 'sonner';

export interface StaffProfileSummary {
  id: string;
  name: string;
  email: string;
  role: string;
  department?: string;
  status?: string;
  login_id?: string;
  staff_id?: string;
  preferences?: Record<string, any>;
}

interface Props {
  staffRecords: StaffServiceRecord[];
  staffProfiles: StaffProfileSummary[];
}

interface UnifiedStaffMember {
  key: string;
  userId: string;
  employeeId: string;
  name: string;
  email: string;
  role: string;
  category: 'Teaching' | 'Administrative' | 'Finance' | 'Support & Operations';
  department: string;
  designation: string;
  hasServiceRecord: boolean;
}

type CanonicalAttendanceStatus = 'Present' | 'Absent' | 'Half Day' | 'On Duty' | 'Leave';
type ManagerSubView = 'mark' | 'daily-report' | 'monthly-report' | 'employee-report';

interface DraftAttendanceEntry {
  status: CanonicalAttendanceStatus;
  isLate: boolean;
  overtimeHours: string;
  remarks: string;
  verified: boolean;
}

const ATTENDANCE_STATUS_OPTIONS: CanonicalAttendanceStatus[] = [
  'Present',
  'Absent',
  'Half Day',
  'On Duty',
  'Leave',
];

const STATUS_STYLES: Record<CanonicalAttendanceStatus, string> = {
  Present: 'bg-emerald-100 text-emerald-800 border-emerald-300',
  Absent: 'bg-rose-100 text-rose-800 border-rose-300',
  'Half Day': 'bg-amber-100 text-amber-800 border-amber-300',
  'On Duty': 'bg-[#83D7EA]/35 text-[#304B8E] border-[#4688BD]/40',
  Leave: 'bg-purple-100 text-purple-800 border-purple-300',
};

const ROLE_LABELS: Record<string, string> = {
  teacher: 'Faculty / Teacher',
  hod: 'Head of Department',
  principal: 'Principal',
  admin: 'Administrator',
  hr_manager: 'HR Manager',
  finance_manager: 'Finance Manager',
  financier: 'Financier',
  accountant: 'Accountant',
  receptionist: 'Receptionist',
  librarian: 'Librarian',
  store_manager: 'Store Manager',
  storekeeper: 'Storekeeper',
  placement_officer: 'Placement Officer',
  hostel_warden: 'Hostel Warden',
  transport_driver: 'Transport Driver',
  driver: 'Driver',
  coe: 'Controller of Examinations',
  naac_coordinator: 'NAAC Coordinator',
  staff: 'Support Staff',
};

const ROLE_DEPARTMENTS: Record<string, string> = {
  teacher: 'Academics',
  hod: 'Academics',
  principal: 'Administration',
  admin: 'Administration',
  hr_manager: 'Human Resources & Admin',
  finance_manager: 'Campus Finance & Accounts',
  financier: 'Campus Finance & Accounts',
  accountant: 'Campus Finance & Accounts',
  receptionist: 'Front Office & Reception',
  librarian: 'Central Library',
  store_manager: 'Stores & Inventory',
  storekeeper: 'Stores & Inventory',
  placement_officer: 'Training & Placement',
  hostel_warden: 'Hostel Administration',
  transport_driver: 'Transport & Fleet',
  driver: 'Transport & Fleet',
  coe: 'Examination Cell',
  naac_coordinator: 'IQAC & Accreditation',
  staff: 'Campus Operations & Support',
};

function getRoleCategory(role: string): UnifiedStaffMember['category'] {
  const r = role.toLowerCase();
  if (r === 'teacher' || r === 'hod') return 'Teaching';
  if (r === 'finance_manager' || r === 'financier' || r === 'accountant') return 'Finance';
  if (r === 'admin' || r === 'principal' || r === 'hr_manager' || r === 'coe' || r === 'naac_coordinator') {
    return 'Administrative';
  }
  return 'Support & Operations';
}

function getRecentMonths(count: number): string[] {
  const out: string[] = [];
  const now = new Date();
  for (let i = 0; i < count; i++) {
    const dt = new Date(now.getFullYear(), now.getMonth() - i, 1);
    out.push(`${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`);
  }
  return out;
}

function toCanonicalUiStatus(status?: StaffAttendanceStatus | string | null): CanonicalAttendanceStatus {
  const norm = normalizeAttendanceStatus(status);
  if (norm === 'Absent' || norm === 'Half Day' || norm === 'On Duty' || norm === 'Leave') {
    return norm;
  }
  return 'Present';
}

export function StaffAttendanceManager({ staffRecords, staffProfiles }: Props) {
  const { user } = useAuth();
  const todayIso = new Date().toISOString().slice(0, 10);

  const [subView, setSubView] = useState<ManagerSubView>('mark');
  const [selectedDate, setSelectedDate] = useState(todayIso);
  const [reportMonthIso, setReportMonthIso] = useState(todayIso.slice(0, 7));

  const [searchQuery, setSearchQuery] = useState('');
  const [deptFilter, setDeptFilter] = useState('All');
  const [designationFilter, setDesignationFilter] = useState('All');
  const [categoryFilter, setCategoryFilter] = useState<'All' | UnifiedStaffMember['category']>('All');
  const [statusFilter, setStatusFilter] = useState<'All' | 'Unmarked' | CanonicalAttendanceStatus>('All');

  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());
  const [bulkStatus, setBulkStatus] = useState<CanonicalAttendanceStatus>('Present');

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savingRowKey, setSavingRowKey] = useState<string | null>(null);

  const [fallbackEmployees, setFallbackEmployees] = useState<StaffProfileSummary[]>([]);
  const [monthRecords, setMonthRecords] = useState<StaffAttendanceRecord[]>([]);
  const [approvedLeaves, setApprovedLeaves] = useState<StaffLeaveApplication[]>([]);
  const [ruleVersions, setRuleVersions] = useState<PayrollRuleVersion[]>([]);
  const [draftDay, setDraftDay] = useState<Record<string, DraftAttendanceEntry>>({});
  const [dirtyKeys, setDirtyKeys] = useState<Set<string>>(new Set());
  const [editingKeys, setEditingKeys] = useState<Set<string>>(new Set());
  const isAuthorizedEditor = ['admin', 'principal', 'hr_manager'].includes(
    String(user?.role || '').toLowerCase()
  );

  // Employee-wise history state
  const [selectedEmployeeKey, setSelectedEmployeeKey] = useState<string>('');
  const [historyPeriodMonths, setHistoryPeriodMonths] = useState<1 | 3 | 6>(3);
  const [historyRecords, setHistoryRecords] = useState<StaffAttendanceRecord[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  const activeMonthIso = subView === 'monthly-report' ? reportMonthIso : selectedDate.slice(0, 7);

  // Merge all active college employees (teaching + non-teaching + admin + finance + support)
  const unifiedStaff = useMemo<UnifiedStaffMember[]>(() => {
    const profileSource = staffProfiles.length > 0 ? staffProfiles : fallbackEmployees;
    const profileMap = new Map<string, StaffProfileSummary>();
    for (const p of profileSource) {
      if (p?.id) profileMap.set(p.id, p);
    }

    // Track resigned/retired service records so former staff are excluded from active rosters
    const inactiveUserIds = new Set<string>();
    const activeServiceByUserId = new Map<string, StaffServiceRecord>();
    const standaloneActiveService: StaffServiceRecord[] = [];

    for (const sr of staffRecords) {
      if (sr.status === 'Resigned' || sr.status === 'Retired') {
        if (sr.user_id) inactiveUserIds.add(sr.user_id);
        continue;
      }
      if (sr.user_id) {
        activeServiceByUserId.set(sr.user_id, sr);
      } else {
        standaloneActiveService.push(sr);
      }
    }

    const byKey = new Map<string, UnifiedStaffMember>();

    // 1. Add all active staff from profiles (covers Teachers, HODs, Receptionists, Librarians,
    // Finance, HR, Drivers, Storekeepers, Lab Assistants, Security, Support Staff, Admin, Principal)
    for (const p of profileSource) {
      if (!p?.id) continue;
      const role = String(p.role || 'staff').toLowerCase();
      if (role === 'student' || role === 'parent') continue;
      if (p.status === 'inactive' || p.preferences?.status === 'inactive') continue;
      if (inactiveUserIds.has(p.id)) continue;

      const sr = activeServiceByUserId.get(p.id);
      const employeeId = resolveEmployeeId(p as any, sr);
      const prefDesignation =
        typeof p.preferences?.designation === 'string' ? p.preferences.designation.trim() : '';
      const rawDesignation = sr?.designation?.trim() || prefDesignation || ROLE_LABELS[role] || role.replace(/_/g, ' ');
      const designation = ROLE_LABELS[rawDesignation.toLowerCase()] || rawDesignation;
      const department =
        sr?.department?.trim() || p.department?.trim() || ROLE_DEPARTMENTS[role] || 'General Administration';

      byKey.set(p.id, {
        key: p.id,
        userId: p.id,
        employeeId,
        name: p.name?.trim() || p.email || employeeId,
        email: p.email || '',
        role,
        category: getRoleCategory(role),
        department,
        designation,
        hasServiceRecord: Boolean(sr),
      });
    }

    // 2. Include any Active staff_service_records whose profile might not have been loaded cleanly
    for (const [uid, sr] of activeServiceByUserId.entries()) {
      if (byKey.has(uid)) continue;
      const p = profileMap.get(uid);
      const role = String(p?.role || 'staff').toLowerCase();
      byKey.set(uid, {
        key: uid,
        userId: uid,
        employeeId: sr.employee_code,
        name: p?.name?.trim() || sr.designation || sr.employee_code,
        email: p?.email || '',
        role,
        category: getRoleCategory(role),
        department: sr.department || 'General Administration',
        designation: sr.designation || ROLE_LABELS[role] || 'Staff',
        hasServiceRecord: true,
      });
    }

    for (const sr of standaloneActiveService) {
      const k = sr.employee_code;
      if (byKey.has(k)) continue;
      byKey.set(k, {
        key: k,
        userId: '',
        employeeId: sr.employee_code,
        name: sr.designation || sr.employee_code,
        email: '',
        role: 'staff',
        category: 'Support & Operations',
        department: sr.department || 'General Administration',
        designation: sr.designation || 'Support Staff',
        hasServiceRecord: true,
      });
    }

    return Array.from(byKey.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [staffProfiles, fallbackEmployees, staffRecords]);

  useEffect(() => {
    if (!selectedEmployeeKey && unifiedStaff.length > 0) {
      setSelectedEmployeeKey(unifiedStaff[0].key);
    }
  }, [unifiedStaff, selectedEmployeeKey]);

  const departments = useMemo(
    () => Array.from(new Set(unifiedStaff.map((s) => s.department).filter(Boolean))).sort(),
    [unifiedStaff]
  );

  const designations = useMemo(
    () => Array.from(new Set(unifiedStaff.map((s) => s.designation).filter(Boolean))).sort(),
    [unifiedStaff]
  );

  const approvedLeaveByUserOnDate = useMemo(() => {
    const map: Record<string, StaffLeaveApplication> = {};
    for (const lv of approvedLeaves) {
      if (lv.status !== 'Approved') continue;
      if (lv.start_date <= selectedDate && lv.end_date >= selectedDate) {
        map[lv.user_id] = lv;
      }
    }
    return map;
  }, [approvedLeaves, selectedDate]);

  const savedForSelectedDateMap = useMemo(() => {
    const map = new Map<string, StaffAttendanceRecord>();
    for (const r of monthRecords) {
      if (r.date !== selectedDate) continue;
      if (r.userId) map.set(r.userId, r);
      if (r.employeeCode) map.set(r.employeeCode, r);
    }
    return map;
  }, [monthRecords, selectedDate]);

  const effectiveRule = useMemo(
    () => resolveEffectivePayrollRule(ruleVersions, selectedDate),
    [ruleVersions, selectedDate]
  );

  const reportRule = useMemo(() => {
    const days = getMonthDaysCount(reportMonthIso);
    return resolveEffectivePayrollRule(ruleVersions, `${reportMonthIso}-${String(days).padStart(2, '0')}`);
  }, [ruleVersions, reportMonthIso]);

  const loadMonthData = useCallback(async () => {
    try {
      setLoading(true);
      const needFallbackDir = staffProfiles.length === 0;
      const [recs, leaves, versions, dirList] = await Promise.all([
        hrAttendanceLeaveService.getMonthlyAttendance(activeMonthIso),
        db.getStaffLeaveApplications().catch(() => []),
        hrPayrollRulesService.getRuleVersions().catch(() => []),
        needFallbackDir ? fetchEmployeeDirectory().catch(() => []) : Promise.resolve([]),
      ]);
      if (needFallbackDir && Array.isArray(dirList) && dirList.length > 0) {
        setFallbackEmployees(
          dirList.map((d) => ({
            id: d.id,
            name: d.name,
            email: d.email,
            role: d.role,
            department: d.department,
            staff_id: d.employeeId,
          }))
        );
      }
      setMonthRecords(recs);
      setApprovedLeaves((leaves || []).filter((l) => l.status === 'Approved'));
      setRuleVersions(versions || []);
    } finally {
      setLoading(false);
    }
  }, [activeMonthIso, staffProfiles.length]);

  useEffect(() => {
    void loadMonthData();
  }, [loadMonthData]);

  // Populate editable daily draft whenever selectedDate, staff list, or loaded records change
  useEffect(() => {
    const nextDraft: Record<string, DraftAttendanceEntry> = {};
    for (const s of unifiedStaff) {
      const saved = savedForSelectedDateMap.get(s.userId) || savedForSelectedDateMap.get(s.employeeId);
      const approvedLeave = s.userId ? approvedLeaveByUserOnDate[s.userId] : undefined;
      if (saved) {
        nextDraft[s.key] = {
          status: toCanonicalUiStatus(saved.status),
          isLate: Boolean(saved.isLate),
          overtimeHours: String(saved.overtimeHours || 0),
          remarks: saved.remarks || '',
          verified: saved.verified !== false,
        };
      } else {
        nextDraft[s.key] = {
          status: approvedLeave ? 'Leave' : 'Present',
          isLate: false,
          overtimeHours: '0',
          remarks: approvedLeave ? `Approved ${approvedLeave.leave_type}` : '',
          verified: false,
        };
      }
    }
    setDraftDay(nextDraft);
    setDirtyKeys(new Set());
    setEditingKeys(new Set());
    setSelectedKeys(new Set());
  }, [unifiedStaff, savedForSelectedDateMap, approvedLeaveByUserOnDate, selectedDate]);

  // Load multi-month history for Employee Report tab
  const loadEmployeeHistory = useCallback(async () => {
    if (subView !== 'employee-report') return;
    try {
      setHistoryLoading(true);
      const months = getRecentMonths(historyPeriodMonths);
      const recs = await hrAttendanceLeaveService.getAttendanceRange(months);
      setHistoryRecords(recs);
    } finally {
      setHistoryLoading(false);
    }
  }, [subView, historyPeriodMonths]);

  useEffect(() => {
    void loadEmployeeHistory();
  }, [loadEmployeeHistory]);

  const filteredStaff = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return unifiedStaff.filter((s) => {
      if (deptFilter !== 'All' && s.department !== deptFilter) return false;
      if (designationFilter !== 'All' && s.designation !== designationFilter) return false;
      if (categoryFilter !== 'All' && s.category !== categoryFilter) return false;
      if (statusFilter !== 'All') {
        const saved = savedForSelectedDateMap.get(s.userId) || savedForSelectedDateMap.get(s.employeeId);
        if (statusFilter === 'Unmarked') {
          if (saved) return false;
        } else {
          const st = saved ? toCanonicalUiStatus(saved.status) : draftDay[s.key]?.status;
          if (!saved && st !== statusFilter) return false;
          if (saved && toCanonicalUiStatus(saved.status) !== statusFilter) return false;
        }
      }
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.employeeId.toLowerCase().includes(q) ||
        s.email.toLowerCase().includes(q) ||
        s.department.toLowerCase().includes(q) ||
        s.designation.toLowerCase().includes(q)
      );
    });
  }, [
    unifiedStaff,
    deptFilter,
    designationFilter,
    categoryFilter,
    statusFilter,
    searchQuery,
    savedForSelectedDateMap,
    draftDay,
  ]);

  const selectedDateHoliday = useMemo(() => {
    const hol = effectiveRule?.holidays?.find((h) => h.date === selectedDate);
    if (hol) return `Holiday: ${hol.name}`;
    const dt = new Date(`${selectedDate}T00:00:00Z`);
    if (!Number.isNaN(dt.getTime()) && (effectiveRule?.weeklyOffDays || [0]).includes(dt.getUTCDay())) {
      return 'Weekly Off';
    }
    return null;
  }, [effectiveRule, selectedDate]);

  const daySummary = useMemo(() => {
    const counts: Record<CanonicalAttendanceStatus, number> = {
      Present: 0,
      Absent: 0,
      'Half Day': 0,
      'On Duty': 0,
      Leave: 0,
    };
    let savedCount = 0;
    let verifiedCount = 0;
    for (const s of unifiedStaff) {
      const saved = savedForSelectedDateMap.get(s.userId) || savedForSelectedDateMap.get(s.employeeId);
      if (saved) {
        savedCount += 1;
        if (saved.verified !== false) verifiedCount += 1;
      }
      const st = draftDay[s.key]?.status || 'Present';
      counts[st] += 1;
    }
    return {
      total: unifiedStaff.length,
      savedCount,
      unmarkedCount: Math.max(0, unifiedStaff.length - savedCount),
      verifiedCount,
      ...counts,
    };
  }, [unifiedStaff, savedForSelectedDateMap, draftDay]);

  const shiftDate = (deltaDays: number) => {
    const base = new Date(`${selectedDate}T00:00:00Z`);
    if (Number.isNaN(base.getTime())) return;
    base.setUTCDate(base.getUTCDate() + deltaDays);
    setSelectedDate(base.toISOString().slice(0, 10));
  };

  const updateDraftEntry = (key: string, patch: Partial<DraftAttendanceEntry>) => {
    setDraftDay((prev) => {
      const cur = prev[key] || {
        status: 'Present' as CanonicalAttendanceStatus,
        isLate: false,
        overtimeHours: '0',
        remarks: '',
        verified: false,
      };
      return {
        ...prev,
        [key]: { ...cur, ...patch },
      };
    });
    setDirtyKeys((prev) => {
      const next = new Set(prev);
      next.add(key);
      return next;
    });
  };

  const toggleSelectKey = (key: string) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const toggleSelectAllFiltered = () => {
    if (filteredStaff.length === 0) return;
    const allSelected = filteredStaff.every((s) => selectedKeys.has(s.key));
    if (allSelected) {
      setSelectedKeys(new Set());
    } else {
      setSelectedKeys(new Set(filteredStaff.map((s) => s.key)));
    }
  };

  const applyBulkStatus = (targetStatus: CanonicalAttendanceStatus, onlyUnmarked = false) => {
    const targets =
      selectedKeys.size > 0
        ? filteredStaff.filter((s) => selectedKeys.has(s.key))
        : filteredStaff;

    let updatedCount = 0;
    setDraftDay((prev) => {
      const next = { ...prev };
      for (const s of targets) {
        const saved = savedForSelectedDateMap.get(s.userId) || savedForSelectedDateMap.get(s.employeeId);
        if (saved && (onlyUnmarked || !editingKeys.has(s.key))) {
          continue;
        }
        const cur = next[s.key] || {
          status: 'Present' as CanonicalAttendanceStatus,
          isLate: false,
          overtimeHours: '0',
          remarks: '',
          verified: false,
        };
        next[s.key] = { ...cur, status: targetStatus };
        updatedCount += 1;
      }
      return next;
    });

    if (updatedCount > 0) {
      setDirtyKeys((prev) => {
        const next = new Set(prev);
        for (const s of targets) next.add(s.key);
        return next;
      });
      toast.info(
        `Applied "${targetStatus}" to ${updatedCount} staff member(s). Save & Verify to commit.`
      );
    }
  };

  const buildRecordForMember = (
    s: UnifiedStaffMember,
    verified: boolean
  ): StaffAttendanceRecord => {
    const nowIso = new Date().toISOString();
    const entry = draftDay[s.key] || {
      status: 'Present' as CanonicalAttendanceStatus,
      isLate: false,
      overtimeHours: '0',
      remarks: '',
      verified: false,
    };
    const existing = savedForSelectedDateMap.get(s.userId) || savedForSelectedDateMap.get(s.employeeId);
    const approvedLeave = s.userId ? approvedLeaveByUserOnDate[s.userId] : undefined;

    return {
      id: existing?.id || `${selectedDate}:${s.userId || s.employeeId}`,
      date: selectedDate,
      monthIso: selectedDate.slice(0, 7),
      userId: s.userId || s.employeeId,
      employeeCode: s.employeeId,
      employeeName: s.name,
      department: s.department,
      designation: s.designation,
      role: s.role,
      status: entry.status,
      permissionHours: 0,
      isLate: Boolean(entry.isLate),
      overtimeHours: Math.max(0, Number(entry.overtimeHours || 0)),
      remarks: entry.remarks.trim(),
      leaveType: approvedLeave?.leave_type,
      verified,
      verifiedBy: verified ? (user?.email || user?.name || 'HR Manager') : undefined,
      verifiedAt: verified ? nowIso : undefined,
      updatedAt: nowIso,
    };
  };

  const handleSaveSingleRow = async (s: UnifiedStaffMember, verify = true) => {
    const saved = savedForSelectedDateMap.get(s.userId) || savedForSelectedDateMap.get(s.employeeId);
    const isEditing = editingKeys.has(s.key);
    if (saved && (!isEditing || !isAuthorizedEditor)) {
      toast.info(`Attendance is already marked as "${toCanonicalUiStatus(saved.status)}" for ${s.name} on ${selectedDate}.`);
      return;
    }

    try {
      setSavingRowKey(s.key);
      const record = buildRecordForMember(s, verify);
      const next = await hrAttendanceLeaveService.upsertSingleAttendance(record, Boolean(saved && isEditing));
      setMonthRecords(next);
      setDirtyKeys((prev) => {
        const copy = new Set(prev);
        copy.delete(s.key);
        return copy;
      });
      setEditingKeys((prev) => {
        const copy = new Set(prev);
        copy.delete(s.key);
        return copy;
      });
      toast.success(
        `${s.name} (${s.employeeId}) ${saved ? 'updated' : 'marked'} as "${record.status}"${verify ? ' & verified for payroll' : ''} on ${selectedDate}.`
      );
    } catch (err: any) {
      await loadMonthData();
      toast.error(err?.message || `Failed to save attendance for ${s.name}.`);
    } finally {
      setSavingRowKey(null);
    }
  };

  const handleSaveDay = async (verifyForPayroll: boolean) => {
    if (unifiedStaff.length === 0) {
      toast.error('No active staff records found to save attendance.');
      return;
    }
    try {
      setSaving(true);
      const monthIso = selectedDate.slice(0, 7);
      const latestMonth = await hrAttendanceLeaveService.getMonthlyAttendance(monthIso);
      const latestOnDate = new Set<string>();
      for (const r of latestMonth) {
        if (r.date !== selectedDate) continue;
        if (r.userId) latestOnDate.add(r.userId);
        if (r.employeeCode) latestOnDate.add(r.employeeCode);
      }

      const unmarkedStaff = unifiedStaff.filter(
        (s) => !latestOnDate.has(s.userId) && !latestOnDate.has(s.employeeId)
      );
      if (unmarkedStaff.length === 0) {
        setMonthRecords(latestMonth);
        toast.info(`Attendance is already marked for all staff on ${selectedDate}. Use Edit on individual rows for corrections.`);
        return;
      }

      const rows: StaffAttendanceRecord[] = unmarkedStaff.map((s) =>
        buildRecordForMember(s, verifyForPayroll)
      );
      const next = await hrAttendanceLeaveService.saveDailyAttendance(monthIso, selectedDate, rows, false);
      setMonthRecords(next);
      setDirtyKeys(new Set());
      toast.success(
        verifyForPayroll
          ? `Saved & verified attendance for ${rows.length} unmarked staff on ${selectedDate}.`
          : `Saved draft attendance for ${rows.length} unmarked staff on ${selectedDate}.`
      );
    } catch (err: any) {
      await loadMonthData();
      toast.error(err?.message || 'Failed to save daily attendance.');
    } finally {
      setSaving(false);
    }
  };

  // Monthly Attendance Report aggregation across ALL active college employees
  const monthlySummaryRows = useMemo(() => {
    const workingDaysInMonth = countMonthWorkingDays(
      reportMonthIso,
      reportRule.weeklyOffDays,
      reportRule.holidays
    );
    const holidaySet = new Set(
      (reportRule.holidays || []).map((h) => h.date).filter((d) => d.startsWith(reportMonthIso))
    );
    const weeklyOffSet = new Set(reportRule.weeklyOffDays || [0]);
    const unpaidMatchers = (reportRule.unpaidLeaveTypes || ['LOP', 'Loss of Pay', 'Unpaid']).map((x) =>
      x.toLowerCase()
    );

    const monthDays = getMonthDaysCount(reportMonthIso);
    const monthStart = `${reportMonthIso}-01`;
    const monthEnd = `${reportMonthIso}-${String(monthDays).padStart(2, '0')}`;

    return unifiedStaff
      .filter((s) => {
        const q = searchQuery.trim().toLowerCase();
        if (deptFilter !== 'All' && s.department !== deptFilter) return false;
        if (designationFilter !== 'All' && s.designation !== designationFilter) return false;
        if (categoryFilter !== 'All' && s.category !== categoryFilter) return false;
        if (!q) return true;
        return (
          s.name.toLowerCase().includes(q) ||
          s.employeeId.toLowerCase().includes(q) ||
          s.department.toLowerCase().includes(q) ||
          s.designation.toLowerCase().includes(q)
        );
      })
      .map((s) => {
        // Deduplicate attendance records strictly per date
        const recByDate = new Map<string, StaffAttendanceRecord>();
        for (const r of monthRecords) {
          if (r.monthIso !== reportMonthIso) continue;
          const matches =
            (Boolean(s.userId) && r.userId === s.userId) || r.employeeCode === s.employeeId;
          if (!matches || !r.date) continue;
          const prev = recByDate.get(r.date);
          if (!prev || (r.updatedAt || '') >= (prev.updatedAt || '')) {
            recByDate.set(r.date, r);
          }
        }

        let present = 0;
        let onDuty = 0;
        let halfDay = 0;
        let absent = 0;
        let leaveMarked = 0;
        let verifiedCount = 0;
        let overtimeHours = 0;

        for (const r of recByDate.values()) {
          if (r.verified !== false) verifiedCount += 1;
          overtimeHours += Math.max(0, Number(r.overtimeHours || 0));
          const st = toCanonicalUiStatus(r.status);
          if (st === 'Present') present += 1;
          else if (st === 'On Duty') onDuty += 1;
          else if (st === 'Half Day') halfDay += 1;
          else if (st === 'Absent') absent += 1;
          else if (st === 'Leave') leaveMarked += 1;
        }

        // Approved leaves in this month (distinguish Paid Leave vs LOP)
        const paidLeaveDates = new Set<string>();
        const lopLeaveDates = new Set<string>();
        for (const lv of approvedLeaves) {
          if (lv.status !== 'Approved') continue;
          if (!s.userId || lv.user_id !== s.userId) continue;
          const start = lv.start_date > monthStart ? lv.start_date : monthStart;
          const end = lv.end_date < monthEnd ? lv.end_date : monthEnd;
          if (start > end) continue;
          const isLop = unpaidMatchers.some((m) => (lv.leave_type || '').toLowerCase().includes(m));
          const cur = new Date(`${start}T00:00:00Z`);
          const last = new Date(`${end}T00:00:00Z`);
          while (cur <= last) {
            const iso = cur.toISOString().slice(0, 10);
            const isOff = holidaySet.has(iso) || weeklyOffSet.has(cur.getUTCDay());
            if (!isOff) {
              if (isLop) lopLeaveDates.add(iso);
              else paidLeaveDates.add(iso);
            }
            cur.setUTCDate(cur.getUTCDate() + 1);
          }
        }

        const totalMarked = recByDate.size;
        const attendedUnits = present + onDuty + halfDay * 0.5;
        const denominator = totalMarked > 0 ? totalMarked : workingDaysInMonth;
        const attendancePct =
          totalMarked > 0 && denominator > 0
            ? Math.min(100, Math.round((attendedUnits / denominator) * 1000) / 10)
            : 0;

        return {
          ...s,
          workingDaysInMonth,
          totalMarked,
          verifiedCount,
          present,
          onDuty,
          halfDay,
          absent,
          leaveMarked,
          approvedPaidLeaves: paidLeaveDates.size,
          approvedLopLeaves: lopLeaveDates.size,
          approvedTotalLeaves: paidLeaveDates.size + lopLeaveDates.size,
          overtimeHours: Math.round(overtimeHours * 10) / 10,
          attendancePct,
        };
      });
  }, [
    unifiedStaff,
    monthRecords,
    approvedLeaves,
    reportMonthIso,
    reportRule,
    searchQuery,
    deptFilter,
    designationFilter,
    categoryFilter,
  ]);

  // Selected Employee chronological history & metrics
  const selectedEmployee = useMemo(
    () => unifiedStaff.find((s) => s.key === selectedEmployeeKey) || unifiedStaff[0] || null,
    [unifiedStaff, selectedEmployeeKey]
  );

  const selectedEmployeeHistory = useMemo(() => {
    if (!selectedEmployee) return { rows: [], metrics: null };
    const byDate = new Map<string, StaffAttendanceRecord>();
    for (const r of historyRecords) {
      const match =
        (Boolean(selectedEmployee.userId) && r.userId === selectedEmployee.userId) ||
        r.employeeCode === selectedEmployee.employeeId;
      if (!match || !r.date) continue;
      const existing = byDate.get(r.date);
      if (!existing || (r.updatedAt || '') >= (existing.updatedAt || '')) {
        byDate.set(r.date, r);
      }
    }
    const rows = Array.from(byDate.values()).sort((a, b) => b.date.localeCompare(a.date));

    let present = 0;
    let onDuty = 0;
    let halfDay = 0;
    let absent = 0;
    let leave = 0;
    let verified = 0;
    for (const r of rows) {
      if (r.verified !== false) verified += 1;
      const st = toCanonicalUiStatus(r.status);
      if (st === 'Present') present += 1;
      else if (st === 'On Duty') onDuty += 1;
      else if (st === 'Half Day') halfDay += 1;
      else if (st === 'Absent') absent += 1;
      else if (st === 'Leave') leave += 1;
    }

    const total = rows.length;
    const empApprovedLeaves = approvedLeaves.filter(
      (lv) => lv.status === 'Approved' && selectedEmployee.userId && lv.user_id === selectedEmployee.userId
    ).length;
    const pct =
      total > 0 ? Math.min(100, Math.round(((present + onDuty + halfDay * 0.5) / total) * 1000) / 10) : 0;

    return {
      rows,
      metrics: {
        total,
        verified,
        present,
        onDuty,
        halfDay,
        absent,
        leave,
        empApprovedLeaves,
        pct,
      },
    };
  }, [selectedEmployee, historyRecords, approvedLeaves]);

  const handleExportDailyCsv = () => {
    exportToCSV(
      `staff-daily-attendance-${selectedDate}`,
      ['Employee ID', 'Name', 'Role', 'Department', 'Designation', 'Date', 'Status', 'Verified', 'Late', 'OT Hrs', 'Remarks'],
      filteredStaff.map((s) => {
        const saved = savedForSelectedDateMap.get(s.userId) || savedForSelectedDateMap.get(s.employeeId);
        const entry = draftDay[s.key];
        return [
          s.employeeId,
          s.name,
          ROLE_LABELS[s.role] || s.role,
          s.department,
          s.designation,
          selectedDate,
          saved ? toCanonicalUiStatus(saved.status) : 'Not Marked',
          saved ? (saved.verified !== false ? 'Verified' : 'Draft') : 'Unmarked',
          entry?.isLate ? 'Yes' : 'No',
          entry?.overtimeHours || '0',
          saved?.remarks || entry?.remarks || '',
        ];
      })
    );
  };

  const handleExportMonthlyCsv = () => {
    exportToCSV(
      `staff-monthly-attendance-${reportMonthIso}`,
      [
        'Employee ID',
        'Name',
        'Department',
        'Designation',
        'Working Days',
        'Marked Days',
        'Verified Days',
        'Present',
        'On Duty',
        'Half Day',
        'Absent',
        'Approved Paid Leaves',
        'Approved LOP Leaves',
        'Attendance %',
      ],
      monthlySummaryRows.map((r) => [
        r.employeeId,
        r.name,
        r.department,
        r.designation,
        r.workingDaysInMonth,
        r.totalMarked,
        r.verifiedCount,
        r.present,
        r.onDuty,
        r.halfDay,
        r.absent,
        r.approvedPaidLeaves,
        r.approvedLopLeaves,
        `${r.attendancePct}%`,
      ])
    );
  };

  const handleExportEmployeeCsv = () => {
    if (!selectedEmployee) return;
    exportToCSV(
      `staff-attendance-${selectedEmployee.employeeId}`,
      ['Date', 'Employee ID', 'Name', 'Department', 'Designation', 'Status', 'Verified', 'OT Hrs', 'Remarks'],
      selectedEmployeeHistory.rows.map((r) => [
        r.date,
        selectedEmployee.employeeId,
        selectedEmployee.name,
        selectedEmployee.department,
        selectedEmployee.designation,
        toCanonicalUiStatus(r.status),
        r.verified !== false ? 'Verified' : 'Draft',
        r.overtimeHours || 0,
        r.remarks || '',
      ])
    );
  };

  const allFilteredChecked =
    filteredStaff.length > 0 && filteredStaff.every((s) => selectedKeys.has(s.key));

  return (
    <div className="space-y-4">
      {/* Top Sub-Navigation & Mode Bar */}
      <Card className="bg-white border-slate-200/80 shadow-2xs">
        <CardContent className="p-3 sm:p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              variant={subView === 'mark' ? 'default' : 'outline'}
              onClick={() => setSubView('mark')}
              className={`h-8 text-xs font-semibold ${
                subView === 'mark' ? 'bg-[#304B8E] hover:bg-[#304B8E]/90 text-white' : 'text-slate-700'
              }`}
            >
              <ClipboardCheck className="w-3.5 h-3.5 mr-1.5" />
              Mark Daily Attendance
            </Button>
            <Button
              type="button"
              size="sm"
              variant={subView === 'daily-report' ? 'default' : 'outline'}
              onClick={() => setSubView('daily-report')}
              className={`h-8 text-xs font-semibold ${
                subView === 'daily-report' ? 'bg-[#304B8E] hover:bg-[#304B8E]/90 text-white' : 'text-slate-700'
              }`}
            >
              <Calendar className="w-3.5 h-3.5 mr-1.5" />
              Daily Report
            </Button>
            <Button
              type="button"
              size="sm"
              variant={subView === 'monthly-report' ? 'default' : 'outline'}
              onClick={() => setSubView('monthly-report')}
              className={`h-8 text-xs font-semibold ${
                subView === 'monthly-report' ? 'bg-[#304B8E] hover:bg-[#304B8E]/90 text-white' : 'text-slate-700'
              }`}
            >
              <FileSpreadsheet className="w-3.5 h-3.5 mr-1.5" />
              Monthly Report
            </Button>
            <Button
              type="button"
              size="sm"
              variant={subView === 'employee-report' ? 'default' : 'outline'}
              onClick={() => setSubView('employee-report')}
              className={`h-8 text-xs font-semibold ${
                subView === 'employee-report' ? 'bg-[#304B8E] hover:bg-[#304B8E]/90 text-white' : 'text-slate-700'
              }`}
            >
              <History className="w-3.5 h-3.5 mr-1.5" />
              Employee History
            </Button>
          </div>

          <div className="flex items-center gap-2 text-xs text-slate-600">
            <Badge className="bg-[#83D7EA]/25 text-[#304B8E] border-[#4688BD]/30 font-semibold">
              {unifiedStaff.length} Active Staff Across All Roles
            </Badge>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                void loadMonthData();
                if (subView === 'employee-report') void loadEmployeeHistory();
              }}
              className="h-8 text-xs"
            >
              <RefreshCw className={`w-3.5 h-3.5 mr-1 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Shared Filter & Date Controls (for Mark, Daily Report, Monthly Report) */}
      {subView !== 'employee-report' && (
        <Card className="bg-white border-slate-200/80 shadow-2xs">
          <CardContent className="p-3 sm:p-4 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 items-end">
              {subView === 'monthly-report' ? (
                <div className="space-y-1">
                  <label htmlFor="hr-att-report-month" className="text-[11px] font-semibold text-slate-600">
                    Report Month
                  </label>
                  <Input
                    id="hr-att-report-month"
                    type="month"
                    value={reportMonthIso}
                    onChange={(e) => setReportMonthIso(e.target.value)}
                    className="h-8 text-xs"
                  />
                </div>
              ) : (
                <div className="space-y-1 sm:col-span-2 lg:col-span-2">
                  <label htmlFor="hr-att-date" className="text-[11px] font-semibold text-slate-600">
                    Attendance Date
                  </label>
                  <div className="flex items-center gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-8 px-2 text-xs"
                      onClick={() => shiftDate(-1)}
                      title="Previous Day"
                    >
                      Prev
                    </Button>
                    <Input
                      id="hr-att-date"
                      type="date"
                      value={selectedDate}
                      onChange={(e) => setSelectedDate(e.target.value)}
                      className="h-8 text-xs flex-1"
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-8 px-2 text-xs"
                      onClick={() => shiftDate(1)}
                      title="Next Day"
                    >
                      Next
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-8 px-2 text-xs"
                      onClick={() => setSelectedDate(todayIso)}
                    >
                      Today
                    </Button>
                  </div>
                </div>
              )}

              <div className="space-y-1">
                <label htmlFor="hr-att-dept" className="text-[11px] font-semibold text-slate-600">
                  Department
                </label>
                <select
                  id="hr-att-dept"
                  value={deptFilter}
                  onChange={(e) => setDeptFilter(e.target.value)}
                  className="w-full h-8 px-2 text-xs border border-slate-200 rounded-md bg-white text-slate-800"
                >
                  <option value="All">All Departments</option>
                  {departments.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label htmlFor="hr-att-designation" className="text-[11px] font-semibold text-slate-600">
                  Designation
                </label>
                <select
                  id="hr-att-designation"
                  value={designationFilter}
                  onChange={(e) => setDesignationFilter(e.target.value)}
                  className="w-full h-8 px-2 text-xs border border-slate-200 rounded-md bg-white text-slate-800"
                >
                  <option value="All">All Designations</option>
                  {designations.map((des) => (
                    <option key={des} value={des}>
                      {des}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label htmlFor="hr-att-category" className="text-[11px] font-semibold text-slate-600">
                  Staff Category
                </label>
                <select
                  id="hr-att-category"
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value as any)}
                  className="w-full h-8 px-2 text-xs border border-slate-200 rounded-md bg-white text-slate-800"
                >
                  <option value="All">All Roles</option>
                  <option value="Teaching">Teaching Staff</option>
                  <option value="Administrative">Administrative</option>
                  <option value="Finance">Finance Staff</option>
                  <option value="Support & Operations">Non-Teaching / Support</option>
                </select>
              </div>

              <div className="space-y-1">
                <label htmlFor="hr-att-search" className="text-[11px] font-semibold text-slate-600">
                  Search Employee
                </label>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  <Input
                    id="hr-att-search"
                    placeholder="ID, Name, Role..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="pl-8 h-8 text-xs"
                  />
                </div>
              </div>

              {subView !== 'monthly-report' && (
                <div className="space-y-1">
                  <label htmlFor="hr-att-status-filter" className="text-[11px] font-semibold text-slate-600">
                    Attendance Filter
                  </label>
                  <select
                    id="hr-att-status-filter"
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value as any)}
                    className="w-full h-8 px-2 text-xs border border-slate-200 rounded-md bg-white text-slate-800"
                  >
                    <option value="All">All Statuses</option>
                    <option value="Unmarked">Not Yet Marked</option>
                    {ATTENDANCE_STATUS_OPTIONS.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {selectedDateHoliday && subView !== 'monthly-report' && (
              <div className="rounded-lg border border-[#4688BD]/30 bg-[#83D7EA]/15 px-3 py-2 text-xs text-[#304B8E] flex items-center justify-between">
                <span className="font-semibold">
                  Configured Non-Working Day ({selectedDateHoliday}): No salary LOP deduction is charged for absences on holidays or weekly offs.
                </span>
                <Badge className="bg-[#304B8E] text-white text-[10px]">Paid Holiday / Off</Badge>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* VIEW 1: MARK DAILY ATTENDANCE */}
      {subView === 'mark' && (
        <>
          {/* Daily Attendance Summary Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
            <Card className="bg-white border-slate-200/80">
              <CardContent className="p-3">
                <div className="text-[11px] font-medium text-slate-500">Total Active Staff</div>
                <div className="text-xl font-bold text-[#304B8E]">{daySummary.total}</div>
                <div className="text-[10px] text-slate-500">
                  {daySummary.savedCount} marked • {daySummary.unmarkedCount} unmarked
                </div>
              </CardContent>
            </Card>
            <Card className="bg-white border-emerald-200">
              <CardContent className="p-3">
                <div className="text-[11px] font-medium text-emerald-700">Present</div>
                <div className="text-xl font-bold text-emerald-700">{daySummary.Present}</div>
              </CardContent>
            </Card>
            <Card className="bg-white border-rose-200">
              <CardContent className="p-3">
                <div className="text-[11px] font-medium text-rose-700">Absent</div>
                <div className="text-xl font-bold text-rose-700">{daySummary.Absent}</div>
              </CardContent>
            </Card>
            <Card className="bg-white border-amber-200">
              <CardContent className="p-3">
                <div className="text-[11px] font-medium text-amber-700">Half Day</div>
                <div className="text-xl font-bold text-amber-700">{daySummary['Half Day']}</div>
              </CardContent>
            </Card>
            <Card className="bg-white border-[#4688BD]/30">
              <CardContent className="p-3">
                <div className="text-[11px] font-medium text-[#304B8E]">On Duty</div>
                <div className="text-xl font-bold text-[#4688BD]">{daySummary['On Duty']}</div>
              </CardContent>
            </Card>
            <Card className="bg-white border-purple-200">
              <CardContent className="p-3">
                <div className="text-[11px] font-medium text-purple-700">Leave</div>
                <div className="text-xl font-bold text-purple-700">{daySummary.Leave}</div>
              </CardContent>
            </Card>
            <Card className="bg-white border-slate-200/80">
              <CardContent className="p-3">
                <div className="text-[11px] font-medium text-slate-600">Payroll Verified</div>
                <div className="text-xl font-bold text-slate-900">
                  {daySummary.verifiedCount}/{daySummary.total}
                </div>
                <div className="text-[10px] text-slate-500">
                  {daySummary.verifiedCount === daySummary.total && daySummary.total > 0
                    ? 'Ready for Payroll'
                    : 'Verify to sync salary'}
                </div>
              </CardContent>
            </Card>
          </div>

          <Card className="bg-white border-slate-200/80 shadow-2xs">
            <CardHeader className="pb-3 border-b border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <CardTitle className="text-sm font-bold text-[#304B8E] flex items-center gap-2">
                  <UserCheck className="w-4 h-4 text-[#4688BD]" />
                  All-Staff Attendance Register ({selectedDate})
                </CardTitle>
                <CardDescription className="text-xs text-slate-500">
                  Covers Teaching, Non-Teaching, Admin, Finance, Reception, Library, Lab, Driver, Security &amp; Support Staff.
                </CardDescription>
              </div>

              {/* Bulk Marking & Save Actions */}
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1">
                  <Filter className="w-3.5 h-3.5 text-slate-500" />
                  <select
                    id="hr-bulk-status"
                    aria-label="Bulk Attendance Status"
                    value={bulkStatus}
                    onChange={(e) => setBulkStatus(e.target.value as CanonicalAttendanceStatus)}
                    className="h-6 bg-transparent text-xs font-medium text-slate-700 focus:outline-none"
                  >
                    {ATTENDANCE_STATUS_OPTIONS.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-6 px-2 text-[11px]"
                    onClick={() => applyBulkStatus(bulkStatus, false)}
                  >
                    Apply to {selectedKeys.size > 0 ? `Selected (${selectedKeys.size})` : `Filtered (${filteredStaff.length})`}
                  </Button>
                </div>

                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-8 text-xs"
                  onClick={() => applyBulkStatus('Present', true)}
                >
                  <CheckCircle2 className="w-3.5 h-3.5 mr-1 text-emerald-600" />
                  Mark Unmarked Present
                </Button>

                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={saving || loading}
                  onClick={() => void handleSaveDay(false)}
                  className="h-8 text-xs border-slate-300 text-slate-700"
                >
                  <Save className="w-3.5 h-3.5 mr-1" />
                  Save Draft
                </Button>

                <Button
                  type="button"
                  size="sm"
                  disabled={saving || loading}
                  onClick={() => void handleSaveDay(true)}
                  className="h-8 text-xs bg-[#4688BD] hover:bg-[#304B8E] text-white font-semibold"
                >
                  <ShieldCheck className="w-3.5 h-3.5 mr-1" />
                  {saving ? 'Saving...' : 'Save & Verify for Payroll'}
                </Button>
              </div>
            </CardHeader>

            <CardContent className="p-0">
              {loading ? (
                <div className="p-8 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
                  <RefreshCw className="w-4 h-4 animate-spin" /> Loading active staff roster and attendance...
                </div>
              ) : filteredStaff.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  No active employees match the current filters.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px] font-bold tracking-wider">
                      <tr>
                        <th className="p-3 w-8">
                          <input
                            type="checkbox"
                            aria-label="Select all filtered staff"
                            checked={allFilteredChecked}
                            onChange={toggleSelectAllFiltered}
                          />
                        </th>
                        <th className="p-3">Employee ID &amp; Name</th>
                        <th className="p-3">Department &amp; Designation</th>
                        <th className="p-3">Record State / Leave</th>
                        <th className="p-3">Mark Status</th>
                        <th className="p-3 text-center">Late</th>
                        <th className="p-3 w-20">OT Hrs</th>
                        <th className="p-3">Remarks</th>
                        <th className="p-3 text-right">Edit / Save</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredStaff.map((s) => {
                        const saved = savedForSelectedDateMap.get(s.userId) || savedForSelectedDateMap.get(s.employeeId);
                        const approvedLeave = s.userId ? approvedLeaveByUserOnDate[s.userId] : undefined;
                        const entry = draftDay[s.key] || {
                          status: 'Present' as CanonicalAttendanceStatus,
                          isLate: false,
                          overtimeHours: '0',
                          remarks: '',
                          verified: false,
                        };
                        const isDirty = dirtyKeys.has(s.key);
                        const isAlreadyMarked = Boolean(saved);
                        const isEditing = editingKeys.has(s.key);
                        const isLocked = isAlreadyMarked && !isEditing;
                        const isPaidLeaveRule =
                          approvedLeave &&
                          !(effectiveRule?.unpaidLeaveTypes || ['LOP', 'Loss of Pay', 'Unpaid']).some((t) =>
                            (approvedLeave.leave_type || '').toLowerCase().includes(t.toLowerCase())
                          );

                        return (
                          <tr key={s.key} className={`hover:bg-slate-50/70 ${isDirty ? 'bg-amber-50/30' : ''}`}>
                            <td className="p-3">
                              <input
                                type="checkbox"
                                aria-label={`Select ${s.name}`}
                                checked={selectedKeys.has(s.key)}
                                onChange={() => toggleSelectKey(s.key)}
                              />
                            </td>
                            <td className="p-3">
                              <div className="font-bold text-slate-900">{s.name}</div>
                              <div className="flex items-center gap-1.5 mt-0.5">
                                <span className="text-[10px] font-mono font-semibold text-[#304B8E] bg-[#83D7EA]/20 px-1.5 py-0.5 rounded">
                                  {s.employeeId}
                                </span>
                                <span className="text-[10px] text-slate-500">
                                  {ROLE_LABELS[s.role] || s.role}
                                </span>
                              </div>
                            </td>
                            <td className="p-3">
                              <div className="font-medium text-slate-800">{s.department}</div>
                              <div className="text-[11px] text-slate-500">{s.designation}</div>
                            </td>
                            <td className="p-3 space-y-1">
                              <div>
                                {saved ? (
                                  <div className="flex flex-wrap items-center gap-1">
                                    <Badge
                                      variant="outline"
                                      className={`text-[10px] ${STATUS_STYLES[toCanonicalUiStatus(saved.status)]}`}
                                    >
                                      Marked: {toCanonicalUiStatus(saved.status)}
                                    </Badge>
                                    {saved.verified !== false ? (
                                      <Badge className="bg-emerald-50 text-emerald-700 border-emerald-200 text-[10px]">
                                        <BadgeCheck className="w-3 h-3 mr-1" />
                                        {isEditing ? 'Editing' : 'Verified'}
                                      </Badge>
                                    ) : (
                                      <Badge variant="outline" className="bg-slate-100 text-slate-700 border-slate-300 text-[10px]">
                                        Draft Saved
                                      </Badge>
                                    )}
                                  </div>
                                ) : (
                                  <Badge variant="outline" className="text-slate-400 border-slate-200 text-[10px]">
                                    Not Marked
                                  </Badge>
                                )}
                              </div>
                              {approvedLeave && (
                                <Badge
                                  variant="outline"
                                  className={`text-[10px] ${
                                    isPaidLeaveRule
                                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                      : 'bg-rose-50 text-rose-800 border-rose-200'
                                  }`}
                                >
                                  {approvedLeave.leave_type} ({isPaidLeaveRule ? 'Paid Leave' : 'LOP'})
                                </Badge>
                              )}
                            </td>
                            <td className="p-3">
                              <div className="flex flex-wrap gap-1">
                                {ATTENDANCE_STATUS_OPTIONS.map((st) => (
                                  <button
                                    key={st}
                                    type="button"
                                    disabled={isLocked}
                                    onClick={() => updateDraftEntry(s.key, { status: st })}
                                    className={`px-2 py-1 rounded-md border text-[11px] font-semibold transition ${
                                      entry.status === st
                                        ? STATUS_STYLES[st]
                                        : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                                    } ${isLocked ? 'opacity-60 cursor-not-allowed' : ''}`}
                                  >
                                    {st}
                                  </button>
                                ))}
                              </div>
                            </td>
                            <td className="p-3 text-center">
                              <input
                                type="checkbox"
                                aria-label={`Late arrival for ${s.name}`}
                                disabled={isLocked}
                                checked={entry.isLate}
                                onChange={(e) => updateDraftEntry(s.key, { isLate: e.target.checked })}
                              />
                            </td>
                            <td className="p-3">
                              <Input
                                type="number"
                                aria-label={`Overtime hours for ${s.name}`}
                                disabled={isLocked}
                                min={0}
                                max={12}
                                step={0.5}
                                value={entry.overtimeHours}
                                onChange={(e) => updateDraftEntry(s.key, { overtimeHours: e.target.value })}
                                className="h-7 w-16 text-xs font-mono"
                              />
                            </td>
                            <td className="p-3">
                              <Input
                                aria-label={`Remarks for ${s.name}`}
                                disabled={isLocked}
                                placeholder="Note..."
                                value={entry.remarks}
                                onChange={(e) => updateDraftEntry(s.key, { remarks: e.target.value })}
                                className="h-7 text-xs min-w-[120px]"
                              />
                            </td>
                            <td className="p-3 text-right">
                              {isLocked ? (
                                <div className="flex items-center justify-end gap-1.5">
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    disabled
                                    className="h-7 px-2 text-[11px] text-emerald-700 border-emerald-200 bg-emerald-50/70"
                                  >
                                    <CheckCircle2 className="w-3 h-3 mr-1" />
                                    Marked
                                  </Button>
                                  {isAuthorizedEditor && (
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="outline"
                                      onClick={() =>
                                        setEditingKeys((prev) => new Set(prev).add(s.key))
                                      }
                                      className="h-7 px-2 text-[11px] text-slate-700"
                                      title="Edit existing attendance record"
                                    >
                                      <Edit3 className="w-3 h-3 mr-1" />
                                      Edit
                                    </Button>
                                  )}
                                </div>
                              ) : isAlreadyMarked && isEditing ? (
                                <div className="flex items-center justify-end gap-1.5">
                                  <Button
                                    type="button"
                                    size="sm"
                                    disabled={savingRowKey === s.key || saving}
                                    onClick={() => void handleSaveSingleRow(s, true)}
                                    className="h-7 px-2.5 text-[11px] bg-[#4688BD] hover:bg-[#304B8E] text-white"
                                  >
                                    <Save className="w-3 h-3 mr-1" />
                                    {savingRowKey === s.key ? 'Saving...' : 'Update'}
                                  </Button>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="ghost"
                                    disabled={savingRowKey === s.key}
                                    onClick={() =>
                                      setEditingKeys((prev) => {
                                        const copy = new Set(prev);
                                        copy.delete(s.key);
                                        return copy;
                                      })
                                    }
                                    className="h-7 px-2 text-[11px]"
                                  >
                                    Cancel
                                  </Button>
                                </div>
                              ) : (
                                <Button
                                  type="button"
                                  size="sm"
                                  disabled={savingRowKey === s.key || saving}
                                  onClick={() => void handleSaveSingleRow(s, true)}
                                  className="h-7 px-2.5 text-[11px] bg-[#4688BD] hover:bg-[#304B8E] text-white"
                                  title="Mark and verify this employee's attendance"
                                >
                                  <Save className="w-3 h-3 mr-1" />
                                  {savingRowKey === s.key ? 'Saving...' : 'Save'}
                                </Button>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </>
      )}

      {/* VIEW 2: DAILY ATTENDANCE REPORT */}
      {subView === 'daily-report' && (
        <Card className="bg-white border-slate-200/80 shadow-2xs">
          <CardHeader className="pb-3 border-b border-slate-100 flex flex-wrap flex-row items-center justify-between gap-3">
            <div>
              <CardTitle className="text-sm font-bold text-[#304B8E]">
                Daily Staff Attendance Report — {selectedDate}
              </CardTitle>
              <CardDescription className="text-xs text-slate-500">
                Saved attendance audit for all college staff • {daySummary.savedCount} of {daySummary.total} marked
              </CardDescription>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleExportDailyCsv}
              className="h-8 text-xs border-[#4688BD] text-[#304B8E]"
            >
              <Download className="w-3.5 h-3.5 mr-1.5" />
              Export Daily CSV
            </Button>
          </CardHeader>
          <CardContent className="p-0 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px] font-bold">
                <tr>
                  <th className="p-3">Employee ID</th>
                  <th className="p-3">Name</th>
                  <th className="p-3">Department</th>
                  <th className="p-3">Designation</th>
                  <th className="p-3">Status</th>
                  <th className="p-3">Verification</th>
                  <th className="p-3 text-right">OT Hrs</th>
                  <th className="p-3">Remarks / Leave</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredStaff.map((s) => {
                  const saved = savedForSelectedDateMap.get(s.userId) || savedForSelectedDateMap.get(s.employeeId);
                  const st = saved ? toCanonicalUiStatus(saved.status) : null;
                  const approvedLeave = s.userId ? approvedLeaveByUserOnDate[s.userId] : undefined;
                  return (
                    <tr key={s.key} className="hover:bg-slate-50/60">
                      <td className="p-3 font-mono font-semibold text-[#304B8E]">{s.employeeId}</td>
                      <td className="p-3 font-bold text-slate-900">{s.name}</td>
                      <td className="p-3 text-slate-600">{s.department}</td>
                      <td className="p-3 text-slate-600">{s.designation}</td>
                      <td className="p-3">
                        {st ? (
                          <Badge className={`text-[10px] ${STATUS_STYLES[st]}`}>{st}</Badge>
                        ) : (
                          <Badge variant="outline" className="text-[10px] text-slate-400">
                            Not Marked
                          </Badge>
                        )}
                      </td>
                      <td className="p-3 text-[11px]">
                        {saved ? (
                          saved.verified !== false ? (
                            <span className="text-emerald-700 font-semibold">Verified</span>
                          ) : (
                            <span className="text-amber-700 font-semibold">Draft</span>
                          )
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="p-3 text-right font-mono">{saved?.overtimeHours || 0}</td>
                      <td className="p-3 text-slate-600">
                        {saved?.remarks || (approvedLeave ? `Approved Leave: ${approvedLeave.leave_type}` : '—')}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}

      {/* VIEW 3: MONTHLY ATTENDANCE REPORT */}
      {subView === 'monthly-report' && (
        <Card className="bg-white border-slate-200/80 shadow-2xs">
          <CardHeader className="pb-3 border-b border-slate-100 flex flex-wrap flex-row items-center justify-between gap-3">
            <div>
              <CardTitle className="text-sm font-bold text-[#304B8E] flex items-center gap-2">
                <Users className="w-4 h-4 text-[#4688BD]" />
                Monthly Staff Attendance Summary ({reportMonthIso})
              </CardTitle>
              <CardDescription className="text-xs text-slate-500">
                Working Days: {countMonthWorkingDays(reportMonthIso, reportRule.weeklyOffDays, reportRule.holidays)} days • Payroll integrates verified records automatically while respecting approved leaves &amp; holidays.
              </CardDescription>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleExportMonthlyCsv}
              className="h-8 text-xs border-[#4688BD] text-[#304B8E]"
            >
              <Download className="w-3.5 h-3.5 mr-1.5" />
              Export Monthly CSV
            </Button>
          </CardHeader>
          <CardContent className="p-0 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px] font-bold">
                <tr>
                  <th className="p-3">Employee ID &amp; Name</th>
                  <th className="p-3">Department &amp; Designation</th>
                  <th className="p-3 text-right">Marked / Work Days</th>
                  <th className="p-3 text-right">Present</th>
                  <th className="p-3 text-right">On Duty</th>
                  <th className="p-3 text-right">Half Day</th>
                  <th className="p-3 text-right">Absent</th>
                  <th className="p-3 text-right">Approved Leaves</th>
                  <th className="p-3 text-right">Attendance %</th>
                  <th className="p-3 text-right">History</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {monthlySummaryRows.map((row) => (
                  <tr key={row.key} className="hover:bg-slate-50/60">
                    <td className="p-3">
                      <div className="font-bold text-slate-900">{row.name}</div>
                      <div className="text-[10px] font-mono text-[#304B8E]">{row.employeeId}</div>
                    </td>
                    <td className="p-3">
                      <div className="text-slate-700">{row.department}</div>
                      <div className="text-[10px] text-slate-500">{row.designation}</div>
                    </td>
                    <td className="p-3 text-right font-mono text-slate-600">
                      {row.totalMarked} / {row.workingDaysInMonth}
                    </td>
                    <td className="p-3 text-right font-mono text-emerald-700 font-semibold">{row.present}</td>
                    <td className="p-3 text-right font-mono text-[#4688BD] font-semibold">{row.onDuty}</td>
                    <td className="p-3 text-right font-mono text-amber-700 font-semibold">{row.halfDay}</td>
                    <td className="p-3 text-right font-mono text-rose-700 font-semibold">{row.absent}</td>
                    <td className="p-3 text-right font-mono text-purple-700">
                      {row.approvedTotalLeaves}
                      {row.approvedLopLeaves > 0 && (
                        <span className="text-[10px] text-rose-600 ml-1">({row.approvedLopLeaves} LOP)</span>
                      )}
                    </td>
                    <td className="p-3 text-right font-mono font-bold text-[#304B8E]">
                      {row.totalMarked > 0 ? `${row.attendancePct}%` : '—'}
                    </td>
                    <td className="p-3 text-right">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-7 px-2 text-[11px]"
                        onClick={() => {
                          setSelectedEmployeeKey(row.key);
                          setSubView('employee-report');
                        }}
                      >
                        View
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}

      {/* VIEW 4: EMPLOYEE-WISE ATTENDANCE REPORT & HISTORY */}
      {subView === 'employee-report' && (
        <div className="space-y-4">
          <Card className="bg-white border-slate-200/80 shadow-2xs">
            <CardContent className="p-4 flex flex-wrap items-end justify-between gap-3">
              <div className="flex flex-wrap items-end gap-3 flex-1">
                <div className="space-y-1 min-w-[260px] flex-1 max-w-md">
                  <label htmlFor="hr-att-emp-select" className="text-[11px] font-semibold text-slate-600">
                    Select Employee
                  </label>
                  <select
                    id="hr-att-emp-select"
                    value={selectedEmployee?.key || ''}
                    onChange={(e) => setSelectedEmployeeKey(e.target.value)}
                    className="w-full h-9 px-2.5 text-xs border border-slate-200 rounded-md bg-white text-slate-900"
                  >
                    {unifiedStaff.map((s) => (
                      <option key={s.key} value={s.key}>
                        {s.employeeId} — {s.name} ({s.designation}, {s.department})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label htmlFor="hr-att-history-range" className="text-[11px] font-semibold text-slate-600">
                    History Period
                  </label>
                  <select
                    id="hr-att-history-range"
                    value={historyPeriodMonths}
                    onChange={(e) => setHistoryPeriodMonths(Number(e.target.value) as 1 | 3 | 6)}
                    className="h-9 px-2.5 text-xs border border-slate-200 rounded-md bg-white text-slate-900"
                  >
                    <option value={1}>Current Month</option>
                    <option value={3}>Last 3 Months</option>
                    <option value={6}>Last 6 Months</option>
                  </select>
                </div>
              </div>

              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={!selectedEmployee || selectedEmployeeHistory.rows.length === 0}
                onClick={handleExportEmployeeCsv}
                className="h-9 text-xs border-[#4688BD] text-[#304B8E]"
              >
                <Download className="w-3.5 h-3.5 mr-1.5" />
                Export Employee CSV
              </Button>
            </CardContent>
          </Card>

          {selectedEmployee && selectedEmployeeHistory.metrics && (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
                <Card className="bg-white border-slate-200/80">
                  <CardContent className="p-3">
                    <div className="text-[11px] text-slate-500">Attendance %</div>
                    <div className="text-xl font-bold text-[#304B8E]">
                      {selectedEmployeeHistory.metrics.pct}%
                    </div>
                  </CardContent>
                </Card>
                <Card className="bg-white border-slate-200/80">
                  <CardContent className="p-3">
                    <div className="text-[11px] text-slate-500">Days Marked</div>
                    <div className="text-xl font-bold text-slate-900">
                      {selectedEmployeeHistory.metrics.total}
                    </div>
                  </CardContent>
                </Card>
                <Card className="bg-white border-emerald-200">
                  <CardContent className="p-3">
                    <div className="text-[11px] text-emerald-700">Present Days</div>
                    <div className="text-xl font-bold text-emerald-700">
                      {selectedEmployeeHistory.metrics.present}
                    </div>
                  </CardContent>
                </Card>
                <Card className="bg-white border-[#4688BD]/30">
                  <CardContent className="p-3">
                    <div className="text-[11px] text-[#304B8E]">On Duty</div>
                    <div className="text-xl font-bold text-[#4688BD]">
                      {selectedEmployeeHistory.metrics.onDuty}
                    </div>
                  </CardContent>
                </Card>
                <Card className="bg-white border-amber-200">
                  <CardContent className="p-3">
                    <div className="text-[11px] text-amber-700">Half Days</div>
                    <div className="text-xl font-bold text-amber-700">
                      {selectedEmployeeHistory.metrics.halfDay}
                    </div>
                  </CardContent>
                </Card>
                <Card className="bg-white border-rose-200">
                  <CardContent className="p-3">
                    <div className="text-[11px] text-rose-700">Absent Days</div>
                    <div className="text-xl font-bold text-rose-700">
                      {selectedEmployeeHistory.metrics.absent}
                    </div>
                  </CardContent>
                </Card>
                <Card className="bg-white border-purple-200">
                  <CardContent className="p-3">
                    <div className="text-[11px] text-purple-700">Approved Leaves</div>
                    <div className="text-xl font-bold text-purple-700">
                      {selectedEmployeeHistory.metrics.empApprovedLeaves}
                    </div>
                  </CardContent>
                </Card>
              </div>

              <Card className="bg-white border-slate-200/80 shadow-2xs">
                <CardHeader className="pb-3 border-b border-slate-100">
                  <CardTitle className="text-sm font-bold text-[#304B8E]">
                    {selectedEmployee.name} ({selectedEmployee.employeeId}) — Attendance Log
                  </CardTitle>
                  <CardDescription className="text-xs text-slate-500">
                    {selectedEmployee.designation} • {selectedEmployee.department} •{' '}
                    {selectedEmployee.hasServiceRecord ? 'Payroll Active' : 'Profile Active (Salary Setup Pending)'}
                  </CardDescription>
                </CardHeader>
                <CardContent className="p-0 overflow-x-auto">
                  {historyLoading ? (
                    <div className="p-8 text-center text-xs text-slate-500">Loading attendance history...</div>
                  ) : selectedEmployeeHistory.rows.length === 0 ? (
                    <div className="p-8 text-center text-xs text-slate-500">
                      No attendance entries recorded for {selectedEmployee.name} in this period.
                    </div>
                  ) : (
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px] font-bold">
                        <tr>
                          <th className="p-3">Date</th>
                          <th className="p-3">Status</th>
                          <th className="p-3">Verification</th>
                          <th className="p-3">Late</th>
                          <th className="p-3 text-right">OT Hrs</th>
                          <th className="p-3">Remarks / Leave Info</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {selectedEmployeeHistory.rows.map((r) => {
                          const st = toCanonicalUiStatus(r.status);
                          return (
                            <tr key={`${r.date}-${r.id}`} className="hover:bg-slate-50/60">
                              <td className="p-3 font-mono font-semibold text-slate-800">{r.date}</td>
                              <td className="p-3">
                                <Badge className={`text-[10px] ${STATUS_STYLES[st]}`}>{st}</Badge>
                              </td>
                              <td className="p-3 text-[11px]">
                                {r.verified !== false ? (
                                  <span className="text-emerald-700 font-semibold">Verified</span>
                                ) : (
                                  <span className="text-amber-700 font-semibold">Draft</span>
                                )}
                              </td>
                              <td className="p-3">{r.isLate ? 'Yes' : 'No'}</td>
                              <td className="p-3 text-right font-mono">{r.overtimeHours || 0}</td>
                              <td className="p-3 text-slate-600">{r.remarks || r.leaveType || '—'}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  )}
                </CardContent>
              </Card>
            </>
          )}
        </div>
      )}
    </div>
  );
}
