import { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { useCollege } from '@/context/CollegeContext';
import { matchesCourseAndSemester } from '@/constants/courses';
import { db } from '@/services/supabase/database';
import { useRealtimeSubscription } from '@/hooks/useRealtimeSubscription';
import { useToast } from '@/hooks/use-toast';
import { getIndiaTimeInfo, IndiaTimeInfo } from '@/lib/indiaTime';
import { extractSemesterNumber } from '@/lib/promotionHelpers';
import { PortalAnnouncementsSection } from '@/components/shared/PortalAnnouncementsSection';
import { matchesBroadcastAudience } from '@/lib/broadcastAudience';

// Layout Chrome
import { CampusProDesktopSidebar } from '@/components/student/CampusProDesktopSidebar';
import { CampusProDesktopHeader } from '@/components/student/CampusProDesktopHeader';
import { CampusProMobileHeader } from '@/components/student/CampusProMobileHeader';
import { CampusProMobileNav } from '@/components/student/CampusProMobileNav';

// Views
import { CampusProDashboardView } from '@/components/student/CampusProDashboardView';
import { AILearningVenture } from '@/components/student/AILearningVenture';
import { AssignmentsHomework } from '@/components/assignments/AssignmentsHomework';
import { PerformanceAnalytics } from '@/components/performance/PerformanceAnalytics';
import { StudentAttendanceTab } from '@/components/student/StudentAttendanceTab';
import { StudentClassTimetableTab } from '@/components/student/StudentClassTimetableTab';
import { StudentDailyUpdatesTab } from '@/components/student/StudentDailyUpdatesTab';
import { StudentExams } from '@/components/student/StudentExams';
import { StudentFeesTab } from '@/components/student/StudentFeesTab';
import { StudentStoreTab } from '@/components/student/StudentStoreTab';
import { StudentPlacementTab } from '@/components/student/StudentPlacementTab';
import { StudentBusTab } from '@/components/student/StudentBusTab';
import { StudentComplaintsTab } from '@/components/student/StudentComplaintsTab';
import { StudentAdminConcernsTab } from '@/components/student/StudentAdminConcernsTab';
import { StudentHostelTab } from '@/components/student/StudentHostelTab';
import { StudentSportsTab } from '@/components/student/StudentSportsTab';
import { StudentDisciplinaryTab } from '@/components/student/StudentDisciplinaryTab';
import { StudentSettingsTab } from '@/components/student/StudentSettingsTab';

// Types
import { ExamSchedule, Assignment, StudentAttendance, TimetableSlot } from '@/types/database.types';

export function StudentDashboard() {
  const { user, logout } = useAuth();
  const { currentCollege } = useCollege();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  // Navigation View State synchronized with URL query params (?tab=...)
  // This enables natural browser Back, Forward, direct URLs, and retains tab state on refresh
  const rawView = searchParams.get('tab') || searchParams.get('view') || 'dashboard';

  const validViews = useMemo(() => new Set([
    'dashboard', 'announcements', 'attendance', 'timetable', 'class-timetable', 'daily-updates',
    'learning', 'assignments', 'performance', 'morning-checkin', 
    'evening-checkin', 'exams', 'fees', 'store', 'transport', 
    'hostel', 'sports', 'disciplinary', 'admin-concerns', 'placement', 'complaints', 'settings'
  ]), []);

  const currentView = validViews.has(rawView) ? rawView : 'dashboard';

  const setCurrentView = useCallback((newView: string) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (!newView || newView === 'dashboard') {
        next.delete('tab');
        next.delete('view');
      } else {
        next.set('tab', newView);
        next.delete('view');
      }
      return next;
    }, { replace: false });
  }, [setSearchParams]);

  const [searchQuery, setSearchQuery] = useState<string>('');

  // Desktop sidebar collapse state (persisted across visits)
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('adhityan_student_sidebar_collapsed') === 'true';
    } catch {
      return false;
    }
  });

  const toggleSidebarCollapsed = useCallback(() => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('adhityan_student_sidebar_collapsed', String(next));
      } catch {
        /* storage unavailable */
      }
      return next;
    });
  }, []);

  // Real-time IST Session State
  const [timeInfo, setTimeInfo] = useState<IndiaTimeInfo>(() => getIndiaTimeInfo());
  const [sessionCheckedIn, setSessionCheckedIn] = useState<boolean>(false);
  const [sessionCheckInTime, setSessionCheckInTime] = useState<string | null>(null);
  const [submittedMood, setSubmittedMood] = useState<string | null>(null);

  // Dashboard Aggregates (Real Database Values)
  const [overallGrade, setOverallGrade] = useState<number | null>(null);
  const [attendanceRate, setAttendanceRate] = useState<number | null>(null);
  const [pendingAssignmentsCount, setPendingAssignmentsCount] = useState<number>(0);
  const [upcomingExams, setUpcomingExams] = useState<Array<ExamSchedule & { daysLeft: number }>>([]);
  const [pendingFees, setPendingFees] = useState<number>(0);
  const [recentAnnouncements, setRecentAnnouncements] = useState<Array<{ id: string; title: string; message: string; time: string }>>([]);
  const [subjectScores, setSubjectScores] = useState<Array<{ subject: string; score: number; height: string }>>([]);
  const [classTeacherName, setClassTeacherName] = useState<string | null>(null);
  const [busInfo, setBusInfo] = useState<{ busNumber: string; driverName: string; routeName: string; status: string }>({
    busNumber: 'Not Assigned',
    driverName: '—',
    routeName: 'Contact Transport Desk for route allocation',
    status: 'unassigned'
  });

  // Student Identity from Database Profile
  const studentName = useMemo(() => user?.name || 'Student', [user?.name]);
  const studentRoll = useMemo(() => user?.roll_number || 'ID Pending', [user?.roll_number]);
  const studentDepartment = useMemo(() => user?.department || 'Paramedical Sciences', [user?.department]);
  const studentClass = useMemo(() => user?.class_name || 'Current Term', [user?.class_name]);
  const avatarUrl = useMemo(() => user?.avatar || '', [user?.avatar]);

  // Periodic IST Time Refresh (every 60 seconds)
  useEffect(() => {
    const timer = setInterval(() => {
      setTimeInfo(getIndiaTimeInfo());
    }, 60000);
    return () => clearInterval(timer);
  }, []);

  const loadDashboardData = useCallback(async () => {
    if (!user?.id) return;
    try {
      const [results, attSummary, assignments, submissions, schedules, checkins, feesList, notifications, transportRes, semClassTeacher, todayMoods, broadcasts, calendarEvents] = await Promise.all([
        db.getExamResults(user.id),
        db.getStudentAttendanceSummary(
          user.id,
          user.class_name,
          user.department,
          (user as any).current_semester
        ),
        db.getAssignments({ className: user.class_name, department: user.department, semester: (user as any).current_semester, studentId: user.id }),
        db.getAssignmentSubmissions(user.id),
        db.getExamSchedules(),
        db.getTodayWellnessCheckin(user.id),
        db.getStudentFees(user.id),
        db.getNotifications(user.id),
        db.getStudentTransportAssignment(user.id),
        db.getSemesterClassTeacher(user.department, user.class_name, (user as any).current_semester),
        db.getTodayStudentMoodCheckin(user.id),
        db.getInstitutionalBroadcasts('student').catch(() => []),
        db.getCalendarEvents().catch(() => []),
      ]);
      setClassTeacherName(semClassTeacher);

      if (transportRes && transportRes.vehicle) {
        setBusInfo({
          busNumber: transportRes.vehicle.vehicle_number,
          driverName: transportRes.vehicle.driver_name || 'College Transport Driver',
          routeName: transportRes.vehicle.route_name || 'Campus Transit Route',
          status: transportRes.vehicle.status || 'active',
        });
      }

      // 1. Overall grade % from verified examination results
      const validResults = (results || []).filter(r => Number(r.max_marks) > 0);
      if (validResults.length > 0) {
        const totalPct = validResults.reduce((acc, r) => {
          const max = Number(r.max_marks);
          const obtained = Number(r.marks_obtained) || 0;
          return acc + (obtained / max) * 100;
        }, 0);
        setOverallGrade(Math.round(totalPct / validResults.length));

        // Subject-wise bar breakdown
        const subjectMap: Record<string, number> = {};
        validResults.forEach(r => {
          const max = Number(r.max_marks);
          const obtained = Number(r.marks_obtained) || 0;
          subjectMap[r.subject] = Math.round((obtained / max) * 100);
        });
        const mappedScores = Object.entries(subjectMap).slice(0, 5).map(([subj, score]) => ({
          subject: subj.length > 12 ? `${subj.slice(0, 10)}...` : subj,
          score,
          height: `${Math.max(15, Math.min(100, score))}%`,
        }));
        setSubjectScores(mappedScores);
      } else {
        setOverallGrade(null);
        setSubjectScores([]);
      }

      // 2. Attendance rate % calculated against Semester Working Days (day-deduplicated)
      if (attSummary && attSummary.totalConducted > 0) {
        setAttendanceRate(attSummary.percentage);
      } else {
        setAttendanceRate(null);
      }

      // 3. Pending assignments count
      const submittedIds = new Set((submissions || []).map(s => s.assignment_id));
      const now = new Date();
      const activePending = (assignments || []).filter(a => 
        !submittedIds.has(a.id) && new Date(a.due_date) >= now
      );
      setPendingAssignmentsCount(activePending.length);

      // 4. Upcoming exams with days left
      const nowMs = Date.now();
      const mappedExams = (schedules || [])
        .filter(s => matchesCourseAndSemester(s.class_name, user.department, user.class_name))
        .map(s => {
          const examTime = new Date(s.exam_date).getTime();
          const daysLeft = Math.ceil((examTime - nowMs) / (1000 * 3600 * 24));
          return { ...s, daysLeft: isNaN(daysLeft) ? 0 : daysLeft };
        })
        .filter(e => e.daysLeft >= 0)
        .sort((a, b) => a.daysLeft - b.daysLeft)
        .slice(0, 5);
      setUpcomingExams(mappedExams);

      // 5. Time-based Student Mood Check-in status (Completely Separate from Attendance)
      const currentSession = timeInfo.session; // 'morning' | 'afternoon' | 'evening'
      const activeMoodRecord = todayMoods[currentSession];

      if (activeMoodRecord) {
        setSessionCheckedIn(true);
        setSubmittedMood(activeMoodRecord.mood);
        const d = activeMoodRecord.created_at ? new Date(activeMoodRecord.created_at) : new Date();
        setSessionCheckInTime(d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true }));
      } else {
        setSessionCheckedIn(false);
        setSubmittedMood(null);
        setSessionCheckInTime(null);
      }

      // 6. Real Pending Fees
      if (feesList && feesList.length > 0) {
        const pending = feesList.reduce((acc, f) => acc + Number(f.total_due || 0), 0);
        setPendingFees(pending);
      } else {
        setPendingFees(0);
      }

      // 7. Recent Announcements (Principal broadcasts + Campus events + Personal notifications)
      const combinedFeed = [
        ...(broadcasts || [])
          .filter((b) => matchesBroadcastAudience(b.target_audience, 'student'))
          .map((b) => ({
            id: `bcast_${b.id}`,
            title: b.title,
            message: b.message,
            sortAt: String(b.published_at || b.created_at || ''),
            time: new Date(b.published_at || b.created_at || Date.now()).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
          })),
        ...(calendarEvents || [])
          .filter((e) => matchesBroadcastAudience(e.target_audience, 'student'))
          .map((e) => ({
            id: `event_${e.id}`,
            title: e.title,
            message: [e.description, e.date ? `${e.date}${e.time ? ` • ${e.time}` : ''}` : '', e.location].filter(Boolean).join(' • '),
            sortAt: String(e.created_at || e.date || ''),
            time: new Date(e.date || e.created_at || Date.now()).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
          })),
        ...(notifications || []).map((n) => ({
          id: n.id,
          title: n.title,
          message: n.message,
          sortAt: String(n.created_at || ''),
          time: new Date(n.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
        })),
      ].sort((a, b) => b.sortAt.localeCompare(a.sortAt));

      setRecentAnnouncements(combinedFeed.slice(0, 4).map(({ id, title, message, time }) => ({ id, title, message, time })));
    } catch (err) {
      console.warn('StudentDashboard aggregate error:', err);
    }
  }, [user?.id, user?.class_name, timeInfo.session]);

  useEffect(() => {
    loadDashboardData();
  }, [loadDashboardData]);

  // Real-time synchronization
  useRealtimeSubscription({ table: 'exam_results', onChange: loadDashboardData, onReconnect: loadDashboardData });
  useRealtimeSubscription({ table: 'exams', onChange: loadDashboardData, onReconnect: loadDashboardData });

  useEffect(() => {
    const onResultsUpdated = () => { loadDashboardData(); };
    window.addEventListener('exam-results-updated', onResultsUpdated);
    return () => window.removeEventListener('exam-results-updated', onResultsUpdated);
  }, [loadDashboardData]);
  useRealtimeSubscription({ table: 'student_attendance', onChange: loadDashboardData });
  useRealtimeSubscription({ table: 'class_attendance_sessions', onChange: loadDashboardData });
  useRealtimeSubscription({ table: 'assignments', onChange: loadDashboardData });
  useRealtimeSubscription({ table: 'assignment_submissions', onChange: loadDashboardData });
  useRealtimeSubscription({ table: 'exam_schedules', onChange: loadDashboardData });
  useRealtimeSubscription({ table: 'student_mood_checkins', onChange: loadDashboardData });
  useRealtimeSubscription({ table: 'wellness_checkins', onChange: loadDashboardData });
  useRealtimeSubscription({ table: 'student_fees', onChange: loadDashboardData });
  useRealtimeSubscription({ table: 'notifications', onChange: loadDashboardData });
  useRealtimeSubscription({ table: 'institutional_broadcasts', onChange: loadDashboardData, onReconnect: loadDashboardData });
  useRealtimeSubscription({ table: 'calendar_events', onChange: loadDashboardData, onReconnect: loadDashboardData });
  useRealtimeSubscription({ table: 'sections', onChange: loadDashboardData });
  useRealtimeSubscription({ table: 'app_settings', onChange: loadDashboardData });

  useEffect(() => {
    const onWorkingDaysUpdated = () => { loadDashboardData(); };
    window.addEventListener('semester_working_days_updated', onWorkingDaysUpdated);
    return () => window.removeEventListener('semester_working_days_updated', onWorkingDaysUpdated);
  }, [loadDashboardData]);

  // Quick mood check-in submit for current session (NOT ATTENDANCE)
  const handleQuickSessionCheckin = async (mood: string, note?: string) => {
    if (!user?.id) return;
    if (user.is_graduated) {
      toast({
        title: 'Read-Only Alumni Account',
        description: 'Graduated student accounts have read-only access to historical records.',
      });
      return;
    }
    if (sessionCheckedIn) {
      toast({
        title: 'Already Logged',
        description: `You have already logged your mood for the ${timeInfo.session} session today.`,
      });
      return;
    }
    try {
      const todayStr = new Date().toISOString().split('T')[0];
      const res = await db.submitStudentMoodCheckin({
        userId: user.id,
        studentId: user.student_id || user.roll_number,
        session: timeInfo.session,
        mood: mood as any,
        notes: note || undefined,
        date: todayStr,
      });

      if (res) {
        toast({
          title: `Mood Recorded: ${mood}`,
          description: `Your ${timeInfo.session} wellbeing check-in has been logged in Supabase.`,
        });
        setSessionCheckedIn(true);
        setSubmittedMood(mood);
        setSessionCheckInTime(new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true }));
      }
    } catch (err: any) {
      toast({
        title: 'Mood Check-in Error',
        description: err.message || 'Unable to record mood check-in.',
        variant: 'destructive',
      });
    }
  };

  const handleLogout = async () => {
    await logout();
  };

  if (user?.is_discontinued) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-6">
        <div className="max-w-md w-full bg-white border border-rose-200 rounded-2xl p-6 shadow-sm text-center space-y-4">
          <div className="w-12 h-12 rounded-full bg-rose-50 text-rose-600 flex items-center justify-center mx-auto font-bold text-lg">
            !
          </div>
          <h1 className="text-lg font-bold text-slate-900">Portal Access Disabled</h1>
          <p className="text-sm text-slate-600">
            Your student account is currently marked as <strong>{user.status || 'discontinued'}</strong>. Student Portal access is disabled for discontinued records. Please contact the Administration Office for assistance.
          </p>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full py-2.5 px-4 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 transition-colors"
          >
            Sign Out
          </button>
        </div>
      </div>
    );
  }

  return (
    <div 
      className="min-h-screen lg:h-screen lg:overflow-hidden w-full overflow-x-hidden flex flex-col lg:flex-row antialiased text-slate-800 relative bg-[#F4F8FE] bg-cover bg-top lg:bg-left-top bg-no-repeat bg-fixed"
      style={{
        backgroundImage: `url('/lovable-uploads/Academic%20Blue%20Campus%20Portal%20Background.png')`,
      }}
    >
      {/* =========================================================================
          DESKTOP SIDEBAR (Visible on lg: 1024px and up)
      ========================================================================= */}
      <div
        className={`hidden shrink-0 transition-[width] duration-300 ease-out lg:block ${
          sidebarCollapsed ? 'lg:w-[84px]' : 'lg:w-[264px]'
        }`}
      >
        <CampusProDesktopSidebar
          currentView={currentView}
          onSelectView={setCurrentView}
          onLogout={handleLogout}
          pendingAssignmentsCount={pendingAssignmentsCount}
          collegeName={currentCollege?.name}
          collegeLogoUrl={currentCollege?.logo_url}
          collapsed={sidebarCollapsed}
          onToggleCollapse={toggleSidebarCollapsed}
        />
      </div>

      {/* =========================================================================
          MAIN APPLICATION VIEW AREA
      ========================================================================= */}
      <div className="flex-1 flex flex-col min-w-0 min-h-screen lg:min-h-0 lg:h-screen lg:overflow-y-auto overflow-x-hidden">
        {/* Desktop Top Header (Visible on lg: 1024px and up) */}
        <div className="hidden lg:block">
          <CampusProDesktopHeader
            studentName={studentName}
            studentRoll={studentRoll}
            studentDepartment={studentDepartment}
            avatarUrl={avatarUrl}
            currentView={currentView}
            onSelectView={setCurrentView}
            onLogout={handleLogout}
          />
        </div>

        {/* Mobile Top Header (Visible on < 1024px) */}
        <div className="lg:hidden">
          <CampusProMobileHeader
            currentView={currentView}
            onBackToHome={() => {
              if (window.history.state?.idx > 0) {
                navigate(-1);
              } else {
                setCurrentView('dashboard');
              }
            }}
            onSelectView={setCurrentView}
            onLogout={handleLogout}
            collegeName={currentCollege?.name}
            collegeLogoUrl={currentCollege?.logo_url}
          />
        </div>

        {/* Dynamic View Body */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 pb-24 lg:pb-8 w-full min-w-0 bg-[#F4F8FE]">
          {user?.is_graduated && (
            <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900 flex items-center justify-between gap-2">
              <span>
                <strong>Graduated Student (Read-Only Mode):</strong> Viewing complete historical academic records, attendance, results, and fee receipts.
              </span>
            </div>
          )}
          {/* 1. Dashboard Overview */}
          {currentView === 'dashboard' && (
            <CampusProDashboardView
              studentName={studentName}
              studentRoll={studentRoll}
              studentDepartment={studentDepartment}
              studentClass={studentClass}
              classTeacherName={classTeacherName}
              avatarUrl={avatarUrl}
              overallGrade={overallGrade}
              attendanceRate={attendanceRate}
              pendingAssignmentsCount={pendingAssignmentsCount}
              upcomingExams={upcomingExams}
              pendingFees={pendingFees}
              timeInfo={{
                ...timeInfo,
                semester: (() => {
                  const sem = user?.current_semester || extractSemesterNumber(user?.class_name, 1);
                  return `Year ${Math.ceil(sem / 2)} • Semester ${sem}`;
                })(),
              }}
              sessionCheckedIn={sessionCheckedIn}
              sessionCheckInTime={sessionCheckInTime}
              submittedMood={submittedMood}
              subjectScores={subjectScores}
              recentAnnouncements={recentAnnouncements}
              busInfo={busInfo}
              onNavigate={setCurrentView}
              onSubmitSessionMood={handleQuickSessionCheckin}
              dailyUpdatesSlot={<StudentDailyUpdatesTab />}
            />
          )}

          {/* 2. Unified Read-Only Academic Attendance */}
          {currentView === 'attendance' && (
            <StudentAttendanceTab />
          )}

          {/* 2b. Weekly Class Timetable (Separate from Examination Timetable) */}
          {(currentView === 'timetable' || currentView === 'class-timetable') && (
            <StudentClassTimetableTab />
          )}

          {/* 2c. Daily Teaching Updates */}
          {currentView === 'daily-updates' && (
            <StudentDailyUpdatesTab />
          )}

          {/* 2d. Dedicated Principal Announcements */}
          {currentView === 'announcements' && (
            <PortalAnnouncementsSection viewerRole="student" />
          )}

          {/* 3. AI Assistant */}
          {currentView === 'learning' && (
            <AILearningVenture />
          )}

          {/* 4. Assignments & Homework */}
          {currentView === 'assignments' && (
            <AssignmentsHomework />
          )}

          {/* 5. Performance Analytics */}
          {currentView === 'performance' && (
            <PerformanceAnalytics />
          )}

          {/* 6. Legacy Check-in Tab Aliases (Direct to Attendance Tab) */}
          {currentView === 'morning-checkin' && (
            <StudentAttendanceTab />
          )}
          {currentView === 'evening-checkin' && (
            <StudentAttendanceTab />
          )}

          {/* 7. Upcoming Exams & Semester Marks */}
          {currentView === 'exams' && (
            <StudentExams />
          )}

          {/* 8. Fees, Receipts & Scholarships */}
          {currentView === 'fees' && (
            <StudentFeesTab />
          )}

          {/* 9. Campus Store */}
          {currentView === 'store' && (
            <StudentStoreTab />
          )}

          {/* 10. Bus Tracking */}
          {currentView === 'transport' && (
            <StudentBusTab />
          )}

          {currentView === 'placement' && (
            <StudentPlacementTab />
          )}

          {currentView === 'hostel' && (
            <StudentHostelTab />
          )}

          {currentView === 'sports' && (
            <StudentSportsTab />
          )}

          {currentView === 'disciplinary' && (
            <StudentDisciplinaryTab />
          )}

          {/* 11. Raise Complaints (routed to Department HOD) */}
          {currentView === 'complaints' && (
            <StudentComplaintsTab />
          )}

          {/* 11b. Admin Concerns (notices sent to all students by Admin/Principal) */}
          {currentView === 'admin-concerns' && (
            <StudentAdminConcernsTab />
          )}

          {/* 12. Settings & Student Profile */}
          {currentView === 'settings' && (
            <StudentSettingsTab onLogout={handleLogout} />
          )}
        </main>
      </div>

      {/* =========================================================================
          MOBILE BOTTOM NAVIGATION (Visible on < 1024px)
      ========================================================================= */}
      <CampusProMobileNav
        currentView={currentView}
        onSelectView={setCurrentView}
        onLogout={handleLogout}
        pendingAssignmentsCount={pendingAssignmentsCount}
      />
    </div>
  );
}
