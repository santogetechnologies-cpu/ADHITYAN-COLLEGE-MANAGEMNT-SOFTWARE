import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { db } from '@/services/supabase/database';
import { useToast } from '@/hooks/use-toast';
import { invalidateRequestCache } from '@/lib/requestCache';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { PortalSvgBackground } from '@/components/ui/PortalSvgBackground';
import {
  LayoutDashboard, Users, Briefcase, CalendarClock, GraduationCap, CalendarCheck,
  ShieldAlert, ClipboardCheck, FileBarChart2, Bell, Settings, MessageSquare,
  LogOut, Menu, X, RefreshCw, Loader2, Building2
} from 'lucide-react';
import { HodOverviewTab } from './hod/HodOverviewTab';
import { HodTeachersTab } from './hod/HodTeachersTab';
import { HodDepartmentStaffTab } from './hod/HodDepartmentStaffTab';
import { HodTeacherLeavesTab } from './hod/HodTeacherLeavesTab';
import { HodStudentsTab } from './hod/HodStudentsTab';
import { HodStudentLeavesTab } from './hod/HodStudentLeavesTab';
import { HodHelpdeskTab } from './hod/HodHelpdeskTab';
import { HodDisciplinaryTab } from './hod/HodDisciplinaryTab';
import { HodAttendanceTab } from './hod/HodAttendanceTab';
import { HodReportsTab } from './hod/HodReportsTab';
import { HodNotificationsTab } from './hod/HodNotificationsTab';
import { HodSettingsTab } from './hod/HodSettingsTab';

const HOD_NAV_ITEMS = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'teachers', label: 'Teachers', icon: Users },
  { id: 'department_staff', label: 'Department Staff', icon: Briefcase },
  { id: 'teacher_leaves', label: 'Teacher Leave Requests', icon: CalendarClock },
  { id: 'students', label: 'Students', icon: GraduationCap },
  { id: 'student_leaves', label: 'Student Leave Requests', icon: CalendarCheck },
  { id: 'helpdesk', label: 'Student Helpdesk', icon: MessageSquare },
  { id: 'disciplinary', label: 'Disciplinary Management', icon: ShieldAlert },
  { id: 'attendance', label: 'Department Attendance', icon: ClipboardCheck },
  { id: 'reports', label: 'Reports', icon: FileBarChart2 },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'settings', label: 'Settings', icon: Settings },
] as const;

type HodTabId = (typeof HOD_NAV_ITEMS)[number]['id'];

