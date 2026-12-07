import { publishAppSettingIfAdmin } from '@/lib/appSettingsClient';
import { supabase } from '@/lib/supabase';
import { hrAttendanceLeaveService } from './hrAttendanceLeaveService';
import type { PayrollSettings } from './payrollService';

const sb = supabase as any;
const RULES_SETTING_KEY = 'hr_payroll_rule_versions';
const LOCAL_RULES_KEY = 'adhityan_hr_payroll_rule_versions_v1';

export type WorkingDaysBasis = 'calendar' | 'fixed_30' | 'fixed_26';

export interface HolidayEntry {
  date: string; // YYYY-MM-DD
  name: string;
}

export interface PayrollRuleVersion {
  id: string;
  name: string;
  effectiveFrom: string; // YYYY-MM-DD
  workingDaysBasis: WorkingDaysBasis;
  epfRatePct: number;
  epfWageCeiling: number | null;
  esiRatePct: number;
  esiGrossLimit: number | null;
  professionalTaxMonthly: number;
  fullDayDeductionPct: number;
  halfDayDeductionPct: number;
  permissionFreeHours: number;
  permissionHourlyDeductionPct: number;
  lateGraceCount: number;
  lateDeductionPctPerOccurrence: number;
  overtimeHourlyMultiplier: number;
  paidLeaveTypes: string[];
  unpaidLeaveTypes: string[];
  weeklyOffDays: number[]; // 0 = Sun ... 6 = Sat
  holidays: HolidayEntry[];
  globalAllowanceMonthly: number;
  globalDeductionMonthly: number;
  updatedAt: string;
}

export const DEFAULT_PAYROLL_RULE_VERSION: PayrollRuleVersion = {
  id: 'default-2026',
  name: 'Standard Institutional Payroll Rules',
  effectiveFrom: '2026-01-01',
  workingDaysBasis: 'calendar',
  epfRatePct: 12,
  epfWageCeiling: 15000,
  esiRatePct: 0.75,
  esiGrossLimit: 21000,
  professionalTaxMonthly: 200,
  fullDayDeductionPct: 100,
  halfDayDeductionPct: 50,
  permissionFreeHours: 2,
  permissionHourlyDeductionPct: 12.5,
  lateGraceCount: 2,
  lateDeductionPctPerOccurrence: 25,
  overtimeHourlyMultiplier: 1.5,
  paidLeaveTypes: ['Casual Leave', 'CL', 'Medical Leave', 'ML', 'Earned Leave', 'EL', 'On Duty', 'OD'],
  unpaidLeaveTypes: ['LOP', 'Loss of Pay', 'Unpaid'],
  weeklyOffDays: [0],
  holidays: [],
  globalAllowanceMonthly: 0,
  globalDeductionMonthly: 0,
  updatedAt: '2026-01-01T00:00:00.000Z',
};

/**
 * Resolves the active rule version for a given target date (YYYY-MM-DD).
 * Future-dated rules do not apply to earlier dates/months.
 */
export function resolveEffectivePayrollRule(
  versions: PayrollRuleVersion[],
  targetDateIso: string
): PayrollRuleVersion {
  if (!Array.isArray(versions) || versions.length === 0) {
    return { ...DEFAULT_PAYROLL_RULE_VERSION };
  }

  const eligible = versions
    .filter((v) => (v.effectiveFrom || '1970-01-01') <= targetDateIso)
    .sort((a, b) => {
      const cmp = (b.effectiveFrom || '').localeCompare(a.effectiveFrom || '');
      if (cmp !== 0) return cmp;
      return (b.updatedAt || '').localeCompare(a.updatedAt || '');
    });

  if (eligible.length > 0) return eligible[0];

  const earliest = [...versions].sort((a, b) =>
    (a.effectiveFrom || '').localeCompare(b.effectiveFrom || '')
  )[0];
  return earliest || { ...DEFAULT_PAYROLL_RULE_VERSION };
}

/** Counts actual working days in YYYY-MM excluding weekly offs and configured holidays. */
export function countMonthWorkingDays(
  monthIso: string,
  weeklyOffDays: number[] = [0],
  holidays: HolidayEntry[] = []
): number {
  const [y, m] = monthIso.split('-').map(Number);
  if (!y || !m) return 26;
  const total = new Date(y, m, 0).getDate();
  const offSet = new Set(weeklyOffDays || [0]);
  const holSet = new Set((holidays || []).map((h) => h.date));
  let working = 0;
  for (let d = 1; d <= total; d++) {
    const dt = new Date(Date.UTC(y, m - 1, d));
    const iso = dt.toISOString().slice(0, 10);
    if (offSet.has(dt.getUTCDay()) || holSet.has(iso)) continue;
    working += 1;
  }
  return working;
}

