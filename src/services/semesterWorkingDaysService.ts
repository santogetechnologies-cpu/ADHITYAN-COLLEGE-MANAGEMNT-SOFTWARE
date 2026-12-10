import { supabase } from '@/lib/supabase';
import { extractSemesterNumber, normalizeAcademicCourseKey } from '@/lib/promotionHelpers';

export interface SemesterWorkingDaysConfig {
  /** Map of normalized course key -> { "1": 90, "2": 90, ... } */
  byCourse: Record<string, Record<string, number>>;
  /** Display names keyed by normalized course key */
  courseLabels?: Record<string, string>;
  updatedAt?: string;
}

export interface WorkingDayAttendanceResult {
  presentDays: number;
  absentDays: number;
  lateDays: number;
  leaveDays: number;
  recordedDays: number;
  workingDays: number | null;
  denominatorDays: number;
  percentage: number;
}

const SETTING_KEY = 'semester_working_days';
const CACHE_TTL_MS = 15_000;

export const EMPTY_WORKING_DAYS_CONFIG: SemesterWorkingDaysConfig = {
  byCourse: {},
  courseLabels: {},
};

export function normalizeCourseWorkingDaysKey(courseOrClass?: string | null): string {
  const key = normalizeAcademicCourseKey(courseOrClass);
  if (key) return key;
  return String(courseOrClass || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

export function resolveSemesterWorkingDays(
  config: SemesterWorkingDaysConfig | null | undefined,
  courseOrClass?: string | null,
  semester?: number | string | null
): number | null {
  if (!config || !config.byCourse) return null;
  const semNum =
    typeof semester === 'number' && semester > 0
      ? semester
      : extractSemesterNumber(semester ?? courseOrClass, 0);
  if (!semNum || semNum <= 0) return null;

  const courseKey = normalizeCourseWorkingDaysKey(courseOrClass);
  if (!courseKey) return null;

  const courseEntry = config.byCourse[courseKey];
  if (!courseEntry) return null;

  const val = Number(courseEntry[String(semNum)]);
  return Number.isFinite(val) && val > 0 ? Math.round(val) : null;
}

/**
 * Computes day-based Overall Attendance without double-counting multiple periods on the same day.
 * Formula: Total Present Days / Total Semester Working Days * 100
 * Falls back to distinct recorded days if semester working days have not been configured yet.
 */
export function calculateWorkingDayAttendance(
  records: Array<{ date?: string | null; created_at?: string | null; status?: string | null }>,
  workingDays?: number | null
): WorkingDayAttendanceResult {
  const dayStatuses = new Map<string, Set<string>>();

  for (const r of records || []) {
    const rawDate = String(r?.date || r?.created_at || '').trim();
    const dayKey = rawDate.slice(0, 10);
    if (!dayKey) continue;
    const st = String(r?.status || '').trim().toLowerCase();
    if (!dayStatuses.has(dayKey)) {
      dayStatuses.set(dayKey, new Set());
    }
    dayStatuses.get(dayKey)!.add(st);
  }

  let presentDays = 0;
  let absentDays = 0;
  let lateDays = 0;
  let leaveDays = 0;

  for (const statuses of dayStatuses.values()) {
    if (statuses.has('present') || statuses.has('on_duty')) {
      presentDays += 1;
    } else if (statuses.has('late')) {
      lateDays += 1;
    } else if (statuses.has('leave') || statuses.has('excused') || statuses.has('excuse')) {
      leaveDays += 1;
    } else if (statuses.has('absent')) {
      absentDays += 1;
    }
  }

  const recordedDays = dayStatuses.size;
  const configured = typeof workingDays === 'number' && Number.isFinite(workingDays) && workingDays > 0
    ? Math.round(workingDays)
    : null;
  const denominatorDays = configured ?? recordedDays;
  const percentage =
    denominatorDays > 0
      ? Math.min(100, Math.round((presentDays / denominatorDays) * 100))
      : 0;

  return {
    presentDays,
    absentDays,
    lateDays,
    leaveDays,
    recordedDays,
    workingDays: configured,
    denominatorDays,
    percentage,
  };
}

/**
 * Aggregates Overall Attendance across a cohort of active students using each student's
 * course + semester working days (day-deduplicated).
 */
export function calculateCohortWorkingDayAttendance(
  records: Array<{ student_id?: string | null; date?: string | null; created_at?: string | null; status?: string | null }>,
  students: Array<{ id: string; department?: string | null; class_name?: string | null; current_semester?: number | string | null; status?: string | null }>,
  config: SemesterWorkingDaysConfig | null | undefined
): { rate: number; totalPresentDays: number; totalWorkingDays: number; studentCount: number } {
  const byStudent = new Map<string, Array<{ date?: string | null; created_at?: string | null; status?: string | null }>>();
  for (const r of records || []) {
    if (!r?.student_id) continue;
    if (!byStudent.has(r.student_id)) byStudent.set(r.student_id, []);
    byStudent.get(r.student_id)!.push(r);
  }

  let totalPresentDays = 0;
  let totalWorkingDays = 0;
  let studentCount = 0;

  for (const stu of students || []) {
    if (stu.status && String(stu.status).toLowerCase() !== 'active') continue;
    const stuRecs = byStudent.get(stu.id) || [];
    const configured = resolveSemesterWorkingDays(
      config,
      stu.class_name || stu.department,
      stu.current_semester ?? stu.class_name
    );
    if (stuRecs.length === 0 && !configured) continue;
    const calc = calculateWorkingDayAttendance(stuRecs, configured);
    if (calc.denominatorDays > 0) {
      totalPresentDays += calc.presentDays;
      totalWorkingDays += calc.denominatorDays;
      studentCount += 1;
    }
  }

  const rate =
    totalWorkingDays > 0
      ? Math.min(100, Math.round((totalPresentDays / totalWorkingDays) * 1000) / 10)
      : 0;

  return { rate, totalPresentDays, totalWorkingDays, studentCount };
}

class SemesterWorkingDaysService {
  private cache: SemesterWorkingDaysConfig | null = null;
  private loadedAt = 0;

  invalidateCache() {
    this.cache = null;
    this.loadedAt = 0;
  }

  async getConfig(force = false): Promise<SemesterWorkingDaysConfig> {
    if (!force && this.cache && Date.now() - this.loadedAt < CACHE_TTL_MS) {
      return this.cache;
    }
    try {
      const { data, error } = await supabase
        .from('app_settings' as any)
        .select('value')
        .eq('key', SETTING_KEY)
        .maybeSingle();

      if (error) throw error;
      const val = (data as any)?.value;
      if (val && typeof val === 'object' && val.byCourse && typeof val.byCourse === 'object') {
        this.cache = {
          byCourse: val.byCourse,
          courseLabels: val.courseLabels || {},
          updatedAt: val.updatedAt,
        };
        this.loadedAt = Date.now();
        return this.cache;
      }
    } catch (err) {
      console.warn('Could not load semester working days config:', err);
    }

    if (!this.cache) {
      this.cache = { ...EMPTY_WORKING_DAYS_CONFIG, byCourse: {}, courseLabels: {} };
      this.loadedAt = Date.now();
    }
    return this.cache;
  }

  async saveConfig(config: SemesterWorkingDaysConfig): Promise<{ success: boolean; error?: string }> {
    const cleanByCourse: Record<string, Record<string, number>> = {};
    const cleanLabels: Record<string, string> = { ...(config.courseLabels || {}) };

    for (const [rawKey, semMap] of Object.entries(config.byCourse || {})) {
      const normKey = normalizeCourseWorkingDaysKey(rawKey) || rawKey.trim().toLowerCase();
      if (!normKey) continue;
      const cleanedSems: Record<string, number> = {};
      for (const [sem, days] of Object.entries(semMap || {})) {
        const num = Math.round(Number(days));
        if (Number.isFinite(num) && num > 0) {
          cleanedSems[String(sem)] = num;
        }
      }
      if (Object.keys(cleanedSems).length > 0) {
        cleanByCourse[normKey] = cleanedSems;
      }
    }

    const payload: SemesterWorkingDaysConfig = {
      byCourse: cleanByCourse,
      courseLabels: cleanLabels,
      updatedAt: new Date().toISOString(),
    };

    try {
      const { error } = await supabase.rpc('app_settings_publish' as any, {
        p_key: SETTING_KEY,
        p_value: payload as any,
        p_summary: 'Updated course & semester-wise working days for Overall Attendance',
      });

      if (error) {
        return { success: false, error: error.message };
      }

      this.cache = payload;
      this.loadedAt = Date.now();

      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('semester_working_days_updated'));
      }

      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Failed to save semester working days' };
    }
  }
}

export const semesterWorkingDaysService = new SemesterWorkingDaysService();
