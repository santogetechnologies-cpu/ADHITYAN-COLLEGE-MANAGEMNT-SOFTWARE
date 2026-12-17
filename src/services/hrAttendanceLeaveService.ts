import { supabase } from '@/lib/supabase';
import { apiUrl } from '@/lib/apiBase';
import { publishAppSettingIfAdmin } from '@/lib/appSettingsClient';
import type { StaffLeaveApplication, StaffServiceRecord } from '@/types/database.types';
import type { PayrollRuleVersion } from './hrPayrollRulesService';
import type { PayrollSettings } from './payrollService';

const sb = supabase as any;
const RULE_PREFIX = '__RULE__:';
const ATTENDANCE_KEY_PREFIX = 'hr_staff_attendance_';

export type StaffAttendanceStatus =
  | 'Present'
  | 'Absent'
  | 'Half Day'
  | 'Half-day'
  | 'On Duty'
  | 'Leave'
  | 'Permission';

export function normalizeAttendanceStatus(
  status?: string | null
): 'Present' | 'Absent' | 'Half Day' | 'On Duty' | 'Leave' | 'Permission' {
  const clean = String(status || '').trim();
  if (clean === 'Half-day' || clean === 'Half Day') return 'Half Day';
  if (clean === 'Absent') return 'Absent';
  if (clean === 'On Duty') return 'On Duty';
  if (clean === 'Leave') return 'Leave';
  if (clean === 'Permission') return 'Permission';
  return 'Present';
}

export interface LeaveDeductionRules {
  fullDayDeductionPct: number;
  halfDayDeductionPct: number;
  permissionFreeHours: number;
  permissionHourlyDeductionPct: number;
  lopLeaveTypes: string[];
}

export const DEFAULT_LEAVE_DEDUCTION_RULES: LeaveDeductionRules = {
  fullDayDeductionPct: 100,
  halfDayDeductionPct: 50,
  permissionFreeHours: 2,
  permissionHourlyDeductionPct: 12.5,
  lopLeaveTypes: ['LOP', 'Loss of Pay', 'Unpaid'],
};

export interface StaffAttendanceRecord {
  id: string;
  date: string; // YYYY-MM-DD
  monthIso: string; // YYYY-MM
  userId: string;
  employeeCode: string;
  employeeName: string;
  department: string;
  designation?: string;
  role?: string;
  status: StaffAttendanceStatus;
  permissionHours: number;
  isLate?: boolean;
  overtimeHours?: number;
  remarks?: string;
  leaveType?: string;
  verified?: boolean;
  verifiedBy?: string;
  verifiedAt?: string;
  updatedAt: string;
}

export interface MonthlyStaffPayrollPreview {
  userId: string;
  employeeCode: string;
  employeeName: string;
  department: string;
  designation: string;
  daysInMonth: number;
  workingDaysDivisor: number;
  presentDays: number;
  onDutyDays: number;
  approvedPaidLeaveDays: number;
  verifiedAttendanceDays: number;
  absentDays: number;
  halfDays: number;
  permissionCount: number;
  permissionHours: number;
  lateCount: number;
  overtimeHours: number;
  approvedLopDays: number;
  effectiveLopDays: number;
  monthlyGross: number;
  basicPay: number;
  daAmount: number;
  hraAmount: number;
  specialAllowance: number;
  ruleAllowance: number;
  overtimePay: number;
  fullDayDeduction: number;
  halfDayDeduction: number;
  permissionDeduction: number;
  lateDeduction: number;
  leaveAndPermissionDeduction: number;
  epfDeduction: number;
  esiDeduction: number;
  ptDeduction: number;
  tdsDeduction: number;
  otherDeductions: number;
  ruleDeduction: number;
  totalDeductions: number;
  finalNetPayable: number;
  effectiveRuleName: string;
  effectiveRuleDate: string;
}

