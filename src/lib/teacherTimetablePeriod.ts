import type { TimetableSlot } from '@/types/database.types';
import { areClassNamesEquivalent } from '@/lib/promotionHelpers';
import { formatTimeRange12h, type CommonClassTiming } from '@/services/timetableTimingService';

export interface TeacherPeriodOption {
  num: number;
  startTime: string;
  endTime: string;
  label: string;
}

export function toMinutes(timeStr?: string | null): number {
  if (!timeStr) return -1;
  const match = String(timeStr).trim().match(/^(\d{1,2}):(\d{2})/);
  if (!match) return -1;
  return parseInt(match[1], 10) * 60 + parseInt(match[2], 10);
}

export function getDayOfWeekFromIso(isoDate?: string | null): string {
  const parts = String(isoDate || '').split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return '';
  const dt = new Date(parts[0], parts[1] - 1, parts[2]);
  return ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][dt.getDay()] || '';
}

export function extractPeriodNumber(label: string | undefined, fallbackIndex: number): number {
  const m = String(label || '').match(/(\d+)/);
  if (m) {
    const parsed = parseInt(m[1], 10);
    if (!Number.isNaN(parsed) && parsed > 0) return parsed;
  }
  return fallbackIndex + 1;
}

function slotMatchesTiming(slot: TimetableSlot, pt: CommonClassTiming): boolean {
  const sStart = toMinutes(slot.start_time);
  const sEnd = toMinutes(slot.end_time);
  const pStart = toMinutes(pt.startTime);
  const pEnd = toMinutes(pt.endTime);
  if (sStart < 0 || pStart < 0) return false;
  if (sStart === pStart) return true;
  return sEnd > 0 && pEnd > 0 && sStart < pEnd && sEnd > pStart;
}

/**
 * Returns deduplicated subjects explicitly assigned to the given teacher for `className`
 * in the Admin timetable. Never falls back to other teachers' or unassigned subjects.
 */
export function resolveTeacherSubjectsForClass(
  slots: TimetableSlot[],
  className?: string | null,
  teacherId?: string | null
): string[] {
  if (!className) return [];
  const seen = new Set<string>();
  const subjects: string[] = [];
  for (const s of slots || []) {
    if (teacherId && s.teacher_id && s.teacher_id !== teacherId) continue;
    if (!areClassNamesEquivalent(s.class_name, className)) continue;
    const clean = String(s.subject || '').trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    subjects.push(clean);
  }
  return subjects;
}

/**
 * Returns ONLY the periods assigned to the given teacher for `(className, subject, sessionDate)`
 * using Admin timetable slots and Admin period timings.
 */
export function resolveTeacherPeriodsForClassSubject(params: {
  slots: TimetableSlot[];
  periodTimings: CommonClassTiming[];
  className?: string | null;
  subject?: string | null;
  sessionDate?: string | null;
  teacherId?: string | null;
}): TeacherPeriodOption[] {
  const { slots, periodTimings, className, subject, sessionDate, teacherId } = params;
  const subjLow = String(subject || '').trim().toLowerCase();
  if (!className || !subjLow) return [];

  const classSubjectSlots = (slots || []).filter((s) => {
    if (teacherId && s.teacher_id && s.teacher_id !== teacherId) return false;
    if (!areClassNamesEquivalent(s.class_name, className)) return false;
    if (String(s.subject || '').trim().toLowerCase() !== subjLow) return false;
    return true;
  });

  if (classSubjectSlots.length === 0) return [];

  const dayName = getDayOfWeekFromIso(sessionDate).toLowerCase();
  const dayMatchedSlots = dayName
    ? classSubjectSlots.filter((s) => String(s.day_of_week || '').trim().toLowerCase() === dayName)
    : [];
  const relevantSlots = dayMatchedSlots.length > 0 ? dayMatchedSlots : classSubjectSlots;

  if (periodTimings && periodTimings.length > 0) {
    const hasTimedSlots = relevantSlots.some((s) => toMinutes(s.start_time) >= 0);
    const seenNums = new Set<number>();
    const options: TeacherPeriodOption[] = [];
    periodTimings.forEach((pt, idx) => {
      if (hasTimedSlots && !relevantSlots.some((s) => slotMatchesTiming(s, pt))) return;
      if (!hasTimedSlots && idx > 0) return;
      const num = extractPeriodNumber(pt.label, idx);
      if (seenNums.has(num)) return;
      seenNums.add(num);
      const timeText = formatTimeRange12h(pt.startTime, pt.endTime);
      options.push({
        num,
        startTime: pt.startTime,
        endTime: pt.endTime,
        label: `${pt.label}${timeText ? ` (${timeText})` : ''} • Scheduled`,
      });
    });
    return options.sort((a, b) => a.num - b.num);
  }

  const uniqueByTime = Array.from(
    new Map(
      [...relevantSlots]
        .sort((a, b) => toMinutes(a.start_time) - toMinutes(b.start_time))
        .map((s) => [`${s.start_time}-${s.end_time}`, s])
    ).values()
  );

  return uniqueByTime.map((s, idx) => {
    const num = idx + 1;
    const timeText = formatTimeRange12h(s.start_time, s.end_time);
    return {
      num,
      startTime: s.start_time,
      endTime: s.end_time,
      label: `Period ${num}${timeText ? ` (${timeText})` : ''}`,
    };
  });
}
