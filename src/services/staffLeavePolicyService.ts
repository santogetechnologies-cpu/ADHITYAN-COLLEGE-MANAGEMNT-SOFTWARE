import { supabase } from '@/lib/supabase';
import type { StaffLeaveApplication } from '@/types/database.types';

const SETTING_KEY = 'staff_leave_policy_config';
const sb: any = supabase;

export type StaffCategory = 'teaching' | 'non_teaching';

export const TEACHING_ROLES = new Set(['teacher', 'hod', 'principal']);

export function isTeachingStaffRole(role?: string | null): boolean {
  return TEACHING_ROLES.has(String(role || '').trim().toLowerCase());
}

export function getStaffCategory(role?: string | null): StaffCategory {
  return isTeachingStaffRole(role) ? 'teaching' : 'non_teaching';
}

export interface LeavePolicySettings {
  casualLeaveAnnual: number;
  medicalLeaveAnnual: number;
  earnedLeaveAnnual: number;
  earnedLeaveAccrualPerMonth: number;
  maxCarryForward: number;
  maxConsecutiveDays: number;
  requireAdvanceNoticeDays: number;
  updatedBy?: string;
  updatedAt?: string;
}

export interface StaffLeavePolicyConfig {
  teachingByDepartment: Record<string, LeavePolicySettings>;
  nonTeachingPolicy: LeavePolicySettings;
}

export const DEFAULT_TEACHING_LEAVE_POLICY: LeavePolicySettings = {
  casualLeaveAnnual: 12,
  medicalLeaveAnnual: 10,
  earnedLeaveAnnual: 15,
  earnedLeaveAccrualPerMonth: 1.25,
  maxCarryForward: 30,
  maxConsecutiveDays: 15,
  requireAdvanceNoticeDays: 2,
};

export const DEFAULT_NON_TEACHING_LEAVE_POLICY: LeavePolicySettings = {
  casualLeaveAnnual: 12,
  medicalLeaveAnnual: 12,
  earnedLeaveAnnual: 18,
  earnedLeaveAccrualPerMonth: 1.5,
  maxCarryForward: 30,
  maxConsecutiveDays: 15,
  requireAdvanceNoticeDays: 2,
};

export const normalizeDepartmentKey = (dept?: string | null): string =>
  String(dept || 'general')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

export interface LeaveBalanceBucket {
  key: 'casual' | 'medical' | 'earned';
  label: string;
  entitled: number;
  used: number;
  pending: number;
  remaining: number;
}

export interface ComputedStaffLeaveBalances {
  year: number;
  policy: LeavePolicySettings;
  buckets: LeaveBalanceBucket[];
  casual: LeaveBalanceBucket;
  medical: LeaveBalanceBucket;
  earned: LeaveBalanceBucket;
  totalUsed: number;
  totalPending: number;
  totalRemaining: number;
  unpaidDays: number;
}

function classifyLeaveType(rawType?: string | null): 'casual' | 'medical' | 'earned' | 'lop' | 'other' {
  const t = String(rawType || '').toLowerCase();
  if (t.includes('lop') || t.includes('loss of pay') || t.includes('unpaid')) return 'lop';
  if (t.includes('earned') || t.includes('(el)') || /\bel\b/.test(t)) return 'earned';
  if (t.includes('medical') || t.includes('sick') || t.includes('(ml)') || /\bml\b/.test(t)) return 'medical';
  if (t.includes('casual') || t.includes('(cl)') || /\bcl\b/.test(t)) return 'casual';
  return 'other';
}

export function resolvePolicyForStaff(
  config: StaffLeavePolicyConfig,
  role?: string | null,
  department?: string | null
): LeavePolicySettings {
  if (isTeachingStaffRole(role)) {
    const key = normalizeDepartmentKey(department);
    const exact = config.teachingByDepartment[key];
    if (exact) return { ...DEFAULT_TEACHING_LEAVE_POLICY, ...exact };
    // Try partial match if department string includes code/suffix
    const matchKey = Object.keys(config.teachingByDepartment).find(
      (k) => k && key && (key.includes(k) || k.includes(key))
    );
    if (matchKey) {
      return { ...DEFAULT_TEACHING_LEAVE_POLICY, ...config.teachingByDepartment[matchKey] };
    }
    return { ...DEFAULT_TEACHING_LEAVE_POLICY };
  }
  return { ...DEFAULT_NON_TEACHING_LEAVE_POLICY, ...(config.nonTeachingPolicy || {}) };
}

/**
 * Computes live leave balances for a staff member strictly from their real
 * Supabase `staff_leave_applications` records and active role/department policy.
 */