/** Parses LeaveDeductionRules from payroll_settings.lop_leave_types without breaking SQL LOP matching. */
export function parseLeaveDeductionRules(lopLeaveTypes?: string[] | null): LeaveDeductionRules {
  const raw = Array.isArray(lopLeaveTypes) ? lopLeaveTypes : [];
  const ruleEntry = raw.find((item) => typeof item === 'string' && item.startsWith(RULE_PREFIX));
  const cleanTypes = raw.filter((item) => typeof item === 'string' && !item.startsWith(RULE_PREFIX));

  let parsed: Partial<LeaveDeductionRules> = {};
  if (ruleEntry) {
    try {
      parsed = JSON.parse(ruleEntry.slice(RULE_PREFIX.length));
    } catch {
      parsed = {};
    }
  }

  return {
    fullDayDeductionPct: clampNumber(parsed.fullDayDeductionPct, 0, 200, DEFAULT_LEAVE_DEDUCTION_RULES.fullDayDeductionPct),
    halfDayDeductionPct: clampNumber(parsed.halfDayDeductionPct, 0, 100, DEFAULT_LEAVE_DEDUCTION_RULES.halfDayDeductionPct),
    permissionFreeHours: clampNumber(parsed.permissionFreeHours, 0, 40, DEFAULT_LEAVE_DEDUCTION_RULES.permissionFreeHours),
    permissionHourlyDeductionPct: clampNumber(parsed.permissionHourlyDeductionPct, 0, 100, DEFAULT_LEAVE_DEDUCTION_RULES.permissionHourlyDeductionPct),
    lopLeaveTypes: cleanTypes.length > 0 ? cleanTypes : [...DEFAULT_LEAVE_DEDUCTION_RULES.lopLeaveTypes],
  };
}

function clampNumber(val: unknown, min: number, max: number, fallback: number): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.round(num * 100) / 100));
}

export function serializeLeaveDeductionRules(rules: LeaveDeductionRules): string[] {
  const cleanTypes = (rules.lopLeaveTypes || [])
    .map((t) => t.trim())
    .filter((t) => Boolean(t) && !t.startsWith(RULE_PREFIX));

  const payload = {
    fullDayDeductionPct: clampNumber(rules.fullDayDeductionPct, 0, 200, 100),
    halfDayDeductionPct: clampNumber(rules.halfDayDeductionPct, 0, 100, 50),
    permissionFreeHours: clampNumber(rules.permissionFreeHours, 0, 40, 2),
    permissionHourlyDeductionPct: clampNumber(rules.permissionHourlyDeductionPct, 0, 100, 12.5),
  };

  return [
    ...(cleanTypes.length > 0 ? cleanTypes : DEFAULT_LEAVE_DEDUCTION_RULES.lopLeaveTypes),
    `${RULE_PREFIX}${JSON.stringify(payload)}`,
  ];
}

export function getMonthDaysCount(monthIso: string): number {
  const [y, m] = monthIso.split('-').map(Number);
  if (!y || !m) return 30;
  return new Date(y, m, 0).getDate();
}

export function monthLabelToIso(monthYear: string): string | null {
  if (/^\d{4}-\d{2}$/.test(monthYear)) return monthYear;
  const parsed = new Date(`1 ${monthYear}`);
  if (Number.isNaN(parsed.getTime())) return null;
  return `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, '0')}`;
}

