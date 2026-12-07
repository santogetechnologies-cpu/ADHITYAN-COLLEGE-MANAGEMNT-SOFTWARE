import { useCallback, useEffect, useMemo, useState } from 'react';
import { Calendar, CheckCircle2, Clock, RefreshCw, Save, Search, Users } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { db } from '@/services/supabase/database';
import {
  hrAttendanceLeaveService,
  type StaffAttendanceRecord,
  type StaffAttendanceStatus,
} from '@/services/hrAttendanceLeaveService';
import {
  hrPayrollRulesService,
  resolveEffectivePayrollRule,
  type PayrollRuleVersion,
} from '@/services/hrPayrollRulesService';
import type { StaffLeaveApplication, StaffServiceRecord } from '@/types/database.types';
import { toast } from 'sonner';

interface Props {
  staffRecords: StaffServiceRecord[];
  staffProfiles: Array<{ id: string; name: string; email: string; role: string; department?: string }>;
}

const STATUS_STYLES: Record<StaffAttendanceStatus, string> = {
  Present: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  Absent: 'bg-rose-100 text-rose-800 border-rose-200',
  'Half-day': 'bg-amber-100 text-amber-800 border-amber-200',
  Permission: 'bg-blue-100 text-blue-800 border-blue-200',
  Leave: 'bg-purple-100 text-purple-800 border-purple-200',
};

