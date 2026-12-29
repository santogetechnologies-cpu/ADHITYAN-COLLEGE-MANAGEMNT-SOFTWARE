import React from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { 
  Users, 
  GraduationCap, 
  Building2, 
  Clock, 
  TrendingUp, 
  ShieldCheck, 
  UserCheck, 
  Calendar, 
  Megaphone,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronRight,
  BookOpen,
  Award
} from 'lucide-react';
import { PrincipalView } from '../PrincipalSidebar';
import { 
  Department, 
  Profile, 
  AdmissionApplication, 
  StaffLeaveApplication, 
  ScholarshipApplication,
  Certificate,
  InstitutionalBroadcast,
  CalendarEvent
} from '@/types/database.types';

interface OverviewModuleProps {
  onNavigate: (view: PrincipalView) => void;
  students: Profile[];
  faculty: Profile[];
  departments: Department[];
  admissions: AdmissionApplication[];
  leaves: StaffLeaveApplication[];
  scholarships: ScholarshipApplication[];
  certificates: Certificate[];
  broadcasts: InstitutionalBroadcast[];
  events: CalendarEvent[];
  attendanceMetrics: { rate: number; totalRecords: number; presentRecords: number };
  onOpenBroadcastModal: () => void;
}

export function OverviewModule({
  onNavigate,
  students,
  faculty,
  departments,
  admissions,
  leaves,
  scholarships,
  certificates,
  broadcasts,
  events,
  attendanceMetrics,
  onOpenBroadcastModal
}: OverviewModuleProps) {
  const pendingLeaves = leaves.filter(l => l.status === 'Pending_HOD' || l.status === 'Pending_Principal' || (l.status as string) === 'Submitted');
  const pendingScholarships = scholarships.filter(s => s.status === 'Submitted' || s.status === 'Recommended_HOD');
  const pendingAdmissions = admissions.filter(a => a.status === 'Submitted' || a.status === 'Under Review');
  const pendingCertificates = certificates.filter(c => c.status === 'Pending');
  const totalPendingApprovals = pendingLeaves.length + pendingScholarships.length + pendingAdmissions.length + pendingCertificates.length;

  const approvedAdmissionsCount = admissions.filter(a => a.status === 'Approved').length;

  return (
    <div className="space-y-6">
      {/* -------------------------------------------------------------------- */}
      {/* 1. SUMMARY STATISTICS (8 CORE KPI METRICS)                           */}
      {/* -------------------------------------------------------------------- */}
      <div className="w-full">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-xs sm:text-sm font-extrabold text-[#002855] uppercase tracking-[0.14em] flex items-center gap-2">
            <span className="h-4 w-1 rounded-full bg-gradient-to-b from-[#002855] to-sky-500 inline-block" />
            Institutional Vital Metrics
          </h2>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {[
            {
              key: 'students',
              label: 'Total Students',
              value: students.length,
              sub: 'Enrolled Paramedical',
              valueCls: 'text-slate-900 group-hover:text-blue-700',
              icon: Users,
              iconBg: 'bg-blue-50 text-blue-600 group-hover:bg-blue-600 group-hover:text-white',
              bar: 'from-blue-500 via-sky-500 to-cyan-400',
              borderHover: 'hover:border-blue-300',
              shadowHover: 'hover:shadow-[0_14px_28px_-10px_rgba(37,99,235,0.28)]',
              bgHover: 'hover:bg-gradient-to-br hover:from-white hover:to-blue-50/50',
              target: 'students' as PrincipalView,
            },
            {
              key: 'faculty',
              label: 'Faculty & Staff',
              value: faculty.length,
              sub: 'Teaching & Clinical',
              valueCls: 'text-slate-900 group-hover:text-emerald-700',
              icon: GraduationCap,
              iconBg: 'bg-emerald-50 text-emerald-600 group-hover:bg-emerald-600 group-hover:text-white',
              bar: 'from-emerald-500 via-teal-500 to-green-400',
              borderHover: 'hover:border-emerald-300',
              shadowHover: 'hover:shadow-[0_14px_28px_-10px_rgba(5,150,105,0.28)]',
              bgHover: 'hover:bg-gradient-to-br hover:from-white hover:to-emerald-50/50',
              target: 'faculty' as PrincipalView,
            },
            {
              key: 'departments',
              label: 'Departments',
              value: departments.length,
              sub: 'Academic Programs',
              valueCls: 'text-slate-900 group-hover:text-purple-700',
              icon: Building2,
              iconBg: 'bg-purple-50 text-purple-600 group-hover:bg-purple-600 group-hover:text-white',
              bar: 'from-purple-500 via-violet-500 to-fuchsia-400',
              borderHover: 'hover:border-purple-300',
              shadowHover: 'hover:shadow-[0_14px_28px_-10px_rgba(147,51,234,0.28)]',
              bgHover: 'hover:bg-gradient-to-br hover:from-white hover:to-purple-50/50',
              target: 'departments' as PrincipalView,
            },
            {
              key: 'student-attendance',
              label: 'Student Attendance',
              value: attendanceMetrics.totalRecords > 0 ? `${attendanceMetrics.rate}%` : '0.0%',
              sub: attendanceMetrics.totalRecords > 0 ? `${attendanceMetrics.presentRecords} of ${attendanceMetrics.totalRecords} sessions` : 'No sessions logged',
              valueCls: 'text-slate-900 group-hover:text-indigo-700',
              icon: Clock,
              iconBg: 'bg-indigo-50 text-indigo-600 group-hover:bg-indigo-600 group-hover:text-white',
              bar: 'from-indigo-500 via-blue-500 to-sky-400',
              borderHover: 'hover:border-indigo-300',
              shadowHover: 'hover:shadow-[0_14px_28px_-10px_rgba(79,70,229,0.28)]',
              bgHover: 'hover:bg-gradient-to-br hover:from-white hover:to-indigo-50/50',
              target: 'attendance' as PrincipalView,
            },
            {
              key: 'faculty-duty',
              label: 'Faculty On Duty',
              value: faculty.length > 0 ? `${Math.max(0, faculty.length - pendingLeaves.length)} / ${faculty.length}` : '0 / 0',
              sub: pendingLeaves.length > 0 ? `${pendingLeaves.length} on leave review` : 'All faculty active',
              valueCls: 'text-slate-900 group-hover:text-teal-700',
              icon: TrendingUp,
              iconBg: 'bg-teal-50 text-teal-600 group-hover:bg-teal-600 group-hover:text-white',
              bar: 'from-teal-500 via-cyan-500 to-emerald-400',
              borderHover: 'hover:border-teal-300',
              shadowHover: 'hover:shadow-[0_14px_28px_-10px_rgba(13,148,136,0.28)]',
              bgHover: 'hover:bg-gradient-to-br hover:from-white hover:to-teal-50/50',
              target: 'attendance' as PrincipalView,
            },
            {
              key: 'approvals',
              label: 'Pending Approvals',
              value: totalPendingApprovals,
              sub: 'Requires executive sanction',
              valueCls: 'text-amber-700 group-hover:text-amber-800',
              icon: ShieldCheck,
              iconBg: 'bg-amber-50 text-amber-600 group-hover:bg-amber-500 group-hover:text-white',
              bar: 'from-amber-500 via-orange-400 to-yellow-400',
              borderHover: 'hover:border-amber-300',
              shadowHover: 'hover:shadow-[0_14px_28px_-10px_rgba(245,158,11,0.32)]',
              bgHover: 'hover:bg-gradient-to-br hover:from-white hover:to-amber-50/60',
              target: 'approvals' as PrincipalView,
            },
            {
              key: 'admissions',
              label: 'Admissions',
              value: admissions.length,
              sub: `${approvedAdmissionsCount} approved candidates`,
              valueCls: 'text-slate-900 group-hover:text-emerald-700',
              icon: UserCheck,
              iconBg: 'bg-emerald-50 text-emerald-600 group-hover:bg-emerald-600 group-hover:text-white',
              bar: 'from-emerald-500 via-lime-500 to-teal-400',
              borderHover: 'hover:border-emerald-300',
              shadowHover: 'hover:shadow-[0_14px_28px_-10px_rgba(16,185,129,0.28)]',
              bgHover: 'hover:bg-gradient-to-br hover:from-white hover:to-emerald-50/50',
              target: 'admissions' as PrincipalView,
            },
            {
              key: 'events',
              label: 'Upcoming Events',
              value: events.length,
              sub: 'Academic & clinical',
              valueCls: 'text-slate-900 group-hover:text-rose-700',
              icon: Calendar,
              iconBg: 'bg-rose-50 text-rose-600 group-hover:bg-rose-600 group-hover:text-white',
              bar: 'from-rose-500 via-pink-500 to-orange-400',
              borderHover: 'hover:border-rose-300',
              shadowHover: 'hover:shadow-[0_14px_28px_-10px_rgba(225,29,72,0.26)]',
              bgHover: 'hover:bg-gradient-to-br hover:from-white hover:to-rose-50/50',
              target: 'events' as PrincipalView,
            },
          ].map((metric) => {
            const Icon = metric.icon;
            return (
              <Card
                key={metric.key}
                onClick={() => onNavigate(metric.target)}
                className={`group relative overflow-hidden rounded-2xl bg-white border border-slate-200/90 shadow-xs cursor-pointer transition-all duration-300 ease-out hover:-translate-y-1.5 active:translate-y-0 ${metric.borderHover} ${metric.shadowHover} ${metric.bgHover}`}
              >
                {/* Sliding top gradient accent revealed on hover */}
                <span
                  aria-hidden="true"
                  className={`absolute inset-x-0 top-0 h-1 bg-gradient-to-r ${metric.bar} origin-left scale-x-0 group-hover:scale-x-100 transition-transform duration-300 ease-out`}
                />
                <CardContent className="p-4 relative z-10">
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-600 group-hover:text-slate-800 transition-colors">
                      {metric.label}
                    </span>
                    <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 transition-all duration-300 group-hover:scale-110 group-hover:-rotate-3 group-hover:shadow-sm ${metric.iconBg}`}>
                      <Icon className="w-[18px] h-[18px]" />
                    </div>
                  </div>
                  <div className={`text-2xl sm:text-[28px] font-black tracking-tight mt-2 transition-colors duration-200 ${metric.valueCls}`}>
                    {metric.value}
                  </div>
                  <div className="mt-1.5 flex items-center justify-between gap-2">
                    <p className="text-[11px] text-slate-500 font-medium truncate">
                      {metric.sub}
                    </p>
                    <ArrowRight className="w-3.5 h-3.5 text-slate-400 opacity-0 -translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 group-hover:text-slate-700 transition-all duration-200 shrink-0" />
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </div>

      {/* -------------------------------------------------------------------- */}
      {/* 2. MAIN DASHBOARD CONTENT GRIDS                                      */}
      {/* -------------------------------------------------------------------- */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
        
        {/* Left Column (2 Cols wide on desktop) */}
        <div className="lg:col-span-2 min-w-0 space-y-5">
          
          {/* Department Performance Overview */}
          <Card className="bg-white border-slate-200 shadow-2xs overflow-hidden">
            <CardHeader className="p-4 pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100">
              <div>
                <CardTitle className="text-sm font-bold text-slate-900">
                  Department Distribution & Student Allocation
                </CardTitle>
                <CardDescription className="text-xs text-muted-foreground">
                  Active programs registered in central database
                </CardDescription>
              </div>
              <Button 
                variant="ghost" 
                size="sm" 
                onClick={() => onNavigate('departments')}
                className="h-7 text-xs text-primary"
              >
                View All <ArrowRight className="w-3.5 h-3.5 ml-1" />
              </Button>
            </CardHeader>
            <CardContent className="p-4">
              {departments.length === 0 ? (
                <div className="py-8 text-center text-xs text-muted-foreground">
                  No academic departments registered.
                </div>
              ) : (
                <div className="space-y-3">
                  {departments.slice(0, 5).map((dept) => {
                    const deptName = (dept.name || '').toLowerCase();
                    const enrolled = students.filter(s => {
                      const d = (s.department || '').toLowerCase();
                      const c = (s.class_name || '').toLowerCase();
                      return d.includes(deptName) || deptName.includes(d) || c.includes(deptName);
                    }).length;
                    const assignedFaculty = faculty.filter(f => {
                      const d = (f.department || '').toLowerCase();
                      const c = (f.assigned_classes || []).map((x: string) => x.toLowerCase());
                      return d.includes(deptName) || deptName.includes(d) || c.some((x: string) => x.includes(deptName));
                    }).length;

                    return (
                      <div key={dept.id} className="p-2.5 rounded-lg border border-slate-100 hover:bg-slate-50 transition-colors flex items-center justify-between text-xs">
                        <div className="min-w-0 pr-3">
                          <p className="font-semibold text-slate-900 truncate">{dept.name}</p>
                          <p className="text-[11px] text-muted-foreground">
                            Code: <span className="font-mono text-slate-700">{dept.code || 'PARAMED'}</span> • Duration: {dept.duration} {dept.duration > 1 ? 'Years' : 'Year'}
                          </p>
                        </div>
                        <div className="flex items-center space-x-3 shrink-0 text-right">
                          <div>
                            <span className="block text-[10px] text-muted-foreground uppercase">Students</span>
                            <span className="font-bold text-slate-900">{enrolled}</span>
                          </div>
                          <div>
                            <span className="block text-[10px] text-muted-foreground uppercase">Faculty</span>
                            <span className="font-bold text-slate-900">{assignedFaculty}</span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Pending Approval Summary */}
          <Card className="bg-white border-slate-200 shadow-2xs overflow-hidden">
            <CardHeader className="p-4 pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100">
              <div className="flex items-center space-x-2">
                <ShieldCheck className="w-4 h-4 text-amber-600" />
                <CardTitle className="text-sm font-bold text-slate-900">
                  Pending Approvals Queue ({totalPendingApprovals})
                </CardTitle>
              </div>
              <Button 
                variant="ghost" 
                size="sm" 
                onClick={() => onNavigate('approvals')}
                className="h-7 text-xs text-primary"
              >
                Approvals Desk <ArrowRight className="w-3.5 h-3.5 ml-1" />
              </Button>
            </CardHeader>
            <CardContent className="p-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
                <div 
                  onClick={() => onNavigate('approvals')}
                  className="p-3 bg-amber-50/60 rounded-xl border border-amber-200/60 cursor-pointer hover:bg-amber-100/50 transition-colors"
                >
                  <span className="text-[11px] font-medium text-amber-800 block">Faculty Leaves</span>
                  <span className="text-xl font-bold text-amber-900">{pendingLeaves.length}</span>
                </div>
                <div 
                  onClick={() => onNavigate('approvals')}
                  className="p-3 bg-emerald-50/60 rounded-xl border border-emerald-200/60 cursor-pointer hover:bg-emerald-100/50 transition-colors"
                >
                  <span className="text-[11px] font-medium text-emerald-800 block">Scholarships</span>
                  <span className="text-xl font-bold text-emerald-900">{pendingScholarships.length}</span>
                </div>
                <div 
                  onClick={() => onNavigate('approvals')}
                  className="p-3 bg-blue-50/60 rounded-xl border border-blue-200/60 cursor-pointer hover:bg-blue-100/50 transition-colors"
                >
                  <span className="text-[11px] font-medium text-blue-800 block">Admissions</span>
                  <span className="text-xl font-bold text-blue-900">{pendingAdmissions.length}</span>
                </div>
                <div 
                  onClick={() => onNavigate('approvals')}
                  className="p-3 bg-purple-50/60 rounded-xl border border-purple-200/60 cursor-pointer hover:bg-purple-100/50 transition-colors"
                >
                  <span className="text-[11px] font-medium text-purple-800 block">Certificates</span>
                  <span className="text-xl font-bold text-purple-900">{pendingCertificates.length}</span>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Recent Campus Announcements */}
          <Card className="bg-white border-slate-200 shadow-2xs overflow-hidden">
            <CardHeader className="p-4 pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100">
              <div className="flex items-center space-x-2 min-w-0">
                <Megaphone className="w-4 h-4 text-blue-600 shrink-0" />
                <CardTitle className="text-sm font-bold text-slate-900 truncate">
                  Recent Official Announcements
                </CardTitle>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <Button 
                  size="sm" 
                  onClick={onOpenBroadcastModal}
                  className="h-7 text-xs bg-primary text-primary-foreground font-medium"
                >
                  New Notice
                </Button>
                <Button 
                  variant="ghost" 
                  size="sm" 
                  onClick={() => onNavigate('announcements')}
                  className="h-7 text-xs text-primary"
                >
                  View All
                </Button>
              </div>
            </CardHeader>
            <CardContent className="p-4 divide-y divide-slate-100">
              {broadcasts.length === 0 ? (
                <div className="py-6 text-center text-xs text-muted-foreground">
                  No official campus announcements published yet.
                </div>
              ) : (
                broadcasts.slice(0, 3).map((b) => (
                  <div key={b.id} className="py-2.5 first:pt-0 last:pb-0 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900">{b.title}</span>
                      <Badge variant="outline" className="text-[10px] px-1.5 py-0 font-medium">
                        {b.target_audience}
                      </Badge>
                    </div>
                    <p className="text-[11px] text-slate-600 line-clamp-2 mt-0.5 leading-relaxed">
                      {b.message}
                    </p>
                    <span className="text-[10px] text-muted-foreground block mt-1">
                      {new Date(b.published_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                    </span>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>

        {/* Right Column (1 Col wide on desktop) */}
        <div className="min-w-0 space-y-5">
          
          {/* Institutional Attendance Summary */}
          <Card className="bg-white border-slate-200 shadow-2xs overflow-hidden">
            <CardHeader className="p-4 pb-3 border-b border-slate-100">
              <CardTitle className="text-sm font-bold text-slate-900">
                Attendance Compliance
              </CardTitle>
              <CardDescription className="text-xs text-muted-foreground">
                Mandatory university 75% examination threshold
              </CardDescription>
            </CardHeader>
            <CardContent className="p-4 space-y-3">
              <div>
                <div className="flex justify-between text-xs font-semibold mb-1">
                  <span>Cumulative Student Attendance</span>
                  <span className="text-slate-900 font-bold">{attendanceMetrics.rate}%</span>
                </div>
                <Progress value={attendanceMetrics.rate} className="h-2" />
              </div>
              <div className="p-2.5 rounded-lg bg-slate-50 text-[11px] text-slate-600 space-y-1">
                <div className="flex justify-between">
                  <span>Conducted Sessions:</span>
                  <strong>{attendanceMetrics.totalRecords}</strong>
                </div>
                <div className="flex justify-between">
                  <span>Present Marks:</span>
                  <strong className="text-emerald-700">{attendanceMetrics.presentRecords}</strong>
                </div>
              </div>
              <Button 
                variant="outline" 
                size="sm" 
                onClick={() => onNavigate('attendance')}
                className="w-full h-8 text-xs font-medium"
              >
                Inspect Attendance Desk
              </Button>
            </CardContent>
          </Card>

          {/* Upcoming College Events */}
          <Card className="bg-white border-slate-200 shadow-2xs overflow-hidden">
            <CardHeader className="p-4 pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100">
              <CardTitle className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                <Calendar className="w-4 h-4 text-rose-600" />
                <span>Upcoming Calendar</span>
              </CardTitle>
              <Button 
                variant="ghost" 
                size="sm" 
                onClick={() => onNavigate('events')}
                className="h-7 text-xs text-primary"
              >
                Full Calendar
              </Button>
            </CardHeader>
            <CardContent className="p-4">
              {events.length === 0 ? (
                <div className="py-6 text-center text-xs text-muted-foreground">
                  No upcoming events scheduled.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {events.slice(0, 4).map((e) => (
                    <div key={e.id} className="p-2 rounded-lg border border-slate-100 text-xs flex items-start gap-2.5">
                      <div className="p-1.5 rounded-md bg-rose-50 text-rose-700 font-bold text-center min-w-9">
                        <span className="block text-[9px] uppercase">{new Date(e.date).toLocaleDateString('en-IN', { month: 'short' })}</span>
                        <span className="text-xs">{new Date(e.date).getDate()}</span>
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold text-slate-900 truncate">{e.title}</p>
                        <p className="text-[10px] text-muted-foreground truncate">
                          {e.time || 'All Day'} • {e.location || 'Campus'}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

        </div>
      </div>
    </div>
  );
}