/** Computes monthly attendance, leave/permission deductions, late arrival, overtime, statutory deductions, and net payable salary. */
export function computeMonthlyStaffPayrollPreview(params: {
  record: StaffServiceRecord;
  employeeName: string;
  monthIso: string;
  settings: PayrollSettings | null;
  rules: LeaveDeductionRules;
  attendanceRecords: StaffAttendanceRecord[];
  approvedLeaves: StaffLeaveApplication[];
  ruleVersion?: PayrollRuleVersion | null;
}): MonthlyStaffPayrollPreview {
  const { record, employeeName, monthIso, settings, rules, attendanceRecords, approvedLeaves, ruleVersion } = params;
  const daysInMonth = getMonthDaysCount(monthIso);
  const workingDaysDivisor =
    ruleVersion?.workingDaysBasis === 'fixed_30'
      ? 30
      : ruleVersion?.workingDaysBasis === 'fixed_26'
      ? 26
      : daysInMonth;
  const monthStart = `${monthIso}-01`;
  const monthEnd = `${monthIso}-${String(daysInMonth).padStart(2, '0')}`;

  const holidayDates = new Set<string>(
    (ruleVersion?.holidays || [])
      .map((h) => h.date)
      .filter((d) => Boolean(d) && d.startsWith(monthIso))
  );
  const weeklyOffSet = new Set<number>(ruleVersion?.weeklyOffDays || [0]);
  const isNonWorkingDate = (iso: string): boolean => {
    if (holidayDates.has(iso)) return true;
    const dt = new Date(`${iso}T00:00:00Z`);
    return !Number.isNaN(dt.getTime()) && weeklyOffSet.has(dt.getUTCDay());
  };

  // Deduplicate employee attendance strictly by calendar date so the same date is never counted twice
  const dedupedByDate = new Map<string, StaffAttendanceRecord>();
  for (const att of attendanceRecords) {
    if (!att || att.monthIso !== monthIso) continue;
    const matchesEmployee =
      (Boolean(record.user_id) && att.userId === record.user_id) ||
      (Boolean(record.employee_code) && att.employeeCode === record.employee_code);
    if (!matchesEmployee || !att.date) continue;
    const existing = dedupedByDate.get(att.date);
    if (!existing || (att.updatedAt || '') >= (existing.updatedAt || '')) {
      dedupedByDate.set(att.date, att);
    }
  }
  const empAttendance = Array.from(dedupedByDate.values());

  // Resolve Approved Paid vs Unpaid (LOP) Leaves overlapping this month (excluding configured holidays/weekly offs)
  const lopDates = new Set<string>();
  const approvedLeaveByDate = new Map<string, StaffLeaveApplication>();
  let approvedLopDays = 0;
  const activeUnpaidTypes = ruleVersion?.unpaidLeaveTypes?.length
    ? ruleVersion.unpaidLeaveTypes
    : rules.lopLeaveTypes;
  const lopMatchers = (activeUnpaidTypes || []).map((t) => t.toLowerCase());

  for (const lv of approvedLeaves) {
    if (lv.status !== 'Approved') continue;
    if (!record.user_id || lv.user_id !== record.user_id) continue;
    const isLop = lopMatchers.some((t) => (lv.leave_type || '').toLowerCase().includes(t));

    const start = lv.start_date > monthStart ? lv.start_date : monthStart;
    const end = lv.end_date < monthEnd ? lv.end_date : monthEnd;
    if (start > end) continue;

    const cur = new Date(`${start}T00:00:00Z`);
    const last = new Date(`${end}T00:00:00Z`);
    while (cur <= last) {
      const iso = cur.toISOString().slice(0, 10);
      if (!isNonWorkingDate(iso)) {
        if (!approvedLeaveByDate.has(iso)) {
          approvedLeaveByDate.set(iso, lv);
        }
        if (isLop && !lopDates.has(iso)) {
          lopDates.add(iso);
          approvedLopDays += 1;
        }
      }
      cur.setUTCDate(cur.getUTCDate() + 1);
    }
  }

  let presentDays = 0;
  let onDutyDays = 0;
  let approvedPaidLeaveDays = 0;
  let verifiedAttendanceDays = 0;
  let absentDays = 0;
  let halfDays = 0;
  let permissionCount = 0;
  let permissionHours = 0;
  let lateCount = 0;
  let overtimeHours = 0;
  const absentDates = new Set<string>();

  for (const att of empAttendance) {
    // Unverified drafts must never be deducted from payroll; legacy records (undefined) & verified=true apply.
    if (att.verified === false) {
      continue;
    }
    verifiedAttendanceDays += 1;

    overtimeHours += Math.max(0, Number(att.overtimeHours || 0));

    if (isNonWorkingDate(att.date)) {
      continue;
    }

    const normalized = normalizeAttendanceStatus(att.status);
    const hasApprovedLeave = approvedLeaveByDate.has(att.date);
    const isLopDay = lopDates.has(att.date);
    const hasPaidApprovedLeave = hasApprovedLeave && !isLopDay;

    if (att.isLate && normalized !== 'Absent' && normalized !== 'Leave' && !isLopDay) {
      lateCount += 1;
    }

    if (normalized === 'Present') {
      presentDays += 1;
    } else if (normalized === 'On Duty') {
      onDutyDays += 1;
      presentDays += 1;
    } else if (normalized === 'Leave') {
      if (hasPaidApprovedLeave) {
        approvedPaidLeaveDays += 1;
      } else if (!isLopDay) {
        absentDays += 1;
        absentDates.add(att.date);
      }
    } else if (normalized === 'Absent') {
      if (hasPaidApprovedLeave) {
        approvedPaidLeaveDays += 1;
      } else {
        absentDays += 1;
        absentDates.add(att.date);
      }
    } else if (normalized === 'Half Day') {
      if (hasPaidApprovedLeave) {
        approvedPaidLeaveDays += 1;
      } else if (!isLopDay) {
        halfDays += 1;
      }
    } else if (normalized === 'Permission') {
      if (!isLopDay && !hasPaidApprovedLeave) {
        permissionCount += 1;
        permissionHours += Math.max(0, Number(att.permissionHours || 0));
      }
    }
  }

  // Combine unique absent dates + approved LOP dates without double-counting the same calendar date
  const combinedFullLopDates = new Set<string>([...absentDates, ...lopDates]);
  const effectiveLopDays = combinedFullLopDates.size;

  const basicPay = Math.max(0, Number(record.basic_pay || 0));
  const daAmount = Math.round((basicPay * Number(record.da_pct || 0)) / 100);
  const hraAmount = Math.round((basicPay * Number(record.hra_pct || 0)) / 100);
  const specialAllowance = Math.max(0, Number(record.special_allowance || 0));
  const ruleAllowance = Math.max(0, Math.round(Number(ruleVersion?.globalAllowanceMonthly || 0)));

  const baseGross = Math.round(basicPay + daAmount + hraAmount + specialAllowance + ruleAllowance);
  const dailyGross = workingDaysDivisor > 0 ? baseGross / workingDaysDivisor : 0;

  const otMult = Number(ruleVersion?.overtimeHourlyMultiplier ?? 1.5);
  const overtimePay = Math.round(overtimeHours * (dailyGross / 8) * otMult);
  const monthlyGross = Math.round(baseGross + overtimePay);

  const fullPct = Number(ruleVersion?.fullDayDeductionPct ?? rules.fullDayDeductionPct);
  const halfPct = Number(ruleVersion?.halfDayDeductionPct ?? rules.halfDayDeductionPct);
  const freePermHrs = Number(ruleVersion?.permissionFreeHours ?? rules.permissionFreeHours);
  const permPct = Number(ruleVersion?.permissionHourlyDeductionPct ?? rules.permissionHourlyDeductionPct);
  const lateGrace = Number(ruleVersion?.lateGraceCount ?? 2);
  const latePct = Number(ruleVersion?.lateDeductionPctPerOccurrence ?? 0);

  const fullDayDeduction = Math.round(effectiveLopDays * dailyGross * (fullPct / 100));
  const halfDayDeduction = Math.round(halfDays * dailyGross * (halfPct / 100));
  const excessPermHours = Math.max(0, permissionHours - freePermHrs);
  const permissionDeduction = Math.round(excessPermHours * dailyGross * (permPct / 100));
  const excessLates = Math.max(0, lateCount - lateGrace);
  const lateDeduction = Math.round(excessLates * dailyGross * (latePct / 100));

  const leaveAndPermissionDeduction = Math.round(
    fullDayDeduction + halfDayDeduction + permissionDeduction + lateDeduction
  );

  const epfRate = Number(ruleVersion?.epfRatePct ?? settings?.epf_rate_pct ?? 12);
  const epfCeiling =
    ruleVersion !== undefined && ruleVersion !== null
      ? ruleVersion.epfWageCeiling
      : settings?.epf_wage_ceiling ?? 15000;
  const esiRate = Number(ruleVersion?.esiRatePct ?? settings?.esi_rate_pct ?? 0.75);
  const esiLimit =
    ruleVersion !== undefined && ruleVersion !== null
      ? ruleVersion.esiGrossLimit
      : settings?.esi_gross_limit ?? 21000;
  const ptAmount = Number(ruleVersion?.professionalTaxMonthly ?? settings?.professional_tax_monthly ?? 200);

  const epfBase = epfCeiling != null ? Math.min(basicPay, epfCeiling) : basicPay;
  const epfDeduction = record.epf_opt_out ? 0 : Math.round((epfBase * epfRate) / 100);
  const esiDeduction = esiLimit != null && monthlyGross <= esiLimit ? Math.round((monthlyGross * esiRate) / 100) : 0;
  const ptDeduction = monthlyGross > 0 ? Math.round(ptAmount) : 0;
  const tdsDeduction = Math.max(0, Math.round(Number(record.monthly_tds || 0)));
  const otherDeductions = Math.max(0, Math.round(Number(record.other_deductions || 0)));
  const ruleDeduction = Math.max(0, Math.round(Number(ruleVersion?.globalDeductionMonthly || 0)));

  const totalDeductions = Math.round(
    leaveAndPermissionDeduction + epfDeduction + esiDeduction + ptDeduction + tdsDeduction + otherDeductions + ruleDeduction
  );
  const finalNetPayable = Math.max(0, Math.round(monthlyGross - totalDeductions));

  return {
    userId: record.user_id || '',
    employeeCode: record.employee_code,
    employeeName,
    department: record.department,
    designation: record.designation,
    daysInMonth,
    workingDaysDivisor,
    presentDays,
    onDutyDays,
    approvedPaidLeaveDays,
    verifiedAttendanceDays,
    absentDays,
    halfDays,
    permissionCount,
    permissionHours: Math.round(permissionHours * 100) / 100,
    lateCount,
    overtimeHours: Math.round(overtimeHours * 100) / 100,
    approvedLopDays,
    effectiveLopDays,
    monthlyGross,
    basicPay,
    daAmount,
    hraAmount,
    specialAllowance,
    ruleAllowance,
    overtimePay,
    fullDayDeduction,
    halfDayDeduction,
    permissionDeduction,
    lateDeduction,
    leaveAndPermissionDeduction,
    epfDeduction,
    esiDeduction,
    ptDeduction,
    tdsDeduction,
    otherDeductions,
    ruleDeduction,
    totalDeductions,
    finalNetPayable,
    effectiveRuleName: ruleVersion?.name || 'Default Rules',
    effectiveRuleDate: ruleVersion?.effectiveFrom || '2026-01-01',
  };
}

