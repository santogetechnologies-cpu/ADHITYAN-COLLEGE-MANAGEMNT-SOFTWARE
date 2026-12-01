import { useEffect, useState, useCallback, useMemo } from 'react';
import { Navigation } from '@/components/Navigation';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/context/AuthContext';
import { db } from '@/services/supabase/database';
import { supabase } from '@/lib/supabase';
import { useCollegeCourses } from '@/hooks/useCollegeCourses';
import { getCourseSemesters } from '@/constants/courses';
import { exportToCSV, printDocument } from '@/lib/exportUtils';
import { askText } from '@/lib/dialogs';
import {
  UserX,
  Search,
  ArrowRightLeft,
  UserCheck,
  Loader2,
  CheckCircle2,
  XCircle,
  FileText,
  Upload,
  Download,
  Printer,
  Clock,
  X,
} from 'lucide-react';
import { campusOpsService, LifecycleEvent, StudentHit } from '@/services/campusOpsService';
import {
  lifecycleRequestsService,
  type LifecycleRequest,
  type LifecycleDocumentRef,
} from '@/services/lifecycleRequestsService';

type Mode = 'discontinue' | 'reinstate' | 'transfer' | 'request_discontinue' | 'request_transfer';
const REASONS = ['Withdrawn', 'Dropout', 'Transfer Certificate', 'Expelled', 'Medical / Personal', 'Other'];

interface StudentSearchItem extends StudentHit {
  user_id?: string | null;
  roll_number?: string | null;
  email?: string | null;
  current_semester?: number | null;
}

