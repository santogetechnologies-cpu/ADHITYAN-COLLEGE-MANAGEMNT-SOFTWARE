import { supabase } from '@/lib/supabase';

export type TimingRowKind = 'period' | 'break' | 'lunch';

export interface CommonClassTiming {
  id: string;
  label: string;
  kind: TimingRowKind;
  startTime: string; // Internal "HH:MM" 24-hour string for sorting & DB storage
  endTime: string;   // Internal "HH:MM" 24-hour string for sorting & DB storage
}

export const WEEKDAYS_MONDAY_TO_FRIDAY = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
] as const;

export type WeekdayMondayToFriday = (typeof WEEKDAYS_MONDAY_TO_FRIDAY)[number];

export const DAYS_OF_WEEK = [
  ...WEEKDAYS_MONDAY_TO_FRIDAY,
  'Saturday',
] as const;

export function resolveDayForTimetable(day: string, saturdaySourceDay: WeekdayMondayToFriday = 'Monday'): string {
  return (day || '').trim().toLowerCase() === 'saturday' ? saturdaySourceDay : day;
}

export const DEFAULT_COMMON_CLASS_TIMINGS: CommonClassTiming[] = [
  { id: 'p1', label: 'Period 1', kind: 'period', startTime: '08:30', endTime: '09:30' },
  { id: 'p2', label: 'Period 2', kind: 'period', startTime: '09:30', endTime: '10:30' },
  { id: 'b1', label: 'Break', kind: 'break', startTime: '10:30', endTime: '10:45' },
  { id: 'p3', label: 'Period 3', kind: 'period', startTime: '10:45', endTime: '11:45' },
  { id: 'p4', label: 'Period 4', kind: 'period', startTime: '11:45', endTime: '12:45' },
  { id: 'l1', label: 'Lunch Break', kind: 'lunch', startTime: '12:45', endTime: '13:30' },
  { id: 'p5', label: 'Period 5', kind: 'period', startTime: '13:30', endTime: '14:30' },
  { id: 'p6', label: 'Period 6', kind: 'period', startTime: '14:30', endTime: '15:30' },
  { id: 'p7', label: 'Period 7', kind: 'period', startTime: '15:30', endTime: '16:30' },
  { id: 'p8', label: 'Period 8', kind: 'period', startTime: '16:30', endTime: '17:30' },
];

const SETTING_KEY = 'timetable_class_timings';
const SATURDAY_SOURCE_DAY_SETTING_KEY = 'timetable_saturday_source_day';
const CACHE_TTL_MS = 15_000;

/**
 * Formats a time string ("08:30", "08:30:00", "13:45") into normal 12-hour AM/PM format ("8:30 AM", "1:45 PM").
 */
export function formatTime12h(timeStr?: string | null): string {
  if (!timeStr) return '';
  const clean = String(timeStr).trim();
  const match = clean.match(/^(\d{1,2}):(\d{2})/);
  if (!match) return clean;

  let hours = parseInt(match[1], 10);
  const minutes = match[2];
  if (Number.isNaN(hours)) return clean;

  const period = hours >= 12 ? 'PM' : 'AM';
  hours = hours % 12;
  if (hours === 0) hours = 12;

  return `${hours}:${minutes} ${period}`;
}

/**
 * Formats a start and end time into a 12-hour AM/PM range ("8:30 AM - 9:30 AM").
 */
export function formatTimeRange12h(startTime?: string | null, endTime?: string | null): string {
  const start = formatTime12h(startTime);
  const end = formatTime12h(endTime);
  if (start && end) return `${start} - ${end}`;
  return start || end || '';
}

/**
 * Splits an internal "HH:MM" string into 12-hour picker parts.
 */
