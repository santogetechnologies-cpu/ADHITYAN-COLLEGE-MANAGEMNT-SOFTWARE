import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import type { ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { PortalSidebar, usePortalSidebarState, type PortalNavSection } from '@/components/navigation/PortalSidebar';
import { PortalSvgBackground } from '@/components/ui/PortalSvgBackground';
import { iconForPath } from '@/components/navigation/icons';
import { Menu, PanelLeftClose, PanelLeftOpen, Megaphone } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  User,
  TrendingUp,
  Calendar,
  CreditCard,
  AlertTriangle,
  Clock,
  BookOpen,
  Award,
  Users,
  Receipt,
  Bell,
  FileText,
  Sparkles,
  Phone,
  KeyRound,
  Bus,
  Navigation,
  Building,
  Camera,
  Settings,
  LogOut,
  ArrowRight,
  ChevronDown,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { db } from '@/services/supabase/database';
import { useRealtimeSubscription } from '@/hooks/useRealtimeSubscription';
import { matchesCourseAndSemester } from '@/constants/courses';
import { Profile, StudentFee, FeeReceipt, ExamResult, TimetableSlot, ExamSchedule, Assignment } from '@/types/database.types';

// Sub-components
import { ParentChildSwitcher, LinkedChildItem } from '@/components/parent/ParentChildSwitcher';
import { ParentMyChildrenView } from '@/components/parent/ParentMyChildrenView';
import { ParentStudentProfileView } from '@/components/parent/ParentStudentProfileView';
import { ParentAttendanceView } from '@/components/parent/ParentAttendanceView';
import { ParentResultsView } from '@/components/parent/ParentResultsView';
import { ParentPerformanceAnalyticsView } from '@/components/parent/ParentPerformanceAnalyticsView';
import { ParentClassTimetableView } from '@/components/parent/ParentClassTimetableView';
import { ParentExamTimetableView } from '@/components/parent/ParentExamTimetableView';
import { ParentHallTicketsView } from '@/components/parent/ParentHallTicketsView';
import { ParentExamMarksView } from '@/components/parent/ParentExamMarksView';
import { ParentFeesView } from '@/components/parent/ParentFeesView';
import { StudentDisciplinaryTab } from '@/components/student/StudentDisciplinaryTab';
import { ParentLeaveView } from '@/components/parent/ParentLeaveView';
import { ParentAssignmentsView } from '@/components/parent/ParentAssignmentsView';
import { ParentAnnouncementsView } from '@/components/parent/ParentAnnouncementsView';
import { ParentNotificationsView } from '@/components/parent/ParentNotificationsView';
import { ParentContactCollegeView } from '@/components/parent/ParentContactCollegeView';
import { ParentSettingsView } from '@/components/parent/ParentSettingsView';
import { ParentHostelView } from '@/components/parent/ParentHostelView';

export function ParentDashboard() {
  const { user, logout, isLoading: authLoading } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const [customAvatar, setCustomAvatar] = useState<string | null>(() => {
    try {
      return user?.id ? localStorage.getItem(`parent_avatar_${user.id}`) : null;
    } catch {
      return null;
    }
  });

  const handleAvatarUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : null;
      if (result) {
        setCustomAvatar(result);
        try {
          if (user?.id) localStorage.setItem(`parent_avatar_${user.id}`, result);
        } catch {
          // Ignore storage quota errors
        }
        toast({ title: 'Profile photo updated', description: 'Your parent avatar has been saved.' });
      }
    };
    reader.readAsDataURL(file);
  };

  const parentInitials = (user?.name || 'Parent')
    .trim()
    .split(/\s+/)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const [searchParams, setSearchParams] = useSearchParams();

  // Navigation tab state synchronized with URL query params (?tab=...)
  // Enables browser Back/Forward, direct links, and retaining the active tab on refresh
  const rawTab = searchParams.get('tab') || searchParams.get('view') || 'dashboard';
  const validTabs = useMemo(() => new Set([
    'dashboard', 'announcements', 'my_children', 'profile', 'attendance',
    'results', 'analytics', 'timetable', 'exams', 'hall_tickets', 'marks',
    'fees', 'disciplinary', 'transit', 'assignments', 'hostel',
    'notifications', 'contact', 'settings',
  ]), []);
  const activeTab = validTabs.has(rawTab) ? rawTab : 'dashboard';

  const setActiveTab = useCallback((newTab: string) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (!newTab || newTab === 'dashboard') {
        next.delete('tab');
        next.delete('view');
      } else {
        next.set('tab', newTab);
        next.delete('view');
      }
      return next;
    }, { replace: false });
  }, [setSearchParams]);
  const { collapsed: sidebarCollapsed, toggleCollapsed: toggleSidebarCollapsed } =
    usePortalSidebarState('adhityan_parent_sidebar_collapsed');
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  // Multi-child state
  const [loading, setLoading] = useState(true);
  const [linksConfirmed, setLinksConfirmed] = useState(false);
  const [linksError, setLinksError] = useState<string | null>(null);
  const [linkedChildren, setLinkedChildren] = useState<LinkedChildItem[]>([]);
  const [selectedChildId, setSelectedChildId] = useState<string>('');
  const loadSeqRef = useRef(0);
  const hasLoadedOnceRef = useRef(false);

  // Child metrics state (synced with active child)
  const [attendanceRate, setAttendanceRate] = useState<number>(0);
  const [examResults, setExamResults] = useState<ExamResult[]>([]);
  const [pendingFeeAmount, setPendingFeeAmount] = useState<number>(0);
  const [upcomingExamsCount, setUpcomingExamsCount] = useState<number>(0);
  const [pendingAssignmentsCount, setPendingAssignmentsCount] = useState<number>(0);
  const [transportAssignment, setTransportAssignment] = useState<any | null>(null);

  // Load all verified linked children for authenticated parent
  const loadLinkedChildren = useCallback(async (forceSpinner = false) => {
    if (authLoading || !user?.id) return;
    const seq = ++loadSeqRef.current;
    // Only show full-page loading spinner before initial load (or explicit manual retry)
    if (!hasLoadedOnceRef.current || forceSpinner) {
      setLoading(true);
    }
    try {
      const res = await db.getParentStudentLinksChecked(user.id);
      if (seq !== loadSeqRef.current) return; // Ignore stale out-of-order responses

      if (!res.confirmed) {
        // Temporary API/network/RLS error: preserve already-loaded students & never flash empty state
        setLinksError(res.error || 'Unable to verify linked student records right now.');
        return;
      }

      setLinksError(null);
      setLinksConfirmed(true);
      hasLoadedOnceRef.current = true;

      if (res.links.length > 0) {
        const mapped: LinkedChildItem[] = res.links.map((d: any) => ({
          linkId: d.id,
          relationship: d.relationship || 'Child',
          student: d.student,
        }));
        setLinkedChildren(mapped);

        // Preserve selected child or select first child by default
        setSelectedChildId((prev) => {
          if (prev && mapped.some(c => c.student.id === prev)) {
            return prev;
          }
          return mapped[0].student.id;
        });
      } else {
        setLinkedChildren([]);
        setSelectedChildId('');
      }
    } catch (err: any) {
      if (seq !== loadSeqRef.current) return;
      console.warn('Failed to load parent-student links:', err);
      setLinksError(err?.message || 'Unable to verify linked student records right now.');
    } finally {
      if (seq === loadSeqRef.current) {
        setLoading(false);
      }
    }
  }, [authLoading, user?.id]);

  useEffect(() => {
    if (authLoading || !user?.id) return;
    void loadLinkedChildren();
    const handleSemUpdate = () => { void loadLinkedChildren(); };
    window.addEventListener('student-semester-updated', handleSemUpdate);
    return () => window.removeEventListener('student-semester-updated', handleSemUpdate);
  }, [authLoading, user?.id, loadLinkedChildren]);

  // Active child profile object
  const activeChild = useMemo(() => {
    return linkedChildren.find(c => c.student.id === selectedChildId)?.student || linkedChildren[0]?.student;
  }, [linkedChildren, selectedChildId]);

  const activeRelationship = useMemo(() => {
    return linkedChildren.find(c => c.student.id === selectedChildId)?.relationship || 'Child';
  }, [linkedChildren, selectedChildId]);

  // Load child-specific telemetry whenever active child changes
  const loadActiveChildData = useCallback(async () => {
    if (!activeChild?.id) return;

    try {
      const [attSummary, results, fees, allSchedules, assignments, tele] = await Promise.all([
        db.getStudentAttendanceSummary(
          activeChild.id,
          activeChild.class_name,
          activeChild.department,
          (activeChild as any).current_semester
        ),
        db.getExamResults(activeChild.id),
        db.getStudentFees(activeChild.id),
        db.getExamSchedules(),
        db.getAssignments({
          className: activeChild.class_name || 'Semester 1',
          department: activeChild.department || '',
          studentId: activeChild.id,
        }),
        db.getChildTelemetry(activeChild.id),
      ]);

      const schedules = (allSchedules || []).filter((s) =>
        matchesCourseAndSemester(s.class_name, activeChild.department, activeChild.class_name)
      );

      // Overall Attendance = Total Present Days / Total Semester Working Days * 100
      setAttendanceRate(attSummary?.percentage ?? 0);

      setExamResults(results || []);
      const totalF = (fees || []).reduce((sum, f) => sum + Number((f as any).total_due ?? 0), 0);
      setPendingFeeAmount(totalF > 0 ? totalF : 0);
      setUpcomingExamsCount(schedules.length);
      setPendingAssignmentsCount((assignments || []).length);
      setTransportAssignment(tele?.transport_assignment || null);
    } catch (err) {
      console.warn('Failed to load active child metrics:', err);
    }
  }, [activeChild?.id, activeChild?.class_name, activeChild?.department]);

  useEffect(() => {
    loadActiveChildData();
  }, [loadActiveChildData]);

  // Real-time subscriptions
  useRealtimeSubscription({ table: 'parent_student_links', onChange: () => { void loadLinkedChildren(false); }, onReconnect: () => { void loadLinkedChildren(false); } });
  useRealtimeSubscription({ table: 'student_attendance', onChange: loadActiveChildData, onReconnect: loadActiveChildData });
  useRealtimeSubscription({ table: 'exam_results', onChange: loadActiveChildData, onReconnect: loadActiveChildData });
  useRealtimeSubscription({ table: 'app_settings', onChange: loadActiveChildData, onReconnect: loadActiveChildData });

  useEffect(() => {
    const onWorkingDaysUpdated = () => { loadActiveChildData(); };
    window.addEventListener('semester_working_days_updated', onWorkingDaysUpdated);
    return () => window.removeEventListener('semester_working_days_updated', onWorkingDaysUpdated);
  }, [loadActiveChildData]);
  useRealtimeSubscription({ table: 'student_fees', onChange: loadActiveChildData, onReconnect: loadActiveChildData });
  useRealtimeSubscription({ table: 'assignments', onChange: loadActiveChildData, onReconnect: loadActiveChildData });

  // STREAMLINED NAVIGATION ITEMS CONFIGURATION
  const NAV_TABS = [
    { id: 'dashboard', label: 'Parent Dashboard', icon: Sparkles },
    { id: 'announcements', label: 'Announcements', icon: Megaphone },
    { id: 'my_children', label: `My Children (${linkedChildren.length})`, icon: Users },
    { id: 'attendance', label: 'Attendance', icon: Calendar },
    { id: 'results', label: 'Results', icon: Award },
    { id: 'timetable', label: 'Class Timetable', icon: Clock },
    { id: 'hall_tickets', label: 'Hall Tickets', icon: Receipt },
    { id: 'assignments', label: 'Assignments', icon: BookOpen },
    { id: 'fees', label: 'Academic Fees', icon: CreditCard },
    { id: 'disciplinary', label: 'Disciplinary', icon: AlertTriangle },
    { id: 'transit', label: 'Transit', icon: Bus },
    { id: 'hostel', label: 'Hostel', icon: Building },
    { id: 'contact', label: 'Contact HOD', icon: Phone },
  ];

  const getInitials = (name?: string) =>
    (name || 'W')
      .trim()
      .split(/\s+/)
      .map((p) => p[0])
      .join('')
      .slice(0, 2)
      .toUpperCase();

  const parentSidebarSections: PortalNavSection[] = [
    {
      id: 'parent-navigation',
      label: 'Parent Portal',
      items: NAV_TABS.map((tab) => ({
        id: tab.id,
        label: tab.label,
        icon: iconForPath(tab.id, tab.label),
        active: activeTab === tab.id,
        onClick: () => setActiveTab(tab.id),
      })),
    },
    {
      id: 'parent-support',
      label: 'Support',
      items: [
        {
          id: 'report-concern',
          label: 'Report Concern',
          to: '/report-concern',
          icon: iconForPath('/report-concern', 'Report Concern'),
        },
      ],
    },
  ];

  const renderShell = (content: ReactNode) => (
    <div className="relative min-h-screen bg-[#F7F4EE] font-['Plus_Jakarta_Sans','Inter',sans-serif] text-[#0B2340]">
      <PortalSvgBackground variant="parent" />
      <PortalSidebar
        sections={parentSidebarSections}
        homeTo="/dashboard/parent"
        subtitle="Parent Portal"
        collapsed={sidebarCollapsed}
        onToggleCollapse={toggleSidebarCollapsed}
        mobileOpen={mobileSidebarOpen}
        onCloseMobile={() => setMobileSidebarOpen(false)}
        onLogout={() => {
          logout();
          navigate('/');
        }}
        footerNote="Guardian Workspace"
      />

      <div
        className={`relative z-10 flex min-h-screen min-w-0 flex-col transition-[padding-left] duration-300 ease-out ${
          sidebarCollapsed ? 'lg:pl-[84px]' : 'lg:pl-[280px]'
        }`}
      >
        {renderTopNavbar()}
        {content}
      </div>
    </div>
  );

  const renderTopNavbar = () => (
    <header className="sticky top-0 z-30 flex h-16 w-full shrink-0 items-center gap-3 border-b border-slate-200/70 bg-white/85 px-4 backdrop-blur-xl sm:px-6 lg:px-7">
      <button
        type="button"
        onClick={() => setMobileSidebarOpen(true)}
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 lg:hidden"
        aria-label="Open navigation"
      >
        <Menu className="h-5 w-5" />
      </button>

      <button
        type="button"
        onClick={toggleSidebarCollapsed}
        className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-xl text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 lg:flex"
        aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
      >
        {sidebarCollapsed ? <PanelLeftOpen className="h-[18px] w-[18px]" /> : <PanelLeftClose className="h-[18px] w-[18px]" />}
      </button>

      <div className="min-w-0 flex-1">
        <h1 className="truncate text-[15px] font-semibold tracking-[-0.01em] text-slate-900">
          {NAV_TABS.find((tab) => tab.id === activeTab)?.label || 'Parent Portal'}
        </h1>
        <p className="truncate text-[11.5px] font-medium text-slate-500">
          Guardian Workspace
        </p>
      </div>

      {/* Right: Notification Bell (red dot), Settings icon, User Profile Initials + Upload */}
      <div className="flex items-center gap-1.5 shrink-0 sm:gap-2.5">
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setActiveTab('notifications')}
            className="relative h-9 w-9 rounded-xl text-slate-600 hover:text-slate-900 hover:bg-slate-100"
            aria-label="Notifications"
          >
            <Bell className="h-4 w-4" />
            <span className="absolute top-2 right-2 h-2 w-2 rounded-full bg-rose-500 ring-2 ring-white" />
          </Button>

          <Button
            variant="ghost"
            size="icon"
            onClick={() => setActiveTab('settings')}
            className="h-9 w-9 rounded-xl text-slate-600 hover:text-slate-900 hover:bg-slate-100"
            aria-label="Settings"
          >
            <Settings className="h-4 w-4" />
          </Button>

          <input
            ref={avatarInputRef}
            type="file"
            accept="image/*"
            onChange={handleAvatarUpload}
            className="hidden"
          />

          <div className="flex items-center gap-2 pl-1">
            {/* Circular Initials Avatar with Hover Camera Upload */}
            <button
              type="button"
              onClick={() => avatarInputRef.current?.click()}
              title="Upload profile picture"
              className="group relative h-9 w-9 rounded-full overflow-hidden bg-gradient-to-br from-blue-600 to-indigo-600 text-white font-bold text-xs flex items-center justify-center shadow-sm ring-2 ring-white shrink-0 cursor-pointer"
            >
              {customAvatar ? (
                <img src={customAvatar} alt={user?.name || 'Parent'} className="h-full w-full object-cover" />
              ) : (
                <span>{parentInitials}</span>
              )}
              <span className="absolute inset-0 bg-slate-900/55 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                <Camera className="h-3.5 w-3.5 text-white" />
              </span>
            </button>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  className="h-9 px-2 rounded-xl text-slate-700 hover:bg-slate-100 flex items-center gap-1.5"
                >
                  <span className="hidden sm:inline text-xs font-semibold text-slate-900 max-w-[110px] truncate">
                    {user?.name || 'Parent'}
                  </span>
                  <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56 rounded-2xl border-slate-200 bg-white p-1.5 shadow-xl">
                <DropdownMenuLabel className="px-2.5 py-2">
                  <p className="text-xs font-bold text-slate-900 truncate">{user?.name || 'Parent'}</p>
                  <p className="text-[11px] text-slate-500 truncate">{user?.email || user?.login_id}</p>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => setActiveTab('profile')} className="text-xs rounded-xl cursor-pointer">
                  <User className="h-3.5 w-3.5 mr-2 text-slate-500" />
                  Profile
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => avatarInputRef.current?.click()} className="text-xs rounded-xl cursor-pointer">
                  <Camera className="h-3.5 w-3.5 mr-2 text-slate-500" />
                  Upload Photo
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setActiveTab('settings')} className="text-xs rounded-xl cursor-pointer">
                  <KeyRound className="h-3.5 w-3.5 mr-2 text-slate-500" />
                  Change Password
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={() => {
                    logout();
                    navigate('/');
                  }}
                  className="text-xs rounded-xl cursor-pointer text-rose-600 focus:text-rose-700 focus:bg-rose-50"
                >
                  <LogOut className="h-3.5 w-3.5 mr-2" />
                  Logout
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
    </header>
  );

  // STATE: AUTH/SESSION OR INITIAL LINK CHECK IN PROGRESS
  if (authLoading || (loading && linkedChildren.length === 0)) {
    return renderShell(
      <main className="w-full px-4 sm:px-6 lg:px-8 py-16 flex flex-col items-center justify-center gap-3 text-slate-500">
        <Loader2 className="w-7 h-7 animate-spin text-blue-600" />
        <p className="text-sm font-medium">Loading your linked student details…</p>
      </main>
    );
  }

  // STATE: TEMPORARY API / CONNECTION ERROR (do not misreport as "No Linked Student")
  if (!linksConfirmed && linksError && linkedChildren.length === 0) {
    return renderShell(
      <main className="w-full px-4 sm:px-6 lg:px-8 py-6">
        <Card className="bg-white border border-amber-200 rounded-2xl shadow-sm">
          <CardHeader>
            <div className="flex items-center space-x-2">
              <AlertTriangle className="w-6 h-6 text-amber-500" />
              <CardTitle>Temporarily Unable to Load Linked Student Details</CardTitle>
            </div>
            <CardDescription>{linksError}</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            <Button onClick={() => void loadLinkedChildren(true)} className="rounded-xl">
              <RefreshCw className="w-4 h-4 mr-2" /> Retry
            </Button>
          </CardContent>
        </Card>
      </main>
    );
  }

  // STATE: CONFIRMED NO CHILDREN LINKED
  if (!authLoading && !loading && linksConfirmed && !linksError && linkedChildren.length === 0) {
    return renderShell(
      <main className="w-full px-4 sm:px-6 lg:px-8 py-6 space-y-6">
          <div className="bg-gradient-to-r from-blue-900 via-indigo-900 to-indigo-800 text-white rounded-2xl p-6 sm:p-8 shadow-sm">
            <div className="flex items-center space-x-4">
              <div className="w-14 h-14 rounded-2xl bg-white/15 backdrop-blur-md border border-white/25 flex items-center justify-center shrink-0">
                <Users className="w-7 h-7 text-white" />
              </div>
              <div>
                <h1 className="text-2xl font-extrabold tracking-tight">Welcome back, {user?.name || 'Parent'}</h1>
                <p className="text-blue-100 text-xs font-mono pt-1">Parent ID: {user?.login_id || '—'}</p>
              </div>
            </div>
          </div>

          <Card className="bg-white border border-slate-200 rounded-2xl shadow-sm">
            <CardHeader>
              <div className="flex items-center space-x-2">
                <AlertTriangle className="w-6 h-6 text-amber-500" />
                <CardTitle>No Linked Student Account Found</CardTitle>
              </div>
              <CardDescription>
                Your parent account is verified, but currently has no enrolled student records linked to your Parent ID.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 text-xs">
              <p className="text-slate-500 leading-relaxed">
                In accordance with institutional security policies, student and parent accounts are linked exclusively by authorized Administrators and Receptionists during admission confirmation.
              </p>
              <p className="text-slate-500">
                Please contact the College Reception Desk with your <strong>Parent ID: {user?.login_id || '—'}</strong> and your child's <strong>Student ID</strong> to link your accounts.
              </p>
              <div className="pt-2">
                <Button onClick={() => setActiveTab('contact')} variant="outline" className="border-blue-200 text-blue-700 rounded-xl">
                  <Phone className="w-4 h-4 mr-2" /> Contact Reception Desk
                </Button>
              </div>
            </CardContent>
          </Card>
        </main>
    );
  }

  return renderShell(
    <main className="w-full px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        {/* HERO SECTION (Deep Blue to Indigo Banner + Ward Selector Card) */}
        <section className="relative overflow-hidden bg-gradient-to-r from-blue-900 via-indigo-900 to-indigo-800 text-white rounded-2xl p-6 sm:p-8 shadow-sm">
          <div className="pointer-events-none absolute -top-24 -right-24 h-64 w-64 rounded-full bg-white/10 blur-3xl" />
          <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2.5 flex-wrap">
                <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
                  Welcome back, {user?.name || 'Parent'}
                </h1>
                <Badge className="bg-white/15 text-white border border-white/25 text-[11px] font-mono">
                  {user?.login_id || '—'}
                </Badge>
              </div>
              <p className="text-sm text-blue-100">
                Monitoring academic progress, attendance, and campus updates for{' '}
                <span className="font-semibold text-white">{activeChild?.name || 'your ward'}</span>.
              </p>
            </div>

            {/* Right Side: Ward Selector Glass Card */}
            <div className="bg-white/10 backdrop-blur-md border border-white/20 rounded-2xl p-3.5 flex items-center justify-between gap-4 shrink-0">
              <div className="min-w-0">
                <p className="text-[11px] uppercase tracking-wider text-blue-200 font-semibold">
                  Active Ward
                </p>
                <p className="text-sm font-bold text-white truncate">
                  {activeChild?.name || 'Select Ward'}
                </p>
                <p className="text-[11px] text-blue-100 truncate">
                  {activeChild?.student_id || activeChild?.roll_number || 'STU-ID'}
                </p>
              </div>
              <ParentChildSwitcher
                childrenList={linkedChildren}
                selectedChildId={selectedChildId}
                onSelectChild={(childId) => {
                  setSelectedChildId(childId);
                  toast({
                    title: 'Ward Switched',
                    description: `Switched portal view to ${linkedChildren.find(c => c.student.id === childId)?.student.name}.`,
                  });
                }}
              />
            </div>
          </div>
        </section>

        {/* TAB CONTENT RENDERING */}
        <AnimatePresence mode="wait">
          <motion.div
            key={activeTab}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2 }}
          >
            {activeTab === 'dashboard' && (
              <div className="space-y-6">
                {/* Full-Width Ward Info Card */}
                <div className="bg-white border border-slate-200 rounded-2xl shadow-sm p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-center gap-4">
                    <div className="h-14 w-14 rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white font-bold text-lg flex items-center justify-center shrink-0 shadow-xs overflow-hidden">
                      {activeChild?.avatar_url ? (
                        <img src={activeChild.avatar_url} alt={activeChild.name} className="h-full w-full object-cover" />
                      ) : (
                        <span>{getInitials(activeChild?.name)}</span>
                      )}
                    </div>
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h2 className="text-base font-bold text-slate-900">{activeChild?.name}</h2>
                        <Badge className="bg-blue-50 text-blue-700 border border-blue-200 text-[11px] font-mono">
                          {activeChild?.student_id || activeChild?.roll_number || 'STU-ID'}
                        </Badge>
                      </div>
                      <p className="text-xs text-slate-800 dark:text-slate-200 font-medium mt-1">
                        {activeChild?.department || 'Department'} • Year {Math.ceil((Number((activeChild as any)?.current_semester) || 1) / 2)} • Semester {Number((activeChild as any)?.current_semester) || 1} ({activeChild?.class_name || 'Semester 1'}) • {activeRelationship}
                      </p>
                    </div>
                  </div>

                  {linkedChildren.length > 1 && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setActiveTab('my_children')}
                      className="text-xs border-slate-200 text-slate-700 hover:bg-slate-50 rounded-xl self-start sm:self-auto"
                    >
                      <Users className="w-3.5 h-3.5 mr-1.5" /> View All {linkedChildren.length} Children
                    </Button>
                  )}
                </div>

                {/* STATS ROW (Strict 4-column grid, gap-6) */}
                <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
                  <motion.div
                    whileHover={{ y: -4 }}
                    transition={{ type: 'spring', stiffness: 350, damping: 24 }}
                    onClick={() => setActiveTab('attendance')}
                    className="bg-white border border-slate-200 rounded-2xl shadow-sm p-5 cursor-pointer flex flex-col justify-between gap-3"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-500">Attendance</span>
                      <div className="h-9 w-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
                        <Calendar className="h-4 w-4" />
                      </div>
                    </div>
                    <div>
                      <div className="text-2xl font-extrabold text-slate-900">{attendanceRate}%</div>
                      <div className="h-1.5 w-full rounded-full bg-slate-100 mt-2.5 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-blue-600 transition-all duration-500"
                          style={{ width: `${Math.min(100, Math.max(0, attendanceRate))}%` }}
                        />
                      </div>
                    </div>
                  </motion.div>

                  <motion.div
                    whileHover={{ y: -4 }}
                    transition={{ type: 'spring', stiffness: 350, damping: 24 }}
                    onClick={() => setActiveTab('results')}
                    className="bg-white border border-slate-200 rounded-2xl shadow-sm p-5 cursor-pointer flex flex-col justify-between gap-3"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-500">Exam Results</span>
                      <div className="h-9 w-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                        <Award className="h-4 w-4" />
                      </div>
                    </div>
                    <div>
                      <div className="text-2xl font-extrabold text-emerald-600">{examResults.length} Published</div>
                      <div className="h-1.5 w-full rounded-full bg-slate-100 mt-2.5 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-emerald-500 transition-all duration-500"
                          style={{ width: examResults.length > 0 ? '100%' : '12%' }}
                        />
                      </div>
                    </div>
                  </motion.div>

                  <motion.div
                    whileHover={{ y: -4 }}
                    transition={{ type: 'spring', stiffness: 350, damping: 24 }}
                    onClick={() => setActiveTab('exams')}
                    className="bg-white border border-slate-200 rounded-2xl shadow-sm p-5 cursor-pointer flex flex-col justify-between gap-3"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-500">Upcoming Exams</span>
                      <div className="h-9 w-9 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center">
                        <FileText className="h-4 w-4" />
                      </div>
                    </div>
                    <div>
                      <div className="text-2xl font-extrabold text-purple-600">{upcomingExamsCount} Sessions</div>
                      <div className="h-1.5 w-full rounded-full bg-slate-100 mt-2.5 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-purple-500 transition-all duration-500"
                          style={{ width: upcomingExamsCount > 0 ? '70%' : '10%' }}
                        />
                      </div>
                    </div>
                  </motion.div>

                  <motion.div
                    whileHover={{ y: -4 }}
                    transition={{ type: 'spring', stiffness: 350, damping: 24 }}
                    onClick={() => setActiveTab('fees')}
                    className="bg-white border border-slate-200 rounded-2xl shadow-sm p-5 cursor-pointer flex flex-col justify-between gap-3"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-500">Academic Fees</span>
                      <div className="h-9 w-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
                        <CreditCard className="h-4 w-4" />
                      </div>
                    </div>
                    <div>
                      <div className="text-2xl font-extrabold text-slate-900">
                        {pendingFeeAmount === 0 ? 'Settled' : `₹${pendingFeeAmount.toLocaleString('en-IN')}`}
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-slate-100 mt-2.5 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-amber-500 transition-all duration-500"
                          style={{ width: pendingFeeAmount === 0 ? '100%' : '45%' }}
                        />
                      </div>
                    </div>
                  </motion.div>
                </div>

                {/* QUICK ACTIONS ROW (Strict 4-column grid, gap-6) */}
                <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
                  {[
                    { id: 'timetable', label: 'Class Timetable', desc: 'Weekly schedule', icon: Clock, tint: 'bg-blue-50 text-blue-600' },
                    { id: 'hall_tickets', label: 'Hall Ticket', desc: 'Exam admit pass', icon: Receipt, tint: 'bg-purple-50 text-purple-600' },
                    { id: 'assignments', label: 'Assignments', desc: `${pendingAssignmentsCount} active tasks`, icon: BookOpen, tint: 'bg-emerald-50 text-emerald-600' },
                    { id: 'contact', label: 'Contact HOD', desc: 'Department desk', icon: Phone, tint: 'bg-amber-50 text-amber-600' },
                  ].map((action) => {
                    const ActionIcon = action.icon;
                    return (
                      <motion.button
                        key={action.id}
                        type="button"
                        whileHover={{ y: -3 }}
                        onClick={() => setActiveTab(action.id)}
                        className="group bg-white border border-slate-200 rounded-2xl shadow-sm hover:shadow-md p-5 flex items-center justify-between gap-3 text-left transition-shadow cursor-pointer"
                      >
                        <div className="flex items-center gap-3.5 min-w-0">
                          <div className={`h-10 w-10 rounded-xl ${action.tint} flex items-center justify-center shrink-0`}>
                            <ActionIcon className="h-5 w-5" />
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-slate-900 truncate">{action.label}</p>
                            <p className="text-xs text-slate-500 truncate">{action.desc}</p>
                          </div>
                        </div>
                        <ArrowRight className="h-4 w-4 text-slate-400 group-hover:text-slate-900 group-hover:translate-x-1 transition-all shrink-0" />
                      </motion.button>
                    );
                  })}
                </div>
              </div>
            )}

            {activeTab === 'my_children' && (
              <ParentMyChildrenView
                childrenList={linkedChildren}
                selectedChildId={selectedChildId}
                onSelectChild={setSelectedChildId}
                onNavigateTab={setActiveTab}
              />
            )}

            {activeTab === 'profile' && activeChild && (
              <ParentStudentProfileView
                student={activeChild}
                parentUser={user}
                relationship={activeRelationship}
              />
            )}

            {activeTab === 'attendance' && activeChild && (
              <div className="space-y-6">
                <ParentLeaveView studentId={activeChild.id} studentName={activeChild.name} />
                <ParentAttendanceView
                  studentId={activeChild.id}
                  studentName={activeChild.name}
                  className={activeChild.class_name}
                  department={activeChild.department}
                  currentSemester={(activeChild as any).current_semester}
                />
              </div>
            )}

            {activeTab === 'results' && activeChild && (
              <ParentResultsView
                studentId={activeChild.id}
                studentName={activeChild.name}
              />
            )}

            {activeTab === 'analytics' && activeChild && (
              <ParentPerformanceAnalyticsView
                studentId={activeChild.id}
                studentName={activeChild.name}
                attendanceRate={attendanceRate}
              />
            )}

            {activeTab === 'timetable' && activeChild && (
              <ParentClassTimetableView
                className={activeChild.class_name || 'Semester 1'}
                department={activeChild.department || 'Paramedical Sciences'}
                studentName={activeChild.name}
              />
            )}

            {activeTab === 'exams' && activeChild && (
              <ParentExamTimetableView
                className={activeChild.class_name || 'Semester 1'}
                department={activeChild.department || 'Paramedical Sciences'}
                studentName={activeChild.name}
              />
            )}

            {activeTab === 'hall_tickets' && activeChild && (
              <ParentHallTicketsView student={activeChild} />
            )}

            {activeTab === 'marks' && activeChild && (
              <ParentExamMarksView
                studentId={activeChild.id}
                studentName={activeChild.name}
              />
            )}

            {activeTab === 'fees' && activeChild && (
              <ParentFeesView
                student={activeChild}
                students={linkedChildren}
                onSelectStudent={setSelectedChildId}
              />
            )}

            {activeTab === 'disciplinary' && activeChild && (
              <StudentDisciplinaryTab studentId={activeChild.id} studentName={activeChild.name} />
            )}

            {activeTab === 'transit' && activeChild && (
              <Card className="border">
                <CardHeader className="flex flex-row items-center justify-between pb-3">
                  <div>
                    <CardTitle className="flex items-center gap-2 text-lg">
                      <Bus className="h-5 w-5 text-primary" />
                      Campus Bus &amp; Transit — {activeChild.name}
                    </CardTitle>
                    <CardDescription className="text-xs mt-0.5">
                      Assigned college transport route and driver details
                    </CardDescription>
                  </div>
                  <Button size="sm" onClick={() => window.location.href = '/track-bus'}>
                    <Navigation className="h-4 w-4 mr-1.5" />
                    Full Screen Map
                  </Button>
                </CardHeader>
                <CardContent className="space-y-4">
                  {!transportAssignment?.vehicle ? (
                    <div className="p-8 text-center text-sm text-muted-foreground border rounded-xl">
                      No campus bus route is currently assigned to {activeChild.name}.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="p-3 bg-muted/40 rounded-lg">
                        <span className="text-xs text-muted-foreground block">Assigned Fleet Vehicle</span>
                        <span className="font-bold text-sm text-foreground">
                          {transportAssignment.vehicle.vehicle_number || 'Assigned Bus'}
                          {transportAssignment.vehicle.route_name ? ` (${transportAssignment.vehicle.route_name})` : ''}
                        </span>
                        <span className="text-xs text-emerald-600 block mt-0.5 capitalize">
                          ● {transportAssignment.vehicle.status || 'Active'}
                        </span>
                      </div>
                      <div className="p-3 bg-muted/40 rounded-lg">
                        <span className="text-xs text-muted-foreground block">Assigned Boarding Stop</span>
                        <span className="font-semibold text-sm text-foreground">
                          {transportAssignment.stop_name || transportAssignment.pickup_point || 'Main Campus Stop'}
                        </span>
                      </div>
                      <div className="p-3 bg-muted/40 rounded-lg">
                        <span className="text-xs text-muted-foreground block">Driver Contact</span>
                        <span className="font-semibold text-sm text-foreground">
                          {transportAssignment.vehicle.driver_name || 'Transport Driver'}
                        </span>
                        {transportAssignment.vehicle.driver_phone && (
                          <a href={`tel:${transportAssignment.vehicle.driver_phone}`} className="text-xs text-primary font-medium hover:underline block mt-0.5">
                            {transportAssignment.vehicle.driver_phone}
                          </a>
                        )}
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>
            )}

            {activeTab === 'assignments' && activeChild && (
              <ParentAssignmentsView
                className={activeChild.class_name || 'Semester 1'}
                department={activeChild.department || ''}
                studentId={activeChild.id}
                studentName={activeChild.name}
              />
            )}

            {activeTab === 'hostel' && (
              <ParentHostelView linkedChildren={linkedChildren} parentId={user?.id} />
            )}

            {activeTab === 'announcements' && (
              <ParentAnnouncementsView />
            )}

            {activeTab === 'notifications' && user && (
              <ParentNotificationsView userId={user.id} />
            )}

            {activeTab === 'contact' && activeChild && (
              <ParentContactCollegeView
                parentName={user?.name || 'Parent'}
                studentName={activeChild.name}
                studentId={activeChild.id}
                className={activeChild.class_name || 'Semester 1'}
                department={activeChild.department || ''}
                parentId={user?.id}
              />
            )}

            {activeTab === 'settings' && (
              <ParentSettingsView />
            )}
          </motion.div>
        </AnimatePresence>
    </main>
  );
}
