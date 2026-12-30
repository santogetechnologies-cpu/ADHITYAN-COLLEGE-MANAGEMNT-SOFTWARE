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
      iconBg: 'from-[#5B1A03] to-[#EE7022]',
      ring: 'hover:border-[#EE7022]/60',
      tab: 'students',
    },
    {
      label: 'Faculty Members',
      value: stats.totalTeachers,
      sub: 'Assigned department staff',
      icon: Users,
      iconBg: 'from-[#EE7022] to-[#FFC15C]',
      ring: 'hover:border-[#FFC15C]',
      tab: 'teachers',
    },
    {
      label: 'Teacher Leaves',
      value: stats.pendingTeacherLeaves,
      sub: 'Awaiting HOD review',
      icon: CalendarClock,
      iconBg: 'from-[#FFC15C] to-[#EE7022]',
      ring: 'hover:border-[#EE7022]/60',
      tab: 'teacher_leaves',
    },
    {
      label: 'Student Leaves',
      value: stats.pendingStudentLeaves,
      sub: 'Pending approval',
      icon: CalendarCheck,
      iconBg: 'from-[#5B1A03] to-[#993510]',
      ring: 'hover:border-[#5B1A03]/50',
      tab: 'student_leaves',
    },
    {
      label: 'Dept Attendance',
      value: `${stats.departmentAttendancePct}%`,
      sub: 'Recorded session average',
      icon: ClipboardCheck,
      iconBg: 'from-[#993510] to-[#EE7022]',
      ring: 'hover:border-[#EE7022]/60',
      tab: 'attendance',
    },
    {
      label: 'Low Attendance',
      value: stats.lowAttendanceCount,
      sub: 'Below 75% threshold',
      icon: AlertTriangle,
      iconBg: 'from-[#5B1A03] to-[#c94a16]',
      ring: 'hover:border-[#5B1A03]/55',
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
        <Card className="relative overflow-hidden border-0 bg-gradient-to-br from-[#431202] via-[#5B1A03] to-[#993510] text-white shadow-lg rounded-2xl">
          <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-[#FFC15C]/25 blur-3xl" />
          <div className="pointer-events-none absolute -left-12 -bottom-16 h-48 w-48 rounded-full bg-[#EE7022]/25 blur-3xl" />

          <CardContent className="relative z-10 p-5 sm:p-7 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="flex items-start gap-4">
              <div className="w-13 h-13 sm:w-14 sm:h-14 rounded-2xl bg-gradient-to-br from-[#FFC15C] to-[#EE7022] text-[#5B1A03] flex items-center justify-center shrink-0 shadow-md p-3">
                <Building2 className="w-7 h-7" />
              </div>
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 flex-wrap">
                  <Badge className="bg-[#FFC15C]/20 text-[#FFF4D2] border border-[#FFC15C]/40 text-[11px] font-semibold">
                    <Sparkles className="w-3 h-3 mr-1 text-[#FFC15C]" /> Department Command Desk
                  </Badge>
                  <Badge className="bg-white/10 text-[#FFF4D2] border border-white/20 text-[11px]">
                    {department}
                  </Badge>
                </div>
                <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white">
                  Department Overview
                </h2>
                <p className="text-xs sm:text-sm text-[#FFF4D2]/80 max-w-2xl">
                  Live academic, attendance, leave approval, and disciplinary insights scoped exclusively to{' '}
                  <span className="font-semibold text-white">{department}</span>.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap sm:flex-nowrap items-center gap-3 shrink-0">
              {/* SVG Attendance Health Ring */}
              <div className="flex items-center gap-3 bg-white/10 backdrop-blur-md border border-[#FFC15C]/30 rounded-2xl px-4 py-2.5">
                <svg className="w-11 h-11 -rotate-90 shrink-0" viewBox="0 0 36 36" aria-hidden="true">
                  <circle
                    cx="18"
                    cy="18"
                    r="15"
                    fill="none"
                    stroke="rgba(255,244,210,0.22)"
                    strokeWidth="3.5"
                  />
                  <circle
                    cx="18"
                    cy="18"
                    r="15"
                    fill="none"
                    stroke={attendancePct >= 75 ? '#FFC15C' : '#EE7022'}
                    strokeWidth="3.5"
                    strokeLinecap="round"
                    strokeDasharray={`${attendancePct * 0.942} 100`}
                  />
                </svg>
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-[#FFC15C] font-semibold">Attendance</p>
                  <p className="text-lg font-extrabold text-white leading-tight">{attendancePct}%</p>
                </div>
              </div>

              <Button
                size="sm"
                className="bg-[#FFC15C] text-[#5B1A03] hover:bg-[#FFF4D2] font-bold h-10 px-4 rounded-xl shadow-sm"
                onClick={() => onNavigate('reports')}
              >
                <FileBarChart2 className="w-4 h-4 mr-1.5 text-[#5B1A03]" />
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
                className={`group cursor-pointer rounded-2xl border-[#FFC15C]/40 bg-white shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md ${k.ring}`}
              >
                <CardContent className="p-4">
                  <div className="flex items-center justify-between mb-3">
                    <div
                      className={`w-10 h-10 rounded-xl bg-gradient-to-br ${k.iconBg} text-[#FFF4D2] flex items-center justify-center shadow-xs transition-transform duration-200 group-hover:scale-105`}
                    >
                      <Icon className="w-5 h-5" />
                    </div>
                    <ArrowRight className="w-4 h-4 text-[#5B1A03]/30 group-hover:text-[#EE7022] transition-colors" />
                  </div>
                  <p className="text-2xl font-extrabold tracking-tight text-[#5B1A03]">{k.value}</p>
                  <p className="text-xs font-semibold text-[#5B1A03]/85 mt-0.5">{k.label}</p>
                  <p className="text-[11px] text-[#5B1A03]/55 mt-0.5">{k.sub}</p>
                </CardContent>
              </Card>
            </motion.div>
          );
        })}
      </div>

      {/* Main Detail Panels */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* 1. Low Attendance Watchlist */}
        <Card className="rounded-2xl border-[#FFC15C]/40 bg-white/95 shadow-xs flex flex-col">
          <CardHeader className="pb-3 border-b border-[#FFF4D2] flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-sm font-bold flex items-center gap-2 text-[#5B1A03]">
                <span className="w-7 h-7 rounded-lg bg-[#FFF4D2] text-[#EE7022] flex items-center justify-center">
                  <AlertTriangle className="w-4 h-4" />
                </span>
                Low Attendance (&lt; 75%)
              </CardTitle>
              <CardDescription className="text-xs mt-0.5">Students requiring follow-up</CardDescription>
            </div>
            <Button size="sm" variant="ghost" className="text-xs h-7 text-[#EE7022] hover:text-[#5B1A03] hover:bg-[#FFF4D2]" onClick={() => onNavigate('attendance')}>
              View All
            </Button>
          </CardHeader>
          <CardContent className="p-4 flex-1">
            {lowAttendance.length === 0 ? (
              <div className="py-8 text-center space-y-1.5">
                <CheckCircle2 className="w-8 h-8 text-[#EE7022] mx-auto" />
                <p className="text-xs font-medium text-[#5B1A03]/70">
                  No students below 75% attendance in recorded sessions.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {lowAttendance.slice(0, 5).map((s) => (
                  <div
                    key={s.id}
                    className="p-3 rounded-xl border border-[#FFC15C]/35 bg-[#fffaf2] hover:bg-[#FFF4D2]/50 transition-colors space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[#5B1A03] truncate">{s.name}</p>
                        <p className="text-[11px] text-[#5B1A03]/65 truncate">
                          {s.student_id || 'ID N/A'} • {s.class_name || `Semester ${s.semester || 1}`}
                        </p>
                      </div>
                      <Badge className="bg-[#5B1A03] text-[#FFF4D2] border-0 text-[11px] shrink-0">
                        {s.percentage}%
                      </Badge>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-[#FFF4D2] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#5B1A03] to-[#EE7022]"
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
        <Card className="rounded-2xl border-[#FFC15C]/40 bg-white/95 shadow-xs flex flex-col">
          <CardHeader className="pb-3 border-b border-[#FFF4D2] flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-sm font-bold flex items-center gap-2 text-[#5B1A03]">
                <span className="w-7 h-7 rounded-lg bg-[#FFF4D2] text-[#5B1A03] flex items-center justify-center">
                  <CalendarClock className="w-4 h-4" />
                </span>
                Pending Leave Queue
              </CardTitle>
              <CardDescription className="text-xs mt-0.5">Faculty &amp; student requests</CardDescription>
            </div>
            <Button size="sm" variant="ghost" className="text-xs h-7 text-[#EE7022] hover:text-[#5B1A03] hover:bg-[#FFF4D2]" onClick={() => onNavigate('teacher_leaves')}>
              Review
            </Button>
          </CardHeader>
          <CardContent className="p-4 flex-1">
            {pendingTeacherLeaves.length === 0 && pendingStudentLeaves.length === 0 ? (
              <div className="py-8 text-center space-y-1.5">
                <CheckCircle2 className="w-8 h-8 text-[#EE7022] mx-auto" />
                <p className="text-xs font-medium text-[#5B1A03]/70">
                  All department leave requests are up to date.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {pendingTeacherLeaves.slice(0, 3).map((l) => (
                  <div
                    key={l.id}
                    onClick={() => onNavigate('teacher_leaves')}
                    className="cursor-pointer p-3 rounded-xl border border-[#FFC15C]/45 bg-[#FFF4D2]/40 hover:bg-[#FFF4D2]/75 transition-colors flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#5B1A03] truncate">{l.staff_name}</p>
                      <p className="text-[11px] text-[#5B1A03]/65 truncate">
                        {l.leave_type} • {l.start_date} to {l.end_date}
                      </p>
                    </div>
                    <Badge variant="outline" className="text-[10px] bg-white border-[#FFC15C] text-[#5B1A03] shrink-0">
                      Faculty
                    </Badge>
                  </div>
                ))}
                {pendingStudentLeaves.slice(0, 3).map((l) => (
                  <div
                    key={l.id}
                    onClick={() => onNavigate('student_leaves')}
                    className="cursor-pointer p-3 rounded-xl border border-[#EE7022]/30 bg-[#fffaf2] hover:bg-[#FFF4D2]/60 transition-colors flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#5B1A03] truncate">{l.reason || 'Student Leave'}</p>
                      <p className="text-[11px] text-[#5B1A03]/65 truncate">
                        {l.from_date} to {l.to_date}
                      </p>
                    </div>
                    <Badge variant="outline" className="text-[10px] bg-white border-[#EE7022]/50 text-[#EE7022] shrink-0">
                      Student
                    </Badge>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* 3. Recent Disciplinary Records */}
        <Card className="rounded-2xl border-[#FFC15C]/40 bg-white/95 shadow-xs flex flex-col">
          <CardHeader className="pb-3 border-b border-[#FFF4D2] flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-sm font-bold flex items-center gap-2 text-[#5B1A03]">
                <span className="w-7 h-7 rounded-lg bg-[#FFF4D2] text-[#5B1A03] flex items-center justify-center">
                  <ShieldAlert className="w-4 h-4" />
                </span>
                Recent Disciplinary
              </CardTitle>
              <CardDescription className="text-xs mt-0.5">Latest incidents in {department}</CardDescription>
            </div>
            <Button size="sm" variant="ghost" className="text-xs h-7 text-[#EE7022] hover:text-[#5B1A03] hover:bg-[#FFF4D2]" onClick={() => onNavigate('disciplinary')}>
              Manage
            </Button>
          </CardHeader>
          <CardContent className="p-4 flex-1">
            {recentDisc.length === 0 ? (
              <div className="py-8 text-center space-y-1.5">
                <CheckCircle2 className="w-8 h-8 text-[#EE7022] mx-auto" />
                <p className="text-xs font-medium text-[#5B1A03]/70">
                  No disciplinary records logged for this department.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {recentDisc.slice(0, 5).map((d) => (
                  <div
                    key={d.id}
                    className="flex items-start justify-between gap-3 p-3 rounded-xl border border-[#FFC15C]/35 bg-[#fffaf2] hover:bg-[#FFF4D2]/50 transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#5B1A03] truncate">{d.student_name}</p>
                      <p className="text-[11px] text-[#5B1A03]/75 line-clamp-1">{d.incident}</p>
                      <p className="text-[10px] text-[#5B1A03]/55 mt-0.5">
                        {d.incident_date} • {d.class_name}
                      </p>
                    </div>
                    <Badge
                      variant="outline"
                      className={`shrink-0 text-[10px] ${
                        d.status === 'Resolved'
                          ? 'bg-[#FFF4D2] text-[#5B1A03] border-[#FFC15C]'
                          : 'bg-[#EE7022]/15 text-[#5B1A03] border-[#EE7022]/40'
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