export default function HODDashboard() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();

  const [activeTab, setActiveTab] = useState<HodTabId>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [department, setDepartment] = useState(user?.department || 'Department');
  const [overview, setOverview] = useState<any>(null);
  const [teachers, setTeachers] = useState<any[]>([]);
  const [teacherLeaves, setTeacherLeaves] = useState<any[]>([]);
  const [students, setStudents] = useState<any[]>([]);
  const [studentLeaves, setStudentLeaves] = useState<any[]>([]);
  const [helpdeskConcerns, setHelpdeskConcerns] = useState<any[]>([]);
  const [disciplinary, setDisciplinary] = useState<any[]>([]);
  const [attendanceData, setAttendanceData] = useState<{ students: any[]; sessions: any[]; records: any[] }>({
    students: [],
    sessions: [],
    records: [],
  });
  const [notifications, setNotifications] = useState<any[]>([]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [ov, tRes, tlRes, stRes, slRes, hdRes, discRes, attRes, notifRes] = await Promise.all([
        db.getHodDashboardOverview(),
        db.getHodTeachers(),
        db.getHodTeacherLeaves(),
        db.getHodStudents(),
        db.getHodStudentLeaves(),
        db.getHodStudentConcerns().catch(() => ({ department: user?.department || '', concerns: [] })),
        db.getHodDisciplinaryRecords(),
        db.getHodDepartmentAttendance(),
        db.getHodNotifications(),
      ]);

      setDepartment(ov?.department || tRes?.department || user?.department || 'Department');
      setOverview(ov);
      setTeachers(tRes?.teachers || []);
      setTeacherLeaves(tlRes?.leaves || []);
      setStudents(stRes?.students || []);
      setStudentLeaves(slRes?.requests || []);
      setHelpdeskConcerns(hdRes?.concerns || []);
      setDisciplinary(discRes?.records || []);
      setAttendanceData({
        students: attRes?.students || [],
        sessions: attRes?.sessions || [],
        records: attRes?.records || [],
      });
      setNotifications(notifRes?.notifications || []);
    } catch (err: any) {
      setError(err?.message || 'Failed to load HOD portal data.');
    } finally {
      setLoading(false);
    }
  }, [user?.department]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleLogout = async () => {
    await logout();
    navigate('/hod-login', { replace: true });
  };

  const handleDecideTeacherLeave = async (leaveId: string, decision: 'Approve' | 'Reject', reason?: string) => {
    try {
      await db.decideHodTeacherLeave(leaveId, decision, reason);
      toast({
        title: decision === 'Approve' ? 'Forwarded to Principal' : 'Leave Rejected',
        description:
          decision === 'Approve'
            ? 'Teacher leave approved by HOD and forwarded to Principal for final approval.'
            : 'Teacher leave request rejected and applicant notified.',
      });
      await loadAll();
    } catch (err: any) {
      toast({ title: 'Action Failed', description: err?.message || 'Could not update leave.', variant: 'destructive' });
    }
  };

  const handleDecideStudentLeave = async (requestId: string, decision: 'Approve' | 'Reject', note?: string) => {
    try {
      await db.decideHodStudentLeave(requestId, decision, note);
      toast({
        title: `Student Leave ${decision === 'Approve' ? 'Approved' : 'Rejected'}`,
        description: 'Student has been notified.',
      });
      await loadAll();
    } catch (err: any) {
      toast({ title: 'Action Failed', description: err?.message || 'Could not update leave.', variant: 'destructive' });
    }
  };

  const handleUpdateHelpdeskConcern = async (concernId: string, status: any, resolutionNotes?: string) => {
    try {
      await db.updateHodStudentConcern(concernId, status, resolutionNotes);
      toast({
        title: 'Reply Sent to Student',
        description: `Helpdesk ticket updated to ${status}.`,
      });
      await loadAll();
    } catch (err: any) {
      toast({ title: 'Update Failed', description: err?.message || 'Could not update helpdesk ticket.', variant: 'destructive' });
    }
  };

  const handleCreateDisciplinary = async (payload: any) => {
    try {
      await db.createHodDisciplinaryRecord(payload);
      toast({ title: 'Incident Recorded', description: 'Disciplinary record saved for department student.' });
      await loadAll();
    } catch (err: any) {
      toast({ title: 'Save Failed', description: err?.message || 'Could not record incident.', variant: 'destructive' });
      throw err;
    }
  };

  const handleUpdateDisciplinary = async (payload: any) => {
    try {
      await db.updateHodDisciplinaryRecord(payload);
      toast({ title: 'Record Updated', description: 'Disciplinary status updated.' });
      await loadAll();
    } catch (err: any) {
      toast({ title: 'Update Failed', description: err?.message || 'Could not update record.', variant: 'destructive' });
      throw err;
    }
  };

  const handleMarkNotificationRead = async (id?: string, markAll = false) => {
    try {
      await db.markHodNotificationRead(id, markAll);
      setNotifications((prev) =>
        prev.map((n) => (markAll || n.id === id ? { ...n, read: true, is_read: true } : n))
      );
    } catch (err: any) {
      toast({ title: 'Error', description: err?.message || 'Failed to update notification.', variant: 'destructive' });
    }
  };

  const handleReplyNotification = async (notificationId: string, replyText: string) => {
    try {
      await db.replyHodNotification(notificationId, replyText);
      setNotifications((prev) =>
        prev.map((n) => (n.id === notificationId ? { ...n, read: true, is_read: true } : n))
      );
      toast({
        title: 'Reply Sent',
        description: 'Your reply has been sent to administration.',
      });
    } catch (err: any) {
      toast({ title: 'Reply Failed', description: err?.message || 'Failed to send reply.', variant: 'destructive' });
      throw err;
    }
  };

  const unreadNotifs = notifications.filter((n) => !n.read).length;
  const pendingTeacherCount = teacherLeaves.filter((l) => l.status === 'Pending_HOD' || l.status === 'Pending').length;
  const pendingStudentCount = studentLeaves.filter((l) => l.status === 'Pending').length;
  const pendingHelpdeskCount = helpdeskConcerns.filter((c) => c.status === 'Pending' || c.status === 'In Progress').length;

  const sidebarContent = (
    <div
      className="relative flex flex-col h-full overflow-hidden text-white"
      style={{ background: 'linear-gradient(180deg, #081B33 0%, #0B2340 56%, #163D6E 100%)' }}
    >
      {/* Subtle Department Dot Pattern & #7EB5E4 Watermark SVG */}
      <svg aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.1]">
        <defs>
          <pattern id="hod-dot-pat" width="22" height="22" patternUnits="userSpaceOnUse">
            <circle cx="3" cy="3" r="1.2" fill="#7EB5E4" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#hod-dot-pat)" />
      </svg>
      <svg
        aria-hidden="true"
        viewBox="0 0 120 120"
        fill="none"
        stroke="#E6F0FA"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="pointer-events-none absolute -right-6 bottom-16 h-40 w-40 opacity-[0.12]"
      >
        <rect x="26" y="20" width="68" height="82" rx="4" />
        <path d="M44 40H52M68 40H76M44 58H52M68 58H76M44 76H52M68 76H76" />
      </svg>

      <div className="relative z-10 p-4 border-b border-white/15">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-[#1E56A0]/30 border border-[#7EB5E4]/50 flex items-center justify-center shrink-0">
            <Building2 className="w-5 h-5 text-[#7EB5E4]" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-bold text-white truncate">HOD Portal</p>
            <p className="text-[11px] text-[#7EB5E4] font-medium truncate">{department}</p>
          </div>
        </div>
      </div>

      <nav className="sidebar-scroll relative z-10 flex-1 overflow-y-auto p-3 space-y-1">
        {HOD_NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          const badgeCount =
            item.id === 'teacher_leaves'
              ? pendingTeacherCount
              : item.id === 'student_leaves'
                ? pendingStudentCount
                : item.id === 'helpdesk'
                  ? pendingHelpdeskCount
                  : item.id === 'notifications'
                    ? unreadNotifs
                    : 0;

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setActiveTab(item.id);
                setMobileMenuOpen(false);
              }}
              className={`group relative w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-medium transition-all duration-200 ${
                active
                  ? 'bg-white/[0.16] text-white shadow-xs'
                  : 'text-white/80 hover:bg-white/[0.09] hover:text-white'
              }`}
            >
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-r-full bg-[#7EB5E4] shadow-[0_0_10px_rgba(126, 181, 228,0.9)]"
                />
              )}
              <span className="flex items-center gap-2.5 truncate">
                <Icon className={`w-4 h-4 shrink-0 transition-transform duration-200 group-hover:scale-110 ${active ? 'text-[#7EB5E4]' : 'text-[#E6F0FA]/75'}`} />
                <span className="truncate">{item.label}</span>
              </span>
              {badgeCount > 0 && (
                <Badge className="bg-[#7EB5E4] text-[#0B2340] border-0 text-[10px] font-bold px-1.5 py-0 h-4">
                  {badgeCount}
                </Badge>
              )}
            </button>
          );
        })}
      </nav>

      <div className="relative z-10 p-3 border-t border-white/15 bg-black/10">
        <Button
          variant="ghost"
          size="sm"
          className="w-full justify-start text-[#7EB5E4] hover:text-[#0B2340] hover:bg-[#E6F0FA] text-xs"
          onClick={handleLogout}
        >
          <LogOut className="w-4 h-4 mr-2" /> Sign Out
        </Button>
      </div>
    </div>
  );

  return (
    <div className="relative min-h-screen flex bg-[#F7F4EE]">
      <PortalSvgBackground variant="hod" />
      {/* Desktop Sidebar */}
      <aside className="relative z-20 hidden lg:block w-64 shrink-0 border-r border-[#0B2340]/15 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-64 h-full shadow-xl">{sidebarContent}</div>
          <div className="flex-1 bg-black/40" onClick={() => setMobileMenuOpen(false)} />
        </div>
      )}

      {/* Main Content */}
      <div className="relative z-10 flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 bg-white border-b border-slate-200 px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Button
              variant="ghost"
              size="icon"
              className="lg:hidden"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Toggle navigation"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </Button>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-bold text-slate-900 truncate">
                {HOD_NAV_ITEMS.find((i) => i.id === activeTab)?.label || 'HOD Portal'}
              </h1>
              <p className="text-[11px] text-slate-500 truncate">
                {user?.name || 'Head of Department'} • {department}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Button variant="outline" size="sm" className="h-8 text-xs" onClick={() => { invalidateRequestCache(); void loadAll(); }} disabled={loading}>
              <RefreshCw className={`w-3.5 h-3.5 mr-1 ${loading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Refresh</span>
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-8 text-xs relative"
              onClick={() => setActiveTab('notifications')}
            >
              <Bell className="w-3.5 h-3.5" />
              {unreadNotifs > 0 && (
                <span className="ml-1 text-[10px] font-bold text-teal-700">{unreadNotifs}</span>
              )}
            </Button>
            <Button variant="outline" size="sm" className="h-8 text-xs text-rose-600 border-rose-200" onClick={handleLogout}>
              <LogOut className="w-3.5 h-3.5 sm:mr-1" />
              <span className="hidden sm:inline">Logout</span>
            </Button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto">
          {loading && !overview ? (
            <div className="flex items-center justify-center py-20 gap-2 text-sm text-slate-500">
              <Loader2 className="w-5 h-5 animate-spin text-teal-700" />
              Loading {department} HOD workspace...
            </div>
          ) : error ? (
            <div className="p-6 rounded-xl border border-rose-200 bg-rose-50 text-rose-800 text-sm space-y-2">
              <p className="font-bold">Unable to load HOD Portal</p>
              <p className="text-xs">{error}</p>
              <Button size="sm" variant="outline" onClick={loadAll}>Retry</Button>
            </div>
          ) : (
            <>
              {activeTab === 'dashboard' && (
                <HodOverviewTab
                  department={department}
                  overview={overview}
                  onNavigate={(tab) => setActiveTab(tab as HodTabId)}
                />
              )}
              {activeTab === 'teachers' && (
                <HodTeachersTab department={department} teachers={teachers} />
              )}
              {activeTab === 'department_staff' && (
                <HodDepartmentStaffTab
                  department={department}
                  teachers={teachers}
                  parentLoading={loading}
                  onReload={loadAll}
                />
              )}
              {activeTab === 'teacher_leaves' && (
                <HodTeacherLeavesTab
                  department={department}
                  leaves={teacherLeaves}
                  onDecide={handleDecideTeacherLeave}
                />
              )}
              {activeTab === 'students' && (
                <HodStudentsTab department={department} students={students} />
              )}
              {activeTab === 'student_leaves' && (
                <HodStudentLeavesTab
                  department={department}
                  requests={studentLeaves}
                  onDecide={handleDecideStudentLeave}
                />
              )}
              {activeTab === 'helpdesk' && (
                <HodHelpdeskTab
                  department={department}
                  concerns={helpdeskConcerns}
                  onUpdateConcern={handleUpdateHelpdeskConcern}
                />
              )}
              {activeTab === 'disciplinary' && (
                <HodDisciplinaryTab
                  department={department}
                  students={students}
                  records={disciplinary}
                  onCreate={handleCreateDisciplinary}
                  onUpdate={handleUpdateDisciplinary}
                />
              )}
              {activeTab === 'attendance' && (
                <HodAttendanceTab
                  department={department}
                  students={attendanceData.students}
                  sessions={attendanceData.sessions}
                  records={attendanceData.records}
                />
              )}
              {activeTab === 'reports' && (
                <HodReportsTab
                  department={department}
                  students={students}
                  teachers={teachers}
                  teacherLeaves={teacherLeaves}
                  studentLeaves={studentLeaves}
                  disciplinary={disciplinary}
                />
              )}
              {activeTab === 'notifications' && (
                <HodNotificationsTab
                  notifications={notifications}
                  onMarkRead={handleMarkNotificationRead}
                  onReply={handleReplyNotification}
                />
              )}
              {activeTab === 'settings' && user && (
                <HodSettingsTab user={user} department={department} onLogout={handleLogout} />
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
