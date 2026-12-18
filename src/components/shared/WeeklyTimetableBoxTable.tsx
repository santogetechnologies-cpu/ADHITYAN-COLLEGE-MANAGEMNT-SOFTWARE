import React, { useEffect, useState, useCallback } from 'react';
import { Badge } from '@/components/ui/badge';
import {
  MapPin,
  User,
  Edit,
  Trash2,
  Plus,
  Coffee,
  UtensilsCrossed,
  Repeat,
  Clock,
} from 'lucide-react';
import {
  CommonClassTiming,
  DAYS_OF_WEEK,
  DEFAULT_COMMON_CLASS_TIMINGS,
  WeekdayMondayToFriday,
  formatTimeRange12h,
  resolveDayForTimetable,
  timetableTimingService,
} from '@/services/timetableTimingService';
import { useRealtimeSubscription } from '@/hooks/useRealtimeSubscription';

export interface BoxTimetableSlot {
  id: string;
  day: string;
  startTime: string;
  endTime: string;
  subject: string;
  classroom: string;
  teacher: string;
  sessionType?: string;
  className?: string;
}

interface WeeklyTimetableBoxTableProps {
  slots: BoxTimetableSlot[];
  timings?: CommonClassTiming[];
  selectedDay?: string;
  onSelectedDayChange?: (day: string) => void;
  saturdaySourceDay?: WeekdayMondayToFriday;
  showClassBadge?: boolean;
  editable?: boolean;
  onEditSlot?: (slot: BoxTimetableSlot) => void;
  onDeleteSlot?: (slotId: string) => void;
  onAddSlotAt?: (day: string, timing: CommonClassTiming) => void;
}

function toMinutes(hhmm?: string): number {
  if (!hhmm) return -1;
  const match = hhmm.match(/^(\d{1,2}):(\d{2})/);
  if (!match) return -1;
  return parseInt(match[1], 10) * 60 + parseInt(match[2], 10);
}

