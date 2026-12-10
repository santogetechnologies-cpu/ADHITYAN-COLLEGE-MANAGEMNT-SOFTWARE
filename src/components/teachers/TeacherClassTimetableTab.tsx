import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Calendar,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Repeat,
} from 'lucide-react';
import { db } from '@/services/supabase/database';
import { useAuth } from '@/context/AuthContext';
import { TimetableSlot } from '@/types/database.types';
import { useRealtimeSubscription } from '@/hooks/useRealtimeSubscription';
import { BoxTimetableSlot, WeeklyTimetableBoxTable } from '@/components/shared/WeeklyTimetableBoxTable';

interface TeacherClassTimetableTabProps {
  selectedClass?: string;
}

export function TeacherClassTimetableTab({ selectedClass }: TeacherClassTimetableTabProps = {}) {
  const { user } = useAuth();
  const [slots, setSlots] = useState<TimetableSlot[]>([]);
  const [loading, setLoading] = useState(true);

  const loadTimetable = useCallback(async () => {
    if (!user?.id) return;
    setLoading(true);
    try {
      const data = await db.getTeacherTimetables(user.id, user.name);
      setSlots(data || []);
    } catch (err) {
      console.warn('TeacherClassTimetableTab load warning:', err);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    loadTimetable();
    const handler = () => { void loadTimetable(); };
    window.addEventListener('timetable_timings_updated', handler);
    return () => window.removeEventListener('timetable_timings_updated', handler);
  }, [loadTimetable]);

  useRealtimeSubscription({
    table: 'timetables',
    onChange: loadTimetable,
    onReconnect: loadTimetable,
  });

  useRealtimeSubscription({
    table: 'app_settings',
    onChange: loadTimetable,
    onReconnect: loadTimetable,
  });

  const classFilteredSlots = selectedClass
    ? slots.filter(s => s.class_name === selectedClass || (s.class_name && selectedClass.includes(s.class_name)))
    : slots;

  const displaySlots = classFilteredSlots.length > 0 ? classFilteredSlots : slots;

  const mappedSlots: BoxTimetableSlot[] = useMemo(() => {
    return displaySlots.map((slot) => ({
      id: slot.id,
      day: slot.day_of_week,
      startTime: (slot.start_time || '').slice(0, 5),
      endTime: (slot.end_time || '').slice(0, 5),
      subject: slot.subject,
      classroom: slot.room_lab || slot.room || 'Lecture Hall',
      teacher: slot.teacher_name || user?.name || 'Faculty',
      className: slot.class_name,
      sessionType: slot.session_type,
    }));
  }, [displaySlots, user?.name]);

  const totalSessions = slots.length;
  const distinctClasses = Array.from(new Set(slots.map(s => s.class_name))).filter(Boolean);
  const distinctSubjects = Array.from(new Set(slots.map(s => s.subject))).filter(Boolean);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16 bg-white rounded-2xl border border-slate-200">
        <Loader2 className="w-8 h-8 animate-spin text-[#1D61E7]" />
        <span className="ml-3 text-sm text-slate-600 font-medium">Loading Assigned Timetable Periods...</span>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-white p-5 border border-slate-200 rounded-2xl shadow-2xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-[#1D61E7] flex items-center justify-center font-bold">
              <Calendar className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center flex-wrap gap-2">
                <h3 className="text-base font-bold text-slate-900">Faculty Academic Timetable</h3>
                <Badge variant="outline" className="text-xs bg-emerald-50 text-emerald-700 border-emerald-200">
                  <ShieldCheck className="w-3 h-3 mr-1" /> View-Only (Admin Managed)
                </Badge>
                <Badge variant="outline" className="text-xs">
                  <Repeat className="w-3 h-3 mr-1 text-blue-600" /> Repeats Weekly
                </Badge>
              </div>
              <p className="text-xs text-slate-500">Official weekly lecture schedule published by Administration (Monday – Saturday)</p>
            </div>
          </div>

          <Button
            size="sm"
            variant="outline"
            onClick={loadTimetable}
            className="h-8 text-xs font-semibold"
          >
            <RefreshCw className="w-3.5 h-3.5 mr-1" /> Refresh Schedule
          </Button>
        </div>

        {/* Quick Metrics Bar */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Weekly Workload</span>
            <div className="text-xl font-bold text-slate-900 mt-0.5">{totalSessions} Lecture Sessions</div>
            <p className="text-[11px] text-slate-500">Scheduled across Mon – Sat</p>
          </div>

          <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Assigned Classes</span>
            <div className="text-xl font-bold text-[#1D61E7] mt-0.5">
              {distinctClasses.length} {distinctClasses.length === 1 ? 'Class' : 'Classes'}
            </div>
            <p className="text-[11px] text-slate-500 truncate">{distinctClasses.join(', ') || 'None'}</p>
          </div>

          <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Assigned Subjects</span>
            <div className="text-xl font-bold text-emerald-700 mt-0.5">
              {distinctSubjects.length} {distinctSubjects.length === 1 ? 'Subject' : 'Subjects'}
            </div>
            <p className="text-[11px] text-slate-500 truncate">{distinctSubjects.join(', ') || 'None'}</p>
          </div>
        </div>
      </div>

      {/* One Complete Single Timetable Table (Mon-Sat x 8 Periods + Break + Lunch) */}
      <WeeklyTimetableBoxTable
        slots={mappedSlots}
        showClassBadge={true}
      />
    </div>
  );
}