export function to12HourParts(hhmm: string): { hour: string; minute: string; period: 'AM' | 'PM' } {
  const match = (hhmm || '08:30').match(/^(\d{1,2}):(\d{2})/);
  if (!match) return { hour: '8', minute: '30', period: 'AM' };
  const h24 = parseInt(match[1], 10);
  const minute = match[2];
  const period: 'AM' | 'PM' = h24 >= 12 ? 'PM' : 'AM';
  let h12 = h24 % 12;
  if (h12 === 0) h12 = 12;
  return { hour: String(h12), minute, period };
}

/**
 * Converts 12-hour picker parts back into internal "HH:MM" for sorting & DB storage.
 */
export function from12HourParts(hour12: string, minute: string, period: 'AM' | 'PM'): string {
  let h = parseInt(hour12, 10);
  if (Number.isNaN(h) || h < 1 || h > 12) h = 8;
  if (period === 'AM') {
    if (h === 12) h = 0;
  } else {
    if (h !== 12) h += 12;
  }
  const hh = String(h).padStart(2, '0');
  const mm = String(minute || '00').padStart(2, '0');
  return `${hh}:${mm}`;
}

/**
 * Ensures any loaded timings array includes all 8 periods, the break after 2nd period, and Lunch Break.
 */
function normalizeTimings(raw: any[]): CommonClassTiming[] {
  const seenIds = new Set<string>();
  const seenSlots = new Set<string>();
  const normalized: CommonClassTiming[] = [];

  for (let idx = 0; idx < raw.length; idx++) {
    const item = raw[idx];
    const kind = (item.kind === 'break' || item.kind === 'lunch' ? item.kind : 'period') as TimingRowKind;
    const startTime = String(item.startTime || '08:30').slice(0, 5);
    const endTime = String(item.endTime || '09:30').slice(0, 5);
    const slotKey = `${kind}::${startTime}::${endTime}`;
    if (seenSlots.has(slotKey)) continue;
    seenSlots.add(slotKey);

    let id = String(item.id || `slot-${idx + 1}`);
    if (seenIds.has(id)) {
      id = `${id}-${idx + 1}`;
    }
    seenIds.add(id);
    normalized.push({
      id,
      label: item.label || `Period ${idx + 1}`,
      kind,
      startTime,
      endTime,
    });
  }

  const periods = normalized.filter(t => t.kind === 'period');
  const hasBreak = normalized.some(t => t.kind === 'break');
  const hasLunch = normalized.some(t => t.kind === 'lunch');

  if (periods.length < 8 || !hasBreak || !hasLunch) {
    // Merge existing custom period times into the 8-period + break + lunch structure
    return DEFAULT_COMMON_CLASS_TIMINGS.map((def) => {
      if (def.kind === 'period') {
        const match = periods.find(p => p.id === def.id || p.label === def.label);
        return match ? { ...def, startTime: match.startTime, endTime: match.endTime } : def;
      }
      const kindMatch = normalized.find(t => t.kind === def.kind);
      return kindMatch ? { ...def, startTime: kindMatch.startTime, endTime: kindMatch.endTime } : def;
    });
  }

  return normalized.sort((a, b) => (a.startTime || '').localeCompare(b.startTime || ''));
}

class TimetableTimingService {
  private cache: CommonClassTiming[] | null = null;
  private loadedAt = 0;
  private saturdaySourceCache: WeekdayMondayToFriday | null = null;
  private saturdaySourceLoadedAt = 0;

  async getClassTimings(force = false): Promise<CommonClassTiming[]> {
    if (!force && this.cache && Date.now() - this.loadedAt < CACHE_TTL_MS) {
      return [...this.cache];
    }
    try {
      const { data, error } = await supabase
        .from('app_settings' as any)
        .select('value')
        .eq('key', SETTING_KEY)
        .maybeSingle();

      if (error) throw error;
      const saved = (data as any)?.value?.timings;
      if (Array.isArray(saved) && saved.length > 0) {
        const normalized = normalizeTimings(saved);
        this.cache = normalized;
        this.loadedAt = Date.now();
        return [...normalized];
      }
    } catch (err) {
      console.warn('Could not load common class timings; using defaults:', err);
    }

    if (!this.cache) {
      this.cache = [...DEFAULT_COMMON_CLASS_TIMINGS];
      this.loadedAt = Date.now();
    }
    return [...this.cache];
  }