function isSameStaffOnDate(a: StaffAttendanceRecord, b: StaffAttendanceRecord): boolean {
  if (!a || !b || a.date !== b.date) return false;
  const aUid = String(a.userId || '').trim();
  const bUid = String(b.userId || '').trim();
  const aCode = String(a.employeeCode || '').trim().toLowerCase();
  const bCode = String(b.employeeCode || '').trim().toLowerCase();
  if (aUid && bUid && aUid === bUid) return true;
  if (aCode && bCode && aCode === bCode) return true;
  return false;
}

function deduplicateAttendanceRecords(records: StaffAttendanceRecord[]): StaffAttendanceRecord[] {
  const merged: StaffAttendanceRecord[] = [];
  for (const r of records) {
    if (!r || !r.date) continue;
    const empKey = String(r.userId || r.employeeCode || '').trim();
    if (!empKey) continue;
    const idx = merged.findIndex((m) => isSameStaffOnDate(m, r));
    if (idx === -1) {
      merged.push(r);
    } else if ((r.updatedAt || '') >= (merged[idx].updatedAt || '')) {
      merged[idx] = r;
    }
  }
  return merged.sort((a, b) => b.date.localeCompare(a.date));
}

function toAttendanceSettingKey(monthIso: string): string {
  return `${ATTENDANCE_KEY_PREFIX}${monthIso.replace(/-/g, '_')}`;
}

