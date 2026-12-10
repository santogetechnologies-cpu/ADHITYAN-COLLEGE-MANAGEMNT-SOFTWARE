import React, { useState, useEffect, useCallback } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { Calendar, CheckCircle2, XCircle, Clock, AlertTriangle, Loader2 } from 'lucide-react';
import { db } from '@/services/supabase/database';
import { StudentAttendance } from '@/types/database.types';
import { useRealtimeSubscription } from '@/hooks/useRealtimeSubscription';

interface ParentAttendanceViewProps {
  studentId: string;
  studentName: string;
  className?: string;
  department?: string;
  currentSemester?: number;
}

export function ParentAttendanceView({
  studentId,
  studentName,
  className,
  department,
  currentSemester,
}: ParentAttendanceViewProps) {
  const [loading, setLoading] = useState(true);
  const [attendanceRecords, setAttendanceRecords] = useState<StudentAttendance[]>([]);
  const [summary, setSummary] = useState<{
    presentDays: number;
    lateDays: number;
    absentDays: number;
    workingDays: number | null;
    recordedDays: number;
    percentage: number;
  }>({
    presentDays: 0,
    lateDays: 0,
    absentDays: 0,
    workingDays: null,
    recordedDays: 0,
    percentage: 0,
  });

  const loadAttendance = useCallback(async () => {
    if (!studentId) return;
    setLoading(true);
    try {
      const res = await db.getStudentAttendanceSummary(studentId, className, department, currentSemester);
      setAttendanceRecords(res.records || []);
      setSummary({
        presentDays: res.presentDays,
        lateDays: res.totalLate,
        absentDays: res.totalAbsent,
        workingDays: res.workingDays,
        recordedDays: res.recordedDays,
        percentage: res.percentage,
      });
    } catch (err) {
      console.warn('Failed to load student attendance:', err);
    } finally {
      setLoading(false);
    }
  }, [studentId, className, department, currentSemester]);

  useEffect(() => {
    loadAttendance();
  }, [loadAttendance]);

  useRealtimeSubscription({ table: 'student_attendance', onChange: loadAttendance, onReconnect: loadAttendance });
  useRealtimeSubscription({ table: 'app_settings', onChange: loadAttendance, onReconnect: loadAttendance });

  useEffect(() => {
    const onWorkingDaysUpdated = () => { loadAttendance(); };
    window.addEventListener('semester_working_days_updated', onWorkingDaysUpdated);
    return () => window.removeEventListener('semester_working_days_updated', onWorkingDaysUpdated);
  }, [loadAttendance]);

  const presentCount = summary.presentDays;
  const lateCount = summary.lateDays;
  const absentCount = summary.absentDays;
  const percentage = summary.percentage;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-foreground">Attendance Records</h2>
        <p className="text-muted-foreground text-sm">
          Real-time authorized attendance records for {studentName}
        </p>
      </div>

      {/* Overview Metric Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <Card className="rounded-2xl border-border shadow-xs">
          <CardContent className="p-4 space-y-1">
            <span className="text-xs text-muted-foreground font-medium">Cumulative Attendance</span>
            <div className="text-2xl font-bold text-foreground">{percentage}%</div>
            <Progress value={percentage} className="h-1.5 mt-2" />
          </CardContent>
        </Card>

        <Card className="rounded-2xl border-border shadow-xs">
          <CardContent className="p-4 space-y-1">
            <span className="text-xs text-muted-foreground font-medium flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> Present Sessions
            </span>
            <div className="text-2xl font-bold text-emerald-600">{presentCount}</div>
            <span className="text-[10px] text-muted-foreground">Officially attended</span>
          </CardContent>
        </Card>

        <Card className="rounded-2xl border-border shadow-xs">
          <CardContent className="p-4 space-y-1">
            <span className="text-xs text-muted-foreground font-medium flex items-center gap-1">
              <Clock className="w-3.5 h-3.5 text-amber-500" /> Late Sessions
            </span>
            <div className="text-2xl font-bold text-amber-500">{lateCount}</div>
            <span className="text-[10px] text-muted-foreground">Late arrivals recorded</span>
          </CardContent>
        </Card>

        <Card className="rounded-2xl border-border shadow-xs">
          <CardContent className="p-4 space-y-1">
            <span className="text-xs text-muted-foreground font-medium flex items-center gap-1">
              <XCircle className="w-3.5 h-3.5 text-rose-500" /> Absent Sessions
            </span>
            <div className="text-2xl font-bold text-rose-500">{absentCount}</div>
            <span className="text-[10px] text-muted-foreground">Recorded leaves / absences</span>
          </CardContent>
        </Card>
      </div>

      {/* Detailed Log Table */}
      <Card className="rounded-2xl border-border shadow-sm">
        <CardHeader className="pb-3 border-b border-border/50">
          <div className="flex items-center justify-between">
            <CardTitle className="text-base font-bold flex items-center gap-2">
              <Calendar className="w-4 h-4 text-[#1D61E7]" />
              Authorized Class Attendance Log
            </CardTitle>
            <Badge variant="outline" className="text-xs font-mono">
              Minimum Requirement: 75%
            </Badge>
          </div>
          <CardDescription className="text-xs">
            Directly recorded and verified by assigned Subject Teachers
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          {loading ? (
            <div className="flex items-center justify-center p-10 text-muted-foreground">
              <Loader2 className="w-6 h-6 animate-spin mr-2" /> Loading attendance ledger...
            </div>
          ) : attendanceRecords.length === 0 ? (
            <div className="text-center py-10 text-muted-foreground text-sm">
              No daily session records marked for this semester yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 dark:bg-slate-900 border-b border-border text-muted-foreground font-semibold">
                  <tr>
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4">Subject</th>
                    <th className="py-3 px-4">Session</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Faculty Remarks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {attendanceRecords.map((r, idx) => (
                    <tr key={r.id || idx} className="hover:bg-accent/40 transition-colors">
                      <td className="py-3 px-4 font-mono font-medium">{r.date}</td>
                      <td className="py-3 px-4 font-semibold text-foreground">{r.subject || 'All Classes'}</td>
                      <td className="py-3 px-4 capitalize">—</td>
                      <td className="py-3 px-4">
                        <Badge 
                          variant="outline" 
                          className={
                            r.status === 'present'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : r.status === 'late'
                              ? 'bg-amber-50 text-amber-700 border-amber-200'
                              : 'bg-rose-50 text-rose-700 border-rose-200'
                          }
                        >
                          {r.status}
                        </Badge>
                      </td>
                      <td className="py-3 px-4 text-muted-foreground">{r.remarks || 'Standard session verified'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

