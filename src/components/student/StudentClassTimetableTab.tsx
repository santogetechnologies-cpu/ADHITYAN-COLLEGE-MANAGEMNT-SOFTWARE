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
import { supabase } from '@/lib/supabase';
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
  const [studentMeta, setStudentMeta] = useState<{
    course: string;
    className: string;
    semester: number;
    academicYear: string;
    studentId: string;
  }>({
    course: user?.department || user?.class_name || '',
    className: user?.class_name || '',
    semester: Number((user as any)?.current_semester) || extractSemesterNumber(user?.class_name || '', 0),
    academicYear: String((user as any)?.academic_year || ''),
    studentId: user?.student_id || user?.roll_number || '',
  });

  const loadTimetable = useCallback(async () => {
    try {
      setLoading(true);
      let course = user?.department || '';
      let className = user?.class_name || '';
      let semester = Number((user as any)?.current_semester) || extractSemesterNumber(className, 0);
      let academicYear = String((user as any)?.academic_year || '');
      let stuId = user?.student_id || user?.roll_number || '';

      if (user?.id) {
        try {
          const { data: stuRow } = await supabase
            .from('students')
            .select('department, class_name, current_semester, academic_year, student_id, roll_number')
            .eq('user_id', user.id)
            .maybeSingle();
          if (stuRow) {
            course = stuRow.department || course;
            className = stuRow.class_name || className;
            if (stuRow.current_semester) semester = Number(stuRow.current_semester) || semester;
            academicYear = stuRow.academic_year || academicYear;
            stuId = stuRow.student_id || stuRow.roll_number || stuId;
          }
        } catch {
          // Use profile fields when students lookup is unavailable
        }
      }

      if (!semester && className) {
        semester = extractSemesterNumber(className, 0);
      }

      const resolvedCourse = course || className;
      const yearSemesterLabel = semester > 0 ? `Semester ${semester}` : className;

      setStudentMeta({
        course: resolvedCourse,
        className,
        semester,
        academicYear,
        studentId: stuId,
      });

      if (!resolvedCourse && !className) {
        setTimetableSlots([]);
        return;
      }

      const slots = await db.getTimetables({
        courseName: resolvedCourse,
        className,
        yearSemester: yearSemesterLabel,
        semester: semester > 0 ? semester : undefined,
        academicYear: academicYear || undefined,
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
  }, [user?.id, user?.department, user?.class_name, (user as any)?.current_semester, (user as any)?.academic_year, user?.student_id, user?.roll_number, toast]);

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
              Class: <strong className="ml-1 text-slate-800">{studentMeta.className || studentMeta.course || 'Not Assigned'}</strong>
            </span>
            <span className="text-slate-300">•</span>
            <span className="flex items-center">
              <BookOpen className="w-3.5 h-3.5 mr-1 text-[#1D61E7]" />
              Term:{' '}
              <strong className="ml-1 text-slate-800">
                {studentMeta.semester > 0
                  ? `Year ${Math.ceil(studentMeta.semester / 2)} • Semester ${studentMeta.semester}`
                  : 'Semester Not Assigned'}
                {studentMeta.academicYear ? ` • ${studentMeta.academicYear}` : ''}
              </strong>
            </span>
            {studentMeta.studentId && (
              <>
                <span className="text-slate-300">•</span>
                <span className="font-mono text-slate-500">ID: {studentMeta.studentId}</span>
              </>
            )}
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
