import { useState, useEffect, useCallback } from 'react';
import { useRealtimeSubscription } from '@/hooks/useRealtimeSubscription';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { isValidMobile10, sanitizeMobileInput, MOBILE_VALIDATION_ERROR } from '@/lib/phoneValidation';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Users,
  Calendar,
  MessageSquare,
  Bell,
  CheckCircle,
  Clock,
  Loader2,
  Plus,
  Search,
  UserCheck,
  UserPlus,
  Phone,
  LogOut,
  GraduationCap,
  Filter,
  FileCheck2,
  Mail
} from 'lucide-react';
import { db } from '@/services/supabase/database';
import { fetchEmployeeDirectory } from '@/services/employeeDirectoryService';
import { supabase } from '@/lib/supabase';
import { ReceptionVisitor, ReceptionAppointment, ReceptionEnquiry, CalendarEvent, Profile, AdmissionApplication } from '@/types/database.types';
import { useToast } from '@/hooks/use-toast';
import { ComprehensiveAdmissionDialog } from '@/components/admission/ComprehensiveAdmissionDialog';
import { ComprehensiveStudentSearchDialog } from '@/components/reception/ComprehensiveStudentSearchDialog';
import { ParentAccountManagementDialog } from '@/components/parent/ParentAccountManagementDialog';
import { useCollegeCourses } from '@/hooks/useCollegeCourses';

const ALL_ROLES_LIST = [
  { id: 'student', label: 'Students' },
  { id: 'parent', label: 'Parents' },
  { id: 'teacher', label: 'Teachers & Faculty' },
  { id: 'hod', label: 'Heads of Department (HOD)' },
  { id: 'admin', label: 'Admins' },
  { id: 'principal', label: 'Principal & Deans' },
  { id: 'finance_manager', label: 'Finance Managers' },
  { id: 'accountant', label: 'Accountants' },
  { id: 'hr_manager', label: 'HR Managers' },
  { id: 'receptionist', label: 'Receptionists' },
  { id: 'store_manager', label: 'Store Keepers' },
  { id: 'transport_driver', label: 'Transport Drivers' },
  { id: 'librarian', label: 'Librarians' },
  { id: 'hostel_warden', label: 'Hostel Wardens' },
  { id: 'placement_officer', label: 'Placement Officers' }
];

