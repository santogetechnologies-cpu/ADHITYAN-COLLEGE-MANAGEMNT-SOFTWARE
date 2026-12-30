import { motion } from 'framer-motion';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Users,
  GraduationCap,
  CalendarClock,
  ClipboardCheck,
  AlertTriangle,
  ShieldAlert,
  ArrowRight,
  Building2,
  FileBarChart2,
  CalendarCheck,
  CheckCircle2,
  Sparkles,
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
      sub: 'Enrolled in department',
      icon: GraduationCap,
      iconBg: 'from-[#0B2340] to-[#1E56A0]',
      ring: 'hover:border-[#1E56A0]/60',
      tab: 'students',
    },
    {
      label: 'Faculty Members',
      value: stats.totalTeachers,
      sub: 'Assigned department staff',
      icon: Users,
      iconBg: 'from-[#1E56A0] to-[#7EB5E4]',
      ring: 'hover:border-[#7EB5E4]',
      tab: 'teachers',
    },
    {
      label: 'Teacher Leaves',
      value: stats.pendingTeacherLeaves,
      sub: 'Awaiting HOD review',
      icon: CalendarClock,
      iconBg: 'from-[#7EB5E4] to-[#1E56A0]',
      ring: 'hover:border-[#1E56A0]/60',
      tab: 'teacher_leaves',
    },
    {
      label: 'Student Leaves',
      value: stats.pendingStudentLeaves,
      sub: 'Pending approval',
      icon: CalendarCheck,
      iconBg: 'from-[#0B2340] to-[#163D6E]',
      ring: 'hover:border-[#0B2340]/50',
      tab: 'student_leaves',
    },
    {
      label: 'Dept Attendance',
      value: `${stats.departmentAttendancePct}%`,
      sub: 'Recorded session average',
      icon: ClipboardCheck,
      iconBg: 'from-[#163D6E] to-[#1E56A0]',
      ring: 'hover:border-[#1E56A0]/60',
      tab: 'attendance',
    },
    {
      label: 'Low Attendance',
      value: stats.lowAttendanceCount,
      sub: 'Below 75% threshold',
      icon: AlertTriangle,
      iconBg: 'from-[#0B2340] to-[#c94a16]',
      ring: 'hover:border-[#0B2340]/55',
      tab: 'attendance',
    },
  ];

  const lowAttendance: any[] = overview?.lowAttendanceStudents || [];
  const recentDisc: any[] = overview?.recentDisciplinary || [];
  const pendingTeacherLeaves: any[] = overview?.pendingTeacherLeaves || [];
  const pendingStudentLeaves: any[] = overview?.pendingStudentLeaves || [];
  const attendancePct = Math.min(100, Math.max(0, Number(stats.departmentAttendancePct || 0)));

  return (
    <div className="space-y-6">
      {/* Executive Department Hero Banner */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25 }}
      >
        <Card className="relative overflow-hidden border-0 bg-gradient-to-br from-[#081B33] via-[#0B2340] to-[#163D6E] text-white shadow-lg rounded-2xl">
          <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-[#7EB5E4]/25 blur-3xl" />
          <div className="pointer-events-none absolute -left-12 -bottom-16 h-48 w-48 rounded-full bg-[#1E56A0]/25 blur-3xl" />

          <CardContent className="relative z-10 p-5 sm:p-7 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="flex items-start gap-4">
              <div className="w-13 h-13 sm:w-14 sm:h-14 rounded-2xl bg-gradient-to-br from-[#7EB5E4] to-[#1E56A0] text-[#0B2340] flex items-center justify-center shrink-0 shadow-md p-3">
                <Building2 className="w-7 h-7" />
              </div>
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 flex-wrap">
                  <Badge className="bg-[#7EB5E4]/20 text-[#E6F0FA] border border-[#7EB5E4]/40 text-[11px] font-semibold">
                    <Sparkles className="w-3 h-3 mr-1 text-[#7EB5E4]" /> Department Command Desk
                  </Badge>
                  <Badge className="bg-white/10 text-[#E6F0FA] border border-white/20 text-[11px]">
                    {department}
                  </Badge>
                </div>
                <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white">
                  Department Overview
                </h2>
                <p className="text-xs sm:text-sm text-[#E6F0FA]/80 max-w-2xl">
                  Live academic, attendance, leave approval, and disciplinary insights scoped exclusively to{' '}
                  <span className="font-semibold text-white">{department}</span>.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap sm:flex-nowrap items-center gap-3 shrink-0">
              {/* SVG Attendance Health Ring */}
              <div className="flex items-center gap-3 bg-white/10 backdrop-blur-md border border-[#7EB5E4]/30 rounded-2xl px-4 py-2.5">
                <svg className="w-11 h-11 -rotate-90 shrink-0" viewBox="0 0 36 36" aria-hidden="true">
                  <circle
                    cx="18"
                    cy="18"
                    r="15"
                    fill="none"
                    stroke="rgba(230, 240, 250,0.22)"
                    strokeWidth="3.5"
                  />
                  <circle
                    cx="18"
                    cy="18"
                    r="15"
                    fill="none"
                    stroke={attendancePct >= 75 ? '#7EB5E4' : '#1E56A0'}
                    strokeWidth="3.5"
                    strokeLinecap="round"
                    strokeDasharray={`${attendancePct * 0.942} 100`}
                  />
                </svg>
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-[#7EB5E4] font-semibold">Attendance</p>
                  <p className="text-lg font-extrabold text-white leading-tight">{attendancePct}%</p>
                </div>
              </div>

              <Button
                size="sm"
                className="bg-[#7EB5E4] text-[#0B2340] hover:bg-[#E6F0FA] font-bold h-10 px-4 rounded-xl shadow-sm"
                onClick={() => onNavigate('reports')}
              >
                <FileBarChart2 className="w-4 h-4 mr-1.5 text-[#0B2340]" />
                Department Reports
                <ArrowRight className="w-3.5 h-3.5 ml-1.5" />
              </Button>
            </div>
          </CardContent>
        </Card>
      </motion.div>

      {/* 6 KPI Statistic Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
        {kpis.map((k, idx) => {
          const Icon = k.icon;
          return (
            <motion.div
              key={k.label}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.22, delay: idx * 0.04 }}
            >
              <Card
                onClick={() => onNavigate(k.tab)}
                className={`group cursor-pointer rounded-2xl border-[#7EB5E4]/40 bg-white shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md ${k.ring}`}
              >
                <CardContent className="p-4">
                  <div className="flex items-center justify-between mb-3">
                    <div
                      className={`w-10 h-10 rounded-xl bg-gradient-to-br ${k.iconBg} text-[#E6F0FA] flex items-center justify-center shadow-xs transition-transform duration-200 group-hover:scale-105`}
                    >
                      <Icon className="w-5 h-5" />
                    </div>
                    <ArrowRight className="w-4 h-4 text-[#0B2340]/30 group-hover:text-[#1E56A0] transition-colors" />
                  </div>
                  <p className="text-2xl font-extrabold tracking-tight text-[#0B2340]">{k.value}</p>
                  <p className="text-xs font-semibold text-[#0B2340]/85 mt-0.5">{k.label}</p>
                  <p className="text-[11px] text-[#0B2340]/55 mt-0.5">{k.sub}</p>
                </CardContent>
              </Card>
            </motion.div>
          );
        })}
      </div>

      {/* Main Detail Panels */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* 1. Low Attendance Watchlist */}
        <Card className="rounded-2xl border-[#7EB5E4]/40 bg-white/95 shadow-xs flex flex-col">
          <CardHeader className="pb-3 border-b border-[#E6F0FA] flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-sm font-bold flex items-center gap-2 text-[#0B2340]">
                <span className="w-7 h-7 rounded-lg bg-[#E6F0FA] text-[#1E56A0] flex items-center justify-center">
                  <AlertTriangle className="w-4 h-4" />
                </span>
                Low Attendance (&lt; 75%)
              </CardTitle>
              <CardDescription className="text-xs mt-0.5">Students requiring follow-up</CardDescription>
            </div>
            <Button size="sm" variant="ghost" className="text-xs h-7 text-[#1E56A0] hover:text-[#0B2340] hover:bg-[#E6F0FA]" onClick={() => onNavigate('attendance')}>
              View All
            </Button>
          </CardHeader>
          <CardContent className="p-4 flex-1">
            {lowAttendance.length === 0 ? (
              <div className="py-8 text-center space-y-1.5">
                <CheckCircle2 className="w-8 h-8 text-[#1E56A0] mx-auto" />
                <p className="text-xs font-medium text-[#0B2340]/70">
                  No students below 75% attendance in recorded sessions.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {lowAttendance.slice(0, 5).map((s) => (
                  <div
                    key={s.id}
                    className="p-3 rounded-xl border border-[#7EB5E4]/35 bg-[#F7F4EE] hover:bg-[#E6F0FA]/50 transition-colors space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[#0B2340] truncate">{s.name}</p>
                        <p className="text-[11px] text-[#0B2340]/65 truncate">
                          {s.student_id || 'ID N/A'} • {s.class_name || `Semester ${s.semester || 1}`}
                        </p>
                      </div>
                      <Badge className="bg-[#0B2340] text-[#E6F0FA] border-0 text-[11px] shrink-0">
                        {s.percentage}%
                      </Badge>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-[#E6F0FA] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#0B2340] to-[#1E56A0]"
                        style={{ width: `${Math.min(100, Number(s.percentage || 0))}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* 2. Pending Leave Approvals Snapshot */}
        <Card className="rounded-2xl border-[#7EB5E4]/40 bg-white/95 shadow-xs flex flex-col">
          <CardHeader className="pb-3 border-b border-[#E6F0FA] flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-sm font-bold flex items-center gap-2 text-[#0B2340]">
                <span className="w-7 h-7 rounded-lg bg-[#E6F0FA] text-[#0B2340] flex items-center justify-center">
                  <CalendarClock className="w-4 h-4" />
                </span>
                Pending Leave Queue
              </CardTitle>
              <CardDescription className="text-xs mt-0.5">Faculty &amp; student requests</CardDescription>
            </div>
            <Button size="sm" variant="ghost" className="text-xs h-7 text-[#1E56A0] hover:text-[#0B2340] hover:bg-[#E6F0FA]" onClick={() => onNavigate('teacher_leaves')}>
              Review
            </Button>
          </CardHeader>
          <CardContent className="p-4 flex-1">
            {pendingTeacherLeaves.length === 0 && pendingStudentLeaves.length === 0 ? (
              <div className="py-8 text-center space-y-1.5">
                <CheckCircle2 className="w-8 h-8 text-[#1E56A0] mx-auto" />
                <p className="text-xs font-medium text-[#0B2340]/70">
                  All department leave requests are up to date.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {pendingTeacherLeaves.slice(0, 3).map((l) => (
                  <div
                    key={l.id}
                    onClick={() => onNavigate('teacher_leaves')}
                    className="cursor-pointer p-3 rounded-xl border border-[#7EB5E4]/45 bg-[#E6F0FA]/40 hover:bg-[#E6F0FA]/75 transition-colors flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#0B2340] truncate">{l.staff_name}</p>
                      <p className="text-[11px] text-[#0B2340]/65 truncate">
                        {l.leave_type} • {l.start_date} to {l.end_date}
                      </p>
                    </div>
                    <Badge variant="outline" className="text-[10px] bg-white border-[#7EB5E4] text-[#0B2340] shrink-0">
                      Faculty
                    </Badge>
                  </div>
                ))}
                {pendingStudentLeaves.slice(0, 3).map((l) => (
                  <div
                    key={l.id}
                    onClick={() => onNavigate('student_leaves')}
                    className="cursor-pointer p-3 rounded-xl border border-[#1E56A0]/30 bg-[#F7F4EE] hover:bg-[#E6F0FA]/60 transition-colors flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#0B2340] truncate">{l.reason || 'Student Leave'}</p>
                      <p className="text-[11px] text-[#0B2340]/65 truncate">
                        {l.from_date} to {l.to_date}
                      </p>
                    </div>
                    <Badge variant="outline" className="text-[10px] bg-white border-[#1E56A0]/50 text-[#1E56A0] shrink-0">
                      Student
                    </Badge>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* 3. Recent Disciplinary Records */}
        <Card className="rounded-2xl border-[#7EB5E4]/40 bg-white/95 shadow-xs flex flex-col">
          <CardHeader className="pb-3 border-b border-[#E6F0FA] flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-sm font-bold flex items-center gap-2 text-[#0B2340]">
                <span className="w-7 h-7 rounded-lg bg-[#E6F0FA] text-[#0B2340] flex items-center justify-center">
                  <ShieldAlert className="w-4 h-4" />
                </span>
                Recent Disciplinary
              </CardTitle>
              <CardDescription className="text-xs mt-0.5">Latest incidents in {department}</CardDescription>
            </div>
            <Button size="sm" variant="ghost" className="text-xs h-7 text-[#1E56A0] hover:text-[#0B2340] hover:bg-[#E6F0FA]" onClick={() => onNavigate('disciplinary')}>
              Manage
            </Button>
          </CardHeader>
          <CardContent className="p-4 flex-1">
            {recentDisc.length === 0 ? (
              <div className="py-8 text-center space-y-1.5">
                <CheckCircle2 className="w-8 h-8 text-[#1E56A0] mx-auto" />
                <p className="text-xs font-medium text-[#0B2340]/70">
                  No disciplinary records logged for this department.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {recentDisc.slice(0, 5).map((d) => (
                  <div
                    key={d.id}
                    className="flex items-start justify-between gap-3 p-3 rounded-xl border border-[#7EB5E4]/35 bg-[#F7F4EE] hover:bg-[#E6F0FA]/50 transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#0B2340] truncate">{d.student_name}</p>
                      <p className="text-[11px] text-[#0B2340]/75 line-clamp-1">{d.incident}</p>
                      <p className="text-[10px] text-[#0B2340]/55 mt-0.5">
                        {d.incident_date} • {d.class_name}
                      </p>
                    </div>
                    <Badge
                      variant="outline"
                      className={`shrink-0 text-[10px] ${
                        d.status === 'Resolved'
                          ? 'bg-[#E6F0FA] text-[#0B2340] border-[#7EB5E4]'
                          : 'bg-[#1E56A0]/15 text-[#0B2340] border-[#1E56A0]/40'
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