export function StaffAttendanceManager({ staffRecords, staffProfiles }: Props) {
  const todayIso = new Date().toISOString().slice(0, 10);
  const [selectedDate, setSelectedDate] = useState(todayIso);
  const monthIso = selectedDate.slice(0, 7);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [deptFilter, setDeptFilter] = useState('All');
  const [monthlyRecords, setMonthlyRecords] = useState<StaffAttendanceRecord[]>([]);
  const [approvedLeaves, setApprovedLeaves] = useState<StaffLeaveApplication[]>([]);
  const [effectiveRule, setEffectiveRule] = useState<PayrollRuleVersion | null>(null);
  const [draftDay, setDraftDay] = useState<
    Record<string, { status: StaffAttendanceStatus; permissionHours: string; isLate: boolean; overtimeHours: string; remarks: string }>
  >({});

  const profileMap = useMemo(() => {
    const map: Record<string, { name: string; email: string }> = {};
    for (const p of staffProfiles) map[p.id] = { name: p.name, email: p.email };
    return map;
  }, [staffProfiles]);

  const activeStaff = useMemo(
    () => staffRecords.filter((r) => r.status === 'Active'),
    [staffRecords]
  );

  const loadAttendance = useCallback(async () => {
    try {
      setLoading(true);
      const [att, leaves, ruleVersions] = await Promise.all([
        hrAttendanceLeaveService.getMonthlyAttendance(monthIso),
        db.getStaffLeaveApplications().catch(() => []),
        hrPayrollRulesService.getRuleVersions().catch(() => []),
      ]);
      setMonthlyRecords(att);
      setApprovedLeaves((leaves || []).filter((l: StaffLeaveApplication) => l.status === 'Approved'));
      setEffectiveRule(resolveEffectivePayrollRule(ruleVersions, selectedDate));

      const dayMap: Record<string, { status: StaffAttendanceStatus; permissionHours: string; isLate: boolean; overtimeHours: string; remarks: string }> = {};
      for (const s of activeStaff) {
        const key = s.user_id || s.employee_code;
        const existing = att.find(
          (r) => r.date === selectedDate && (r.userId === s.user_id || r.employeeCode === s.employee_code)
        );
        const onLeave = (leaves || []).find(
          (l: StaffLeaveApplication) =>
            l.status === 'Approved' &&
            l.user_id === s.user_id &&
            l.start_date <= selectedDate &&
            l.end_date >= selectedDate
        );
        if (existing) {
          dayMap[key] = {
            status: existing.status,
            permissionHours: String(existing.permissionHours || 0),
            isLate: Boolean(existing.isLate),
            overtimeHours: String(existing.overtimeHours || 0),
            remarks: existing.remarks || '',
          };
        } else if (onLeave) {
          dayMap[key] = {
            status: 'Absent',
            permissionHours: '0',
            isLate: false,
            overtimeHours: '0',
            remarks: `Approved ${onLeave.leave_type}`,
          };
        } else {
          dayMap[key] = { status: 'Present', permissionHours: '0', isLate: false, overtimeHours: '0', remarks: '' };
        }
      }
      setDraftDay(dayMap);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to load daily staff attendance');
    } finally {
      setLoading(false);
    }
  }, [monthIso, selectedDate, activeStaff]);

  useEffect(() => {
    void loadAttendance();
  }, [loadAttendance]);

  const approvedLeaveByUserOnDate = useMemo(() => {
    const map: Record<string, StaffLeaveApplication> = {};
    for (const l of approvedLeaves) {
      if (l.user_id && l.start_date <= selectedDate && l.end_date >= selectedDate) {
        map[l.user_id] = l;
      }
    }
    return map;
  }, [approvedLeaves, selectedDate]);

  const filteredStaff = useMemo(() => {
    return activeStaff.filter((s) => {
      const name = (s.user_id ? profileMap[s.user_id]?.name : '') || s.designation || s.employee_code;
      const matchDept = deptFilter === 'All' || s.department === deptFilter;
      const q = searchQuery.trim().toLowerCase();
      const matchSearch =
        !q ||
        s.employee_code.toLowerCase().includes(q) ||
        name.toLowerCase().includes(q) ||
        s.department.toLowerCase().includes(q);
      return matchDept && matchSearch;
    });
  }, [activeStaff, deptFilter, searchQuery, profileMap]);

  const handleSetAllStatus = (status: StaffAttendanceStatus) => {
    setDraftDay((prev) => {
      const next = { ...prev };
      for (const s of filteredStaff) {
        const key = s.user_id || s.employee_code;
        next[key] = {
          status,
          permissionHours: status === 'Permission' ? next[key]?.permissionHours || '2' : '0',
          isLate: next[key]?.isLate || false,
          overtimeHours: next[key]?.overtimeHours || '0',
          remarks: next[key]?.remarks || '',
        };
      }
      return next;
    });
  };

  const handleSaveDay = async () => {
    try {
      setSaving(true);
      const now = new Date().toISOString();
      const seenKeys = new Set<string>();
      const rows: StaffAttendanceRecord[] = [];
      for (const s of activeStaff) {
        const key = s.user_id || s.employee_code;
        if (seenKeys.has(key)) continue;
        seenKeys.add(key);
        const entry = draftDay[key] || { status: 'Present' as StaffAttendanceStatus, permissionHours: '0', isLate: false, overtimeHours: '0', remarks: '' };
        const name = (s.user_id ? profileMap[s.user_id]?.name : '') || s.designation || s.employee_code;
        const permHours = entry.status === 'Permission' ? Math.max(0, Number(entry.permissionHours || 0)) : 0;
        const otHours = Math.max(0, Number(entry.overtimeHours || 0));
        rows.push({
          id: `att-${selectedDate}-${key}`,
          date: selectedDate,
          monthIso,
          userId: s.user_id || '',
          employeeCode: s.employee_code,
          employeeName: name,
          department: s.department,
          status: entry.status,
          permissionHours: Math.round(permHours * 100) / 100,
          isLate: Boolean(entry.isLate),
          overtimeHours: Math.round(otHours * 100) / 100,
          remarks: entry.remarks.trim() || undefined,
          updatedAt: now,
        });
      }

      const nextMonthly = await hrAttendanceLeaveService.saveDailyAttendance(monthIso, selectedDate, rows);
      setMonthlyRecords(nextMonthly);
      toast.success(`Saved attendance for ${rows.length} staff on ${selectedDate}`);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to save attendance');
    } finally {
      setSaving(false);
    }
  };

  const monthlySummaryByStaff = useMemo(() => {
    return activeStaff.map((s) => {
      const name = (s.user_id ? profileMap[s.user_id]?.name : '') || s.designation || s.employee_code;
      const recs = monthlyRecords.filter(
        (r) => r.monthIso === monthIso && (r.userId === s.user_id || r.employeeCode === s.employee_code)
      );
      let present = 0;
      let absent = 0;
      let halfDay = 0;
      let permCount = 0;
      let permHours = 0;
      for (const r of recs) {
        if (r.status === 'Present') present += 1;
        else if (r.status === 'Absent') absent += 1;
        else if (r.status === 'Half-day') halfDay += 1;
        else if (r.status === 'Permission') {
          permCount += 1;
          permHours += Number(r.permissionHours || 0);
        }
      }
      const leavesInMonth = approvedLeaves.filter(
        (l) =>
          l.user_id === s.user_id &&
          l.start_date <= `${monthIso}-31` &&
          l.end_date >= `${monthIso}-01`
      ).length;
      return {
        key: s.user_id || s.employee_code,
        employeeCode: s.employee_code,
        name,
        department: s.department,
        present,
        absent,
        halfDay,
        permCount,
        permHours: Math.round(permHours * 100) / 100,
        leavesInMonth,
      };
    });
  }, [activeStaff, monthlyRecords, monthIso, approvedLeaves, profileMap]);

  const dayCounts = useMemo(() => {
    let present = 0;
    let absent = 0;
    let halfDay = 0;
    let permission = 0;
    for (const s of activeStaff) {
      const st = draftDay[s.user_id || s.employee_code]?.status || 'Present';
      if (st === 'Present') present += 1;
      else if (st === 'Absent') absent += 1;
      else if (st === 'Half-day') halfDay += 1;
      else if (st === 'Permission') permission += 1;
    }
    return { present, absent, halfDay, permission };
  }, [activeStaff, draftDay]);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card className="bg-white border-slate-200/80 shadow-2xs">
          <CardContent className="p-4">
            <div className="text-[11px] font-semibold uppercase text-slate-500">Present ({selectedDate})</div>
            <div className="text-2xl font-black text-emerald-700 mt-1">{dayCounts.present}</div>
          </CardContent>
        </Card>
        <Card className="bg-white border-slate-200/80 shadow-2xs">
          <CardContent className="p-4">
            <div className="text-[11px] font-semibold uppercase text-slate-500">Absent</div>
            <div className="text-2xl font-black text-rose-700 mt-1">{dayCounts.absent}</div>
          </CardContent>
        </Card>
        <Card className="bg-white border-slate-200/80 shadow-2xs">
          <CardContent className="p-4">
            <div className="text-[11px] font-semibold uppercase text-slate-500">Half-Day</div>
            <div className="text-2xl font-black text-amber-700 mt-1">{dayCounts.halfDay}</div>
          </CardContent>
        </Card>
        <Card className="bg-white border-slate-200/80 shadow-2xs">
          <CardContent className="p-4">
            <div className="text-[11px] font-semibold uppercase text-slate-500">Permission</div>
            <div className="text-2xl font-black text-blue-700 mt-1">{dayCounts.permission}</div>
          </CardContent>
        </Card>
      </div>

      <Card className="bg-white border-slate-200/80 shadow-2xs">
        <CardHeader className="pb-3 border-b border-slate-100 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <CardTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Calendar className="w-4 h-4 text-[#1D61E7]" />
              Daily Staff Attendance Register
            </CardTitle>
            <CardDescription className="text-xs text-slate-500">
              Record Present, Absent, Half-day, and Permission hours. Automatically syncs with Monthly Payroll &amp; Leave Deduction Rules.
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="h-8 w-36 text-xs"
            />
            <select
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
              className="h-8 px-2 text-xs border border-slate-200 rounded-lg bg-white"
            >
              <option value="All">All Departments</option>
              {Array.from(new Set(activeStaff.map((s) => s.department).filter(Boolean))).map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>
            <div className="relative w-44">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <Input
                placeholder="Search staff..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-8 h-8 text-xs"
              />
            </div>
            <Button size="sm" variant="outline" className="h-8 text-xs" onClick={() => handleSetAllStatus('Present')}>
              <CheckCircle2 className="w-3.5 h-3.5 mr-1 text-emerald-600" /> Mark All Present
            </Button>
            <Button size="sm" disabled={saving || loading} onClick={() => void handleSaveDay()} className="h-8 text-xs bg-[#1D61E7] text-white">
              <Save className="w-3.5 h-3.5 mr-1" /> {saving ? 'Saving...' : 'Save Attendance'}
            </Button>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {loading ? (
            <div className="p-8 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
              <RefreshCw className="w-4 h-4 animate-spin" /> Loading attendance register...
            </div>
          ) : filteredStaff.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              No active staff service records found. Onboard staff in Staff Bank &amp; Salary Setup first.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px] font-bold tracking-wider">
                  <tr>
                    <th className="p-3">Employee</th>
                    <th className="p-3">Department</th>
                    <th className="p-3">Approved Leave</th>
                    <th className="p-3">Status</th>
                    <th className="p-3">Permission Hrs</th>
                    <th className="p-3">Late</th>
                    <th className="p-3">OT Hrs</th>
                    <th className="p-3">Remarks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredStaff.map((s) => {
                    const key = s.user_id || s.employee_code;
                    const name = (s.user_id ? profileMap[s.user_id]?.name : '') || s.designation || s.employee_code;
                    const entry = draftDay[key] || { status: 'Present' as StaffAttendanceStatus, permissionHours: '0', isLate: false, overtimeHours: '0', remarks: '' };
                    const approvedLeave = s.user_id ? approvedLeaveByUserOnDate[s.user_id] : undefined;
                    const holidayMatch = effectiveRule?.holidays?.find((h) => h.date === selectedDate);

                    return (
                      <tr key={key} className="hover:bg-slate-50/70">
                        <td className="p-3">
                          <div className="font-bold text-slate-900">{name}</div>
                          <div className="text-[10px] font-mono text-slate-500">{s.employee_code}</div>
                        </td>
                        <td className="p-3 text-slate-600">{s.department}</td>
                        <td className="p-3">
                          {holidayMatch ? (
                            <Badge className="bg-indigo-100 text-indigo-800 border-indigo-200 text-[10px]">
                              Holiday: {holidayMatch.name}
                            </Badge>
                          ) : approvedLeave ? (
                            <Badge className="bg-amber-100 text-amber-800 border-amber-200 text-[10px]">
                              {approvedLeave.leave_type}
                            </Badge>
                          ) : (
                            <span className="text-slate-400 text-[11px]">—</span>
                          )}
                        </td>
                        <td className="p-3">
                          <div className="flex flex-wrap gap-1">
                            {(['Present', 'Absent', 'Half-day', 'Permission', 'Leave'] as StaffAttendanceStatus[]).map((st) => (
                              <button
                                key={st}
                                type="button"
                                onClick={() =>
                                  setDraftDay((prev) => ({
                                    ...prev,
                                    [key]: {
                                      status: st,
                                      permissionHours: st === 'Permission' ? prev[key]?.permissionHours || '2' : '0',
                                      isLate: prev[key]?.isLate || false,
                                      overtimeHours: prev[key]?.overtimeHours || '0',
                                      remarks: prev[key]?.remarks || '',
                                    },
                                  }))
                                }
                                className={`px-2 py-1 rounded-md border text-[11px] font-semibold transition ${
                                  entry.status === st
                                    ? STATUS_STYLES[st]
                                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                                }`}
                              >
                                {st}
                              </button>
                            ))}
                          </div>
                        </td>
                        <td className="p-3 w-24">
                          {entry.status === 'Permission' ? (
                            <div className="flex items-center gap-1">
                              <Clock className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                              <Input
                                type="number"
                                min={0.5}
                                max={8}
                                step={0.5}
                                value={entry.permissionHours}
                                onChange={(e) =>
                                  setDraftDay((prev) => ({
                                    ...prev,
                                    [key]: { ...entry, permissionHours: e.target.value },
                                  }))
                                }
                                className="h-7 w-16 text-xs font-mono"
                              />
                            </div>
                          ) : (
                            <span className="text-slate-400 text-[11px]">0 hrs</span>
                          )}
                        </td>
                        <td className="p-3 text-center">
                          <input
                            type="checkbox"
                            aria-label="Late arrival"
                            checked={entry.isLate}
                            onChange={(e) =>
                              setDraftDay((prev) => ({
                                ...prev,
                                [key]: { ...entry, isLate: e.target.checked },
                              }))
                            }
                          />
                        </td>
                        <td className="p-3 w-20">
                          <Input
                            type="number"
                            min={0}
                            max={12}
                            step={0.5}
                            value={entry.overtimeHours}
                            onChange={(e) =>
                              setDraftDay((prev) => ({
                                ...prev,
                                [key]: { ...entry, overtimeHours: e.target.value },
                              }))
                            }
                            className="h-7 w-16 text-xs font-mono"
                          />
                        </td>
                        <td className="p-3">
                          <Input
                            placeholder="Optional note..."
                            value={entry.remarks}
                            onChange={(e) =>
                              setDraftDay((prev) => ({
                                ...prev,
                                [key]: { ...entry, remarks: e.target.value },
                              }))
                            }
                            className="h-7 text-xs min-w-[140px]"
                          />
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

      <Card className="bg-white border-slate-200/80 shadow-2xs">
        <CardHeader className="pb-3 border-b border-slate-100">
          <CardTitle className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Users className="w-4 h-4 text-[#1D61E7]" />
            Monthly Attendance Summary ({monthIso})
          </CardTitle>
          <CardDescription className="text-xs text-slate-500">
            Aggregated counts fed directly into Monthly Payroll deduction calculations.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px] font-bold">
              <tr>
                <th className="p-3">Employee</th>
                <th className="p-3">Department</th>
                <th className="p-3 text-right">Present</th>
                <th className="p-3 text-right">Absent</th>
                <th className="p-3 text-right">Half-day</th>
                <th className="p-3 text-right">Permission Hrs</th>
                <th className="p-3 text-right">Approved Leaves</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {monthlySummaryByStaff.map((row) => (
                <tr key={row.key} className="hover:bg-slate-50/60">
                  <td className="p-3">
                    <span className="font-bold text-slate-900">{row.name}</span>{' '}
                    <span className="font-mono text-[10px] text-slate-500">({row.employeeCode})</span>
                  </td>
                  <td className="p-3 text-slate-600">{row.department}</td>
                  <td className="p-3 text-right font-mono text-emerald-700 font-semibold">{row.present}</td>
                  <td className="p-3 text-right font-mono text-rose-700 font-semibold">{row.absent}</td>
                  <td className="p-3 text-right font-mono text-amber-700 font-semibold">{row.halfDay}</td>
                  <td className="p-3 text-right font-mono text-blue-700 font-semibold">{row.permHours} hrs ({row.permCount})</td>
                  <td className="p-3 text-right font-mono text-slate-700">{row.leavesInMonth}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}