export default function ReceptionistDashboard() {
  const { toast } = useToast();
  const { collegeCourses } = useCollegeCourses();
  const [loading, setLoading] = useState(true);
  const [visitors, setVisitors] = useState<ReceptionVisitor[]>([]);
  const [appointments, setAppointments] = useState<ReceptionAppointment[]>([]);
  const [enquiries, setEnquiries] = useState<ReceptionEnquiry[]>([]);
  const [notices, setNotices] = useState<CalendarEvent[]>([]);
  const [staffUsers, setStaffUsers] = useState<Profile[]>([]);
  const [admissions, setAdmissions] = useState<AdmissionApplication[]>([]);

  // Admission Table Search & Filter States
  const [admissionSearch, setAdmissionSearch] = useState('');
  const [admissionFilter, setAdmissionFilter] = useState<'today' | 'all'>('today');
  const [admissionStatusFilter, setAdmissionStatusFilter] = useState<string>('all');

  // Dialog States
  const [visitorDialogOpen, setVisitorDialogOpen] = useState(false);
  const [appointmentDialogOpen, setAppointmentDialogOpen] = useState(false);
  const [enquiryDialogOpen, setEnquiryDialogOpen] = useState(false);
  const [noticeDialogOpen, setNoticeDialogOpen] = useState(false);
  const [searchDialogOpen, setSearchDialogOpen] = useState(false);
  const [admissionDialogOpen, setAdmissionDialogOpen] = useState(false);
  const [admissionInitialData, setAdmissionInitialData] = useState<{
    studentName?: string;
    studentEmail?: string;
    studentPhone?: string;
    parentName?: string;
    parentPhone?: string;
    parentEmail?: string;
    course?: string;
  } | null>(null);
  const [parentLinkingDialogOpen, setParentLinkingDialogOpen] = useState(false);
  const [updateVisitorDialogOpen, setUpdateVisitorDialogOpen] = useState(false);
  const [respondEnquiryDialogOpen, setRespondEnquiryDialogOpen] = useState(false);
  const [lookupStudent, setLookupStudent] = useState<any | null>(null);

  // Form states
  const [selectedVisitor, setSelectedVisitor] = useState<ReceptionVisitor | null>(null);
  const [selectedEnquiry, setSelectedEnquiry] = useState<ReceptionEnquiry | null>(null);

  const [newVisitor, setNewVisitor] = useState({
    name: '',
    purpose: '',
    time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    status: 'checked_in' as 'checked_in' | 'waiting' | 'completed' | 'pending',
    contact: '',
    host_person: '',
    badge_number: ''
  });

  const [newAppointment, setNewAppointment] = useState({
    person: '',
    with_whom: '',
    with_user_id: '',
    contact: '',
    time: '10:00 AM',
    type: 'meeting' as 'meeting' | 'interview' | 'business' | 'counseling',
    status: 'scheduled' as 'scheduled' | 'in_progress' | 'completed' | 'cancelled',
    notes: ''
  });

  const [newEnquiry, setNewEnquiry] = useState({
    type: 'Admission',
    parent_name: '',
    contact: '',
    email: '',
    grade: '',
    priority: 'medium' as 'low' | 'medium' | 'high',
    status: 'pending' as 'pending' | 'in_progress' | 'resolved',
    notes: ''
  });

  const [newNotice, setNewNotice] = useState({
    title: '',
    description: '',
    category: 'meeting' as any,
    priority: 'medium' as any
  });
  const [targetRole, setTargetRole] = useState<string>('student');
  const [lookupDocuments, setLookupDocuments] = useState<any[]>([]);
  const [lookupLoading, setLookupLoading] = useState(false);

  const [submitting, setSubmitting] = useState(false);

  // Load All Active Staff (Excluding Student and Parent)
  const loadStaffUsers = useCallback(async () => {
    try {
      const directory = await fetchEmployeeDirectory();
      setStaffUsers(directory as any[]);
    } catch (err) {
      console.warn('Failed to load active staff users:', err);
    }
  }, []);

  const loadReceptionData = useCallback(async () => {
    try {
      const [visData, appData, enqData, eventsData, admissionApps] = await Promise.all([
        db.getReceptionVisitors().catch(() => []),
        db.getReceptionAppointments().catch(() => []),
        db.getReceptionEnquiries().catch(() => []),
        db.getCalendarEvents().catch(() => []),
        db.getAdmissionApplications().catch(() => [])
      ]);
      setVisitors(visData || []);
      setAppointments(appData || []);
      setEnquiries(enqData || []);
      setNotices(eventsData || []);
      setAdmissions(admissionApps || []);
    } catch (err) {
      console.error('Failed to load reception data:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadReceptionData();
    loadStaffUsers();
  }, [loadReceptionData, loadStaffUsers]);

  useEffect(() => {
    if (visitorDialogOpen) {
      setNewVisitor({
        name: '',
        purpose: '',
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        status: 'checked_in',
        contact: '',
        host_person: '',
        badge_number: '',
      });
    }
  }, [visitorDialogOpen]);

  // Real-time synchronization
  useRealtimeSubscription({ table: 'reception_visitors', onChange: loadReceptionData, onReconnect: loadReceptionData });
  useRealtimeSubscription({ table: 'reception_appointments', onChange: loadReceptionData, onReconnect: loadReceptionData });
  useRealtimeSubscription({ table: 'reception_enquiries', onChange: loadReceptionData, onReconnect: loadReceptionData });
  useRealtimeSubscription({ table: 'calendar_events', onChange: loadReceptionData, onReconnect: loadReceptionData });
  useRealtimeSubscription({ table: 'admission_applications', onChange: loadReceptionData, onReconnect: loadReceptionData });

  // Handle New Visitor Check-In
  const handleCheckInVisitor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newVisitor.name.trim() || !newVisitor.purpose.trim() || !newVisitor.contact.trim()) {
      toast({ title: 'Validation Error', description: 'Please fill in visitor name, purpose and contact number.', variant: 'destructive' });
      return;
    }
    if (!isValidMobile10(newVisitor.contact)) {
      toast({ title: 'Invalid Contact Number', description: MOBILE_VALIDATION_ERROR, variant: 'destructive' });
      return;
    }
    setSubmitting(true);
    try {
      const created = await db.createReceptionVisitor({
        name: newVisitor.name.trim(),
        purpose: newVisitor.purpose.trim(),
        time: newVisitor.time,
        status: newVisitor.status,
        contact: newVisitor.contact.trim(),
        host_person: newVisitor.host_person.trim() || undefined,
        badge_number: newVisitor.badge_number.trim() || undefined
      });

      if (created) {
        toast({ title: 'Visitor Checked In', description: `${created.name} registered into reception log.` });
        setVisitorDialogOpen(false);
        setNewVisitor({
          name: '',
          purpose: '',
          time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          status: 'checked_in',
          contact: '',
          host_person: '',
          badge_number: ''
        });
        loadReceptionData();
      } else {
        toast({ title: 'Failed', description: 'Unable to check in visitor.', variant: 'destructive' });
      }
    } catch (err: any) {
      toast({ title: 'Error', description: err.message || 'Check-in failed.', variant: 'destructive' });
    } finally {
      setSubmitting(false);
    }
  };

  // Handle Status Update / Check-Out for Visitor
  const handleUpdateVisitorStatus = async (status: ReceptionVisitor['status']) => {
    if (!selectedVisitor) return;
    setSubmitting(true);
    try {
      const isCheckingOut = status === 'completed';
      const ok = await db.updateReceptionVisitorStatus(selectedVisitor.id, status, {
        check_out_time: isCheckingOut ? new Date().toISOString() : undefined
      });
      if (ok) {
        toast({
          title: isCheckingOut ? 'Visitor Checked Out' : 'Status Updated',
          description: isCheckingOut
            ? `${selectedVisitor.name} has checked out successfully.`
            : `Visitor status changed to ${status.replace('_', ' ')}.`
        });
        setUpdateVisitorDialogOpen(false);
        setSelectedVisitor(null);
        loadReceptionData();
      }
    } catch (err: any) {
      toast({ title: 'Error', description: err.message, variant: 'destructive' });
    } finally {
      setSubmitting(false);
    }
  };

  // Handle Book Appointment
  const handleBookAppointment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAppointment.person.trim() || !newAppointment.with_whom.trim()) {
      toast({ title: 'Validation Error', description: 'Please provide person name and select host staff.', variant: 'destructive' });
      return;
    }
    setSubmitting(true);
    try {
      const created = await db.createReceptionAppointment({
        person: newAppointment.person.trim(),
        with_whom: newAppointment.with_whom.trim(),
        with_user_id: newAppointment.with_user_id || undefined,
        contact: newAppointment.contact.trim() || undefined,
        time: newAppointment.time,
        type: newAppointment.type,
        status: newAppointment.status,
        notes: newAppointment.notes.trim() || undefined
      });

      if (created) {
        // Send notification to the host user if host user ID is bound
        if (newAppointment.with_user_id) {
          await db.notifyMany([newAppointment.with_user_id], 'New Appointment Scheduled', `Official appointment scheduled with ${newAppointment.person} at ${newAppointment.time} (${newAppointment.type}).`, 'info', 'medium');
        }

        toast({
          title: 'Appointment Booked',
          description: `Appointment with ${created.with_whom} confirmed and host notified.`
        });
        setAppointmentDialogOpen(false);
        setNewAppointment({
          person: '',
          with_whom: '',
          with_user_id: '',
          contact: '',
          time: '10:00 AM',
          type: 'meeting',
          status: 'scheduled',
          notes: ''
        });
        loadReceptionData();
      } else {
        toast({
          title: 'Booking Failed',
          description: 'Unable to save appointment in Supabase. Please verify your permissions and try again.',
          variant: 'destructive'
        });
      }
    } catch (err: any) {
      toast({ title: 'Error', description: err.message, variant: 'destructive' });
    } finally {
      setSubmitting(false);
    }
  };

  // Handle Appointment Status Change / Host Notification
  const handleAppointmentNotify = async (appointment: ReceptionAppointment) => {
    try {
      const nextStatus = appointment.status === 'scheduled' ? 'in_progress' : 'completed';
      const ok = await db.updateReceptionAppointmentStatus(appointment.id, nextStatus);
      if (ok) {
        if (appointment.with_user_id) {
          await db.notifyMany([appointment.with_user_id], `Appointment Update: ${nextStatus.replace('_', ' ').toUpperCase()}`, `Visitor ${appointment.person} status updated to ${nextStatus.replace('_', ' ')}.`, 'info', 'high');
        }

        toast({
          title: 'Status Updated',
          description: `Appointment status set to ${nextStatus.replace('_', ' ')}.`
        });
        loadReceptionData();
      }
    } catch (err: any) {
      toast({ title: 'Error', description: err.message, variant: 'destructive' });
    }
  };

  // Handle New Enquiry (Notifies Admin and Principal/Dean)
  const handleCreateEnquiry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newEnquiry.parent_name.trim() || !newEnquiry.contact.trim()) {
      toast({ title: 'Validation Error', description: 'Please enter enquirer name and contact phone number.', variant: 'destructive' });
      return;
    }
    setSubmitting(true);
    try {
      const code = `ENQ${Date.now().toString().slice(-4)}`;
      const created = await db.createReceptionEnquiry({
        enquiry_code: code,
        type: newEnquiry.type,
        parent_name: newEnquiry.parent_name.trim(),
        grade: newEnquiry.grade.trim(),
        priority: newEnquiry.priority,
        status: 'pending',
        phone: newEnquiry.contact.trim(),
        email: newEnquiry.email.trim() || undefined,
        notes: newEnquiry.notes.trim() || undefined
      });

      if (created) {
        // Query Admin and Principal/Dean profiles
        const { data: adminPrincipalUsers } = await supabase
          .from('profiles')
          .select('id, name, role')
          .in('role', ['admin', 'principal', 'dean']);

        if (adminPrincipalUsers && adminPrincipalUsers.length > 0) {
          const pr = (['low', 'medium', 'high'].includes(newEnquiry.priority) ? newEnquiry.priority : 'medium') as 'low' | 'medium' | 'high';
          await db.notifyMany(adminPrincipalUsers.map(u => u.id), `New Front-Desk Enquiry: ${code}`, `${newEnquiry.type} enquiry logged from ${newEnquiry.parent_name} (📞 ${newEnquiry.contact}) for ${newEnquiry.grade}. Priority: ${newEnquiry.priority.toUpperCase()}.`, 'info', pr);
        }

        toast({
          title: 'Enquiry Registered',
          description: `Reference code ${code}. Admin and Principal/Dean have been notified.`
        });
        setEnquiryDialogOpen(false);
        setNewEnquiry({
          type: 'Admission',
          parent_name: '',
          contact: '',
          email: '',
          grade: collegeCourses[0]?.name || '',
          priority: 'medium',
          status: 'pending',
          notes: ''
        });
        loadReceptionData();
      }
    } catch (err: any) {
      toast({ title: 'Error', description: err.message, variant: 'destructive' });
    } finally {
      setSubmitting(false);
    }
  };

  // Handle Respond / Resolve Enquiry
  const handleUpdateEnquiryStatus = async (status: ReceptionEnquiry['status']) => {
    if (!selectedEnquiry) return;
    setSubmitting(true);
    try {
      const ok = await db.updateReceptionEnquiryStatus(selectedEnquiry.id, status);
      if (ok) {
        toast({ title: 'Enquiry Updated', description: `Status set to ${status.replace('_', ' ')}.` });
        setRespondEnquiryDialogOpen(false);
        setSelectedEnquiry(null);
        loadReceptionData();
      }
    } catch (err: any) {
      toast({ title: 'Error', description: err.message, variant: 'destructive' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleConvertEnquiryToAdmission = (enquiry: ReceptionEnquiry) => {
    setAdmissionInitialData({
      studentName: enquiry.parent_name ? `${enquiry.parent_name}'s Ward` : '',
      parentName: enquiry.parent_name || '',
      parentPhone: enquiry.phone || '',
      parentEmail: enquiry.email || '',
      course: enquiry.grade || ''
    });
    setAdmissionDialogOpen(true);
  };

  // Handle Post Notice (Targeted Roles & Individual Recipients)
  const handlePostNotice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newNotice.title.trim()) {
      toast({ title: 'Validation Error', description: 'Please provide a notice title.', variant: 'destructive' });
      return;
    }
    if (!targetRole) {
      toast({ title: 'Validation Error', description: 'Please select a recipient role.', variant: 'destructive' });
      return;
    }
    setSubmitting(true);
    try {
      const mapRoleToCalendarAudience = (r: string): 'all' | 'students' | 'teachers' | 'parents' | 'staff' => {
        if (!r) return 'all';
        if (r === 'student') return 'students';
        if (r === 'parent') return 'parents';
        if (r === 'teacher' || r === 'hod') return 'teachers';
        return 'staff';
      };

      // 1. Post to campus notice calendar_events scoped to a valid calendar_events audience
      const created = await db.createCalendarEvent({
        title: newNotice.title,
        description: newNotice.description,
        date: new Date().toISOString().split('T')[0],
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        category: newNotice.category,
        target_audience: mapRoleToCalendarAudience(targetRole) as any,
        priority: newNotice.priority,
        status: 'upcoming'
      });

      // 2. Query target recipients strictly for the selected role
      const recipientIds = new Set<string>();
      if (targetRole) {
        const { data: roleUsers } = await supabase
          .from('profiles')
          .select('id')
          .eq('role', targetRole);

        if (roleUsers) {
          roleUsers.forEach(u => recipientIds.add(u.id));
        }
      }

      // 3. Batch insert notifications for targeted users only
      const recipientList = Array.from(recipientIds);
      let sentCount = 0;
      if (recipientList.length > 0) {
        const chunkSize = 100;
        for (let i = 0; i < recipientList.length; i += chunkSize) {
          const chunk = recipientList.slice(i, i + chunkSize);
          const npr = (['low', 'medium', 'high'].includes(newNotice.priority) ? newNotice.priority : 'medium') as 'low' | 'medium' | 'high';
          sentCount += await db.notifyMany(chunk, newNotice.title, newNotice.description || `Notice posted on front office board (${newNotice.category}).`, 'info', npr);
        }
      }

      if (created || sentCount > 0) {
        const roleLabel = ALL_ROLES_LIST.find(r => r.id === targetRole)?.label || targetRole || 'Selected Staff';
        toast({
          title: 'Notice Published & Dispatched',
          description: `Sent exclusively to ${roleLabel} (${recipientList.length} recipient${recipientList.length === 1 ? '' : 's'}).`
        });
        setNoticeDialogOpen(false);
        setNewNotice({
          title: '',
          description: '',
          category: 'meeting',
          priority: 'medium'
        });
        setTargetRole('student');
        loadReceptionData();
      } else {
        toast({
          title: 'Notice Failed',
          description: 'Could not publish notice or dispatch notifications. Please check permissions and try again.',
          variant: 'destructive',
        });
      }
    } catch (err: any) {
      toast({ title: 'Error', description: err.message, variant: 'destructive' });
    } finally {
      setSubmitting(false);
    }
  };

  // Compute Real Supabase Statistics
  const todayStr = new Date().toISOString().split('T')[0];
  const todayVisitors = visitors.filter(v => v.created_at?.startsWith(todayStr) || (v as any).date === todayStr);
  const currentlyOnCampus = visitors.filter(v => v.status === 'checked_in').length;
  const pendingAppointments = appointments.filter(a => a.status === 'scheduled').length;
  const pendingEnquiries = enquiries.filter(e => e.status === 'pending').length;

  const todayAdmissions = admissions.filter(a => {
    const d = a.created_at ? a.created_at.split('T')[0] : (a.submission_date || '');
    return d === todayStr;
  });
  const todayAdmittedCount = todayAdmissions.filter(a => a.status === 'Approved' || (a.status as string) === 'Admitted').length;

  const visitorStats = [
    {
      title: "Today's Admissions",
      value: todayAdmissions.length.toString(),
      icon: GraduationCap,
      trend: `${todayAdmittedCount} admitted/approved today`
    },
    {
      title: "Today's Visitors",
      value: todayVisitors.length.toString(),
      icon: Users,
      trend: `${currentlyOnCampus} currently on campus`
    },
    {
      title: 'Pending Appointments',
      value: pendingAppointments.toString(),
      icon: Calendar,
      trend: `${appointments.length} total scheduled today`
    },
    {
      title: 'Enquiries Logged',
      value: enquiries.length.toString(),
      icon: MessageSquare,
      trend: `${pendingEnquiries} pending response`
    },
    {
      title: 'Active Notices',
      value: notices.length.toString(),
      icon: Bell,
      trend: 'Institutional notice board'
    }
  ];

  // Filtered Admissions List for the table
  const displayedAdmissions = admissions.filter(app => {
    // Date filter
    if (admissionFilter === 'today') {
      const d = app.created_at ? app.created_at.split('T')[0] : (app.submission_date || '');
      if (d !== todayStr) return false;
    }

    // Status filter
    if (admissionStatusFilter !== 'all') {
      const st = (app.status || '').toLowerCase();
      if (admissionStatusFilter === 'admitted' && !st.includes('admitted') && !st.includes('approved')) return false;
      if (admissionStatusFilter === 'pending' && !st.includes('pending') && !st.includes('review') && !st.includes('submitted')) return false;
      if (admissionStatusFilter === 'rejected' && !st.includes('reject')) return false;
    }

    // Search term
    if (admissionSearch.trim()) {
      const q = admissionSearch.toLowerCase().trim();
      const nameMatch = (app.name || (app as any).student_name || '').toLowerCase().includes(q);
      const idMatch = (app.roll_number || (app as any).student_id || app.id || '').toLowerCase().includes(q);
      const courseMatch = (app.class_applied || app.class_name || (app as any).course || '').toLowerCase().includes(q);
      const phoneMatch = (app.phone || (app as any).contact || '').includes(q);
      return nameMatch || idMatch || courseMatch || phoneMatch;
    }

    return true;
  });

  return (
    <div className="space-y-6">
      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-3xl font-bold tracking-tight">Reception Hub</h1>
            {/* Check-in Visitor moved directly next to the title */}
            <Button size="sm" onClick={() => setVisitorDialogOpen(true)} className="gap-1.5 shadow-sm">
              <UserCheck className="h-4 w-4" />
              Check-in Visitor
            </Button>
          </div>
          <p className="text-muted-foreground text-sm mt-1">
            Front office management, visitor services & enquiry tracker
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => setSearchDialogOpen(true)}>
            <Search className="h-4 w-4 mr-2" />
            Student Search
          </Button>
          <Button variant="outline" size="sm" onClick={() => setNoticeDialogOpen(true)}>
            <Bell className="h-4 w-4 mr-2" />
            Post Notice
          </Button>
          <Button variant="outline" size="sm" onClick={() => setEnquiryDialogOpen(true)}>
            <MessageSquare className="h-4 w-4 mr-2" />
            New Enquiry
          </Button>
          <Button variant="outline" size="sm" onClick={() => setAppointmentDialogOpen(true)}>
            <Calendar className="h-4 w-4 mr-2" />
            Book Appointment
          </Button>
        </div>
      </div>

      {/* Real Supabase Database Statistics */}
      <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-5">
        {visitorStats.map((stat) => {
          const Icon = stat.icon;
          return (
            <Card
              key={stat.title}
              className="group shadow-2xs border-slate-200 transition-all duration-200 hover:-translate-y-1.5 hover:border-[#1E56A0]/60 hover:shadow-[0_14px_28px_-10px_rgba(11, 35, 64,0.20)]"
            >
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-xs font-semibold text-slate-600">
                  {stat.title}
                </CardTitle>
                <Icon className="h-4 w-4 text-muted-foreground transition-transform duration-200 group-hover:scale-110 group-hover:text-[#1E56A0]" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold font-mono text-slate-900">
                  {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : stat.value}
                </div>
                <p className="text-[11px] text-muted-foreground mt-0.5 truncate">
                  {stat.trend}
                </p>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        {/* Visitor Management */}
        <Card className="transition-all duration-200 hover:-translate-y-1 hover:border-[#1E56A0]/55 hover:shadow-[0_14px_28px_-12px_rgba(11, 35, 64,0.18)]">
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="flex items-center gap-2">
              <Users className="h-5 w-5" />
              Visitor Check-in/out Log
            </CardTitle>
            <Button size="sm" variant="ghost" onClick={() => setVisitorDialogOpen(true)}>
              <Plus className="h-4 w-4 mr-1" /> Add Visitor
            </Button>
          </CardHeader>
          <CardContent className="space-y-4">
            {visitors.length === 0 ? (
              <div className="text-center py-8 text-sm text-muted-foreground">
                <Users className="h-8 w-8 mx-auto mb-2 opacity-50" />
                No visitors logged today.
                <div className="mt-2">
                  <Button size="sm" variant="outline" onClick={() => setVisitorDialogOpen(true)}>
                    Check-in First Visitor
                  </Button>
                </div>
              </div>
            ) : (
              visitors.slice(0, 5).map((visitor) => (
                <div key={visitor.id} className="flex items-center justify-between p-3 border rounded-lg hover:bg-muted/50 transition-colors">
                  <div className="flex-1 pr-2">
                    <div className="font-medium flex items-center gap-2">
                      <span>{visitor.name}</span>
                      {visitor.badge_number && (
                        <Badge variant="outline" className="text-[10px] font-mono">
                          #{visitor.badge_number}
                        </Badge>
                      )}
                    </div>
                    <div className="text-sm text-muted-foreground">
                      {visitor.purpose} • In: {visitor.time}
                      {visitor.check_out_time && (
                        <span className="text-emerald-700 font-medium ml-1">
                          • Out: {new Date(visitor.check_out_time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-muted-foreground flex items-center gap-2 mt-0.5">
                      <span className="flex items-center gap-1">
                        <Phone className="h-3 w-3" />
                        {visitor.contact}
                      </span>
                      {visitor.host_person && (
                        <span>• Host: {visitor.host_person}</span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge
                      variant={
                        visitor.status === 'checked_in' ? 'default' :
                          visitor.status === 'waiting' ? 'secondary' :
                            visitor.status === 'completed' ? 'outline' : 'destructive'
                      }
                      className="capitalize text-xs"
                    >
                      {visitor.status === 'completed' ? 'Checked Out' : visitor.status.replace('_', ' ')}
                    </Badge>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setSelectedVisitor(visitor);
                        setUpdateVisitorDialogOpen(true);
                      }}
                    >
                      {visitor.status === 'checked_in' ? 'Check-out' : 'Update'}
                    </Button>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        {/* Today's Appointments */}
        <Card className="transition-all duration-200 hover:-translate-y-1 hover:border-[#1E56A0]/55 hover:shadow-[0_14px_28px_-12px_rgba(11, 35, 64,0.18)]">
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="flex items-center gap-2">
              <Calendar className="h-5 w-5" />
              Scheduled Appointments
            </CardTitle>
            <Button size="sm" variant="ghost" onClick={() => setAppointmentDialogOpen(true)}>
              <Plus className="h-4 w-4 mr-1" /> Book
            </Button>
          </CardHeader>
          <CardContent className="space-y-4">
            {appointments.length === 0 ? (
              <div className="text-center py-8 text-sm text-muted-foreground">
                <Calendar className="h-8 w-8 mx-auto mb-2 opacity-50" />
                No appointments scheduled today.
                <div className="mt-2">
                  <Button size="sm" variant="outline" onClick={() => setAppointmentDialogOpen(true)}>
                    Schedule Appointment
                  </Button>
                </div>
              </div>
            ) : (
              <div className="space-y-3 max-h-[420px] overflow-y-auto pr-1">
              {appointments.map((appointment) => (
                <div key={appointment.id} className="flex items-center justify-between p-3 border rounded-lg hover:bg-muted/50 transition-colors">
                  <div className="flex-1 pr-2">
                    <div className="font-medium">{appointment.person}</div>
                    <div className="text-sm text-muted-foreground">
                      Host: {appointment.with_whom}
                    </div>
                    <div className="text-xs text-muted-foreground flex items-center gap-1 mt-0.5">
                      <Clock className="h-3 w-3" />
                      Time: {appointment.time}
                      {appointment.contact && <span>• 📞 {appointment.contact}</span>}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant="outline" className="capitalize text-xs">
                      {appointment.type}
                    </Badge>
                    <Badge
                      variant={appointment.status === 'completed' ? 'secondary' : 'default'}
                      className="capitalize text-xs"
                    >
                      {appointment.status.replace('_', ' ')}
                    </Badge>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => handleAppointmentNotify(appointment)}
                    >
                      {appointment.status === 'scheduled' ? 'Start' : 'Complete'}
                    </Button>
                  </div>
                </div>
              ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* TODAY'S ADMISSIONS & ENROLLED STUDENTS TABLE (Requirement 4) */}
      <Card className="shadow-2xs border-slate-200 transition-all duration-200 hover:-translate-y-1 hover:border-[#1E56A0]/55 hover:shadow-[0_14px_28px_-12px_rgba(11, 35, 64,0.18)]">
        <CardHeader className="pb-3 border-b border-slate-100">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex items-center space-x-2.5">
              <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-800 flex items-center justify-center shadow-2xs">
                <GraduationCap className="w-4 h-4" />
              </div>
              <div>
                <CardTitle className="text-base font-bold text-slate-900">
                  Admitted & Enrolled Students Desk
                </CardTitle>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Actual student admissions recorded in Supabase with verified course, date, and status details
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setAdmissionFilter('today')}
                  className={`px-2.5 py-1 rounded-md font-semibold transition-all ${admissionFilter === 'today'
                    ? 'bg-white text-emerald-700 shadow-2xs font-bold'
                    : 'text-slate-600 hover:text-slate-900'
                    }`}
                >
                  Today's Admissions ({todayAdmissions.length})
                </button>
                <button
                  type="button"
                  onClick={() => setAdmissionFilter('all')}
                  className={`px-2.5 py-1 rounded-md font-semibold transition-all ${admissionFilter === 'all'
                    ? 'bg-white text-emerald-700 shadow-2xs font-bold'
                    : 'text-slate-600 hover:text-slate-900'
                    }`}
                >
                  All Records ({admissions.length})
                </button>
              </div>

              <Button
                size="sm"
                onClick={() => setAdmissionDialogOpen(true)}
                className="h-8 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs"
              >
                <UserPlus className="h-3.5 w-3.5 mr-1" />
                New Admission
              </Button>
            </div>
          </div>

          {/* Search & Status Filter Controls */}
          <div className="flex flex-wrap items-center gap-2.5 pt-3">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
              <Input
                value={admissionSearch}
                onChange={(e) => setAdmissionSearch(e.target.value)}
                placeholder="Search by student name, roll number, course, or contact..."
                className="h-8 pl-8 text-xs bg-white border-slate-200"
              />
              {admissionSearch && (
                <button
                  type="button"
                  onClick={() => setAdmissionSearch('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs font-bold"
                >
                  ×
                </button>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-medium text-slate-500">Status:</span>
              <select
                value={admissionStatusFilter}
                onChange={(e) => setAdmissionStatusFilter(e.target.value)}
                className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-700 font-medium focus:outline-hidden focus:ring-1 focus:ring-emerald-500"
              >
                <option value="all">All Statuses</option>
                <option value="admitted">Admitted / Approved</option>
                <option value="pending">Pending / Under Review</option>
                <option value="rejected">Rejected</option>
              </select>
            </div>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          {displayedAdmissions.length === 0 ? (
            <div className="text-center py-12 px-4 text-xs text-slate-500 space-y-2">
              <GraduationCap className="w-9 h-9 mx-auto text-slate-300" />
              <p className="font-semibold text-slate-700 text-sm">
                {admissionFilter === 'today' ? "No Admissions Recorded Today" : "No Admission Records Found"}
              </p>
              <p className="max-w-md mx-auto text-slate-500">
                {admissionFilter === 'today'
                  ? "There are no student admission applications logged for today. Click 'New Admission' to register candidates with real Supabase data."
                  : "No admissions match your search or filter criteria."}
              </p>
              <div className="pt-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setAdmissionDialogOpen(true)}
                  className="h-8 text-xs text-emerald-700 border-emerald-300 hover:bg-emerald-50"
                >
                  <Plus className="w-3.5 h-3.5 mr-1 text-emerald-600" />
                  Register Candidate
                </Button>
              </div>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 uppercase text-[10px] font-bold">
                  <tr>
                    <th className="py-2.5 px-3">Student Name</th>
                    <th className="py-2.5 px-3">Student / Roll ID</th>
                    <th className="py-2.5 px-3">Enrolled Course</th>
                    <th className="py-2.5 px-3">Admission Date</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3">Contact Details</th>
                    <th className="py-2.5 px-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {displayedAdmissions.map((adm) => {
                    const studentName = adm.name || (adm as any).student_name || 'Unnamed Student';
                    const rollId = adm.roll_number || (adm as any).student_id || adm.id?.slice(0, 8);
                    const courseName = adm.class_applied || adm.class_name || (adm as any).course || 'Paramedical Sciences';
                    const admDateRaw = adm.created_at || adm.submission_date || '';
                    const admDateFormatted = admDateRaw ? new Date(admDateRaw).toLocaleDateString('en-IN', {
                      day: '2-digit',
                      month: 'short',
                      year: 'numeric'
                    }) : 'Today';

                    const rawStatus = (adm.status || 'Pending').toLowerCase();
                    const isAdmitted = rawStatus === 'approved' || rawStatus === 'admitted';
                    const isPending = rawStatus === 'pending' || rawStatus === 'under review' || rawStatus === 'submitted';
                    const isRejected = rawStatus === 'rejected';

                    return (
                      <tr key={adm.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-2.5 px-3">
                          <div className="flex items-center gap-2">
                            <div className="w-7 h-7 rounded-full bg-emerald-100 text-emerald-800 font-bold flex items-center justify-center text-xs shrink-0">
                              {studentName.charAt(0).toUpperCase()}
                            </div>
                            <div>
                              <span className="font-semibold text-slate-900 block">{studentName}</span>
                              <span className="text-[10px] text-slate-500">{adm.email}</span>
                            </div>
                          </div>
                        </td>
                        <td className="py-2.5 px-3">
                          <span className="font-mono font-bold text-slate-800 bg-slate-100 px-1.5 py-0.5 rounded text-[11px]">
                            {rollId}
                          </span>
                        </td>
                        <td className="py-2.5 px-3">
                          <span className="font-medium text-slate-800 block">{courseName}</span>
                          {(adm as any).academic_year && (
                            <span className="text-[10px] text-slate-500">{(adm as any).academic_year}</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 font-medium text-slate-700 whitespace-nowrap">
                          {admDateFormatted}
                        </td>
                        <td className="py-2.5 px-3">
                          <Badge
                            variant={isAdmitted ? "default" : isRejected ? "destructive" : "secondary"}
                            className={`text-[10px] font-semibold capitalize ${isAdmitted ? "bg-emerald-600 text-white hover:bg-emerald-700" :
                              isPending ? "bg-amber-100 text-amber-800 border border-amber-200" : ""
                              }`}
                          >
                            {adm.status || 'Pending Review'}
                          </Badge>
                        </td>
                        <td className="py-2.5 px-3 text-[11px] text-slate-600">
                          {adm.phone ? (
                            <div className="flex items-center gap-1 font-mono">
                              <Phone className="w-3 h-3 text-slate-400" />
                              <span>{adm.phone}</span>
                            </div>
                          ) : (
                            <span className="text-slate-400 font-italic">No phone</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => setLookupStudent(adm)}
                            className="h-7 text-[11px] text-blue-600 hover:text-blue-800 hover:bg-blue-50 font-semibold"
                          >
                            Lookup Profile
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Recent Enquiries & Follow-ups */}
      <Card className="transition-all duration-200 hover:-translate-y-1 hover:border-[#1E56A0]/55 hover:shadow-[0_14px_28px_-12px_rgba(11, 35, 64,0.18)]">
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="flex items-center gap-2">
            <MessageSquare className="h-5 w-5" />
            Recent Enquiries & Follow-ups
          </CardTitle>
          <Button size="sm" variant="ghost" onClick={() => setEnquiryDialogOpen(true)}>
            <Plus className="h-4 w-4 mr-1" /> New Enquiry
          </Button>
        </CardHeader>
        <CardContent>
          {enquiries.length === 0 ? (
            <div className="text-center py-8 text-sm text-muted-foreground">
              <MessageSquare className="h-8 w-8 mx-auto mb-2 opacity-50" />
              No enquiries registered. Click New Enquiry to log admissions, fee or general enquiries.
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
              {enquiries.map((enquiry) => (
                <div key={enquiry.id} className="p-4 border rounded-lg space-y-2 transition-all duration-200 hover:-translate-y-1 hover:border-[#1E56A0]/60 hover:shadow-[0_10px_22px_-10px_rgba(11, 35, 64,0.18)]">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-semibold px-2 py-0.5 bg-muted rounded">
                      {enquiry.enquiry_code}
                    </span>
                    <Badge
                      variant={
                        enquiry.priority === 'high' ? 'destructive' :
                          enquiry.priority === 'medium' ? 'secondary' : 'outline'
                      }
                      className="capitalize text-xs"
                    >
                      {enquiry.priority}
                    </Badge>
                  </div>
                  <div className="font-medium text-sm">{enquiry.type}</div>
                  <div className="text-sm text-muted-foreground">
                    Enquirer: {enquiry.parent_name}
                  </div>
                  <div className="text-xs text-muted-foreground truncate">
                    Course: {enquiry.grade}
                  </div>
                  {enquiry.phone && (
                    <div className="text-xs text-muted-foreground">
                      📞 {enquiry.phone}
                    </div>
                  )}
                  <div className="flex items-center justify-between pt-2 border-t gap-1">
                    <Badge variant="outline" className="capitalize text-xs">
                      {enquiry.status.replace('_', ' ')}
                    </Badge>
                    <div className="flex items-center space-x-1">
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-[11px] text-blue-600 hover:text-blue-700 hover:bg-blue-50 border-blue-200"
                        onClick={() => handleConvertEnquiryToAdmission(enquiry)}
                      >
                        <UserPlus className="w-3 h-3 mr-1" />
                        Convert
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 text-xs"
                        onClick={() => {
                          setSelectedEnquiry(enquiry);
                          setRespondEnquiryDialogOpen(true);
                        }}
                      >
                        Update
                      </Button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Check-in Visitor Dialog */}
      <Dialog open={visitorDialogOpen} onOpenChange={setVisitorDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Visitor Check-in Registration</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCheckInVisitor} className="space-y-4">
            <div>
              <Label>Visitor Full Name *</Label>
              <Input
                placeholder="e.g. Mr. Rajesh Kumar"
                value={newVisitor.name}
                onChange={(e) => setNewVisitor({ ...newVisitor, name: e.target.value })}
                required
              />
            </div>
            <div>
              <Label>Purpose of Visit *</Label>
              <Input
                placeholder="e.g. Admission Enquiry, Fee Submission, Teacher Meeting"
                value={newVisitor.purpose}
                onChange={(e) => setNewVisitor({ ...newVisitor, purpose: e.target.value })}
                required
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label>Contact Number *</Label>
                <Input
                  type="tel"
                  placeholder="9876543210"
                  value={newVisitor.contact}
                  onChange={(e) => setNewVisitor({ ...newVisitor, contact: sanitizeMobileInput(e.target.value) })}
                  required
                />
              </div>
              <div>
                <Label>Check-in Time</Label>
                <Input
                  value={newVisitor.time}
                  onChange={(e) => setNewVisitor({ ...newVisitor, time: e.target.value })}
                  required
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label>Meeting With (Staff / Dept)</Label>
                <Input
                  placeholder="e.g. Principal Office, MLT HOD"
                  value={newVisitor.host_person}
                  onChange={(e) => setNewVisitor({ ...newVisitor, host_person: e.target.value })}
                />
              </div>
              <div>
                <Label>Visitor Badge # (Optional)</Label>
                <Input
                  placeholder="e.g. V-102"
                  value={newVisitor.badge_number}
                  onChange={(e) => setNewVisitor({ ...newVisitor, badge_number: e.target.value })}
                />
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setVisitorDialogOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
                Complete Check-In
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Update Visitor Dialog (with Real Check-Out) */}
      <Dialog open={updateVisitorDialogOpen} onOpenChange={setUpdateVisitorDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Update Visitor Status & Check-Out</DialogTitle>
          </DialogHeader>
          {selectedVisitor && (
            <div className="space-y-4">
              <div className="p-3 bg-muted/40 rounded-lg space-y-1">
                <p className="font-semibold text-base">{selectedVisitor.name}</p>
                <p className="text-sm text-muted-foreground">{selectedVisitor.purpose} • Contact: {selectedVisitor.contact}</p>
                <p className="text-xs text-muted-foreground">In-Time: {selectedVisitor.time} • Current status: <span className="font-medium capitalize text-foreground">{selectedVisitor.status.replace('_', ' ')}</span></p>
              </div>
              <div className="grid grid-cols-2 gap-2 pt-2">
                <Button
                  variant="outline"
                  disabled={submitting}
                  onClick={() => handleUpdateVisitorStatus('waiting')}
                >
                  Mark Waiting
                </Button>
                <Button
                  variant="outline"
                  disabled={submitting}
                  onClick={() => handleUpdateVisitorStatus('checked_in')}
                >
                  Mark Checked In
                </Button>
                <Button
                  className="col-span-2 bg-green-600 hover:bg-green-700 text-white font-medium shadow"
                  disabled={submitting}
                  onClick={() => handleUpdateVisitorStatus('completed')}
                >
                  <LogOut className="w-4 h-4 mr-2" />
                  Check-Out Visitor (Record Departure)
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Book Appointment Dialog (Dynamically listing all active users except Student and Parent) */}
      <Dialog open={appointmentDialogOpen} onOpenChange={setAppointmentDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Schedule Official Staff Appointment</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleBookAppointment} className="space-y-4">
            <div>
              <Label>Visitor / Person Name *</Label>
              <Input
                placeholder="e.g. Mr. Anil Sharma (Parent of STU-2026-1042)"
                value={newAppointment.person}
                onChange={(e) => setNewAppointment({ ...newAppointment, person: e.target.value })}
                required
              />
            </div>
            <div>
              <Label>Visitor Contact Phone</Label>
              <Input
                type="tel"
                placeholder="9876543210"
                value={newAppointment.contact}
                onChange={(e) => setNewAppointment({ ...newAppointment, contact: sanitizeMobileInput(e.target.value) })}
              />
            </div>
            <div>
              <Label>Host Staff Member (Active Login Users) *</Label>
              <Select
                value={newAppointment.with_user_id}
                onValueChange={(userId: string) => {
                  const staff = staffUsers.find(u => u.id === userId);
                  setNewAppointment({
                    ...newAppointment,
                    with_user_id: userId,
                    with_whom: staff ? `${staff.name} (${staff.role.replace('_', ' ').toUpperCase()})` : ''
                  });
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select staff member to meet..." />
                </SelectTrigger>
                <SelectContent className="max-h-[220px]">
                  {staffUsers.length === 0 ? (
                    <SelectItem value="none" disabled>Loading active staff...</SelectItem>
                  ) : (
                    staffUsers.map((staff) => {
                      const empId = (staff as any).employeeId || staff.staff_id || (staff as any).login_id || `EMP-${String(staff.id).slice(0, 6).toUpperCase()}`;
                      return (
                        <SelectItem key={staff.id} value={staff.id}>
                          {empId} — {staff.name} ({staff.role.replace('_', ' ').toUpperCase()}{staff.department ? ` • ${staff.department}` : ''})
                        </SelectItem>
                      );
                    })
                  )}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label>Scheduled Time</Label>
                <Input
                  placeholder="e.g. 11:30 AM"
                  value={newAppointment.time}
                  onChange={(e) => setNewAppointment({ ...newAppointment, time: e.target.value })}
                  required
                />
              </div>
              <div>
                <Label>Appointment Type</Label>
                <Select
                  value={newAppointment.type}
                  onValueChange={(val: any) => setNewAppointment({ ...newAppointment, type: val })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="meeting">Parent / Staff Meeting</SelectItem>
                    <SelectItem value="interview">Admission Interview</SelectItem>
                    <SelectItem value="business">Vendor / Institutional</SelectItem>
                    <SelectItem value="counseling">Student Welfare & Counseling</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div>
              <Label>Meeting Notes / Subject</Label>
              <Textarea
                placeholder="Brief purpose of appointment..."
                value={newAppointment.notes}
                onChange={(e) => setNewAppointment({ ...newAppointment, notes: e.target.value })}
                rows={2}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setAppointmentDialogOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
                Confirm & Notify Host
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Register Enquiry Dialog (Notifies Admin and Principal/Dean) */}
      <Dialog open={enquiryDialogOpen} onOpenChange={setEnquiryDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Register New Front-Desk Enquiry</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreateEnquiry} className="space-y-4">
            <div>
              <Label>Parent / Enquirer Name *</Label>
              <Input
                placeholder="e.g. Mrs. Sunita Verma"
                value={newEnquiry.parent_name}
                onChange={(e) => setNewEnquiry({ ...newEnquiry, parent_name: e.target.value })}
                required
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label>Contact Mobile Number *</Label>
                <Input
                  type="tel"
                  placeholder="9876543210"
                  value={newEnquiry.contact}
                  onChange={(e) => setNewEnquiry({ ...newEnquiry, contact: sanitizeMobileInput(e.target.value) })}
                  required
                />
              </div>
              <div>
                <Label>Email (Optional)</Label>
                <Input
                  type="email"
                  placeholder="enquiry@gmail.com"
                  value={newEnquiry.email}
                  onChange={(e) => setNewEnquiry({ ...newEnquiry, email: e.target.value })}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label>Target Course / Degree *</Label>
                <Select
                  value={newEnquiry.grade}
                  onValueChange={(val: string) => setNewEnquiry({ ...newEnquiry, grade: val })}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select Paramedical course..." />
                  </SelectTrigger>
                  <SelectContent className="max-h-[220px]">
                    {collegeCourses.length === 0 ? (
                      <SelectItem value="__no_courses__" disabled>
                        No departments configured yet
                      </SelectItem>
                    ) : (
                      collegeCourses.map(c => (
                        <SelectItem key={c.id} value={c.name}>
                          {c.name}
                        </SelectItem>
                      ))
                    )}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Enquiry Category</Label>
                <Select
                  value={newEnquiry.type}
                  onValueChange={(val: string) => setNewEnquiry({ ...newEnquiry, type: val })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Admission">Admission Enquiry</SelectItem>
                    <SelectItem value="Fee Structure">Fee Structure & Installments</SelectItem>
                    <SelectItem value="Scholarship">Scholarship & Financial Aid</SelectItem>
                    <SelectItem value="Transport">Bus & Transit Route</SelectItem>
                    <SelectItem value="Hostel">Hostel & Accommodation</SelectItem>
                    <SelectItem value="General">General Campus Enquiry</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div>
              <Label>Priority</Label>
              <Select
                value={newEnquiry.priority}
                onValueChange={(val: any) => setNewEnquiry({ ...newEnquiry, priority: val })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="low">Standard</SelectItem>
                  <SelectItem value="medium">Medium</SelectItem>
                  <SelectItem value="high">High (Urgent Follow-up)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Enquiry Details / Query Notes</Label>
              <Textarea
                placeholder="Candidate background, cutoff marks, requirements..."
                value={newEnquiry.notes}
                onChange={(e) => setNewEnquiry({ ...newEnquiry, notes: e.target.value })}
                rows={2}
              />
            </div>
            <p className="text-[11px] text-muted-foreground bg-blue-50 text-blue-700 p-2 rounded">
              ℹ️ Automatic live notifications will be dispatched to Admin and Principal/Dean consoles.
            </p>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setEnquiryDialogOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
                Save & Notify Leadership
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Update Enquiry Status Dialog */}
      <Dialog open={respondEnquiryDialogOpen} onOpenChange={setRespondEnquiryDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Update Enquiry Status</DialogTitle>
          </DialogHeader>
          {selectedEnquiry && (
            <div className="space-y-4">
              <div className="p-3 bg-muted/40 rounded-lg">
                <p className="font-semibold text-sm">{selectedEnquiry.enquiry_code} — {selectedEnquiry.type}</p>
                <p className="text-sm text-muted-foreground">Enquirer: {selectedEnquiry.parent_name} • Course: {selectedEnquiry.grade}</p>
                {selectedEnquiry.phone && <p className="text-xs text-muted-foreground">📞 {selectedEnquiry.phone}</p>}
                <p className="text-xs text-muted-foreground mt-1">Current status: <span className="font-medium capitalize text-foreground">{selectedEnquiry.status.replace('_', ' ')}</span></p>
              </div>
              <div className="grid grid-cols-2 gap-2 pt-2">
                <Button
                  variant="outline"
                  disabled={submitting}
                  onClick={() => handleUpdateEnquiryStatus('in_progress')}
                >
                  Mark In Progress
                </Button>
                <Button
                  className="bg-green-600 hover:bg-green-700 text-white"
                  disabled={submitting}
                  onClick={() => handleUpdateEnquiryStatus('resolved')}
                >
                  <CheckCircle className="w-4 h-4 mr-2" />
                  Mark Resolved
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Post Notice Dialog (Multiple Role & Individual Selection) */}
      <Dialog open={noticeDialogOpen} onOpenChange={setNoticeDialogOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Post Notice & Targeted Notifications</DialogTitle>
          </DialogHeader>
          <form onSubmit={handlePostNotice} className="space-y-4">
            <div>
              <Label>Notice Title *</Label>
              <Input
                placeholder="e.g. Campus Holiday Notice, Admission Cut-off Announcement"
                value={newNotice.title}
                onChange={(e) => setNewNotice({ ...newNotice, title: e.target.value })}
                required
              />
            </div>
            <div>
              <Label>Notice Description *</Label>
              <Textarea
                placeholder="Enter details for targeted notification and board..."
                value={newNotice.description}
                onChange={(e) => setNewNotice({ ...newNotice, description: e.target.value })}
                rows={3}
                required
              />
            </div>

            {/* Target Recipient Role Dropdown */}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Recipient Role *</Label>
              <Select value={targetRole} onValueChange={setTargetRole}>
                <SelectTrigger>
                  <SelectValue placeholder="Select recipient role..." />
                </SelectTrigger>
                <SelectContent className="max-h-[240px]">
                  {ALL_ROLES_LIST.map((r) => (
                    <SelectItem key={r.id} value={r.id}>
                      {r.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-[11px] text-muted-foreground">
                Notice will be delivered exclusively to users in the selected role portal.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label>Notice Category</Label>
                <Select
                  value={newNotice.category}
                  onValueChange={(val: any) => setNewNotice({ ...newNotice, category: val })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="academic">Academic Circular</SelectItem>
                    <SelectItem value="holiday">Holiday Announcement</SelectItem>
                    <SelectItem value="meeting">Staff Meeting</SelectItem>
                    <SelectItem value="exam">Examination Alert</SelectItem>
                    <SelectItem value="cultural">Campus Event</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Priority</Label>
                <Select
                  value={newNotice.priority}
                  onValueChange={(val: any) => setNewNotice({ ...newNotice, priority: val })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="low">Standard</SelectItem>
                    <SelectItem value="medium">Medium</SelectItem>
                    <SelectItem value="high">High Priority Alert</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setNoticeDialogOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
                Publish & Dispatch Notifications
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Comprehensive Live Student Search Dialog */}
      <ComprehensiveStudentSearchDialog
        open={searchDialogOpen}
        onOpenChange={setSearchDialogOpen}
        onSelectStudent={async (s) => {
          setSearchDialogOpen(false);
          setLookupDocuments([]);
          setLookupStudent({
            id: s.id,
            name: s.name,
            student_id: s.student_id,
            application_number: s.admission_number,
            email: s.email,
            phone: s.phone,
            department: s.department,
            class_name: s.class_name,
            status: s.status,
            parent_name: s.guardians[0]?.name,
            parent_phone: s.guardians[0]?.phone,
            guardians: s.guardians,
          });
          setLookupLoading(true);
          try {
            let admRow: any = null;
            if (s.admission_number) {
              const { data } = await supabase
                .from('admission_applications')
                .select('*')
                .eq('application_number', s.admission_number)
                .maybeSingle();
              if (data) admRow = data;
            }
            if (!admRow && s.id) {
              const { data } = await supabase
                .from('admission_applications')
                .select('*')
                .or(`id.eq.${s.id},student_record_id.eq.${s.id}`)
                .maybeSingle();
              if (data) admRow = data;
            }
            if (admRow) {
              setLookupStudent((prev: any) => ({
                ...(prev || {}),
                ...admRow,
                name: admRow.applicant_name || prev?.name || 'Student',
                student_id: prev?.student_id || admRow.application_number,
                guardians: prev?.guardians || s.guardians,
              }));
            }
            const docKey = admRow?.id || s.id;
            const studentName = admRow?.applicant_name || s.name;
            const { data: docs } = await supabase
              .from('admission_document_verifications')
              .select('*')
              .or(`student_id.eq.${docKey},student_name.ilike.${studentName}`)
              .neq('document_type', 'APPLICATION_METADATA')
              .order('created_at', { ascending: false });
            if (Array.isArray(docs)) {
              setLookupDocuments(docs);
            }
          } catch (err) {
            console.warn('Could not load complete admission record:', err);
          } finally {
            setLookupLoading(false);
          }
        }}
      />

      {/* Selected Student Profile View — Complete Admission Details & Documents */}
      <Dialog open={!!lookupStudent} onOpenChange={(o) => { if (!o) { setLookupStudent(null); setLookupDocuments([]); } }}>
        <DialogContent className="max-w-2xl max-h-[88vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base font-bold text-[#0B2340]">
              <UserCheck className="w-5 h-5 text-[#1E56A0]" />
              Complete Student &amp; Admission Record
            </DialogTitle>
            <DialogDescription className="text-xs">
              All submitted admission details, personal information, guardian records, and uploaded documents
            </DialogDescription>
          </DialogHeader>
          {lookupStudent && (
            <div className="space-y-4 text-xs py-1">
              <div className="p-3.5 rounded-xl bg-slate-50 border flex items-center justify-between gap-2">
                <div>
                  <div className="text-sm font-bold text-slate-900">
                    {lookupStudent.name || lookupStudent.applicant_name || 'Student'}
                  </div>
                  <div className="font-mono text-[11px] text-muted-foreground mt-0.5">
                    ID: {lookupStudent.application_number || lookupStudent.student_id || lookupStudent.roll_number || '—'}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {lookupLoading && <Loader2 className="w-4 h-4 animate-spin text-[#1E56A0]" />}
                  <Badge variant="outline" className="text-[10px]">
                    {lookupStudent.status || 'Admitted'}
                  </Badge>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 p-3.5 rounded-xl border">
                <div>
                  <span className="text-muted-foreground block">Course / Department</span>
                  <strong className="text-slate-900">{lookupStudent.class_applied || lookupStudent.class_name || lookupStudent.department || '—'}</strong>
                </div>
                <div>
                  <span className="text-muted-foreground block">Academic Year / Batch</span>
                  <strong className="text-slate-900">{lookupStudent.academic_year || lookupStudent.admission_batch || '—'}</strong>
                </div>
                <div>
                  <span className="text-muted-foreground block">Quota / Route</span>
                  <strong className="text-slate-900">{lookupStudent.quota || lookupStudent.admission_type || '—'}</strong>
                </div>
                <div>
                  <span className="text-muted-foreground block">Email</span>
                  <strong className="text-slate-900 break-all">{lookupStudent.email || '—'}</strong>
                </div>
                <div>
                  <span className="text-muted-foreground block">Phone</span>
                  <strong className="font-mono text-slate-900">{lookupStudent.phone || '—'}</strong>
                </div>
                <div>
                  <span className="text-muted-foreground block">Date of Birth</span>
                  <strong className="text-slate-900">{lookupStudent.date_of_birth || '—'}</strong>
                </div>
                <div>
                  <span className="text-muted-foreground block">Gender / Blood Group</span>
                  <strong className="text-slate-900">
                    {[lookupStudent.gender, lookupStudent.blood_group].filter(Boolean).join(' • ') || '—'}
                  </strong>
                </div>
                <div>
                  <span className="text-muted-foreground block">Previous Marks / School</span>
                  <strong className="text-slate-900">
                    {[lookupStudent.previous_school, lookupStudent.percentage ? `${lookupStudent.percentage}%` : ''].filter(Boolean).join(' — ') || '—'}
                  </strong>
                </div>
                <div>
                  <span className="text-muted-foreground block">Submission Date</span>
                  <strong className="text-slate-900">{lookupStudent.submission_date || (lookupStudent.created_at ? String(lookupStudent.created_at).slice(0, 10) : '—')}</strong>
                </div>
                {lookupStudent.address && (
                  <div className="col-span-2 sm:col-span-3">
                    <span className="text-muted-foreground block">Address</span>
                    <strong className="text-slate-900">{lookupStudent.address}</strong>
                  </div>
                )}
              </div>

              {(lookupStudent.parent_name || lookupStudent.parent_phone || lookupStudent.parent_email) && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 rounded-xl border bg-slate-50/50">
                  <div>
                    <span className="text-muted-foreground block">Parent / Guardian</span>
                    <strong className="text-slate-900">{lookupStudent.parent_name || '—'}</strong>
                  </div>
                  <div>
                    <span className="text-muted-foreground block">Parent Phone</span>
                    <strong className="font-mono text-slate-900">{lookupStudent.parent_phone || '—'}</strong>
                  </div>
                  <div>
                    <span className="text-muted-foreground block">Parent Email</span>
                    <strong className="text-slate-900 break-all">{lookupStudent.parent_email || '—'}</strong>
                  </div>
                </div>
              )}

              {lookupStudent.extra && typeof lookupStudent.extra === 'object' && Object.keys(lookupStudent.extra).length > 0 && (
                <div className="p-3.5 rounded-xl border space-y-2">
                  <div className="text-xs font-bold text-[#0B2340]">Additional Submitted Details</div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    {Object.entries(lookupStudent.extra)
                      .filter(([, v]) => v !== null && v !== undefined && String(v).trim() !== '' && typeof v !== 'object')
                      .map(([k, v]) => (
                        <div key={k}>
                          <span className="text-muted-foreground block capitalize">{k.replace(/_/g, ' ')}</span>
                          <strong className="text-slate-900 break-words">{String(v)}</strong>
                        </div>
                      ))}
                  </div>
                </div>
              )}

              <div className="p-3.5 rounded-xl border space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#0B2340]">Submitted Documents ({lookupDocuments.length})</span>
                  {lookupLoading && <span className="text-[11px] text-muted-foreground">Loading documents...</span>}
                </div>
                {lookupDocuments.length === 0 ? (
                  <p className="text-[11px] text-muted-foreground italic">No documents uploaded for this admission yet.</p>
                ) : (
                  <div className="space-y-2">
                    {lookupDocuments.map((doc) => (
                      <div key={doc.id} className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-slate-50 border">
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-900 truncate">{doc.document_type || 'Document'}</div>
                          <div className="text-[11px] text-muted-foreground">
                            Status: {doc.verification_status || doc.status || 'Pending'}
                            {doc.remarks ? ` • ${doc.remarks}` : ''}
                          </div>
                        </div>
                        {doc.document_url && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-7 text-xs shrink-0"
                            onClick={() => window.open(doc.document_url, '_blank', 'noopener,noreferrer')}
                          >
                            View Document
                          </Button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
          <DialogFooter>
            <Button size="sm" onClick={() => { setLookupStudent(null); setLookupDocuments([]); }}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Comprehensive Admission & Direct Onboarding Dialog */}
      <ComprehensiveAdmissionDialog
        open={admissionDialogOpen}
        onOpenChange={(open) => {
          setAdmissionDialogOpen(open);
          if (!open) setAdmissionInitialData(null);
        }}
        onSuccess={loadReceptionData}
        initialData={admissionInitialData}
      />

      {/* Parent Account Management & Student Linking Dialog */}
      <ParentAccountManagementDialog
        open={parentLinkingDialogOpen}
        onOpenChange={setParentLinkingDialogOpen}
        onSuccess={loadReceptionData}
      />
    </div>
  );
}
