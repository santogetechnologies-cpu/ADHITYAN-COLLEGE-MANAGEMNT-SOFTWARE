import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Users, GraduationCap, CalendarClock, ClipboardCheck,
  AlertTriangle, ShieldAlert, ArrowRight, Building2
} from 'lucide-react';

interface HodOverviewTabProps {
  department: string;
  overview: any;
  onNavigate: (tab: string) => void;
}

export function HodOverviewTab({ department, overview, onNavigate }: HodOverviewTabProps) {
  const stats = overview?.stats || {
    totalStudents: 0,
    totalTeachers: 0,
    pendingTeacherLeaves: 0,
    pendingStudentLeaves: 0,
    departmentAttendancePct: 0,
    lowAttendanceCount: 0,
    recentDisciplinaryCount: 0,
  };

  const kpis = [
    {
      label: 'Total Students',
      value: stats.totalStudents,
      icon: GraduationCap,
      color: 'text-blue-600 bg-blue-50',
      tab: 'students',
    },
    {
      label: 'Total Teachers',
      value: stats.totalTeachers,
      icon: Users,
      color: 'text-teal-600 bg-teal-50',
      tab: 'teachers',
    },
    {
      label: 'Pending Teacher Leaves',
      value: stats.pendingTeacherLeaves,
      icon: CalendarClock,
      color: 'text-amber-600 bg-amber-50',
      tab: 'teacher_leaves',
    },
    {
      label: 'Pending Student Leaves',
      value: stats.pendingStudentLeaves,
      icon: CalendarClock,
      color: 'text-orange-600 bg-orange-50',
      tab: 'student_leaves',
    },
    {
      label: 'Dept Attendance %',
      value: `${stats.departmentAttendancePct}%`,
      icon: ClipboardCheck,
      color: 'text-emerald-600 bg-emerald-50',
      tab: 'attendance',
    },
    {
      label: 'Low Attendance (<75%)',
      value: stats.lowAttendanceCount,
      icon: AlertTriangle,
      color: 'text-rose-600 bg-rose-50',
      tab: 'attendance',
    },
  ];

  const lowAttendance: any[] = overview?.lowAttendanceStudents || [];
  const recentDisc: any[] = overview?.recentDisciplinary || [];

  return (
    <div className="space-y-6">
      <Card className="border-teal-200 bg-gradient-to-r from-teal-50 via-white to-emerald-50">
        <CardContent className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-xl bg-teal-700 text-white flex items-center justify-center shrink-0">
              <Building2 className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-lg font-bold text-slate-900">Department Overview</h2>
                <Badge className="bg-teal-700 text-white">{department}</Badge>
              </div>
              <p className="text-xs text-slate-600 mt-1">
                Real-time academic, attendance, leave, and disciplinary telemetry isolated strictly to your department.
              </p>
            </div>
          </div>
          <Button size="sm" variant="outline" className="border-teal-300 text-teal-800 hover:bg-teal-100" onClick={() => onNavigate('reports')}>
            Department Reports <ArrowRight className="w-3.5 h-3.5 ml-1.5" />
          </Button>
        </CardContent>
      </Card>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {kpis.map((k) => {
          const Icon = k.icon;
          return (
            <Card
              key={k.label}
              className="cursor-pointer hover:shadow-md transition-shadow"
              onClick={() => onNavigate(k.tab)}
            >
              <CardContent className="p-4">
                <div className={`w-9 h-9 rounded-lg flex items-center justify-center mb-3 ${k.color}`}>
                  <Icon className="w-4 h-4" />
                </div>
                <p className="text-2xl font-bold text-slate-900">{k.value}</p>
                <p className="text-xs text-slate-500 mt-0.5">{k.label}</p>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader className="pb-3 flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-base font-bold flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-600" />
                Students with Low Attendance (&lt; 75%)
              </CardTitle>
              <CardDescription className="text-xs">Students requiring department follow-up</CardDescription>
            </div>
            <Button size="sm" variant="ghost" className="text-xs" onClick={() => onNavigate('attendance')}>
              View All
            </Button>
          </CardHeader>
          <CardContent>
            {lowAttendance.length === 0 ? (
              <p className="text-xs text-muted-foreground py-6 text-center">
                No students below 75% attendance in recorded sessions.
              </p>
            ) : (
              <div className="space-y-2.5">
                {lowAttendance.slice(0, 6).map((s) => (
                  <div key={s.id} className="flex items-center justify-between p-2.5 rounded-lg border bg-slate-50/60">
                    <div>
                      <p className="text-sm font-semibold text-slate-900">{s.name}</p>
                      <p className="text-[11px] text-slate-500">
                        {s.student_id || 'ID N/A'} • {s.class_name || `Semester ${s.semester || 1}`}
                      </p>
                    </div>
                    <Badge variant="destructive" className="text-xs">
                      {s.percentage}% ({s.present}/{s.total})
                    </Badge>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3 flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-base font-bold flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-amber-600" />
                Recent Disciplinary Records
              </CardTitle>
              <CardDescription className="text-xs">Latest incidents in {department}</CardDescription>
            </div>
            <Button size="sm" variant="ghost" className="text-xs" onClick={() => onNavigate('disciplinary')}>
              Manage
            </Button>
          </CardHeader>
          <CardContent>
            {recentDisc.length === 0 ? (
              <p className="text-xs text-muted-foreground py-6 text-center">
                No disciplinary records logged for this department.
              </p>
            ) : (
              <div className="space-y-2.5">
                {recentDisc.slice(0, 6).map((d) => (
                  <div key={d.id} className="flex items-start justify-between gap-3 p-2.5 rounded-lg border bg-slate-50/60">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 truncate">{d.student_name}</p>
                      <p className="text-xs text-slate-600 line-clamp-1">{d.incident}</p>
                      <p className="text-[10px] text-slate-400 mt-0.5">{d.incident_date} • {d.class_name}</p>
                    </div>
                    <Badge
                      variant="outline"
                      className={`shrink-0 text-[10px] ${
                        d.status === 'Resolved'
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-amber-50 text-amber-700 border-amber-200'
                      }`}
                    >
                      {d.status}
                    </Badge>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
