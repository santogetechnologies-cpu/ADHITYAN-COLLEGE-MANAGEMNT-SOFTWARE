import { supabase } from '@/lib/supabase';
import { publishAppSettingIfAdmin } from '@/lib/appSettingsClient';
import type { StaffLeaveApplication, StaffServiceRecord } from '@/types/database.types';
import type { PayrollRuleVersion } from './hrPayrollRulesService';
import type { PayrollSettings } from './payrollService';

const sb = supabase as any;
const RULE_PREFIX = '__RULE__:';
const ATTENDANCE_KEY_PREFIX = 'hr_staff_attendance_';
const LOCAL_ATTENDANCE_KEY = 'adhityan_hr_staff_attendance_v1';

export type StaffAttendanceStatus = 'Present' | 'Absent' | 'Half-day' | 'Permission' | 'Leave';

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
  status: StaffAttendanceStatus;
  permissionHours: number;
  isLate?: boolean;
  overtimeHours?: number;
  remarks?: string;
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

function readLocalAttendanceStore(): Record<string, StaffAttendanceRecord[]> {
  try {
    const raw = localStorage.getItem(LOCAL_ATTENDANCE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeLocalAttendanceStore(store: Record<string, StaffAttendanceRecord[]>): void {
  try {
    localStorage.setItem(LOCAL_ATTENDANCE_KEY, JSON.stringify(store));
  } catch {
    // ignore storage quota errors
  }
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

  const empAttendance = attendanceRecords.filter(
    (a) => a.monthIso === monthIso && (a.userId === record.user_id || a.employeeCode === record.employee_code)
  );

  let presentDays = 0;
  let absentDays = 0;
  let halfDays = 0;
  let permissionCount = 0;
  let permissionHours = 0;
  let lateCount = 0;
  let overtimeHours = 0;
  const absentDates = new Set<string>();

  for (const att of empAttendance) {
    if (att.isLate) lateCount += 1;
    overtimeHours += Math.max(0, Number(att.overtimeHours || 0));

    if (isNonWorkingDate(att.date)) {
      continue;
    }

    if (att.status === 'Present') presentDays += 1;
    else if (att.status === 'Absent' || att.status === 'Leave') {
      absentDays += 1;
      absentDates.add(att.date);
    } else if (att.status === 'Half-day') halfDays += 1;
    else if (att.status === 'Permission') {
      permissionCount += 1;
      permissionHours += Math.max(0, Number(att.permissionHours || 0));
    }
  }

  // Count approved unpaid/LOP leave days overlapping this month (excluding configured holidays)
  const lopDates = new Set<string>();
  let approvedLopDays = 0;
  const activeUnpaidTypes = ruleVersion?.unpaidLeaveTypes?.length
    ? ruleVersion.unpaidLeaveTypes
    : rules.lopLeaveTypes;
  const lopMatchers = (activeUnpaidTypes || []).map((t) => t.toLowerCase());

  for (const lv of approvedLeaves) {
    if (lv.status !== 'Approved') continue;
    if (lv.user_id !== record.user_id) continue;
    const isLop = lopMatchers.some((t) => (lv.leave_type || '').toLowerCase().includes(t));
    if (!isLop) continue;

    const start = lv.start_date > monthStart ? lv.start_date : monthStart;
    const end = lv.end_date < monthEnd ? lv.end_date : monthEnd;
    if (start > end) continue;

    const cur = new Date(`${start}T00:00:00Z`);
    const last = new Date(`${end}T00:00:00Z`);
    while (cur <= last) {
      const iso = cur.toISOString().slice(0, 10);
      if (!isNonWorkingDate(iso) && !lopDates.has(iso)) {
        lopDates.add(iso);
        approvedLopDays += 1;
      }
      cur.setUTCDate(cur.getUTCDate() + 1);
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
    const local = readLocalAttendanceStore();
    let remoteRecords: StaffAttendanceRecord[] = [];
    try {
      const { data, error } = await sb
        .from('app_settings')
        .select('value')
        .eq('key', `${ATTENDANCE_KEY_PREFIX}${monthIso}`)
        .maybeSingle();
      if (!error && data?.value) {
        const parsed = typeof data.value === 'string' ? JSON.parse(data.value) : data.value;
        if (Array.isArray(parsed?.records)) remoteRecords = parsed.records;
      }
    } catch {
      // ignore read errors
    }

    const localRecords = Array.isArray(local[monthIso]) ? local[monthIso] : [];
    const merged = new Map<string, StaffAttendanceRecord>();
    for (const r of remoteRecords) merged.set(`${r.date}:${r.userId || r.employeeCode}`, r);
    for (const r of localRecords) {
      const k = `${r.date}:${r.userId || r.employeeCode}`;
      const existing = merged.get(k);
      if (!existing || (r.updatedAt || '') >= (existing.updatedAt || '')) {
        merged.set(k, r);
      }
    }
    return Array.from(merged.values()).sort((a, b) => b.date.localeCompare(a.date));
  },

  async saveDailyAttendance(
    monthIso: string,
    dateIso: string,
    dayRecords: StaffAttendanceRecord[]
  ): Promise<StaffAttendanceRecord[]> {
    const existing = await this.getMonthlyAttendance(monthIso);
    const otherDays = existing.filter((r) => r.date !== dateIso);
    const next = [...dayRecords, ...otherDays].sort((a, b) => b.date.localeCompare(a.date));

    const local = readLocalAttendanceStore();
    local[monthIso] = next;
    writeLocalAttendanceStore(local);

    await publishAppSettingIfAdmin(
      `${ATTENDANCE_KEY_PREFIX}${monthIso}`,
      { records: next },
      `HR Staff Daily Attendance (${monthIso})`
    );

    return next;
  },
};
