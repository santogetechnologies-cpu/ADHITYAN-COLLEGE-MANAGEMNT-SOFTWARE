import { useState, useEffect, useCallback, useMemo } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Calendar,
  RefreshCw,
  Printer,
  GraduationCap,
  BookOpen,
  Lock,
  Repeat,
  Loader2,
} from 'lucide-react';
import { db } from '@/services/supabase/database';
import { TimetableSlot } from '@/types/database.types';
import { useAuth } from '@/context/AuthContext';
import { extractSemesterNumber } from '@/lib/promotionHelpers';
import { useRealtimeSubscription } from '@/hooks/useRealtimeSubscription';
import { useToast } from '@/hooks/use-toast';
import { BoxTimetableSlot, WeeklyTimetableBoxTable } from '@/components/shared/WeeklyTimetableBoxTable';

export function StudentClassTimetableTab() {
  const { user } = useAuth();
  const { toast } = useToast();

  const [timetableSlots, setTimetableSlots] = useState<TimetableSlot[]>([]);
  const [loading, setLoading] = useState(true);

  const studentCourse = user?.department || 'Paramedical Sciences';
  const studentClass = user?.class_name || '1st Year';
  const studentId = user?.student_id || user?.roll_number || 'AIP-STUDENT';

  const loadTimetable = useCallback(async () => {
    try {
      setLoading(true);
      const slots = await db.getTimetables({
        courseName: studentCourse,
        yearSemester: studentClass,
      });
      setTimetableSlots(slots || []);
    } catch (err) {
      console.warn('Failed to load student timetable:', err);
      toast({
        title: 'Error Loading Timetable',
        description: 'Could not retrieve schedule from database.',
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  }, [studentCourse, studentClass, toast]);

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

  const handlePrint = () => {
    window.print();
  };

  const mappedSlots: BoxTimetableSlot[] = useMemo(() => {
    return timetableSlots.map((slot) => ({
      id: slot.id,
      day: slot.day_of_week,
      startTime: (slot.start_time || '').slice(0, 5),
      endTime: (slot.end_time || '').slice(0, 5),
      subject: slot.subject,
      classroom: slot.room_lab || slot.room || 'Lecture Hall',
      teacher: slot.teacher_name || 'Faculty Staff',
      sessionType: slot.session_type,
    }));
  }, [timetableSlots]);

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* 1. Header Bar */}
      <div className="bg-white border border-slate-200/80 rounded-2xl p-5 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center space-x-2.5">
            <div className="w-10 h-10 rounded-xl bg-blue-100 text-[#1D61E7] flex items-center justify-center font-bold">
              <Calendar className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center flex-wrap gap-2">
                <h1 className="text-xl font-bold text-slate-900 tracking-tight">
                  Weekly Class Timetable
                </h1>
                <Badge className="bg-emerald-50 text-emerald-700 border-emerald-200 text-[10px] font-semibold flex items-center space-x-1">
                  <Lock className="w-3 h-3 text-emerald-600" />
                  <span>View Only</span>
                </Badge>
                <Badge variant="outline" className="text-[10px] font-semibold flex items-center space-x-1">
                  <Repeat className="w-3 h-3 text-blue-600" />
                  <span>Repeats Weekly</span>
                </Badge>
              </div>
              <p className="text-xs text-slate-500">
                Official weekly academic timetable published by College Administration
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1 text-xs text-slate-600">
            <span className="flex items-center">
              <GraduationCap className="w-3.5 h-3.5 mr-1 text-[#1D61E7]" />
              Course: <strong className="ml-1 text-slate-800">{studentCourse}</strong>
            </span>
            <span className="text-slate-300">•</span>
            <span className="flex items-center">
              <BookOpen className="w-3.5 h-3.5 mr-1 text-[#1D61E7]" />
              Term: <strong className="ml-1 text-slate-800">{(() => { const sem = user?.current_semester || extractSemesterNumber(studentClass, 1); return `Year ${Math.ceil(sem / 2)} • Semester ${sem} • ${studentClass}`; })()}</strong>
            </span>
            <span className="text-slate-300">•</span>
            <span className="font-mono text-slate-500">ID: {studentId}</span>
          </div>
        </div>

        {/* Action Controls: Print, Refresh */}
        <div className="flex items-center space-x-2 self-start sm:self-center">
          <Button
            variant="outline"
            size="sm"
            onClick={handlePrint}
            className="h-9 px-3 text-xs font-semibold rounded-xl border-slate-200 text-slate-700 hover:bg-slate-50"
          >
            <Printer className="w-3.5 h-3.5 mr-1 text-slate-500" /> Print Schedule
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={loadTimetable}
            disabled={loading}
            className="h-9 px-3 text-xs font-semibold rounded-xl border-slate-200 text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-[#1D61E7]' : 'text-slate-500'}`} />
          </Button>
        </div>
      </div>

      {/* 2. One Complete Single Timetable Table (Mon-Sat x 8 Periods + Break + Lunch) */}
      {loading ? (
        <div className="flex items-center justify-center p-12 border rounded-xl bg-white text-muted-foreground">
          <Loader2 className="w-6 h-6 animate-spin mr-2 text-[#1D61E7]" /> Loading weekly timetable...
        </div>
      ) : (
        <WeeklyTimetableBoxTable slots={mappedSlots} />
      )}
    </div>
  );
}