export function computeStaffLeaveBalances(
  policy: LeavePolicySettings,
  applications: StaffLeaveApplication[],
  year = new Date().getFullYear()
): ComputedStaffLeaveBalances {
  const used = { casual: 0, medical: 0, earned: 0, lop: 0 };
  const pending = { casual: 0, medical: 0, earned: 0 };

  for (const app of applications || []) {
    const appDate = String(app.start_date || app.created_at || '');
    const appYear = appDate ? Number(appDate.slice(0, 4)) : year;
    if (Number.isFinite(appYear) && appYear !== year) continue;

    const days = Math.max(0, Number(app.total_days || 0));
    if (!days) continue;

    const kind = classifyLeaveType(app.leave_type);
    const status = String(app.status || '').trim();

    if (status === 'Approved') {
      if (kind === 'casual' || kind === 'medical' || kind === 'earned' || kind === 'lop') {
        used[kind] += days;
      }
    } else if (status === 'Pending' || status === 'Pending_HOD' || status === 'Pending_Principal') {
      if (kind === 'casual' || kind === 'medical' || kind === 'earned') {
        pending[kind] += days;
      }
    }
  }

  const makeBucket = (
    key: 'casual' | 'medical' | 'earned',
    label: string,
    entitled: number
  ): LeaveBalanceBucket => ({
    key,
    label,
    entitled,
    used: used[key],
    pending: pending[key],
    remaining: Math.max(0, entitled - used[key]),
  });

  const casual = makeBucket('casual', 'Casual Leave (CL)', Number(policy.casualLeaveAnnual || 0));
  const medical = makeBucket('medical', 'Medical Leave (ML)', Number(policy.medicalLeaveAnnual || 0));
  const earned = makeBucket('earned', 'Earned Leave (EL)', Number(policy.earnedLeaveAnnual || 0));

  return {
    year,
    policy,
    buckets: [casual, medical, earned],
    casual,
    medical,
    earned,
    totalUsed: casual.used + medical.used + earned.used,
    totalPending: casual.pending + medical.pending + earned.pending,
    totalRemaining: casual.remaining + medical.remaining + earned.remaining,
    unpaidDays: used.lop,
  };
}

async function persistConfig(next: StaffLeavePolicyConfig): Promise<void> {
  const { error } = await sb.from('app_settings').upsert(
    {
      key: SETTING_KEY,
      value: next,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'key' }
  );
  if (error) {
    throw new Error(error.message || 'Failed to save leave policy configuration to Supabase.');
  }
}

export const staffLeavePolicyService = {
  async getConfig(): Promise<StaffLeavePolicyConfig> {
    const { data, error } = await sb
      .from('app_settings')
      .select('value')
      .eq('key', SETTING_KEY)
      .maybeSingle();

    if (error) {
      throw new Error(error.message || 'Failed to load staff leave policy configuration.');
    }

    const raw = data?.value && typeof data.value === 'object' ? data.value : {};
    return {
      teachingByDepartment:
        raw.teachingByDepartment && typeof raw.teachingByDepartment === 'object'
          ? raw.teachingByDepartment
          : {},
      nonTeachingPolicy: {
        ...DEFAULT_NON_TEACHING_LEAVE_POLICY,
        ...(raw.nonTeachingPolicy && typeof raw.nonTeachingPolicy === 'object'
          ? raw.nonTeachingPolicy
          : {}),
      },
    };
  },

  async saveTeachingDepartmentPolicy(
    department: string,
    policy: Omit<LeavePolicySettings, 'updatedBy' | 'updatedAt'>,
    updatedBy?: string
  ): Promise<StaffLeavePolicyConfig> {
    const key = normalizeDepartmentKey(department);
    if (!key) throw new Error('Department is required to save teaching leave policy.');

    const current = await this.getConfig();
    const next: StaffLeavePolicyConfig = {
      ...current,
      teachingByDepartment: {
        ...current.teachingByDepartment,
        [key]: {
          ...policy,
          updatedBy,
          updatedAt: new Date().toISOString(),
        },
      },
    };
    await persistConfig(next);
    return next;
  },

  async saveNonTeachingPolicy(
    policy: Omit<LeavePolicySettings, 'updatedBy' | 'updatedAt'>,
    updatedBy?: string
  ): Promise<StaffLeavePolicyConfig> {
    const current = await this.getConfig();
    const next: StaffLeavePolicyConfig = {
      ...current,
      nonTeachingPolicy: {
        ...policy,
        updatedBy,
        updatedAt: new Date().toISOString(),
      },
    };
    await persistConfig(next);
    return next;
  },
};