  /**
   * Saves common class timings (Admin-only via app_settings_publish RPC)
   * and propagates any modified period timings to existing timetable slots across all classes.
   */
  async saveClassTimings(
    timings: CommonClassTiming[],
    changedPairs: Array<{ oldStart: string; oldEnd: string; newStart: string; newEnd: string }> = []
  ): Promise<{ success: boolean; error?: string }> {
    const sorted = [...timings].sort((a, b) => (a.startTime || '').localeCompare(b.startTime || ''));

    try {
      const { error } = await supabase.rpc('app_settings_publish' as any, {
        p_key: SETTING_KEY,
        p_value: { timings: sorted } as any,
        p_summary: 'Updated institution-wide common class timings',
      });

      if (error) {
        return { success: false, error: error.message };
      }

      // Propagate timing edits to existing timetable rows so all classes & users stay synchronized
      for (const pair of changedPairs) {
        if (pair.oldStart === pair.newStart && pair.oldEnd === pair.newEnd) continue;
        await supabase
          .from('timetables')
          .update({
            start_time: `${pair.newStart}:00`,
            end_time: `${pair.newEnd}:00`,
          })
          .in('start_time', [pair.oldStart, `${pair.oldStart}:00`])
          .in('end_time', [pair.oldEnd, `${pair.oldEnd}:00`]);
      }

      this.cache = sorted;
      this.loadedAt = Date.now();

      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('timetable_timings_updated'));
      }

      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Failed to save class timings' };
    }
  }

  async getSaturdaySourceDay(force = false): Promise<WeekdayMondayToFriday> {
    if (
      !force &&
      this.saturdaySourceCache &&
      Date.now() - this.saturdaySourceLoadedAt < CACHE_TTL_MS
    ) {
      return this.saturdaySourceCache;
    }
    try {
      const { data, error } = await supabase
        .from('app_settings' as any)
        .select('value')
        .eq('key', SATURDAY_SOURCE_DAY_SETTING_KEY)
        .maybeSingle();

      if (error) throw error;
      const savedDay = (data as any)?.value?.sourceDay;
      if (WEEKDAYS_MONDAY_TO_FRIDAY.includes(savedDay)) {
        this.saturdaySourceCache = savedDay;
        this.saturdaySourceLoadedAt = Date.now();
        return savedDay;
      }
    } catch (err) {
      console.warn('Could not load Saturday timetable source day; defaulting to Monday:', err);
    }

    if (!this.saturdaySourceCache) {
      this.saturdaySourceCache = 'Monday';
      this.saturdaySourceLoadedAt = Date.now();
    }
    return this.saturdaySourceCache;
  }

  async saveSaturdaySourceDay(
    sourceDay: WeekdayMondayToFriday
  ): Promise<{ success: boolean; error?: string }> {
    if (!WEEKDAYS_MONDAY_TO_FRIDAY.includes(sourceDay)) {
      return { success: false, error: 'Saturday must reuse a valid weekday (Monday–Friday).' };
    }

    try {
      const { error } = await supabase.rpc('app_settings_publish' as any, {
        p_key: SATURDAY_SOURCE_DAY_SETTING_KEY,
        p_value: { sourceDay } as any,
        p_summary: `Configured Saturday timetable to reuse ${sourceDay}`,
      });

      if (error) {
        return { success: false, error: error.message };
      }

      this.saturdaySourceCache = sourceDay;
      this.saturdaySourceLoadedAt = Date.now();

      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('timetable_saturday_source_updated', { detail: sourceDay }));
      }

      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Failed to save Saturday timetable configuration' };
    }
  }
}

export const timetableTimingService = new TimetableTimingService();
