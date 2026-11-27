import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Badge } from '@/components/ui/badge';
import { Loader2, Repeat, Lock } from 'lucide-react';
import { db } from '@/services/supabase/database';
import { useRealtimeSubscription } from '@/hooks/useRealtimeSubscription';
import { TimetableSlot } from '@/types/database.types';
import { BoxTimetableSlot, WeeklyTimetableBoxTable } from '@/components/shared/WeeklyTimetableBoxTable';

interface ParentClassTimetableViewProps {
  className: string;
  department: string;
  studentName: string;
}

export function ParentClassTimetableView({
  className,
  department,
  studentName,
}: ParentClassTimetableViewProps) {
  const [loading, setLoading] = useState(true);
  const [slots, setSlots] = useState<TimetableSlot[]>([]);

  const loadTimetable = useCallback(async () => {
    setLoading(true);
    try {
      const data = await db.getTimetableSlots({
        className: className || 'Semester 1',
        department: department || 'Paramedical Sciences',
      });
      setSlots(data || []);
    } catch (err) {
      console.warn('Failed to load class timetable:', err);
    } finally {
      setLoading(false);
    }
  }, [className, department]);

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

  const mappedSlots: BoxTimetableSlot[] = useMemo(() => {
    return slots.map((slot) => ({
      id: slot.id,
      day: slot.day_of_week,
      startTime: (slot.start_time || '').slice(0, 5),
      endTime: (slot.end_time || '').slice(0, 5),
      subject: slot.subject,
      classroom: slot.room_lab || slot.room || 'Lecture Hall',
      teacher: slot.teacher_name || 'Assigned Lecturer',
      sessionType: slot.session_type,
    }));
  }, [slots]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <div className="flex items-center flex-wrap gap-2">
            <h2 className="text-2xl font-bold text-foreground">Weekly Class Timetable</h2>
            <Badge variant="outline" className="text-[11px] font-semibold">
              <Lock className="w-3 h-3 mr-1 text-emerald-600" /> View Only
            </Badge>
            <Badge variant="outline" className="text-[11px] font-semibold">
              <Repeat className="w-3 h-3 mr-1 text-blue-600" /> Repeats Weekly (Mon – Sat)
            </Badge>
          </div>
          <p className="text-muted-foreground text-sm mt-0.5">
            Official academic schedule for {studentName} ({department} • {className || 'Semester 1'})
          </p>
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center p-12 border rounded-xl bg-card text-muted-foreground">
          <Loader2 className="w-6 h-6 animate-spin mr-2" /> Loading weekly class schedule...
        </div>
      ) : (
        <WeeklyTimetableBoxTable
          slots={mappedSlots}
          emptyDayMessage="No lectures scheduled for this day."
        />
      )}
    </div>
  );
}