async function persistAttendanceToBackend(params: {
  monthIso: string;
  dateIso: string;
  mode: 'day' | 'single';
  allowUpdate?: boolean;
  dayOrSingleRecords: StaffAttendanceRecord[];
  fullMonthRecords: StaffAttendanceRecord[];
}): Promise<void> {
  const { monthIso, dateIso, mode, allowUpdate = false, dayOrSingleRecords, fullMonthRecords } = params;
  const settingKey = toAttendanceSettingKey(monthIso);
  let savedViaApi = false;
  let apiErrorMessage: string | null = null;

  try {
    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData?.session?.access_token;
    if (token) {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      };
      const pubKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;
      if (pubKey) headers.apikey = pubKey;

      const res = await fetch(apiUrl('/api/admin/users'), {
        method: 'POST',
        headers,
        body: JSON.stringify({
          action: 'save_hr_attendance',
          monthIso,
          dateIso,
          mode,
          allowUpdate,
          records: dayOrSingleRecords,
        }),
      });
      if (res.ok) {
        savedViaApi = true;
      } else {
        const errJson = await res.json().catch(() => ({}));
        apiErrorMessage = errJson?.error || `HTTP ${res.status}`;
      }
    }
  } catch (err: any) {
    apiErrorMessage = err?.message || 'Network error saving staff attendance.';
  }

  if (!savedViaApi) {
    const published = await publishAppSettingIfAdmin(
      settingKey,
      { records: fullMonthRecords },
      `HR Staff Daily Attendance (${monthIso})`
    ).catch((err: any) => {
      if (!apiErrorMessage) apiErrorMessage = err?.message || 'Failed to publish attendance.';
      return false;
    });
    if (!published) {
      throw new Error(`Could not persist attendance to Supabase (${apiErrorMessage || 'Authorization or network failure'}).`);
    }
  }
}