export function WeeklyTimetableBoxTable({
  slots,
  timings: propTimings,
  selectedDay: propSelectedDay,
  onSelectedDayChange,
  saturdaySourceDay: propSaturdaySourceDay,
  showClassBadge = false,
  editable = false,
  onEditSlot,
  onDeleteSlot,
  onAddSlotAt,
}: WeeklyTimetableBoxTableProps) {
  const [internalTimings, setInternalTimings] = useState<CommonClassTiming[]>(DEFAULT_COMMON_CLASS_TIMINGS);
  const [internalSaturdaySourceDay, setInternalSaturdaySourceDay] = useState<WeekdayMondayToFriday>('Monday');

  const loadTimings = useCallback(async (force = false) => {
    const loaded = await timetableTimingService.getClassTimings(force);
    setInternalTimings(loaded);
  }, []);

  const loadSaturdaySourceDay = useCallback(async (force = false) => {
    if (typeof timetableTimingService?.getSaturdaySourceDay !== 'function') return;
    const loaded = await timetableTimingService.getSaturdaySourceDay(force);
    setInternalSaturdaySourceDay(loaded);
  }, []);

  useEffect(() => {
    if (!propTimings || propTimings.length === 0) {
      loadTimings();
    }
    if (!propSaturdaySourceDay) {
      void loadSaturdaySourceDay();
    }
    const timingsHandler = () => { if (!propTimings) void loadTimings(true); };
    const satHandler = () => { if (!propSaturdaySourceDay) void loadSaturdaySourceDay(true); };
    window.addEventListener('timetable_timings_updated', timingsHandler);
    window.addEventListener('timetable_saturday_source_updated', satHandler);
    return () => {
      window.removeEventListener('timetable_timings_updated', timingsHandler);
      window.removeEventListener('timetable_saturday_source_updated', satHandler);
    };
  }, [propTimings, propSaturdaySourceDay, loadTimings, loadSaturdaySourceDay]);

  useRealtimeSubscription({
    table: 'app_settings',
    onChange: () => {
      if (!propTimings) void loadTimings(true);
      if (!propSaturdaySourceDay) void loadSaturdaySourceDay(true);
    },
    onReconnect: () => {
      if (!propTimings) void loadTimings(true);
      if (!propSaturdaySourceDay) void loadSaturdaySourceDay(true);
    },
  });

  const activeTimings = propTimings && propTimings.length > 0 ? propTimings : internalTimings;
  const activeSaturdaySourceDay: WeekdayMondayToFriday = propSaturdaySourceDay || internalSaturdaySourceDay;

  const todayName = (() => {
    const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    return days[new Date().getDay()];
  })();

  const defaultDay = (DAYS_OF_WEEK as readonly string[]).includes(todayName) ? todayName : 'Monday';
  const [internalSelectedDay, setInternalSelectedDay] = useState<string>(defaultDay);
  const selectedDay = propSelectedDay !== undefined ? propSelectedDay : internalSelectedDay;
  const setSelectedDay = useCallback(
    (day: string) => {
      if (onSelectedDayChange) {
        onSelectedDayChange(day);
      } else {
        setInternalSelectedDay(day);
      }
    },
    [onSelectedDayChange]
  );

  const effectiveDay =
    typeof resolveDayForTimetable === 'function'
      ? resolveDayForTimetable(selectedDay, activeSaturdaySourceDay)
      : selectedDay.trim().toLowerCase() === 'saturday'
      ? activeSaturdaySourceDay
      : selectedDay;

  const dedupedSlots = React.useMemo(() => {
    const seen = new Set<string>();
    const out: BoxTimetableSlot[] = [];
    for (const s of slots || []) {
      const startKey = (s.startTime || '').slice(0, 5);
      const clsKey = (s.className || '').trim().toLowerCase();
      const key = `${(s.day || '').trim().toLowerCase()}::${startKey}::${clsKey}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(s);
    }
    return out;
  }, [slots]);

  // Map each slot to at most ONE period row (exact startTime match first, otherwise best overlap)
  const slotsByRowIndex = React.useMemo(() => {
    const map = new Map<number, BoxTimetableSlot[]>();
    const daySlots = dedupedSlots.filter(
      (s) => (s.day || '').trim().toLowerCase() === effectiveDay.toLowerCase()
    );
    const periodRows = activeTimings
      .map((row, idx) => ({ row, idx, start: toMinutes(row.startTime), end: toMinutes(row.endTime) }))
      .filter((r) => r.row.kind === 'period' && r.start >= 0 && r.end >= 0);

    for (const slot of daySlots) {
      const sStart = toMinutes(slot.startTime);
      const sEnd = toMinutes(slot.endTime);
      if (sStart < 0 || sEnd < 0) continue;

      let matchedRow = periodRows.find((r) => r.start === sStart);
      if (!matchedRow) {
        let bestOverlap = 0;
        for (const r of periodRows) {
          const overlap = Math.min(sEnd, r.end) - Math.max(sStart, r.start);
          if (overlap > bestOverlap) {
            bestOverlap = overlap;
            matchedRow = r;
          }
        }
      }
      if (matchedRow) {
        const list = map.get(matchedRow.idx) || [];
        list.push(slot);
        map.set(matchedRow.idx, list);
      }
    }
    return map;
  }, [dedupedSlots, effectiveDay, activeTimings]);

  const isSaturdayView = selectedDay.trim().toLowerCase() === 'saturday';
  const canEditCurrentDay = editable && !isSaturdayView;
  const colCount = canEditCurrentDay ? 6 : 5;

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-card shadow-2xs overflow-hidden w-full">
      {/* Top Info Strip */}
      <div className="px-3 py-2 bg-slate-50/80 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
        <span className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-300">
          <Repeat className="w-3.5 h-3.5 text-blue-600 shrink-0" />
          <span>Weekly Timetable (Monday – Friday • Saturday follows {activeSaturdaySourceDay})</span>
        </span>
        <span className="text-[10px] sm:text-[11px]">
          {isSaturdayView
            ? `Read-only mirror of ${activeSaturdaySourceDay}'s schedule${editable ? ` (edit ${activeSaturdaySourceDay} to update)` : ''} • 12-hour AM/PM`
            : '12-hour AM/PM format'}
        </span>
      </div>

      {/* Monday - Saturday Day-Selection Buttons */}
      <div className="p-2 sm:p-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-900/30">
        <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5 sm:gap-2">
          {DAYS_OF_WEEK.map((day) => {
            const isSelected = selectedDay === day;
            const isToday = todayName === day;
            return (
              <button
                key={day}
                type="button"
                onClick={() => setSelectedDay(day)}
                className={`flex items-center justify-center gap-1 px-2 py-1.5 sm:py-2 rounded-lg text-[11px] sm:text-xs font-semibold transition-all border ${
                  isSelected
                    ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                    : isToday
                    ? 'bg-blue-50/80 dark:bg-blue-950/30 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800 hover:bg-blue-100/70'
                    : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <span className="truncate">{day}</span>
                {isToday && (
                  <span
                    className={`text-[9px] px-1 py-0 rounded font-bold leading-tight shrink-0 ${
                      isSelected
                        ? 'bg-white/20 text-white'
                        : 'bg-blue-600 text-white'
                    }`}
                  >
                    Today
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Single Responsive Day Table (Fits Screen Width Without Horizontal Scroll) */}
      <div className="w-full">
        <table className="w-full table-fixed border-collapse text-left">
          <colgroup>
            <col style={{ width: canEditCurrentDay ? '15%' : '16%' }} />
            <col style={{ width: canEditCurrentDay ? '21%' : '23%' }} />
            <col style={{ width: canEditCurrentDay ? '25%' : '27%' }} />
            <col style={{ width: canEditCurrentDay ? '16%' : '18%' }} />
            <col style={{ width: canEditCurrentDay ? '14%' : '16%' }} />
            {canEditCurrentDay && <col style={{ width: '9%' }} />}
          </colgroup>

          <thead>
            <tr className="bg-slate-100/90 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 divide-x divide-slate-200 dark:divide-slate-800">
              <th className="px-1.5 py-2 sm:px-3 sm:py-2.5 text-[10px] sm:text-xs font-bold uppercase tracking-tight text-slate-700 dark:text-slate-300">
                Period
              </th>
              <th className="px-1.5 py-2 sm:px-3 sm:py-2.5 text-[10px] sm:text-xs font-bold uppercase tracking-tight text-slate-700 dark:text-slate-300">
                Timing
              </th>
              <th className="px-1.5 py-2 sm:px-3 sm:py-2.5 text-[10px] sm:text-xs font-bold uppercase tracking-tight text-slate-700 dark:text-slate-300">
                Subject
              </th>
              <th className="px-1.5 py-2 sm:px-3 sm:py-2.5 text-[10px] sm:text-xs font-bold uppercase tracking-tight text-slate-700 dark:text-slate-300">
                Teacher
              </th>
              <th className="px-1.5 py-2 sm:px-3 sm:py-2.5 text-[10px] sm:text-xs font-bold uppercase tracking-tight text-slate-700 dark:text-slate-300">
                Classroom
              </th>
              {canEditCurrentDay && (
                <th className="px-1 py-2 sm:px-2 sm:py-2.5 text-center text-[10px] sm:text-xs font-bold uppercase tracking-tight text-slate-700 dark:text-slate-300">
                  Action
                </th>
              )}
            </tr>
          </thead>

          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
            {activeTimings.map((row, rowIdx) => {
              if (row.kind === 'break' || row.kind === 'lunch') {
                const isLunch = row.kind === 'lunch';
                return (
                  <tr
                    key={`${selectedDay}-${row.id}-${rowIdx}`}
                    className={
                      isLunch
                        ? 'bg-amber-50/80 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200'
                        : 'bg-slate-100/80 dark:bg-slate-800/50 text-slate-700 dark:text-slate-300'
                    }
                  >
                    <td colSpan={colCount} className="px-2 py-2 sm:px-4 sm:py-2.5">
                      <div className="flex flex-wrap items-center justify-center gap-1.5 sm:gap-2.5 text-[10px] sm:text-xs font-semibold">
                        {isLunch ? (
                          <UtensilsCrossed className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                        ) : (
                          <Coffee className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                        )}
                        <span className="uppercase tracking-wider font-bold">{row.label}</span>
                        <span className="text-muted-foreground font-medium">
                          • {formatTimeRange12h(row.startTime, row.endTime)}
                        </span>
                      </div>
                    </td>
                  </tr>
                );
              }

              const rowSlots = slotsByRowIndex.get(rowIdx) || [];

              if (rowSlots.length === 0) {
                return (
                  <tr
                    key={`${selectedDay}-${row.id}-${rowIdx}`}
                    className="divide-x divide-slate-200/80 dark:divide-slate-800 hover:bg-slate-50/50 dark:hover:bg-slate-900/30"
                  >
                    <td className="px-1.5 py-2 sm:px-3 sm:py-2.5 align-middle font-bold text-[10px] sm:text-xs text-slate-800 dark:text-slate-200 break-words">
                      {row.label}
                    </td>
                    <td className="px-1.5 py-2 sm:px-3 sm:py-2.5 align-middle text-[10px] sm:text-xs text-blue-700 dark:text-blue-400 font-medium break-words">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3 h-3 shrink-0 hidden sm:inline" />
                        <span>{formatTimeRange12h(row.startTime, row.endTime)}</span>
                      </span>
                    </td>
                    <td
                      colSpan={3}
                      className="px-1.5 py-2 sm:px-3 sm:py-2.5 align-middle text-[10px] sm:text-xs text-slate-400 dark:text-slate-600 italic"
                    >
                      No class scheduled
                    </td>
                    {canEditCurrentDay && (
                      <td className="px-1 py-2 sm:px-2 sm:py-2.5 align-middle text-center">
                        {onAddSlotAt && (
                          <button
                            type="button"
                            onClick={() => onAddSlotAt(effectiveDay, row)}
                            className="inline-flex items-center justify-center rounded p-1 text-slate-500 hover:text-blue-600 hover:bg-blue-50 transition-colors"
                            title={`Add class on ${effectiveDay} (${row.label})`}
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                );
              }

              return rowSlots.map((slot, slotIdx) => (
                <tr
                  key={`${selectedDay}-${row.id}-${rowIdx}-${slot.id}-${slotIdx}`}
                  className="divide-x divide-slate-200/80 dark:divide-slate-800 hover:bg-slate-50/50 dark:hover:bg-slate-900/30"
                >
                  <td className="px-1.5 py-2 sm:px-3 sm:py-2.5 align-middle font-bold text-[10px] sm:text-xs text-slate-800 dark:text-slate-200 break-words">
                    {row.label}
                  </td>
                  <td className="px-1.5 py-2 sm:px-3 sm:py-2.5 align-middle text-[10px] sm:text-xs text-blue-700 dark:text-blue-400 font-medium break-words">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3 h-3 shrink-0 hidden sm:inline" />
                      <span>{formatTimeRange12h(row.startTime, row.endTime)}</span>
                    </span>
                  </td>
                  <td className="px-1.5 py-2 sm:px-3 sm:py-2.5 align-middle">
                    <div className="font-semibold text-[10.5px] sm:text-xs text-slate-900 dark:text-slate-100 break-words whitespace-normal leading-snug">
                      {slot.subject}
                    </div>
                    {showClassBadge && slot.className && (
                      <Badge
                        variant="outline"
                        className="mt-0.5 text-[9px] sm:text-[10px] px-1 py-0 font-medium leading-tight break-words whitespace-normal"
                      >
                        {slot.className}
                      </Badge>
                    )}
                  </td>
                  <td className="px-1.5 py-2 sm:px-3 sm:py-2.5 align-middle text-[10px] sm:text-xs text-slate-700 dark:text-slate-300 break-words whitespace-normal">
                    <span className="inline-flex items-start gap-1">
                      <User className="w-3 h-3 text-slate-400 shrink-0 mt-0.5 hidden sm:inline" />
                      <span>{slot.teacher || 'Assigned Teacher'}</span>
                    </span>
                  </td>
                  <td className="px-1.5 py-2 sm:px-3 sm:py-2.5 align-middle text-[10px] sm:text-xs text-slate-700 dark:text-slate-300 break-words whitespace-normal">
                    <span className="inline-flex items-start gap-1">
                      <MapPin className="w-3 h-3 text-blue-600/80 shrink-0 mt-0.5 hidden sm:inline" />
                      <span>{slot.classroom || 'Lecture Hall'}</span>
                    </span>
                  </td>
                  {canEditCurrentDay && (
                    <td className="px-1 py-2 sm:px-2 sm:py-2.5 align-middle text-center">
                      <div className="inline-flex items-center justify-center gap-0.5 sm:gap-1">
                        {onEditSlot && (
                          <button
                            type="button"
                            onClick={() => onEditSlot(slot)}
                            className="p-1 text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded transition-colors"
                            title="Edit Session"
                          >
                            <Edit className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                          </button>
                        )}
                        {onDeleteSlot && (
                          <button
                            type="button"
                            onClick={() => onDeleteSlot(slot.id)}
                            className="p-1 text-slate-400 hover:text-destructive hover:bg-rose-50 rounded transition-colors"
                            title="Delete Session"
                          >
                            <Trash2 className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  )}
                </tr>
              ));
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
