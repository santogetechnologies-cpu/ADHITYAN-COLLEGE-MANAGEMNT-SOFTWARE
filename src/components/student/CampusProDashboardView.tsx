import React, { useState } from 'react';
import { InstitutionName } from '@/lib/institution';
import {
  ArrowUpRight,
  CalendarDays,
  Clock,
  CreditCard,
  MapPin,
  Sparkles,
  CheckCircle2,
  BookOpen,
  AlertCircle,
  ChevronRight,
  ChevronDown,
} from 'lucide-react';
import {
  StudentHeroIllustration,
  AttendanceStatSvg,
  AssignmentsStatSvg,
  ExamsStatSvg,
  AcademicProgressStatSvg,
  AiTutorBannerSvg,
  WellbeingSvg,
  TimetableCardSvg,
  BusTransitSvg,
  NoticesCardSvg,
  PerformanceCardSvg,
  UpcomingExamsCardSvg,
  QuickAccessCardSvg,
  EmptyStateAcademicSvg,
  NavAttendanceSvg,
  NavTimetableSvg,
  NavAssignmentsSvg,
  NavFeesSvg,
  NavPerformanceSvg,
  NavStoreSvg,
} from './StudentPortalSvgs';

export interface DashboardViewProps {
  studentName: string;
  studentRoll: string;
  studentDepartment: string;
  studentClass: string;
  classTeacherName?: string | null;
  avatarUrl?: string | null;
  overallGrade: number | null;
  attendanceRate: number | null;
  pendingAssignmentsCount: number;
  upcomingExams: Array<{
    id?: string;
    subject?: string;
    subject_name?: string;
    exam_name?: string;
    title?: string;
    date?: string;
    exam_date?: string;
    time?: string;
    start_time?: string;
    room?: string;
    room_number?: string;
    daysLeft?: number;
  }>;
  pendingFees: number;
  timeInfo: { istTime: string; istDate: string; greeting: string; semester?: string };
  sessionCheckedIn: boolean;
  sessionCheckInTime: string | null;
  submittedMood: string | null;
  subjectScores: Array<{ subject: string; score: number; grade?: string }>;
  recentAnnouncements: Array<{
    id?: string;
    title: string;
    date?: string;
    time?: string;
    category?: string;
    content?: string;
    message?: string;
  }>;
  busInfo: { busNumber: string; driverName: string; routeName: string; status: string };
  onNavigate: (view: string) => void;
  onSubmitSessionMood: (mood: string) => void;
  dailyUpdatesSlot?: React.ReactNode;
}

const WEEK_DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

const MOOD_OPTIONS = [
  { id: 'Focused', label: 'Focused', emoji: '🎯' },
  { id: 'Energized', label: 'Energized', emoji: '⚡' },
  { id: 'Calm', label: 'Calm', emoji: '🌿' },
  { id: 'Tired', label: 'Tired', emoji: '☕' },
  { id: 'Stressed', label: 'Need Help', emoji: '💬' },
];

const AI_QUICK_PROMPTS = ['Summarize Notes', 'Exam Prep', 'Doubt Solver'];