function notifyAttendanceChanged(monthIso: string, dateIso: string): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('adhityan:hr-attendance-updated', { detail: { monthIso, dateIso } }));
  }
}

export const hrAttendanceLeaveService = {
  async getLeaveDeductionRules(): Promise<LeaveDeductionRules> {
    const { data, error } = await sb.from('payroll_settings').select('lop_leave_types').maybeSingle();
    if (error || !data) return { ...DEFAULT_LEAVE_DEDUCTION_RULES };
    return parseLeaveDeductionRules(data.lop_leave_types);
  },

  async saveLeaveDeductionRules(
    rules: LeaveDeductionRules,
    currentSettings: PayrollSettings | null
  ): Promise<LeaveDeductionRules> {
    const serialized = serializeLeaveDeductionRules(rules);
    const { data, error } = await sb.rpc('payroll_configure', {
      p_epf_rate: Number(currentSettings?.epf_rate_pct ?? 12),
      p_epf_ceiling: currentSettings?.epf_wage_ceiling ?? 15000,
      p_esi_rate: Number(currentSettings?.esi_rate_pct ?? 0.75),
      p_esi_limit: currentSettings?.esi_gross_limit ?? 21000,
      p_pt: Number(currentSettings?.professional_tax_monthly ?? 200),
      p_lop_types: serialized,
    });
    if (error) throw new Error(error.message || 'Failed to save leave deduction rules.');
    if (data && data.success === false) throw new Error(data.error || 'Failed to save leave deduction rules.');
    return parseLeaveDeductionRules(serialized);
  },

  async getMonthlyAttendance(monthIso: string): Promise<StaffAttendanceRecord[]> {
    const { data, error } = await sb
      .from('app_settings')
      .select('value')
      .eq('key', toAttendanceSettingKey(monthIso))
      .maybeSingle();

    if (error) {
      throw new Error(`Could not load attendance for ${monthIso} from Supabase: ${error.message}`);
    }

    let remoteRecords: StaffAttendanceRecord[] = [];
    if (data?.value) {
      const parsed = typeof data.value === 'string' ? JSON.parse(data.value) : data.value;
      if (Array.isArray(parsed?.records)) remoteRecords = parsed.records;
    }

    return deduplicateAttendanceRecords(remoteRecords);
  },

  async getAttendanceRange(monthIsos: string[]): Promise<StaffAttendanceRecord[]> {
    const uniqueMonths = Array.from(new Set(monthIsos.filter((m) => /^\d{4}-\d{2}$/.test(m))));
    const lists = await Promise.all(uniqueMonths.map((m) => this.getMonthlyAttendance(m).catch(() => [])));
    return deduplicateAttendanceRecords(lists.flat());
  },

  async saveDailyAttendance(
    monthIso: string,
    dateIso: string,
    dayRecords: StaffAttendanceRecord[],
    allowUpdate = false
  ): Promise<StaffAttendanceRecord[]> {
    const dedupedDay = deduplicateAttendanceRecords(dayRecords.filter((r) => r.date === dateIso));
    const existing = await this.getMonthlyAttendance(monthIso);
    const existingOnDate = existing.filter((r) => r.date === dateIso);
    const toPersist = allowUpdate
      ? dedupedDay
      : dedupedDay.filter((r) => !existingOnDate.some((ex) => isSameStaffOnDate(ex, r)));

    if (!allowUpdate && toPersist.length === 0) {
      throw new Error(`Attendance is already marked for all selected staff on ${dateIso}. Use Edit on individual rows to update.`);
    }

    const otherDays = existing.filter((r) => r.date !== dateIso);
    const preservedOnDate = allowUpdate
      ? existingOnDate.filter((ex) => !toPersist.some((r) => isSameStaffOnDate(ex, r)))
      : existingOnDate;
    const next = deduplicateAttendanceRecords([...toPersist, ...preservedOnDate, ...otherDays]);

    await persistAttendanceToBackend({
      monthIso,
      dateIso,
      mode: 'day',
      allowUpdate,
      dayOrSingleRecords: toPersist,
      fullMonthRecords: next,
    });
    notifyAttendanceChanged(monthIso, dateIso);

    return next;
  },

  async upsertSingleAttendance(
    record: StaffAttendanceRecord,
    allowUpdate = false
  ): Promise<StaffAttendanceRecord[]> {
    const cleanRecord: StaffAttendanceRecord = {
      ...record,
      updatedAt: record.updatedAt || new Date().toISOString(),
    };
    const existing = await this.getMonthlyAttendance(cleanRecord.monthIso);
    const alreadyExists = existing.some((r) => isSameStaffOnDate(r, cleanRecord));
    if (alreadyExists && !allowUpdate) {
      throw new Error(
        `Attendance is already marked for ${cleanRecord.employeeName || cleanRecord.employeeCode} on ${cleanRecord.date}. Use Edit to update.`
      );
    }

    const filtered = existing.filter((r) => !isSameStaffOnDate(r, cleanRecord));
    const next = deduplicateAttendanceRecords([cleanRecord, ...filtered]);

    await persistAttendanceToBackend({
      monthIso: cleanRecord.monthIso,
      dateIso: cleanRecord.date,
      mode: 'single',
      allowUpdate,
      dayOrSingleRecords: [cleanRecord],
      fullMonthRecords: next,
    });
    notifyAttendanceChanged(cleanRecord.monthIso, cleanRecord.date);

    return next;
  },
};