function readLocalVersions(): PayrollRuleVersion[] {
  try {
    const raw = localStorage.getItem(LOCAL_RULES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalVersions(versions: PayrollRuleVersion[]): void {
  try {
    localStorage.setItem(LOCAL_RULES_KEY, JSON.stringify(versions));
  } catch {
    // ignore quota errors
  }
}

export const hrPayrollRulesService = {
  async getRuleVersions(fallbackSettings?: PayrollSettings | null): Promise<PayrollRuleVersion[]> {
    const local = readLocalVersions();
    let remote: PayrollRuleVersion[] = [];
    try {
      const { data, error } = await sb
        .from('app_settings')
        .select('value')
        .eq('key', RULES_SETTING_KEY)
        .maybeSingle();
      if (!error && data?.value) {
        const parsed = typeof data.value === 'string' ? JSON.parse(data.value) : data.value;
        if (Array.isArray(parsed?.versions)) remote = parsed.versions;
      }
    } catch {
      // ignore read errors
    }

    const merged = new Map<string, PayrollRuleVersion>();
    for (const v of remote) merged.set(v.id, v);
    for (const v of local) {
      const existing = merged.get(v.id);
      if (!existing || (v.updatedAt || '') >= (existing.updatedAt || '')) {
        merged.set(v.id, v);
      }
    }

    const list = Array.from(merged.values()).sort((a, b) =>
      (b.effectiveFrom || '').localeCompare(a.effectiveFrom || '')
    );

    if (list.length > 0) return list;

    const baseRules = await hrAttendanceLeaveService.getLeaveDeductionRules().catch(() => null);
    return [
      {
        ...DEFAULT_PAYROLL_RULE_VERSION,
        epfRatePct: Number(fallbackSettings?.epf_rate_pct ?? DEFAULT_PAYROLL_RULE_VERSION.epfRatePct),
        epfWageCeiling:
          fallbackSettings?.epf_wage_ceiling !== undefined
            ? fallbackSettings.epf_wage_ceiling
            : DEFAULT_PAYROLL_RULE_VERSION.epfWageCeiling,
        esiRatePct: Number(fallbackSettings?.esi_rate_pct ?? DEFAULT_PAYROLL_RULE_VERSION.esiRatePct),
        esiGrossLimit:
          fallbackSettings?.esi_gross_limit !== undefined
            ? fallbackSettings.esi_gross_limit
            : DEFAULT_PAYROLL_RULE_VERSION.esiGrossLimit,
        professionalTaxMonthly: Number(
          fallbackSettings?.professional_tax_monthly ?? DEFAULT_PAYROLL_RULE_VERSION.professionalTaxMonthly
        ),
        fullDayDeductionPct: baseRules?.fullDayDeductionPct ?? DEFAULT_PAYROLL_RULE_VERSION.fullDayDeductionPct,
        halfDayDeductionPct: baseRules?.halfDayDeductionPct ?? DEFAULT_PAYROLL_RULE_VERSION.halfDayDeductionPct,
        permissionFreeHours: baseRules?.permissionFreeHours ?? DEFAULT_PAYROLL_RULE_VERSION.permissionFreeHours,
        permissionHourlyDeductionPct:
          baseRules?.permissionHourlyDeductionPct ?? DEFAULT_PAYROLL_RULE_VERSION.permissionHourlyDeductionPct,
        unpaidLeaveTypes: baseRules?.lopLeaveTypes ?? DEFAULT_PAYROLL_RULE_VERSION.unpaidLeaveTypes,
      },
    ];
  },

  async saveRuleVersion(version: PayrollRuleVersion): Promise<PayrollRuleVersion[]> {
    const existing = await this.getRuleVersions();
    const clean: PayrollRuleVersion = {
      ...version,
      id: version.id || `rule-${Date.now()}`,
      name: version.name.trim() || `Payroll Rules (${version.effectiveFrom})`,
      effectiveFrom: version.effectiveFrom || new Date().toISOString().slice(0, 10),
      updatedAt: new Date().toISOString(),
    };

    const next = [clean, ...existing.filter((v) => v.id !== clean.id)].sort((a, b) =>
      (b.effectiveFrom || '').localeCompare(a.effectiveFrom || '')
    );

    writeLocalVersions(next);
    await publishAppSettingIfAdmin(
      RULES_SETTING_KEY,
      { versions: next },
      'HR Effective-Dated Payroll Rules & Configuration'
    );

    const todayIso = new Date().toISOString().slice(0, 10);
    const activeToday = resolveEffectivePayrollRule(next, todayIso);
    if (activeToday.id === clean.id) {
      await hrAttendanceLeaveService
        .saveLeaveDeductionRules(
          {
            fullDayDeductionPct: activeToday.fullDayDeductionPct,
            halfDayDeductionPct: activeToday.halfDayDeductionPct,
            permissionFreeHours: activeToday.permissionFreeHours,
            permissionHourlyDeductionPct: activeToday.permissionHourlyDeductionPct,
            lopLeaveTypes: activeToday.unpaidLeaveTypes,
          },
          {
            configured: true,
            epf_rate_pct: activeToday.epfRatePct,
            epf_wage_ceiling: activeToday.epfWageCeiling,
            esi_rate_pct: activeToday.esiRatePct,
            esi_gross_limit: activeToday.esiGrossLimit,
            professional_tax_monthly: activeToday.professionalTaxMonthly,
            lop_leave_types: activeToday.unpaidLeaveTypes,
          }
        )
        .catch(() => null);
    }

    return next;
  },

  async deleteRuleVersion(id: string): Promise<PayrollRuleVersion[]> {
    const existing = await this.getRuleVersions();
    if (existing.length <= 1) {
      throw new Error('At least one payroll rule configuration must remain.');
    }
    const next = existing.filter((v) => v.id !== id);
    writeLocalVersions(next);
    await publishAppSettingIfAdmin(
      RULES_SETTING_KEY,
      { versions: next },
      'HR Effective-Dated Payroll Rules & Configuration'
    );
    return next;
  },
};