export const CampusProDashboardView: React.FC<DashboardViewProps> = ({
  studentName,
  studentRoll,
  studentDepartment,
  studentClass,
  classTeacherName,
  avatarUrl,
  overallGrade,
  attendanceRate,
  pendingAssignmentsCount,
  upcomingExams,
  pendingFees,
  timeInfo,
  sessionCheckedIn,
  sessionCheckInTime,
  submittedMood,
  subjectScores,
  recentAnnouncements,
  busInfo,
  onNavigate,
  onSubmitSessionMood,
  dailyUpdatesSlot,
}) => {
  const [selectedDay, setSelectedDay] = useState<(typeof WEEK_DAYS)[number]>(() => {
    const dayIdx = new Date().getDay();
    if (dayIdx >= 1 && dayIdx <= 6) return WEEK_DAYS[dayIdx - 1];
    return 'Mon';
  });
  const [expandedNoticeKey, setExpandedNoticeKey] = useState<string | null>(null);

  const firstName = (studentName || 'Student').split(' ')[0];
  const initials = (studentName || 'ST')
    .split(' ')
    .filter(Boolean)
    .map((n) => n[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const numericAttendance =
    typeof attendanceRate === 'number' && !Number.isNaN(attendanceRate)
      ? Math.min(100, Math.max(0, Math.round(attendanceRate)))
      : null;

  const numericGrade =
    typeof overallGrade === 'number' && !Number.isNaN(overallGrade)
      ? Math.min(100, Math.max(0, Math.round(overallGrade)))
      : null;

  const formattedFees = new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(pendingFees || 0);

  const isBusAssigned =
    busInfo &&
    busInfo.status !== 'unassigned' &&
    busInfo.busNumber &&
    busInfo.busNumber !== 'Not Assigned';

  const quickAccessItems = [
    { id: 'attendance', label: 'Attendance', subtitle: 'View register', icon: NavAttendanceSvg },
    { id: 'timetable', label: 'Timetable', subtitle: 'Class schedule', icon: NavTimetableSvg },
    { id: 'assignments', label: 'Assignments', subtitle: `${pendingAssignmentsCount} pending`, icon: NavAssignmentsSvg },
    { id: 'fees', label: 'Fees', subtitle: pendingFees > 0 ? formattedFees : 'All clear', icon: NavFeesSvg },
    { id: 'performance', label: 'Analytics', subtitle: 'Marks & GPA', icon: NavPerformanceSvg },
    { id: 'store', label: 'Campus Store', subtitle: 'Books & gear', icon: NavStoreSvg },
  ];

  const firstExamLabel =
    upcomingExams[0]?.subject_name ||
    upcomingExams[0]?.subject ||
    upcomingExams[0]?.exam_name ||
    upcomingExams[0]?.title ||
    'No exams scheduled';

  return (
    <div className="space-y-5 sm:space-y-6 w-full min-w-0">
      {/* 1. STUDENT WELCOME HERO SECTION */}
      <section className="relative overflow-hidden rounded-2xl bg-white border border-blue-100 shadow-xs p-4 sm:p-6 lg:p-7">
        <div
          aria-hidden="true"
          className="absolute inset-y-0 right-0 w-1/2 bg-gradient-to-l from-[#EFF6FF]/90 via-[#F8FBFF]/60 to-transparent pointer-events-none"
        />

        <div className="relative flex flex-col md:flex-row md:items-center justify-between gap-5">
          <div className="space-y-3.5 max-w-2xl min-w-0">
            {/* Top date & live session pill */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#EFF6FF] border border-blue-200/80 text-[12px] font-bold text-[#0F3774]">
                <CalendarDays className="w-3.5 h-3.5 text-[#1D61E7] shrink-0" />
                <span>{timeInfo.istDate || 'Academic Calendar'}</span>
              </span>
              {timeInfo.istTime && (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-50 border border-blue-100 text-[12px] font-semibold text-slate-800">
                  <Clock className="w-3.5 h-3.5 text-[#1D61E7] shrink-0" />
                  <span>{timeInfo.istTime}</span>
                </span>
              )}
              {timeInfo.semester && (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#1D61E7] text-white text-[12px] font-bold">
                  {timeInfo.semester}
                </span>
              )}
            </div>

            {/* Greeting + Avatar + Student Academic Identity */}
            <div className="flex items-center gap-3.5 sm:gap-4 min-w-0">
              {avatarUrl ? (
                <img
                  src={avatarUrl}
                  alt={studentName}
                  className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl object-cover border-2 border-[#1D61E7]/20 shadow-xs shrink-0"
                />
              ) : (
                <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-[#1D61E7] text-white text-xl font-extrabold flex items-center justify-center shadow-sm shrink-0">
                  {initials}
                </div>
              )}

              <div className="min-w-0">
                <p className="text-[12.5px] sm:text-[13px] font-bold text-[#1D61E7] uppercase tracking-wide">
                  {timeInfo.greeting || 'Welcome back'}
                </p>
                <h1 className="text-xl sm:text-2xl lg:text-3xl font-extrabold text-slate-900 tracking-tight leading-snug break-words">
                  {firstName}
                </h1>
              </div>
            </div>

            {/* Clean metadata chips */}
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#F4F8FE] border border-blue-100 text-[12px] sm:text-[12.5px] font-semibold text-slate-800">
                <span className="text-slate-600 font-medium">Roll ID:</span>
                <span className="font-bold text-[#0F3774]">{studentRoll || 'Not Assigned'}</span>
              </div>
              <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#F4F8FE] border border-blue-100 text-[12px] sm:text-[12.5px] font-semibold text-slate-800">
                <span className="text-slate-600 font-medium">Department:</span>
                <span className="font-bold text-slate-900">{studentDepartment || 'General'}</span>
              </div>
              <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#F4F8FE] border border-blue-100 text-[12px] sm:text-[12.5px] font-semibold text-slate-800">
                <span className="text-slate-600 font-medium">Course:</span>
                <span className="font-bold text-slate-900">{studentClass || 'Current Batch'}</span>
              </div>
              {classTeacherName && (
                <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-[12px] sm:text-[12.5px] font-semibold text-emerald-900">
                  <span className="text-emerald-700 font-medium">Class Teacher:</span>
                  <span className="font-bold">{classTeacherName}</span>
                </div>
              )}
            </div>
          </div>

          {/* Right Custom SVG Academic Illustration */}
          <div className="hidden md:flex items-center justify-center shrink-0 pr-2">
            <StudentHeroIllustration className="w-40 h-32 lg:w-44 lg:h-36" />
          </div>
        </div>
      </section>

      {/* Pending Fees Action Alert (only shown when pendingFees > 0) */}
      {pendingFees > 0 && (
        <div className="rounded-2xl bg-[#EFF6FF] border border-blue-200 px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#1D61E7] text-white flex items-center justify-center shrink-0">
              <CreditCard className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-[14px] font-bold text-slate-900">
                Pending Fee Balance: <span className="text-[#1D61E7]">{formattedFees}</span>
              </p>
              <p className="text-[12.5px] font-medium text-slate-700">
                Complete your semester fee payment to avoid late surcharges.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('fees')}
            className="min-h-[42px] touch-manipulation inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#1D61E7] hover:bg-[#0F3774] text-white text-[13px] font-bold transition-colors shrink-0"
          >
            <span>Pay Fees Now</span>
            <ArrowUpRight className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* 2. FOUR CORE STATISTICS CARDS */}
      <section aria-label="Academic statistics" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* Attendance Card */}
        <button
          type="button"
          onClick={() => onNavigate('attendance')}
          className="group touch-manipulation text-left bg-white rounded-2xl border border-blue-100 p-5 shadow-xs hover:border-[#1D61E7] hover:-translate-y-0.5 hover:shadow-md transition-all duration-200 min-w-0"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[12px] font-bold uppercase tracking-wider text-slate-600">
                Attendance
              </p>
              <p className="mt-1.5 text-2xl sm:text-3xl font-extrabold text-slate-900 truncate">
                {numericAttendance !== null ? `${numericAttendance}%` : 'Not Recorded'}
              </p>
            </div>
            <AttendanceStatSvg percentage={numericAttendance} className="w-12 h-12 shrink-0 group-hover:scale-105 transition-transform" />
          </div>
          <div className="mt-4">
            <div className="w-full h-2 rounded-full bg-blue-50 overflow-hidden">
              <div
                className="h-full rounded-full bg-[#1D61E7] transition-all duration-500"
                style={{ width: `${numericAttendance ?? 0}%` }}
              />
            </div>
            <div className="mt-2.5 flex items-center justify-between gap-2 text-[12px] font-semibold">
              <span className={numericAttendance !== null && numericAttendance < 75 ? 'text-amber-700' : 'text-[#1D61E7]'}>
                {numericAttendance === null
                  ? 'Awaiting attendance logs'
                  : numericAttendance >= 75
                  ? 'Meets 75% requirement'
                  : 'Below 75% threshold'}
              </span>
              <span className="text-slate-800 group-hover:text-[#1D61E7] inline-flex items-center gap-0.5 shrink-0">
                Details <ChevronRight className="w-3.5 h-3.5" />
              </span>
            </div>
          </div>
        </button>

        {/* Pending Assignments Card */}
        <button
          type="button"
          onClick={() => onNavigate('assignments')}
          className="group touch-manipulation text-left bg-white rounded-2xl border border-blue-100 p-5 shadow-xs hover:border-[#1D61E7] hover:-translate-y-0.5 hover:shadow-md transition-all duration-200 min-w-0 flex flex-col justify-between"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[12px] font-bold uppercase tracking-wider text-slate-600">
                Pending Assignments
              </p>
              <p className="mt-1.5 text-2xl sm:text-3xl font-extrabold text-slate-900">
                {pendingAssignmentsCount}
              </p>
            </div>
            <AssignmentsStatSvg className="w-12 h-12 shrink-0 group-hover:scale-105 transition-transform" />
          </div>
          <div className="mt-4 pt-2.5 border-t border-blue-50 flex items-center justify-between gap-2 text-[12px] font-semibold">
            <span className={pendingAssignmentsCount > 0 ? 'text-[#1D61E7]' : 'text-emerald-700'}>
              {pendingAssignmentsCount > 0
                ? `${pendingAssignmentsCount} task${pendingAssignmentsCount === 1 ? '' : 's'} to submit`
                : 'All assignments submitted'}
            </span>
            <span className="text-slate-800 group-hover:text-[#1D61E7] inline-flex items-center gap-0.5 shrink-0">
              Open <ChevronRight className="w-3.5 h-3.5" />
            </span>
          </div>
        </button>

        {/* Upcoming Exams Card */}
        <button
          type="button"
          onClick={() => onNavigate('exams')}
          className="group touch-manipulation text-left bg-white rounded-2xl border border-blue-100 p-5 shadow-xs hover:border-[#1D61E7] hover:-translate-y-0.5 hover:shadow-md transition-all duration-200 min-w-0 flex flex-col justify-between"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[12px] font-bold uppercase tracking-wider text-slate-600">
                Upcoming Exams
              </p>
              <p className="mt-1.5 text-2xl sm:text-3xl font-extrabold text-slate-900">
                {upcomingExams.length}
              </p>
            </div>
            <ExamsStatSvg className="w-12 h-12 shrink-0 group-hover:scale-105 transition-transform" />
          </div>
          <div className="mt-4 pt-2.5 border-t border-blue-50 flex items-center justify-between gap-2 text-[12px] font-semibold">
            <span className="text-slate-800 truncate">{firstExamLabel}</span>
            <span className="text-slate-800 group-hover:text-[#1D61E7] inline-flex items-center gap-0.5 shrink-0">
              Schedule <ChevronRight className="w-3.5 h-3.5" />
            </span>
          </div>
        </button>

        {/* Academic Progress Card */}
        <button
          type="button"
          onClick={() => onNavigate('performance')}
          className="group touch-manipulation text-left bg-white rounded-2xl border border-blue-100 p-5 shadow-xs hover:border-[#1D61E7] hover:-translate-y-0.5 hover:shadow-md transition-all duration-200 min-w-0"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[12px] font-bold uppercase tracking-wider text-slate-600">
                Academic Progress
              </p>
              <p className="mt-1.5 text-2xl sm:text-3xl font-extrabold text-slate-900 truncate">
                {numericGrade !== null ? `${numericGrade}%` : 'Awaiting Marks'}
              </p>
            </div>
            <AcademicProgressStatSvg className="w-12 h-12 shrink-0 group-hover:scale-105 transition-transform" />
          </div>
          <div className="mt-4">
            <div className="w-full h-2 rounded-full bg-blue-50 overflow-hidden">
              <div
                className="h-full rounded-full bg-[#0F3774] transition-all duration-500"
                style={{ width: `${numericGrade ?? 0}%` }}
              />
            </div>
            <div className="mt-2.5 flex items-center justify-between gap-2 text-[12px] font-semibold">
              <span className="text-[#1D61E7] truncate">
                {subjectScores.length > 0
                  ? `${subjectScores.length} subject${subjectScores.length === 1 ? '' : 's'} evaluated`
                  : 'Evaluations pending'}
              </span>
              <span className="text-slate-800 group-hover:text-[#1D61E7] inline-flex items-center gap-0.5 shrink-0">
                Report <ChevronRight className="w-3.5 h-3.5" />
              </span>
            </div>
          </div>
        </button>
      </section>

      {/* 3. PRIMARY WORKSPACE ROW: WEEKLY TIMETABLE + AI ASSISTANT + WELLBEING */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Weekly Class Timetable */}
        <div className="lg:col-span-7 min-w-0 bg-white rounded-2xl border border-blue-100 shadow-xs p-5 flex flex-col justify-between">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div className="flex items-center gap-3 min-w-0">
                <TimetableCardSvg className="w-11 h-11 shrink-0" />
                <div className="min-w-0">
                  <h2 className="text-[16px] font-extrabold text-slate-900">Weekly Class Timetable</h2>
                  <p className="text-[12.5px] font-medium text-slate-600">
                    Select a day to preview or open your full class schedule
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('timetable')}
                className="min-h-[38px] touch-manipulation inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#EFF6FF] hover:bg-[#1D61E7] text-[#1D61E7] hover:text-white text-[12.5px] font-bold transition-colors shrink-0"
              >
                <span>Full Timetable</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-6 gap-1.5 mb-4">
              {WEEK_DAYS.map((day) => {
                const active = selectedDay === day;
                return (
                  <button
                    key={day}
                    type="button"
                    onClick={() => setSelectedDay(day)}
                    className={`min-h-[40px] touch-manipulation py-2 rounded-xl text-[12.5px] font-bold transition-all ${
                      active
                        ? 'bg-[#1D61E7] text-white shadow-xs'
                        : 'bg-[#F4F8FE] text-slate-800 hover:bg-blue-100/70 hover:text-[#0F3774]'
                    }`}
                  >
                    {day}
                  </button>
                );
              })}
            </div>

            <div className="rounded-xl bg-[#F4F8FE] border border-blue-100 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                <div className="w-9 h-9 rounded-lg bg-white border border-blue-100 flex items-center justify-center text-[#1D61E7] shrink-0">
                  <BookOpen className="w-4.5 h-4.5" />
                </div>
                <div className="min-w-0">
                  <p className="text-[13.5px] font-bold text-slate-900">
                    {selectedDay} Academic Schedule &bull; {studentClass || 'Regular Classes'}
                  </p>
                  <p className="text-[12px] font-medium text-slate-700 mt-0.5">
                    View period timings, assigned faculty, and classroom numbers for {selectedDay}.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('timetable')}
                className="min-h-[40px] touch-manipulation px-3.5 py-2 rounded-xl bg-white border border-blue-200 text-[#0F3774] hover:border-[#1D61E7] hover:text-[#1D61E7] text-[12.5px] font-bold transition-colors shrink-0"
              >
                View Periods
              </button>
            </div>
          </div>
        </div>

        {/* AI Assistant + Wellbeing Stack */}
        <div className="lg:col-span-5 min-w-0 flex flex-col gap-5">
          {/* AI Assistant Card */}
          <div className="bg-white rounded-2xl border border-blue-100 shadow-xs p-5 hover:border-[#1D61E7] transition-colors">
            <div className="flex items-center justify-between gap-3.5">
              <div className="flex items-center gap-3.5 min-w-0">
                <AiTutorBannerSvg className="w-13 h-13 sm:w-14 sm:h-14 shrink-0" />
                <div className="min-w-0">
                  <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#EFF6FF] text-[#1D61E7] text-[10.5px] font-bold uppercase tracking-wider mb-1">
                    <Sparkles className="w-3 h-3" />
                    AI Study Assistant
                  </div>
                  <h2 className="text-[15.5px] font-extrabold text-slate-900 truncate">
                    Need help with a topic?
                  </h2>
                  <p className="text-[12px] font-medium text-slate-600 line-clamp-2">
                    Ask questions, summarize lecture notes, or practice exam problems.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('learning')}
                className="min-h-[40px] touch-manipulation px-4 py-2 rounded-xl bg-[#1D61E7] hover:bg-[#0F3774] text-white text-[13px] font-bold transition-colors shrink-0"
              >
                Launch
              </button>
            </div>

            <div className="mt-3.5 pt-3 border-t border-blue-50 flex flex-wrap gap-1.5">
              {AI_QUICK_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => onNavigate('learning')}
                  className="px-2.5 py-1 rounded-lg bg-[#F4F8FE] border border-blue-100 text-[11.5px] font-semibold text-[#0F3774] hover:bg-[#EFF6FF] hover:border-[#1D61E7] transition-colors"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>

          {/* Student Wellbeing / Mood Check-in */}
          <div className="bg-white rounded-2xl border border-blue-100 shadow-xs p-5">
            <div className="flex items-center justify-between gap-3 mb-3">
              <div className="flex items-center gap-3 min-w-0">
                <WellbeingSvg className="w-10 h-10 shrink-0" />
                <div className="min-w-0">
                  <h2 className="text-[15.5px] font-extrabold text-slate-900">
                    Student Wellbeing Check-in
                  </h2>
                  <p className="text-[12px] font-medium text-slate-600 truncate">
                    {sessionCheckedIn && submittedMood
                      ? `Checked in as ${submittedMood}${sessionCheckInTime ? ` at ${sessionCheckInTime}` : ''}`
                      : 'How are you feeling for today’s academic session?'}
                  </p>
                </div>
              </div>
              {sessionCheckedIn && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-bold shrink-0">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Recorded
                </span>
              )}
            </div>

            <div className="grid grid-cols-5 gap-1.5">
              {MOOD_OPTIONS.map((mood) => {
                const isSelected = submittedMood === mood.id;
                return (
                  <button
                    key={mood.id}
                    type="button"
                    onClick={() => onSubmitSessionMood(mood.id)}
                    className={`min-h-[54px] touch-manipulation flex flex-col items-center justify-center py-2 px-1 rounded-xl border text-center transition-all active:scale-95 ${
                      isSelected
                        ? 'bg-[#1D61E7] border-[#1D61E7] text-white shadow-xs'
                        : 'bg-[#F4F8FE] border-blue-100 text-slate-900 hover:border-[#1D61E7] hover:bg-[#EFF6FF]'
                    }`}
                  >
                    <span className="text-base leading-none">{mood.emoji}</span>
                    <span className="mt-1 text-[10.5px] font-bold truncate max-w-full">
                      {mood.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* 4. ACADEMICS & QUICK ACCESS ROW: PERFORMANCE ANALYTICS + UPCOMING EXAMS + QUICK ACCESS */}
      <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-5">
        {/* Performance Analytics */}
        <div className="md:col-span-1 lg:col-span-5 min-w-0 bg-white rounded-2xl border border-blue-100 shadow-xs p-5">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div className="flex items-center gap-3 min-w-0">
              <PerformanceCardSvg className="w-11 h-11 shrink-0" />
              <div className="min-w-0">
                <h2 className="text-[16px] font-extrabold text-slate-900">Performance Analytics</h2>
                <p className="text-[12px] font-medium text-slate-600">Subject-wise score summary</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('performance')}
              className="text-[12.5px] font-bold text-[#1D61E7] hover:text-[#0F3774] inline-flex items-center gap-0.5 shrink-0"
            >
              Details <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {subjectScores.length > 0 ? (
            <div className="space-y-2.5">
              {subjectScores.slice(0, 5).map((item, idx) => {
                const score = Math.min(100, Math.max(0, Math.round(item.score)));
                return (
                  <button
                    key={`${item.subject}-${idx}`}
                    type="button"
                    onClick={() => onNavigate('performance')}
                    className="w-full text-left p-2.5 rounded-xl bg-[#F8FBFF] border border-blue-100/80 hover:border-[#1D61E7] hover:bg-[#EFF6FF] transition-all space-y-1.5"
                  >
                    <div className="flex items-center justify-between text-[12.5px] gap-2">
                      <span className="font-bold text-slate-900 truncate">{item.subject}</span>
                      <span className="font-extrabold text-[#0F3774] shrink-0">
                        {score}%{item.grade ? ` (${item.grade})` : ''}
                      </span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-blue-100/70 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#1D61E7] transition-all duration-500"
                        style={{ width: `${score}%` }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="rounded-xl bg-[#F4F8FE] border border-blue-100 p-5 text-center flex flex-col items-center">
              <EmptyStateAcademicSvg className="w-12 h-12 mb-2" />
              <p className="text-[13.5px] font-bold text-slate-900">No marks published yet</p>
              <p className="text-[12px] font-medium text-slate-600 mt-1">
                Subject scores will appear here once internal or semester results are uploaded.
              </p>
            </div>
          )}
        </div>

        {/* Upcoming Exams */}
        <div className="md:col-span-1 lg:col-span-4 min-w-0 bg-white rounded-2xl border border-blue-100 shadow-xs p-5">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div className="flex items-center gap-3 min-w-0">
              <UpcomingExamsCardSvg className="w-11 h-11 shrink-0" />
              <div className="min-w-0">
                <h2 className="text-[16px] font-extrabold text-slate-900">Upcoming Exams</h2>
                <p className="text-[12px] font-medium text-slate-600">Scheduled assessments</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('exams')}
              className="text-[12.5px] font-bold text-[#1D61E7] hover:text-[#0F3774] inline-flex items-center gap-0.5 shrink-0"
            >
              View All <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {upcomingExams.length > 0 ? (
            <div className="space-y-2.5">
              {upcomingExams.slice(0, 4).map((exam, idx) => {
                const examSubject = exam.subject_name || exam.subject || exam.exam_name || exam.title || 'Scheduled Exam';
                const examDate = exam.exam_date || exam.date || 'Date TBA';
                const examTime = exam.start_time || exam.time;
                const examRoom = exam.room_number || exam.room;

                return (
                  <button
                    key={exam.id || idx}
                    type="button"
                    onClick={() => onNavigate('exams')}
                    className="w-full text-left p-3 rounded-xl bg-[#F4F8FE] border border-blue-100 hover:border-[#1D61E7] hover:bg-[#EFF6FF] transition-all flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-[13px] font-bold text-slate-900 truncate">{examSubject}</p>
                      <p className="text-[11.5px] font-medium text-slate-700 truncate">
                        {examDate}
                        {examTime ? ` • ${examTime}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {typeof exam.daysLeft === 'number' && (
                        <span className="px-2 py-0.5 rounded-md bg-[#1D61E7] text-white text-[10.5px] font-bold">
                          {exam.daysLeft === 0 ? 'Today' : `${exam.daysLeft}d`}
                        </span>
                      )}
                      {examRoom && (
                        <span className="px-2.5 py-1 rounded-lg bg-white border border-blue-200 text-[11px] font-bold text-[#0F3774]">
                          {examRoom}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="rounded-xl bg-[#F4F8FE] border border-blue-100 p-5 text-center flex flex-col items-center">
              <EmptyStateAcademicSvg className="w-12 h-12 mb-2" />
              <p className="text-[13.5px] font-bold text-slate-900">No upcoming exams</p>
              <p className="text-[12px] font-medium text-slate-600 mt-1">
                Your upcoming examination schedule will show up here when announced.
              </p>
            </div>
          )}
        </div>

        {/* Quick Access */}
        <div className="md:col-span-2 lg:col-span-3 min-w-0 bg-white rounded-2xl border border-blue-100 shadow-xs p-5">
          <div className="flex items-center gap-3 mb-4">
            <QuickAccessCardSvg className="w-10 h-10 shrink-0" />
            <div className="min-w-0">
              <h2 className="text-[16px] font-extrabold text-slate-900">Quick Access</h2>
              <p className="text-[12px] font-medium text-slate-600">Jump to student tools</p>
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 gap-2.5">
            {quickAccessItems.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate(item.id)}
                  className="min-h-[86px] touch-manipulation p-3 rounded-xl bg-[#F4F8FE] border border-blue-100 hover:bg-[#EFF6FF] hover:border-[#1D61E7] hover:-translate-y-0.5 text-left transition-all group min-w-0"
                >
                  <div className="w-8 h-8 rounded-lg bg-white border border-blue-100 text-[#1D61E7] flex items-center justify-center mb-2 group-hover:scale-105 transition-transform">
                    <Icon className="w-4.5 h-4.5" active />
                  </div>
                  <p className="text-[12.5px] font-bold text-slate-900 truncate">{item.label}</p>
                  <p className="text-[11px] font-medium text-slate-600 truncate">{item.subtitle}</p>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* 5. CAMPUS COMMUNICATION & TRANSIT ROW: RECENT NOTICES + BUS INFORMATION */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Recent Notices & Activities */}
        <div className="lg:col-span-7 min-w-0 bg-white rounded-2xl border border-blue-100 shadow-xs p-5">
          <div className="flex items-center justify-between gap-3 mb-4">
            <div className="flex items-center gap-3 min-w-0">
              <NoticesCardSvg className="w-11 h-11 shrink-0" />
              <div className="min-w-0">
                <h2 className="text-[16px] font-extrabold text-slate-900">
                  Recent Notices &amp; Activities
                </h2>
                <p className="text-[12px] font-medium text-slate-600">
                  Click any notice to read the full announcement
                </p>
              </div>
            </div>
          </div>

          {recentAnnouncements.length > 0 ? (
            <div className="space-y-2.5">
              {recentAnnouncements.slice(0, 4).map((notice, idx) => {
                const key = notice.id || String(idx);
                const isExpanded = expandedNoticeKey === key;
                const bodyText = notice.message || notice.content;
                const displayDate = notice.time || notice.date;

                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setExpandedNoticeKey(isExpanded ? null : key)}
                    className="w-full text-left p-3.5 rounded-xl bg-[#F4F8FE] border border-blue-100 hover:border-[#1D61E7] hover:bg-[#EFF6FF] transition-all"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-[13.5px] font-bold text-slate-900 truncate">
                        {notice.title}
                      </h3>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {notice.category && (
                          <span className="px-2 py-0.5 rounded-md bg-white border border-blue-200 text-[10.5px] font-bold text-[#1D61E7]">
                            {notice.category}
                          </span>
                        )}
                        <ChevronDown
                          className={`w-4 h-4 text-slate-600 transition-transform duration-200 ${
                            isExpanded ? 'rotate-180 text-[#1D61E7]' : ''
                          }`}
                        />
                      </div>
                    </div>
                    {bodyText && (
                      <p
                        className={`mt-1 text-[12px] font-medium text-slate-700 ${
                          isExpanded ? 'whitespace-pre-line' : 'line-clamp-2'
                        }`}
                      >
                        {bodyText}
                      </p>
                    )}
                    {displayDate && (
                      <p className="mt-1.5 text-[11px] font-semibold text-slate-600">{displayDate}</p>
                    )}
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="rounded-xl bg-[#F4F8FE] border border-blue-100 p-5 text-center flex flex-col items-center">
              <EmptyStateAcademicSvg className="w-12 h-12 mb-2" />
              <p className="text-[13.5px] font-bold text-slate-900">No recent notices</p>
              <p className="text-[12px] font-medium text-slate-600 mt-1">
                Campus circulars and department updates will appear here.
              </p>
            </div>
          )}
        </div>

        {/* Bus Information */}
        <div className="lg:col-span-5 min-w-0 bg-white rounded-2xl border border-blue-100 shadow-xs p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-3 mb-4">
              <div className="flex items-center gap-3 min-w-0">
                <BusTransitSvg className="w-11 h-11 shrink-0" />
                <div className="min-w-0">
                  <h2 className="text-[16px] font-extrabold text-slate-900">Bus Information</h2>
                  <p className="text-[12px] font-medium text-slate-600">Assigned campus transport</p>
                </div>
              </div>
              <span
                className={`px-2.5 py-1 rounded-full text-[11px] font-bold shrink-0 ${
                  isBusAssigned
                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                    : 'bg-slate-100 text-slate-800 border border-slate-200'
                }`}
              >
                {isBusAssigned ? 'Active Route' : 'Not Assigned'}
              </span>
            </div>

            {isBusAssigned ? (
              <div className="space-y-3 rounded-xl bg-[#F4F8FE] border border-blue-100 p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12px] font-semibold text-slate-600">Bus Number</span>
                  <span className="text-[13.5px] font-extrabold text-[#0F3774]">
                    {busInfo.busNumber}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12px] font-semibold text-slate-600 shrink-0">Route</span>
                  <span className="text-[13px] font-bold text-slate-900 text-right inline-flex items-center gap-1 min-w-0">
                    <MapPin className="w-3.5 h-3.5 text-[#1D61E7] shrink-0" />
                    <span className="truncate">{busInfo.routeName}</span>
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12px] font-semibold text-slate-600">Driver</span>
                  <span className="text-[13px] font-bold text-slate-800 truncate">{busInfo.driverName}</span>
                </div>
              </div>
            ) : (
              <div className="rounded-xl bg-[#F4F8FE] border border-blue-100 p-5 flex items-start gap-3">
                <AlertCircle className="w-5 h-5 text-[#1D61E7] shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <p className="text-[13.5px] font-bold text-slate-900">No Bus Route Assigned</p>
                  <p className="text-[12px] font-medium text-slate-600 mt-0.5">
                    {busInfo?.routeName || 'Contact the Transport Desk to request a bus pass.'}
                  </p>
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => onNavigate('transport')}
            className="mt-4 min-h-[42px] touch-manipulation w-full py-2.5 px-4 rounded-xl bg-[#EFF6FF] hover:bg-[#1D61E7] text-[#1D61E7] hover:text-white text-[13px] font-bold transition-colors flex items-center justify-center gap-1.5"
          >
            <span>Open Bus Tracking</span>
            <ArrowUpRight className="w-4 h-4" />
          </button>
        </div>
      </section>

      {/* 6. DAILY TEACHING UPDATES (rendered cleanly inside dashboard before footer) */}
      {dailyUpdatesSlot && (
        <section
          aria-label="Daily teaching updates"
          className="bg-white rounded-2xl border border-blue-100 shadow-xs p-4 sm:p-5 min-w-0 overflow-x-auto"
        >
          {dailyUpdatesSlot}
        </section>
      )}

      {/* 7. CLEAN FOOTER AT THE VERY BOTTOM */}
      <footer className="pt-2 pb-4 border-t border-blue-100 flex flex-col sm:flex-row items-center justify-between gap-2 text-[12px] font-medium text-slate-600">
        <span><InstitutionName /> &bull; Student Portal</span>
        <span>All academic records synced in real time</span>
      </footer>
    </div>
  );
};
