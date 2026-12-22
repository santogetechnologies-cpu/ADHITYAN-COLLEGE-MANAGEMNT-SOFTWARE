import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  UserPlus,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useRealtimeSubscription } from '@/hooks/useRealtimeSubscription';
import { useCollegeCourses } from '@/hooks/useCollegeCourses';
import { useToast } from '@/hooks/use-toast';
import { ADMISSION_STAGES } from '@/lib/admissionWorkflow';
import { isValidMobile10, MOBILE_VALIDATION_ERROR, sanitizeMobileInput } from '@/lib/phoneValidation';
import { generateTempPassword } from '@/lib/tempPassword';
import { adminUserService } from '@/services/adminUserService';

export interface ApprovedUnprovisionedStudent {
  id: string;
  student_id: string;
  student_record_id?: string | null;
  name: string;
  email: string;
  phone?: string;
  department: string;
  course?: string;
  class_name?: string;
  admission_date?: string;
  approved_at?: string;
  status: string;
  account_status?: string;
  parent_name?: string;
  parent_phone?: string;
  parent_email?: string;
}

interface ApprovedAdmissionsAwaitingLoginSectionProps {
  onAccountProvisioned?: () => void;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function formatAdmissionDate(raw?: string | null): string {
  if (!raw) return '—';
  const dt = new Date(raw);
  if (Number.isNaN(dt.getTime())) return String(raw);
  return dt.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function ApprovedAdmissionsAwaitingLoginSection({
  onAccountProvisioned,
}: ApprovedAdmissionsAwaitingLoginSectionProps) {
  const { toast } = useToast();
  const { collegeCourses } = useCollegeCourses();

  const [rows, setRows] = useState<ApprovedUnprovisionedStudent[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('All');
  const [courseFilter, setCourseFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');

  // Single Student Account Creation modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [selectedRow, setSelectedRow] = useState<ApprovedUnprovisionedStudent | null>(null);
  const [lookingUp, setLookingUp] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const [verifiedDetails, setVerifiedDetails] = useState<{
    admission_id: string | null;
    student_id: string;
    name: string;
    department: string;
    course: string;
    class_name: string;
    current_semester: number;
    admission_status: string;
    admission_date: string;
  } | null>(null);

  const [credentialsForm, setCredentialsForm] = useState({
    email: '',
    password: '',
    phone: '',
  });

  const loadUnprovisioned = useCallback(async () => {
    try {
      setLoading(true);
      setLoadError(null);
      const data = await adminUserService.listUnprovisionedApprovedStudents();
      setRows(
        (data || []).map((item: any) => ({
          id: String(item.id || ''),
          student_id: String(item.student_id || item.application_number || '').trim(),
          student_record_id: item.student_record_id || null,
          name: String(item.name || item.applicant_name || 'Student').trim(),
          email: String(item.email || '').trim(),
          phone: String(item.phone || '').trim(),
          department: String(item.department || item.course || item.class_name || 'General').trim(),
          course: String(item.course || item.department || item.class_name || 'General').trim(),
          class_name: String(item.class_name || 'Semester 1').trim(),
          admission_date: item.admission_date || item.submission_date || item.approved_at || item.created_at || '',
          approved_at: item.approved_at || '',
          status: String(item.status || 'Approved').trim(),
          account_status: String(item.account_status || 'Not Created').trim(),
          parent_name: item.parent_name || '',
          parent_phone: item.parent_phone || '',
          parent_email: item.parent_email || '',
        }))
      );
    } catch (err: any) {
      setLoadError(err?.message || 'Could not fetch approved admissions awaiting login setup.');
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadUnprovisioned();
  }, [loadUnprovisioned]);

  useRealtimeSubscription({ table: 'admission_applications', onChange: () => void loadUnprovisioned() });
  useRealtimeSubscription({ table: 'profiles', onChange: () => void loadUnprovisioned() });
  useRealtimeSubscription({ table: 'students', onChange: () => void loadUnprovisioned() });

  const departments = useMemo(() => {
    const seen = new Map<string, string>();
    const add = (val?: string | null) => {
      const clean = String(val || '').trim();
      if (!clean) return;
      const key = clean.toLowerCase();
      if (!seen.has(key)) seen.set(key, clean);
    };
    collegeCourses.forEach((c) => add(c.department || c.name));
    rows.forEach((r) => add(r.department));
    return Array.from(seen.values()).sort((a, b) => a.localeCompare(b));
  }, [collegeCourses, rows]);

  const courses = useMemo(() => {
    const seen = new Map<string, string>();
    const add = (val?: string | null) => {
      const clean = String(val || '').trim();
      if (!clean) return;
      const key = clean.toLowerCase();
      if (!seen.has(key)) seen.set(key, clean);
    };
    collegeCourses.forEach((c) => add(c.name));
    rows.forEach((r) => add(r.course || r.department));
    return Array.from(seen.values()).sort((a, b) => a.localeCompare(b));
  }, [collegeCourses, rows]);

  const statuses = useMemo(() => {
    const seen = new Map<string, string>();
    const add = (val?: string | null) => {
      const clean = String(val || '').trim();
      if (!clean) return;
      const key = clean.toLowerCase();
      if (!seen.has(key)) seen.set(key, clean);
    };
    ADMISSION_STAGES.forEach(add);
    rows.forEach((r) => add(r.status));
    return Array.from(seen.values());
  }, [rows]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return rows.filter((r) => {
      if (departmentFilter !== 'All' && r.department !== departmentFilter) return false;
      if (courseFilter !== 'All' && (r.course || r.department) !== courseFilter) return false;
      if (statusFilter !== 'All' && r.status !== statusFilter) return false;
      if (!q) return true;
      return (
        r.name.toLowerCase().includes(q) ||
        r.student_id.toLowerCase().includes(q) ||
        r.email.toLowerCase().includes(q) ||
        r.department.toLowerCase().includes(q) ||
        (r.course || '').toLowerCase().includes(q)
      );
    });
  }, [rows, departmentFilter, courseFilter, statusFilter, searchQuery]);

  const handleOpenCreateModal = async (row: ApprovedUnprovisionedStudent) => {
    setSelectedRow(row);
    setFormError(null);
    setShowPassword(false);
    setCredentialsForm({
      email: row.email || '',
      password: generateTempPassword(),
      phone: row.phone || '',
    });
    setVerifiedDetails({
      admission_id: row.id || null,
      student_id: row.student_id,
      name: row.name,
      department: row.department,
      course: row.course || row.department,
      class_name: row.class_name || 'Semester 1',
      current_semester: 1,
      admission_status: row.status,
      admission_date: row.admission_date || row.approved_at || '',
    });
    setModalOpen(true);

    // Fetch exact registered admission details automatically via existing provisioning service
    if (row.student_id) {
      setLookingUp(true);
      try {
        const fetched = await adminUserService.lookupApprovedStudentById(row.student_id);
        setVerifiedDetails({
          admission_id: fetched.admission_id || row.id || null,
          student_id: fetched.student_id || row.student_id,
          name: fetched.name || row.name,
          department: fetched.department || row.department,
          course: fetched.course || row.course || row.department,
          class_name: fetched.class_name || row.class_name || 'Semester 1',
          current_semester: fetched.current_semester || 1,
          admission_status: fetched.admission_status || row.status,
          admission_date: row.admission_date || row.approved_at || '',
        });
        setCredentialsForm((prev) => ({
          ...prev,
          email: fetched.email || prev.email,
          phone: fetched.phone || prev.phone,
        }));
      } catch (err: any) {
        // Surface backend duplicate/ineligibility errors directly if already provisioned or invalid
        const msg = String(err?.message || '');
        if (/already/i.test(msg) || /duplicate/i.test(msg)) {
          setFormError(msg);
        }
      } finally {
        setLookingUp(false);
      }
    }
  };

  const handleCreateStudentAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || !verifiedDetails) return;

    const cleanStudentId = verifiedDetails.student_id.trim();
    const cleanEmail = credentialsForm.email.trim().toLowerCase();
    const cleanPassword = credentialsForm.password;
    const cleanPhone = credentialsForm.phone.trim();

    if (!cleanStudentId) {
      setFormError('Valid Student ID from an approved admission is required.');
      return;
    }
    if (!cleanEmail || !EMAIL_REGEX.test(cleanEmail)) {
      setFormError('Enter a valid student login email address.');
      return;
    }
    if (!cleanPassword || cleanPassword.length < 6) {
      setFormError('Initial password must be at least 6 characters long.');
      return;
    }
    if (cleanPhone && !isValidMobile10(cleanPhone)) {
      setFormError(`Student ${MOBILE_VALIDATION_ERROR}`);
      return;
    }

    setSubmitting(true);
    setFormError(null);
    try {
      await adminUserService.provisionStudentAccount({
        admission_id: verifiedDetails.admission_id || selectedRow?.id,
        student_id: cleanStudentId,
        name: verifiedDetails.name,
        email: cleanEmail,
        password: cleanPassword,
        department: verifiedDetails.department,
        class_name: verifiedDetails.class_name,
        phone: cleanPhone || undefined,
      });

      toast({
        title: 'Student Account Created',
        description: `Portal login created for ${verifiedDetails.name} (Student ID: ${cleanStudentId}). Removed from pending setup list.`,
      });

      // Automatically remove student from pending list and refresh from DB
      setRows((prev) =>
        prev.filter(
          (r) =>
            r.id !== selectedRow?.id &&
            r.student_id.toLowerCase() !== cleanStudentId.toLowerCase()
        )
      );
      setModalOpen(false);
      setSelectedRow(null);
      setVerifiedDetails(null);
      await loadUnprovisioned();
      onAccountProvisioned?.();
    } catch (err: any) {
      const errMsg = err?.message || 'Could not create student portal account.';
      setFormError(errMsg);
      toast({
        title: 'Student Account Creation Failed',
        description: errMsg,
        variant: 'destructive',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <Card className="shadow-2xs border-slate-200 overflow-hidden bg-white">
        <CardHeader className="bg-slate-50/80 py-3.5 px-4 border-b border-slate-200/80">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-[#83D7EA]/30 text-[#304B8E] flex items-center justify-center shrink-0">
                <Clock className="w-4 h-4" />
              </div>
              <div>
                <CardTitle className="text-sm font-bold text-[#304B8E]">
                  Approved Admissions Awaiting Portal Login Setup
                </CardTitle>
                <CardDescription className="text-[11px] text-slate-600">
                  Approved admission students whose portal login account has not yet been created. Click Create Student Account to provision login access.
                </CardDescription>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Badge className="bg-[#304B8E] text-white font-semibold text-xs px-2.5 py-0.5">
                {rows.length} Awaiting Setup
              </Badge>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => void loadUnprovisioned()}
                disabled={loading}
                className="h-8 text-xs"
              >
                <RefreshCw className={`w-3.5 h-3.5 mr-1 ${loading ? 'animate-spin' : ''}`} />
                Refresh
              </Button>
            </div>
          </div>

          {/* Search & Filter Controls */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 pt-3">
            <div className="space-y-1">
              <label htmlFor="awaiting-login-search" className="text-[11px] font-semibold text-slate-600">
                Search Student / ID
              </label>
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <Input
                  id="awaiting-login-search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Name, Student ID, Email..."
                  className="h-8 pl-8 text-xs bg-white"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label htmlFor="awaiting-login-dept" className="text-[11px] font-semibold text-slate-600">
                Department
              </label>
              <select
                id="awaiting-login-dept"
                value={departmentFilter}
                onChange={(e) => setDepartmentFilter(e.target.value)}
                className="w-full h-8 px-2 text-xs border border-slate-200 rounded-md bg-white text-slate-800"
              >
                <option value="All">All Departments</option>
                {departments.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label htmlFor="awaiting-login-course" className="text-[11px] font-semibold text-slate-600">
                Course
              </label>
              <select
                id="awaiting-login-course"
                value={courseFilter}
                onChange={(e) => setCourseFilter(e.target.value)}
                className="w-full h-8 px-2 text-xs border border-slate-200 rounded-md bg-white text-slate-800"
              >
                <option value="All">All Courses</option>
                {courses.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label htmlFor="awaiting-login-status" className="text-[11px] font-semibold text-slate-600">
                Admission Status
              </label>
              <select
                id="awaiting-login-status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="w-full h-8 px-2 text-xs border border-slate-200 rounded-md bg-white text-slate-800"
              >
                <option value="All">All Stages</option>
                {statuses.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          {loading ? (
            <div className="p-8 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-[#4688BD]" />
              Loading approved admissions awaiting login setup...
            </div>
          ) : loadError ? (
            <div className="p-6 text-center text-xs text-rose-600 space-y-2">
              <AlertCircle className="w-5 h-5 mx-auto" />
              <p>{loadError}</p>
              <Button size="sm" variant="outline" onClick={() => void loadUnprovisioned()}>
                Retry
              </Button>
            </div>
          ) : filteredRows.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500 flex flex-col items-center gap-1.5">
              <CheckCircle2 className="w-6 h-6 text-emerald-500" />
              <span className="font-semibold text-slate-800 text-sm">
                {rows.length === 0
                  ? 'All Approved Students Have Portal Login Accounts'
                  : 'No Matching Admissions Found'}
              </span>
              <span>
                {rows.length === 0
                  ? 'No approved admissions are currently awaiting portal login creation.'
                  : 'Adjust search or filter selections to view pending admissions.'}
              </span>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 uppercase text-[10px] font-bold">
                  <tr>
                    <th className="py-2.5 px-3">Student Name</th>
                    <th className="py-2.5 px-3">Student ID</th>
                    <th className="py-2.5 px-3">Department</th>
                    <th className="py-2.5 px-3">Course</th>
                    <th className="py-2.5 px-3">Admission Date</th>
                    <th className="py-2.5 px-3">Account Status</th>
                    <th className="py-2.5 px-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredRows.map((row) => (
                    <tr key={`${row.id}-${row.student_id}`} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-2.5 px-3">
                        <div className="font-semibold text-slate-900">{row.name}</div>
                        <div className="text-[10px] text-slate-500">{row.email || 'Email not set'}</div>
                      </td>
                      <td className="py-2.5 px-3">
                        <span className="font-mono font-bold text-[#304B8E] bg-[#83D7EA]/20 px-2 py-0.5 rounded text-[11px]">
                          {row.student_id}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-slate-700">{row.department}</td>
                      <td className="py-2.5 px-3 text-slate-700">{row.course || row.department}</td>
                      <td className="py-2.5 px-3 whitespace-nowrap text-slate-600">
                        {formatAdmissionDate(row.admission_date || row.approved_at)}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="flex flex-col gap-1 items-start">
                          <Badge
                            variant="outline"
                            className="bg-amber-50 text-amber-800 border-amber-200 text-[10px]"
                          >
                            Awaiting Portal Login
                          </Badge>
                          <span className="text-[10px] text-slate-500">Admission: {row.status}</span>
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => void handleOpenCreateModal(row)}
                          className="h-8 text-xs bg-[#4688BD] hover:bg-[#304B8E] text-white font-semibold shadow-2xs"
                        >
                          <UserPlus className="w-3.5 h-3.5 mr-1.5" />
                          Create Student Account
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Single Student Account Creation Dialog */}
      <Dialog
        open={modalOpen}
        onOpenChange={(nextOpen) => {
          if (!submitting) {
            setModalOpen(nextOpen);
            if (!nextOpen) {
              setSelectedRow(null);
              setVerifiedDetails(null);
              setFormError(null);
            }
          }
        }}
      >
        <DialogContent className="max-w-md p-6 bg-white">
          <DialogHeader className="pb-2 border-b">
            <DialogTitle className="text-base font-bold text-[#304B8E] flex items-center gap-2">
              <KeyRound className="h-5 w-5 text-[#4688BD]" />
              Create Student Account
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Create a Student Portal login linked directly to this approved admission using the exact registered Student ID.
            </DialogDescription>
          </DialogHeader>

          {verifiedDetails && (
            <form onSubmit={handleCreateStudentAccount} className="space-y-4 pt-2">
              {/* Auto-fetched Read-Only Approved Admission Details */}
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-1.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] uppercase font-bold tracking-wider text-slate-500">
                    Registered Admission Details
                  </span>
                  {lookingUp ? (
                    <span className="inline-flex items-center gap-1 text-[10px] text-[#4688BD]">
                      <Loader2 className="w-3 h-3 animate-spin" /> Syncing record...
                    </span>
                  ) : (
                    <Badge className="bg-emerald-50 text-emerald-700 border-emerald-200 text-[10px]">
                      {verifiedDetails.admission_status}
                    </Badge>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-x-3 gap-y-1 pt-1">
                  <div>
                    <span className="text-[10px] text-slate-500 block">Student ID (Locked)</span>
                    <span className="font-mono font-bold text-[#304B8E]">
                      {verifiedDetails.student_id}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-500 block">Student Name</span>
                    <span className="font-semibold text-slate-900">{verifiedDetails.name}</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-500 block">Department</span>
                    <span className="text-slate-700">{verifiedDetails.department}</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-500 block">Course / Class</span>
                    <span className="text-slate-700">{verifiedDetails.course}</span>
                  </div>
                </div>
              </div>

              {formError && (
                <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="space-y-1.5">
                <Label htmlFor="provision-student-email" className="text-xs font-semibold">
                  Student Portal Login Email *
                </Label>
                <Input
                  id="provision-student-email"
                  type="email"
                  value={credentialsForm.email}
                  onChange={(e) => setCredentialsForm({ ...credentialsForm, email: e.target.value })}
                  placeholder="student@example.com"
                  className="text-xs"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label htmlFor="provision-student-password" className="text-xs font-semibold">
                    Initial Portal Password *
                  </Label>
                  <button
                    type="button"
                    onClick={() =>
                      setCredentialsForm({ ...credentialsForm, password: generateTempPassword() })
                    }
                    className="text-[11px] font-semibold text-[#4688BD] hover:text-[#304B8E]"
                  >
                    Generate Password
                  </button>
                </div>
                <div className="relative">
                  <Input
                    id="provision-student-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={credentialsForm.password}
                    onChange={(e) =>
                      setCredentialsForm({ ...credentialsForm, password: e.target.value })
                    }
                    placeholder="Minimum 6 characters"
                    className="font-mono text-xs pr-9"
                    minLength={6}
                    required
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                  >
                    {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="provision-student-phone" className="text-xs font-semibold">
                  Mobile Number (Optional)
                </Label>
                <Input
                  id="provision-student-phone"
                  type="tel"
                  value={credentialsForm.phone}
                  onChange={(e) =>
                    setCredentialsForm({
                      ...credentialsForm,
                      phone: sanitizeMobileInput(e.target.value),
                    })
                  }
                  placeholder="10-digit mobile number"
                  className="text-xs"
                />
              </div>

              <div className="p-2.5 bg-[#83D7EA]/15 border border-[#4688BD]/30 rounded-lg text-[11px] text-[#304B8E] flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 shrink-0 text-[#4688BD]" />
                <span>
                  Links this login securely to the approved admission record and Student ID ({verifiedDetails.student_id}).
                </span>
              </div>

              <DialogFooter className="pt-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={submitting}
                  onClick={() => setModalOpen(false)}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  disabled={submitting || lookingUp}
                  className="bg-[#4688BD] hover:bg-[#304B8E] text-white font-semibold text-xs"
                >
                  {submitting ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5 mr-1.5" />
                  )}
                  Create Student Account
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