export default function StudentLifecycle() {
  const { toast } = useToast();
  const { user } = useAuth();
  const { collegeCourses } = useCollegeCourses();

  const [q, setQ] = useState('');
  const [studentStatusFilter, setStudentStatusFilter] = useState<'all' | 'active' | 'withdrawn' | 'inactive'>('all');
  const [allStudents, setAllStudents] = useState<StudentSearchItem[]>([]);
  const [loadingStudents, setLoadingStudents] = useState(true);
  const [searching, setSearching] = useState(false);

  const [events, setEvents] = useState<LifecycleEvent[]>([]);
  const [requests, setRequests] = useState<LifecycleRequest[]>([]);
  const [historyFilter, setHistoryFilter] = useState<'all' | 'discontinued' | 'transferred' | 'reinstated'>('all');
  const [requestStatusFilter, setRequestStatusFilter] = useState<'all' | 'Pending' | 'Approved' | 'Rejected'>('all');
  const [ledgerSearch, setLedgerSearch] = useState('');

  const [mode, setMode] = useState<{ kind: Mode; student: StudentSearchItem } | null>(null);
  const [type, setType] = useState('Withdrawn');
  const [reason, setReason] = useState('');
  const [remarks, setRemarks] = useState('');
  const [effective, setEffective] = useState(new Date().toISOString().slice(0, 10));
  const [dept, setDept] = useState('');
  const [cls, setCls] = useState('');
  const [sem, setSem] = useState('');
  const [attachedDocs, setAttachedDocs] = useState<LifecycleDocumentRef[]>([]);
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [dues, setDues] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  const loadStudents = useCallback(async () => {
    setLoadingStudents(true);
    try {
      const [studentsRes, profilesRes] = await Promise.all([
        supabase
          .from('students')
          .select('id,user_id,student_id,roll_number,name,email,department,class_name,current_semester,status')
          .order('name'),
        supabase
          .from('profiles')
          .select('id,student_id,roll_number,name,email,department,class_name,current_semester,status')
          .eq('role', 'student')
          .order('name'),
      ]);

      const studentRows = !studentsRes.error && Array.isArray(studentsRes.data) ? studentsRes.data : [];
      const profileRows = !profilesRes.error && Array.isArray(profilesRes.data) ? profilesRes.data : [];

      const byKey = new Map<string, StudentSearchItem>();
      const profileById = new Map<string, any>();
      const profileByCode = new Map<string, any>();

      for (const p of profileRows) {
        if (p?.id) profileById.set(p.id, p);
        if (p?.student_id) profileByCode.set(String(p.student_id).toLowerCase(), p);
      }

      for (const s of studentRows) {
        const linkedProfile =
          (s.user_id && profileById.get(s.user_id)) ||
          (s.student_id && profileByCode.get(String(s.student_id).toLowerCase())) ||
          null;
        const code = s.student_id || linkedProfile?.student_id || s.roll_number || linkedProfile?.roll_number || '';
        const item: StudentSearchItem = {
          id: s.id,
          user_id: s.user_id || linkedProfile?.id || null,
          name: s.name || linkedProfile?.name || 'Unnamed Student',
          student_id: code,
          roll_number: s.roll_number || linkedProfile?.roll_number || null,
          email: s.email || linkedProfile?.email || null,
          class_name: s.class_name || linkedProfile?.class_name || null,
          department: s.department || linkedProfile?.department || null,
          current_semester: s.current_semester ?? linkedProfile?.current_semester ?? null,
          status: (s.status || linkedProfile?.status || 'active').toLowerCase(),
        };
        byKey.set(s.user_id || s.id, item);
      }

      for (const p of profileRows) {
        if (byKey.has(p.id)) continue;
        const codeKey = p.student_id ? String(p.student_id).toLowerCase() : '';
        const alreadyByCode = codeKey && Array.from(byKey.values()).some((x) => x.student_id?.toLowerCase() === codeKey);
        if (alreadyByCode) continue;
        byKey.set(p.id, {
          id: p.id,
          user_id: p.id,
          name: p.name || 'Unnamed Student',
          student_id: p.student_id || p.roll_number || '',
          roll_number: p.roll_number || null,
          email: p.email || null,
          class_name: p.class_name || null,
          department: p.department || null,
          current_semester: p.current_semester ?? null,
          status: (p.status || 'active').toLowerCase(),
        });
      }

      let merged = Array.from(byKey.values());
      if (merged.length === 0) {
        const fallback = await db.getAllStudents();
        merged = fallback.map((s: any) => ({
          id: s.student_record_id || s.id,
          user_id: s.id,
          name: s.name || 'Unnamed Student',
          student_id: s.student_id || s.roll_number || '',
          roll_number: s.roll_number || null,
          email: s.email || null,
          class_name: s.class_name || null,
          department: s.department || null,
          current_semester: s.current_semester ?? null,
          status: (s.status || 'active').toLowerCase(),
        }));
      }

      merged.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
      setAllStudents(merged);
    } catch (e: any) {
      toast({ title: 'Failed to load students', description: e?.message || 'Unable to fetch students from Supabase', variant: 'destructive' });
    } finally {
      setLoadingStudents(false);
    }
  }, [toast]);

  const loadAll = useCallback(async () => {
    const [evts, reqs] = await Promise.all([
      campusOpsService.lifecycleHistory().catch(() => []),
      lifecycleRequestsService.list().catch(() => []),
      loadStudents(),
    ]);
    setEvents(evts);
    setRequests(reqs);
  }, [loadStudents]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const search = async () => {
    setSearching(true);
    try {
      await loadStudents();
    } finally {
      setSearching(false);
    }
  };

  const filteredStudents = useMemo(() => {
    const term = q.trim().toLowerCase();
    return allStudents.filter((s) => {
      if (studentStatusFilter !== 'all' && (s.status || '').toLowerCase() !== studentStatusFilter) {
        return false;
      }
      if (!term) return true;
      return (
        (s.name && s.name.toLowerCase().includes(term)) ||
        (s.student_id && s.student_id.toLowerCase().includes(term)) ||
        (s.roll_number && s.roll_number.toLowerCase().includes(term)) ||
        (s.email && s.email.toLowerCase().includes(term)) ||
        (s.department && s.department.toLowerCase().includes(term)) ||
        (s.class_name && s.class_name.toLowerCase().includes(term))
      );
    });
  }, [allStudents, q, studentStatusFilter]);

  const open = (kind: Mode, student: StudentSearchItem) => {
    setMode({ kind, student });
    setReason('');
    setRemarks('');
    setDues(null);
    setType('Withdrawn');
    setDept(student.department ?? '');
    setCls(student.class_name ?? '');
    setSem('');
    setAttachedDocs([]);
  };

  const handleAttachDoc = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (!mode || files.length === 0) return;
    setUploadingDoc(true);
    try {
      const uploaded: LifecycleDocumentRef[] = [];
      for (const file of files) {
        const ref = await lifecycleRequestsService.uploadSupportingDoc(mode.student.id, file);
        uploaded.push(ref);
      }
      setAttachedDocs((prev) => [...prev, ...uploaded]);
      toast({ title: `${uploaded.length} document(s) attached` });
    } catch (err: any) {
      toast({ title: 'Upload failed', description: err.message, variant: 'destructive' });
    } finally {
      setUploadingDoc(false);
    }
  };

  const submit = async (force = false) => {
    if (!mode) return;
    setBusy(true);
    try {
      const id = mode.student.id;

      if (mode.kind === 'request_discontinue' || mode.kind === 'request_transfer') {
        const isTransfer = mode.kind === 'request_transfer';
        const targetClass = isTransfer
          ? (cls || (dept ? `${dept} (${sem ? `Semester ${sem}` : 'Semester 1'})` : mode.student.class_name))
          : undefined;
        const nextReq: LifecycleRequest = {
          id: crypto.randomUUID(),
          studentId: id,
          studentCode: mode.student.student_id,
          studentName: mode.student.name,
          currentDepartment: mode.student.department || '',
          currentClass: mode.student.class_name || '',
          kind: isTransfer ? 'transfer' : 'discontinue',
          reasonCategory: isTransfer ? 'Department / Class Transfer' : type,
          reason: reason.trim(),
          remarks: remarks.trim() || undefined,
          effectiveDate: effective,
          targetDepartment: isTransfer ? dept || mode.student.department : undefined,
          targetClass,
          targetSemester: isTransfer && sem ? Number(sem) : null,
          status: 'Pending',
          documents: attachedDocs,
          requestedBy: user?.name || user?.email || 'Admin',
          createdAt: new Date().toISOString(),
        };
        await lifecycleRequestsService.saveAll([nextReq, ...requests]);
        toast({ title: 'Request submitted', description: `${mode.student.name} added to approval queue.` });
        setMode(null);
        await loadAll();
        return;
      }

      if (mode.kind === 'discontinue') {
        await campusOpsService.discontinue(id, type, reason, effective, force);
        await db.createNotification({
          user_id: mode.student.user_id || id,
          title: 'Discontinuation Recorded',
          message: `Your discontinuation (${type}) effective ${effective} has been processed.`,
          type: 'warning',
          priority: 'high',
          is_read: false,
        }).catch(() => undefined);
      } else if (mode.kind === 'reinstate') {
        await campusOpsService.reinstate(id, reason);
        await db.createNotification({
          user_id: mode.student.user_id || id,
          title: 'Account Reinstated',
          message: `Your student enrollment has been reinstated.`,
          type: 'success',
          priority: 'medium',
          is_read: false,
        }).catch(() => undefined);
      } else {
        const targetCls = cls || (dept ? `${dept} (${sem ? `Semester ${sem}` : 'Semester 1'})` : '');
        await campusOpsService.transfer(id, dept, targetCls, reason, sem ? Number(sem) : null);
        await db.createNotification({
          user_id: mode.student.user_id || id,
          title: 'Department / Class Transfer Completed',
          message: `You have been transferred to ${dept || targetCls}.`,
          type: 'info',
          priority: 'high',
          is_read: false,
        }).catch(() => undefined);
      }

      toast({
        title:
          mode.kind === 'discontinue'
            ? 'Student discontinued'
            : mode.kind === 'reinstate'
            ? 'Student reinstated'
            : 'Student transferred',
      });
      setMode(null);
      await loadAll();
    } catch (e: any) {
      if (e.code === 'DUES_PENDING') setDues(e.dues);
      else toast({ title: 'Could not complete that', description: e.message, variant: 'destructive' });
    } finally {
      setBusy(false);
    }
  };

  const approveRequest = async (req: LifecycleRequest, force = false) => {
    setBusy(true);
    try {
      if (req.kind === 'discontinue') {
        await campusOpsService.discontinue(req.studentId, req.reasonCategory, req.reason, req.effectiveDate, force);
      } else {
        await campusOpsService.transfer(
          req.studentId,
          req.targetDepartment || '',
          req.targetClass || '',
          req.reason,
          req.targetSemester ?? null
        );
      }

      const tcNo =
        req.kind === 'discontinue' && !req.tcNumber
          ? `TC-${new Date().getFullYear()}-${String(Math.floor(1000 + Math.random() * 9000))}`
          : req.tcNumber;

      const updated = requests.map((r) =>
        r.id === req.id
          ? {
              ...r,
              status: 'Approved' as const,
              tcNumber: tcNo,
              tcIssuedAt: tcNo ? new Date().toISOString().slice(0, 10) : r.tcIssuedAt,
              reviewedBy: user?.name || user?.email || 'Admin',
              reviewedAt: new Date().toISOString(),
            }
          : r
      );
      await lifecycleRequestsService.saveAll(updated);

      await db.createNotification({
        user_id: req.studentId,
        title: `${req.kind === 'transfer' ? 'Transfer' : 'Discontinuation'} Request Approved`,
        message: `Your ${req.kind} request effective ${req.effectiveDate} has been approved.${tcNo ? ` TC No: ${tcNo}` : ''}`,
        type: 'success',
        priority: 'high',
        is_read: false,
      }).catch(() => undefined);

      toast({ title: 'Request approved & synced' });
      await loadAll();
    } catch (e: any) {
      if (e.code === 'DUES_PENDING') {
        const confirmForce = window.confirm(
          `Student has ₹${Number(e.dues).toLocaleString('en-IN')} pending dues. Approve discontinuation anyway (dues stay on record)?`
        );
        if (confirmForce) {
          await approveRequest(req, true);
          return;
        }
      } else {
        toast({ title: 'Approval failed', description: e.message, variant: 'destructive' });
      }
    } finally {
      setBusy(false);
    }
  };

  const rejectRequest = async (req: LifecycleRequest) => {
    const rejectionReason = await askText(`Reason for rejecting ${req.studentName}'s ${req.kind} request:`, {
      title: 'Reject Request',
      required: true,
      minLength: 3,
      confirmLabel: 'Reject',
      destructive: true,
    });
    if (!rejectionReason) return;
    setBusy(true);
    try {
      const updated = requests.map((r) =>
        r.id === req.id
          ? {
              ...r,
              status: 'Rejected' as const,
              remarks: rejectionReason,
              reviewedBy: user?.name || user?.email || 'Admin',
              reviewedAt: new Date().toISOString(),
            }
          : r
      );
      await lifecycleRequestsService.saveAll(updated);
      await db.createNotification({
        user_id: req.studentId,
        title: `${req.kind === 'transfer' ? 'Transfer' : 'Discontinuation'} Request Rejected`,
        message: `Reason: ${rejectionReason}`,
        type: 'warning',
        priority: 'high',
        is_read: false,
      }).catch(() => undefined);
      toast({ title: 'Request rejected' });
      await loadAll();
    } catch (e: any) {
      toast({ title: 'Could not reject', description: e.message, variant: 'destructive' });
    } finally {
      setBusy(false);
    }
  };

  const printTransferCertificate = (info: {
    name: string;
    code: string;
    department?: string;
    className?: string;
    effectiveDate: string;
    reason: string;
    tcNumber?: string;
    dues?: number;
  }) => {
    const esc = (v: unknown) =>
      String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
    const tcNo = info.tcNumber || `TC-${new Date().getFullYear()}-${String(info.code || '001').slice(-4)}`;
    printDocument(
      `Transfer Certificate - ${info.name}`,
      `
      <div style="border:2px solid #0f172a;padding:28px;border-radius:12px;max-width:760px;margin:0 auto;">
        <h2 style="text-align:center;margin-bottom:4px;">ADITHYAN COLLEGE OF PARAMEDICAL SCIENCES</h2>
        <p style="text-align:center;color:#475569;margin-top:0;">OFFICIAL TRANSFER &amp; DISCONTINUATION CERTIFICATE</p>
        <hr style="margin:16px 0;" />
        <p><strong>TC Serial No:</strong> ${esc(tcNo)} &nbsp;&nbsp;|&nbsp;&nbsp; <strong>Date of Issue:</strong> ${esc(new Date().toISOString().slice(0, 10))}</p>
        <table border="1" cellpadding="8" style="width:100%;border-collapse:collapse;margin-top:12px;">
          <tr><th align="left" width="38%">Student Name</th><td>${esc(info.name)}</td></tr>
          <tr><th align="left">Student ID / Roll No.</th><td>${esc(info.code)}</td></tr>
          <tr><th align="left">Department / Program</th><td>${esc(info.department || 'Paramedical Sciences')}</td></tr>
          <tr><th align="left">Class / Semester</th><td>${esc(info.className || '—')}</td></tr>
          <tr><th align="left">Effective Date</th><td>${esc(info.effectiveDate)}</td></tr>
          <tr><th align="left">Reason for Leaving / Transfer</th><td>${esc(info.reason)}</td></tr>
          <tr><th align="left">Fee Dues Status</th><td>${info.dues && info.dues > 0 ? `Pending ₹${Number(info.dues).toLocaleString('en-IN')}` : 'Cleared / No Dues'}</td></tr>
        </table>
        <div style="display:flex;justify-content:space-between;margin-top:48px;">
          <div>_______________________<br/><small>Office / Registrar</small></div>
          <div>_______________________<br/><small>Principal / Head of Institution</small></div>
        </div>
      </div>`
    );
  };

  const filteredRequests = useMemo(() => {
    const term = ledgerSearch.trim().toLowerCase();
    return requests.filter((r) => {
      if (requestStatusFilter !== 'all' && r.status !== requestStatusFilter) return false;
      if (term && !r.studentName.toLowerCase().includes(term) && !r.studentCode.toLowerCase().includes(term)) return false;
      return true;
    });
  }, [requests, requestStatusFilter, ledgerSearch]);

  const filteredEvents = useMemo(() => {
    const term = ledgerSearch.trim().toLowerCase();
    return events.filter((e) => {
      if (historyFilter !== 'all' && e.event !== historyFilter) return false;
      if (term && !e.name.toLowerCase().includes(term) && !e.code.toLowerCase().includes(term)) return false;
      return true;
    });
  }, [events, historyFilter, ledgerSearch]);

  const availableSemesters = useMemo(() => {
    if (!dept) return ['1', '2', '3', '4', '5', '6'];
    return getCourseSemesters(dept).map((s) => s.replace(/\D/g, '')).filter(Boolean);
  }, [dept]);

  const exportReportCSV = () => {
    exportToCSV(
      `student-lifecycle-${new Date().toISOString().slice(0, 10)}`,
      ['Student Name', 'Student ID', 'Event', 'Type', 'From', 'To', 'Effective Date', 'Dues', 'Reason', 'Recorded At'],
      filteredEvents.map((e) => [
        e.name,
        e.code,
        e.event,
        e.type || '',
        e.from_class || e.from_department || '',
        e.to_class || e.to_department || '',
        e.effective || '',
        e.dues || 0,
        e.reason,
        e.at,
      ])
    );
  };

  const exportReportPDF = () => {
    const esc = (v: unknown) =>
      String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
    const rows = filteredEvents
      .map(
        (e) =>
          `<tr><td>${esc(e.name)} (${esc(e.code)})</td><td>${esc(e.event)}</td><td>${esc(e.type || '—')}</td><td>${esc(e.effective || '—')}</td><td>₹${Number(e.dues || 0).toLocaleString('en-IN')}</td><td>${esc(e.reason)}</td></tr>`
      )
      .join('');
    printDocument(
      'Discontinuation & Transfers Report',
      `<h2>Student Discontinuation &amp; Transfers Ledger</h2><table border="1" cellpadding="6" style="width:100%;border-collapse:collapse;"><tr><th>Student</th><th>Event</th><th>Type</th><th>Effective</th><th>Dues</th><th>Reason</th></tr>${rows || '<tr><td colspan="6">No records found.</td></tr>'}</table>`
    );
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <Navigation />
      <main className="max-w-6xl mx-auto p-4 sm:p-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
              <UserX className="w-6 h-6" /> Discontinuation &amp; Transfers
            </h1>
            <p className="text-sm text-slate-500">
              Manage student discontinuation, branch/class transfers, approval workflows, supporting documents, and Transfer Certificates.
            </p>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={exportReportCSV}>
              <Download className="w-4 h-4 mr-1.5" /> Export CSV
            </Button>
            <Button variant="outline" size="sm" onClick={exportReportPDF}>
              <Printer className="w-4 h-4 mr-1.5" /> Export PDF
            </Button>
          </div>
        </div>

        {/* Summary Stats */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <Card>
            <CardContent className="p-4">
              <div className="text-xs text-slate-500">Pending Requests</div>
              <div className="text-2xl font-bold text-amber-600 mt-1">
                {requests.filter((r) => r.status === 'Pending').length}
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <div className="text-xs text-slate-500">Discontinued</div>
              <div className="text-2xl font-bold text-rose-600 mt-1">
                {events.filter((e) => e.event === 'discontinued').length}
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <div className="text-xs text-slate-500">Transferred</div>
              <div className="text-2xl font-bold text-blue-600 mt-1">
                {events.filter((e) => e.event === 'transferred').length}
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <div className="text-xs text-slate-500">Reinstated</div>
              <div className="text-2xl font-bold text-emerald-600 mt-1">
                {events.filter((e) => e.event === 'reinstated').length}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Student Search */}
        <Card>
          <CardHeader className="pb-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <CardTitle className="text-base">Find a student</CardTitle>
                <CardDescription>
                  Search by name, student ID, roll number, email, department, or class to initiate or process a transfer/discontinuation.
                </CardDescription>
              </div>
              <span className="text-xs text-slate-500 font-medium">
                {loadingStudents ? 'Loading students…' : `Showing ${filteredStudents.length} of ${allStudents.length} students`}
              </span>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <Input
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && search()}
                  placeholder="Search by name, Student ID, roll number, email, or department..."
                  aria-label="Search students"
                  className="pr-8"
                />
                {q && (
                  <button
                    type="button"
                    onClick={() => setQ('')}
                    aria-label="Clear student search"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
              <Select value={studentStatusFilter} onValueChange={(v) => setStudentStatusFilter(v as any)}>
                <SelectTrigger className="w-full sm:w-40" aria-label="Filter students by status">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Statuses</SelectItem>
                  <SelectItem value="active">Active</SelectItem>
                  <SelectItem value="withdrawn">Withdrawn</SelectItem>
                  <SelectItem value="inactive">Inactive</SelectItem>
                </SelectContent>
              </Select>
              <Button onClick={search} disabled={searching || loadingStudents}>
                {searching || loadingStudents ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4 mr-1.5" />}
                Search
              </Button>
            </div>

            {loadingStudents ? (
              <div className="py-8 flex items-center justify-center text-sm text-slate-500 gap-2">
                <Loader2 className="w-4 h-4 animate-spin" /> Loading students from Supabase…
              </div>
            ) : filteredStudents.length === 0 ? (
              <EmptyState
                title={allStudents.length === 0 ? 'No students found in Supabase' : 'No matching students'}
                description={
                  allStudents.length === 0
                    ? 'There are no student records available for your account.'
                    : 'Try adjusting your search query or status filter.'
                }
                size="sm"
              />
            ) : (
              <ul className="divide-y border rounded-lg bg-white max-h-[420px] overflow-y-auto">
                {filteredStudents.map((h) => (
                  <li key={h.id} className="p-3 flex flex-wrap items-center justify-between gap-2 text-sm">
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-medium text-slate-900">{h.name}</span>
                        {h.student_id && (
                          <Badge variant="secondary" className="font-mono text-[11px]">
                            {h.student_id}
                          </Badge>
                        )}
                        {h.roll_number && h.roll_number !== h.student_id && (
                          <span className="text-xs text-slate-500">Roll: {h.roll_number}</span>
                        )}
                        <Badge variant="outline" className="capitalize text-[11px]">
                          {h.status}
                        </Badge>
                      </div>
                      <div className="text-xs text-slate-500">
                        {h.department || 'No department'}
                        {h.class_name ? ` · ${h.class_name}` : ''}
                        {h.current_semester ? ` · Sem ${h.current_semester}` : ''}
                        {h.email ? ` · ${h.email}` : ''}
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {h.status === 'active' && (
                        <>
                          <Button size="sm" variant="outline" onClick={() => open('request_transfer', h)}>
                            <Clock className="w-3.5 h-3.5 mr-1" /> Request Transfer
                          </Button>
                          <Button size="sm" variant="outline" onClick={() => open('request_discontinue', h)}>
                            <FileText className="w-3.5 h-3.5 mr-1" /> Request Discontinue
                          </Button>
                          <Button size="sm" variant="outline" onClick={() => open('transfer', h)}>
                            <ArrowRightLeft className="w-3.5 h-3.5 mr-1" /> Transfer Now
                          </Button>
                          <Button size="sm" variant="outline" className="text-rose-700" onClick={() => open('discontinue', h)}>
                            <UserX className="w-3.5 h-3.5 mr-1" /> Discontinue Now
                          </Button>
                        </>
                      )}
                      {(h.status === 'withdrawn' || h.status === 'inactive') && (
                        <>
                          <Button size="sm" variant="outline" onClick={() => open('reinstate', h)}>
                            <UserCheck className="w-3.5 h-3.5 mr-1" /> Reinstate
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              printTransferCertificate({
                                name: h.name,
                                code: h.student_id,
                                department: h.department || undefined,
                                className: h.class_name || undefined,
                                effectiveDate: new Date().toISOString().slice(0, 10),
                                reason: 'Discontinued / Transfer Certificate Issued',
                              })
                            }
                          >
                            <Printer className="w-3.5 h-3.5 mr-1" /> Print TC
                          </Button>
                        </>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        {/* Tabs for Approval Queue & History Ledger */}
        <Tabs defaultValue="requests" className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <TabsList>
              <TabsTrigger value="requests">
                Approval Queue ({requests.filter((r) => r.status === 'Pending').length} Pending)
              </TabsTrigger>
              <TabsTrigger value="history">Lifecycle History ({events.length})</TabsTrigger>
            </TabsList>
            <Input
              value={ledgerSearch}
              onChange={(e) => setLedgerSearch(e.target.value)}
              placeholder="Filter records by student name or ID..."
              className="w-full sm:w-64 h-9 bg-white"
            />
          </div>

          <TabsContent value="requests">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-3">
                <div>
                  <CardTitle className="text-base">Transfer &amp; Discontinuation Requests</CardTitle>
                  <CardDescription>Review requests, inspect attached documents, approve/reject, or print Transfer Certificates.</CardDescription>
                </div>
                <Select value={requestStatusFilter} onValueChange={(v) => setRequestStatusFilter(v as any)}>
                  <SelectTrigger className="w-36 h-8 text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Statuses</SelectItem>
                    <SelectItem value="Pending">Pending</SelectItem>
                    <SelectItem value="Approved">Approved</SelectItem>
                    <SelectItem value="Rejected">Rejected</SelectItem>
                  </SelectContent>
                </Select>
              </CardHeader>
              <CardContent>
                {filteredRequests.length === 0 ? (
                  <EmptyState title="No requests match your filter" size="sm" />
                ) : (
                  <ul className="divide-y">
                    {filteredRequests.map((req) => (
                      <li key={req.id} className="py-3 flex flex-col md:flex-row md:items-center justify-between gap-3 text-sm">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold">{req.studentName}</span>
                            <span className="text-xs font-mono text-slate-500">({req.studentCode})</span>
                            <Badge variant="outline" className="capitalize text-[11px]">{req.kind}</Badge>
                            <Badge
                              variant="outline"
                              className={
                                req.status === 'Approved'
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  : req.status === 'Rejected'
                                  ? 'bg-rose-50 text-rose-700 border-rose-200'
                                  : 'bg-amber-50 text-amber-700 border-amber-200'
                              }
                            >
                              {req.status}
                            </Badge>
                            {req.tcNumber && (
                              <Badge variant="secondary" className="font-mono text-[11px]">{req.tcNumber}</Badge>
                            )}
                          </div>
                          <p className="text-xs text-slate-600">
                            {req.kind === 'transfer'
                              ? `Target: ${req.targetDepartment || '—'} / ${req.targetClass || '—'}`
                              : `Category: ${req.reasonCategory} • Effective: ${req.effectiveDate}`}
                            {' · '}Reason: {req.reason}
                          </p>
                          {req.remarks && <p className="text-xs text-rose-700">Remarks: {req.remarks}</p>}
                          {req.documents.length > 0 && (
                            <div className="flex flex-wrap gap-1.5 pt-1">
                              {req.documents.map((doc, idx) => (
                                <Button
                                  key={idx}
                                  variant="outline"
                                  size="sm"
                                  className="h-6 text-[11px] px-2"
                                  onClick={async () => {
                                    const url = await lifecycleRequestsService.getSignedUrl(doc.path);
                                    if (url) window.open(url, '_blank', 'noopener');
                                    else toast({ title: doc.name, description: `Size: ${doc.size} (${doc.uploadedAt})` });
                                  }}
                                >
                                  <FileText className="w-3 h-3 mr-1" /> {doc.name}
                                </Button>
                              ))}
                            </div>
                          )}
                        </div>
                        <div className="flex flex-wrap gap-2 shrink-0">
                          {req.status === 'Pending' && (
                            <>
                              <Button size="sm" disabled={busy} onClick={() => approveRequest(req)} className="bg-emerald-600 hover:bg-emerald-700 text-white">
                                <CheckCircle2 className="w-3.5 h-3.5 mr-1" /> Approve
                              </Button>
                              <Button size="sm" variant="outline" disabled={busy} onClick={() => rejectRequest(req)} className="text-rose-700 border-rose-200">
                                <XCircle className="w-3.5 h-3.5 mr-1" /> Reject
                              </Button>
                            </>
                          )}
                          {(req.status === 'Approved' || req.kind === 'discontinue') && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() =>
                                printTransferCertificate({
                                  name: req.studentName,
                                  code: req.studentCode,
                                  department: req.currentDepartment,
                                  className: req.currentClass,
                                  effectiveDate: req.effectiveDate,
                                  reason: req.reason,
                                  tcNumber: req.tcNumber,
                                })
                              }
                            >
                              <Printer className="w-3.5 h-3.5 mr-1" /> Transfer Certificate
                            </Button>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="history">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-3">
                <CardTitle className="text-base">Recent records</CardTitle>
                <Select value={historyFilter} onValueChange={(v) => setHistoryFilter(v as any)}>
                  <SelectTrigger className="w-36 h-8 text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Events</SelectItem>
                    <SelectItem value="discontinued">Discontinued</SelectItem>
                    <SelectItem value="transferred">Transferred</SelectItem>
                    <SelectItem value="reinstated">Reinstated</SelectItem>
                  </SelectContent>
                </Select>
              </CardHeader>
              <CardContent>
                {filteredEvents.length === 0 ? (
                  <EmptyState title="Nothing recorded yet" size="sm" />
                ) : (
                  <ul className="divide-y">
                    {filteredEvents.map((e) => (
                      <li key={e.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-sm">
                        <div>
                          <div>
                            <span className="font-medium">{e.name}</span>{' '}
                            <span className="text-slate-500">({e.code})</span> —{' '}
                            <span className="capitalize font-medium">{e.event}</span>
                            {e.event === 'transferred'
                              ? ` from ${e.from_class ?? '—'} to ${e.to_class ?? '—'}`
                              : e.type
                              ? ` · ${e.type}`
                              : ''}
                            {e.dues > 0 && (
                              <Badge variant="outline" className="ml-2 text-rose-700 border-rose-300">
                                ₹{Number(e.dues).toLocaleString('en-IN')} dues left
                              </Badge>
                            )}
                          </div>
                          <div className="text-xs text-slate-500">
                            {e.reason} · {e.effective ? `Effective ${e.effective} · ` : ''}
                            {new Date(e.at).toLocaleString()}
                          </div>
                        </div>
                        {e.event === 'discontinued' && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              printTransferCertificate({
                                name: e.name,
                                code: e.code,
                                department: e.from_department || '',
                                className: e.from_class || '',
                                effectiveDate: e.effective || new Date(e.at).toISOString().slice(0, 10),
                                reason: e.reason,
                                dues: e.dues,
                              })
                            }
                          >
                            <Printer className="w-3.5 h-3.5 mr-1" /> Print TC
                          </Button>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </main>

      {/* Action Dialog */}
      <Dialog open={!!mode} onOpenChange={(o) => !o && setMode(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {mode?.kind === 'discontinue' || mode?.kind === 'request_discontinue'
                ? mode.kind === 'request_discontinue'
                  ? 'Submit Discontinuation Request'
                  : 'Discontinue Student'
                : mode?.kind === 'reinstate'
                ? 'Reinstate Student'
                : mode?.kind === 'request_transfer'
                ? 'Submit Transfer Request'
                : 'Transfer Student'}
              {' — '}
              {mode?.student.name}
            </DialogTitle>
            <DialogDescription>
              {mode?.kind === 'discontinue'
                ? 'The login is switched off, the hostel bed and bus seat are freed, and fee dues stay on record.'
                : mode?.kind === 'reinstate'
                ? 'The student becomes active again and can sign in.'
                : mode?.kind?.startsWith('request_')
                ? 'Creates a trackable approval request with supporting documents before executing changes.'
                : 'Department, class and (optionally) semester change. Past fees and results stay as they were.'}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            {(mode?.kind === 'discontinue' || mode?.kind === 'request_discontinue') && (
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label>Reason Category</Label>
                  <select
                    className="w-full border rounded-md h-10 px-3 text-sm bg-white"
                    value={type}
                    onChange={(e) => setType(e.target.value)}
                  >
                    {REASONS.map((r) => (
                      <option key={r}>{r}</option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <Label>Effective Date</Label>
                  <Input type="date" value={effective} onChange={(e) => setEffective(e.target.value)} />
                </div>
              </div>
            )}

            {(mode?.kind === 'transfer' || mode?.kind === 'request_transfer') && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1 sm:col-span-2">
                  <Label>Target Department / Course</Label>
                  <Select
                    value={dept}
                    onValueChange={(val) => {
                      setDept(val);
                      setCls(`${val} (${sem ? `Semester ${sem}` : 'Semester 1'})`);
                    }}
                  >
                    <SelectTrigger><SelectValue placeholder="Select department" /></SelectTrigger>
                    <SelectContent>
                      {collegeCourses.map((c) => (
                        <SelectItem key={c.id} value={c.name}>{c.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label>Semester</Label>
                  <Select
                    value={sem}
                    onValueChange={(val) => {
                      setSem(val);
                      if (dept) setCls(`${dept} (Semester ${val})`);
                    }}
                  >
                    <SelectTrigger><SelectValue placeholder="Unchanged" /></SelectTrigger>
                    <SelectContent>
                      {availableSemesters.map((s) => (
                        <SelectItem key={s} value={s}>Semester {s}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1 sm:col-span-3">
                  <Label>Target Class / Section Label</Label>
                  <Input value={cls} onChange={(e) => setCls(e.target.value)} placeholder="e.g. B.Sc MLT (Semester 2)" />
                </div>
              </div>
            )}

            <div className="space-y-1">
              <Label>Reason / Note *</Label>
              <Textarea
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Recorded in the history and audit log"
              />
            </div>

            {mode?.kind?.startsWith('request_') && (
              <>
                <div className="space-y-1">
                  <Label>Additional Remarks (Optional)</Label>
                  <Input value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="Clearance or parent consent notes" />
                </div>
                <div className="space-y-1.5">
                  <Label>Supporting Documents (PDF, Images)</Label>
                  <div className="flex items-center gap-2">
                    <input
                      type="file"
                      multiple
                      id="lifecycle-doc-upload"
                      className="hidden"
                      accept=".pdf,.doc,.docx,.jpg,.jpeg,.png"
                      onChange={handleAttachDoc}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={uploadingDoc}
                      onClick={() => document.getElementById('lifecycle-doc-upload')?.click()}
                    >
                      {uploadingDoc ? <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" /> : <Upload className="w-3.5 h-3.5 mr-1.5" />}
                      Attach Document(s)
                    </Button>
                    <span className="text-xs text-slate-500">{attachedDocs.length} attached</span>
                  </div>
                </div>
              </>
            )}

            {dues !== null && (
              <div className="rounded-md border border-amber-300 bg-amber-50 text-amber-900 text-sm p-3">
                This student still owes <b>₹{Number(dues).toLocaleString('en-IN')}</b>. You can proceed — the dues stay on record for recovery.
              </div>
            )}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setMode(null)}>Cancel</Button>
            {dues !== null ? (
              <Button variant="destructive" disabled={busy} onClick={() => submit(true)}>
                Discontinue anyway
              </Button>
            ) : (
              <Button disabled={busy || reason.trim().length < 3} onClick={() => submit(false)}>
                {busy ? 'Saving…' : 'Confirm'}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
