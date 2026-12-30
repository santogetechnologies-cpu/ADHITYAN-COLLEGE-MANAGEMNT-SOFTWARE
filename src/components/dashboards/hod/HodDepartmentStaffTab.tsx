import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { db } from '@/services/supabase/database';
import { useToast } from '@/hooks/use-toast';
import { askConfirm } from '@/lib/dialogs';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  AlertCircle,
  BookOpen,
  Briefcase,
  CheckCircle2,
  GraduationCap,
  LayoutGrid,
  List,
  Loader2,
  Mail,
  Pencil,
  Phone,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Users,
} from 'lucide-react';

interface HodTeacherInput {
  id: string;
  name?: string;
  email?: string;
  phone?: string;
  department?: string;
  class_name?: string;
  assigned_classes?: string[];
  assigned_subjects?: string[];
  subject_allocations?: Array<{ subject: string; class_name?: string; session_type?: string }>;
  designation?: string;
  employee_code?: string;
  qualification?: string;
  employment_type?: string;
  date_of_joining?: string;
  status?: string;
  avatar_url?: string;
  preferences?: Record<string, any>;
}

interface StaffServiceLookup {
  user_id: string;
  employee_code?: string;
  designation?: string;
  qualification?: string;
  employment_type?: string;
  date_of_joining?: string;
}

interface TimetableLookup {
  teacher_id?: string | null;
  teacher_name?: string | null;
  subject?: string | null;
  class_name?: string | null;
  session_type?: string | null;
}

interface EnrichedDepartmentStaff {
  id: string;
  name: string;
  email: string;
  phone: string;
  department: string;
  designation: string;
  employeeCode: string;
  qualification: string;
  employmentType: string;
  dateOfJoining: string;
  status: string;
  subjects: string[];
  subjectAllocations: Array<{ subject: string; className: string; sessionType?: string }>;
  classes: string[];
  avatarUrl?: string;
}

interface HodDepartmentStaffTabProps {
  department: string;
  teachers: HodTeacherInput[];
  parentLoading?: boolean;
  onReload?: () => Promise<void>;
}

const dedupeStrings = (items: Array<string | null | undefined>): string[] => {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of items) {
    const clean = String(raw || '').trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
  }
  return out;
};

export function HodDepartmentStaffTab({
  department,
  teachers,
  parentLoading = false,
  onReload,
}: HodDepartmentStaffTabProps) {
  const { toast } = useToast();
  const [search, setSearch] = useState('');
  const [viewMode, setViewMode] = useState<'table' | 'cards'>('cards');
  const [expandedSubjects, setExpandedSubjects] = useState<Record<string, boolean>>({});
  const [allocationFilter, setAllocationFilter] = useState<'all' | 'assigned' | 'unassigned'>('all');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [timetableRows, setTimetableRows] = useState<TimetableLookup[]>([]);
  const [serviceRows, setServiceRows] = useState<StaffServiceLookup[]>([]);

  // Add Staff (assign existing teacher to HOD's department)
  const [addOpen, setAddOpen] = useState(false);
  const [assignSearch, setAssignSearch] = useState('');
  const [availableTeachers, setAvailableTeachers] = useState<any[]>([]);
  const [loadingAvailable, setLoadingAvailable] = useState(false);
  const [selectedTeacherId, setSelectedTeacherId] = useState('');
  const [assignDesignation, setAssignDesignation] = useState('');
  const [assignPhone, setAssignPhone] = useState('');
  const [savingAdd, setSavingAdd] = useState(false);

  // Edit Staff (manage teacher in HOD's department)
  const [editTarget, setEditTarget] = useState<EnrichedDepartmentStaff | null>(null);
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editDesignation, setEditDesignation] = useState('');
  const [editStatus, setEditStatus] = useState<'active' | 'inactive'>('active');
  const [savingEdit, setSavingEdit] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);

  const openAddDialog = async () => {
    setAssignSearch('');
    setSelectedTeacherId('');
    setAssignDesignation('');
    setAssignPhone('');
    setAddOpen(true);
    setLoadingAvailable(true);
    try {
      const res = await db.getHodAvailableTeachers();
      setAvailableTeachers(Array.isArray(res?.teachers) ? res.teachers : []);
    } catch (err: any) {
      setAvailableTeachers([]);
      toast({
        title: 'Unable to load teachers',
        description: err?.message || 'Could not fetch available teacher accounts.',
        variant: 'destructive',
      });
    } finally {
      setLoadingAvailable(false);
    }
  };

  const filteredAvailableTeachers = useMemo(() => {
    const q = assignSearch.trim().toLowerCase();
    if (!q) return availableTeachers;
    return availableTeachers.filter((t) =>
      `${t.name || ''} ${t.email || ''} ${t.department || ''} ${t.employee_code || ''} ${t.designation || ''}`
        .toLowerCase()
        .includes(q)
    );
  }, [availableTeachers, assignSearch]);

  const selectedTeacher = availableTeachers.find((t) => t.id === selectedTeacherId);

  const handleAssignTeacher = async () => {
    if (!selectedTeacherId) {
      toast({ title: 'Select a teacher to add', variant: 'destructive' });
      return;
    }
    setSavingAdd(true);
    try {
      await db.assignHodTeacher({
        teacherId: selectedTeacherId,
        designation: assignDesignation.trim() || undefined,
        phone: assignPhone.trim() || undefined,
      });
      toast({
        title: 'Staff Added to Department',
        description: `${selectedTeacher?.name || 'Teacher'} has been assigned to ${department}.`,
      });
      setAddOpen(false);
      await onReload?.();
      await loadAllocations();
    } catch (err: any) {
      toast({
        title: 'Failed to assign staff',
        description: err?.message || 'Could not assign teacher.',
        variant: 'destructive',
      });
    } finally {
      setSavingAdd(false);
    }
  };

  const openEditDialog = (s: EnrichedDepartmentStaff) => {
    setEditTarget(s);
    setEditName(s.name === 'Unnamed Staff' ? '' : s.name);
    setEditPhone(s.phone === '—' ? '' : s.phone);
    setEditDesignation(s.designation === 'Faculty' ? '' : s.designation);
    setEditStatus(s.status === 'inactive' ? 'inactive' : 'active');
  };

  const handleSaveEdit = async () => {
    if (!editTarget) return;
    setSavingEdit(true);
    try {
      await db.updateHodTeacher({
        teacherId: editTarget.id,
        name: editName.trim() || undefined,
        phone: editPhone.trim(),
        designation: editDesignation.trim(),
        status: editStatus,
      });
      toast({
        title: 'Teacher Updated',
        description: `${editName.trim() || editTarget.name} details saved.`,
      });
      setEditTarget(null);
      await onReload?.();
      await loadAllocations();
    } catch (err: any) {
      toast({
        title: 'Update failed',
        description: err?.message || 'Could not update teacher details.',
        variant: 'destructive',
      });
    } finally {
      setSavingEdit(false);
    }
  };

  const handleRemoveTeacher = async (s: EnrichedDepartmentStaff) => {
    const ok = await askConfirm(`Remove ${s.name} from ${department}?`, {
      title: 'Remove Department Staff',
      confirmLabel: 'Remove',
      destructive: true,
    });
    if (!ok) return;
    setRemovingId(s.id);
    try {
      await db.removeHodTeacher(s.id);
      toast({
        title: 'Staff Removed',
        description: `${s.name} has been unassigned from ${department}.`,
      });
      await onReload?.();
      await loadAllocations();
    } catch (err: any) {
      toast({
        title: 'Remove failed',
        description: err?.message || 'Could not remove teacher.',
        variant: 'destructive',
      });
    } finally {
      setRemovingId(null);
    }
  };

  const loadAllocations = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const sb: any = supabase;
      const teacherIds = teachers.map((t) => t.id).filter(Boolean);

      const [ttRes, srRes] = await Promise.all([
        sb
          .from('timetables')
          .select('teacher_id, teacher_name, subject, class_name, session_type'),
        teacherIds.length > 0
          ? sb
              .from('staff_service_records')
              .select('user_id, employee_code, designation, qualification, employment_type, date_of_joining')
              .in('user_id', teacherIds)
          : Promise.resolve({ data: [], error: null }),
      ]);

      if (ttRes?.error) {
        throw new Error(ttRes.error.message || 'Failed to load subject allocations from timetables.');
      }

      setTimetableRows(Array.isArray(ttRes?.data) ? ttRes.data : []);
      // staff_service_records may be restricted by RLS for non-HR roles; keep server-enriched fields if unavailable.
      setServiceRows(!srRes?.error && Array.isArray(srRes?.data) ? srRes.data : []);
    } catch (err: any) {
      setError(err?.message || 'Unable to fetch department staff subject allocations.');
    } finally {
      setLoading(false);
    }
  }, [teachers]);

  useEffect(() => {
    void loadAllocations();
  }, [loadAllocations]);

  const staffList: EnrichedDepartmentStaff[] = useMemo(() => {
    const serviceByUser = new Map<string, StaffServiceLookup>();
    for (const row of serviceRows) {
      if (row.user_id) serviceByUser.set(row.user_id, row);
    }

    return teachers.map((t) => {
      const sr = serviceByUser.get(t.id);
      const tNameLow = (t.name || '').trim().toLowerCase();

      const matchedSlots = timetableRows.filter(
        (slot) =>
          (slot.teacher_id && slot.teacher_id === t.id) ||
          (!slot.teacher_id &&
            tNameLow &&
            String(slot.teacher_name || '').trim().toLowerCase() === tNameLow)
      );

      const allocMap = new Map<string, { subject: string; className: string; sessionType?: string }>();

      // Include any server-provided subject allocations first
      if (Array.isArray(t.subject_allocations)) {
        for (const a of t.subject_allocations) {
          const subj = String(a?.subject || '').trim();
          if (!subj) continue;
          const cls = String(a?.class_name || '').trim();
          const key = `${subj.toLowerCase()}::${cls.toLowerCase()}`;
          if (!allocMap.has(key)) {
            allocMap.set(key, {
              subject: subj,
              className: cls,
              sessionType: a?.session_type || undefined,
            });
          }
        }
      }

      // Include live timetable allocations
      for (const slot of matchedSlots) {
        const subj = String(slot.subject || '').trim();
        if (!subj) continue;
        const cls = String(slot.class_name || '').trim();
        const key = `${subj.toLowerCase()}::${cls.toLowerCase()}`;
        if (!allocMap.has(key)) {
          allocMap.set(key, {
            subject: subj,
            className: cls,
            sessionType: slot.session_type || undefined,
          });
        }
      }

      const subjectAllocations = Array.from(allocMap.values()).sort((a, b) =>
        a.subject.localeCompare(b.subject)
      );

      const subjects = dedupeStrings([
        ...(Array.isArray(t.assigned_subjects) ? t.assigned_subjects : []),
        ...subjectAllocations.map((a) => a.subject),
      ]);

      const classes = dedupeStrings([
        ...(Array.isArray(t.assigned_classes) ? t.assigned_classes : []),
        t.class_name,
        ...matchedSlots.map((s) => s.class_name),
      ]);

      const designation =
        sr?.designation?.trim() ||
        t.designation?.trim() ||
        (typeof t.preferences?.designation === 'string' ? t.preferences.designation.trim() : '') ||
        'Faculty';

      const employeeCode =
        sr?.employee_code?.trim() ||
        t.employee_code?.trim() ||
        (typeof t.preferences?.employee_id === 'string' ? t.preferences.employee_id.trim() : '') ||
        (typeof t.preferences?.staff_id === 'string' ? t.preferences.staff_id.trim() : '') ||
        '—';

      const qualification =
        sr?.qualification?.trim() ||
        t.qualification?.trim() ||
        (typeof t.preferences?.qualification === 'string' ? t.preferences.qualification.trim() : '') ||
        '';

      const employmentType =
        sr?.employment_type?.trim() || t.employment_type?.trim() || '';

      const dateOfJoining =
        sr?.date_of_joining?.trim() || t.date_of_joining?.trim() || '';

      return {
        id: t.id,
        name: t.name || 'Unnamed Staff',
        email: t.email || '—',
        phone: t.phone || '—',
        department: t.department || department,
        designation,
        employeeCode,
        qualification,
        employmentType,
        dateOfJoining,
        status: t.status || 'active',
        subjects,
        subjectAllocations,
        classes,
        avatarUrl: t.avatar_url,
      };
    });
  }, [teachers, timetableRows, serviceRows, department]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return staffList.filter((s) => {
      if (allocationFilter === 'assigned' && s.subjects.length === 0) return false;
      if (allocationFilter === 'unassigned' && s.subjects.length > 0) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.email.toLowerCase().includes(q) ||
        s.phone.toLowerCase().includes(q) ||
        s.designation.toLowerCase().includes(q) ||
        s.employeeCode.toLowerCase().includes(q) ||
        s.qualification.toLowerCase().includes(q) ||
        s.subjects.some((subj) => subj.toLowerCase().includes(q)) ||
        s.classes.some((cls) => cls.toLowerCase().includes(q))
      );
    });
  }, [staffList, search, allocationFilter]);

  const totalAssignedSubjects = useMemo(() => {
    const all = new Set<string>();
    staffList.forEach((s) => s.subjects.forEach((subj) => all.add(subj.toLowerCase())));
    return all.size;
  }, [staffList]);

  const assignedStaffCount = useMemo(
    () => staffList.filter((s) => s.subjects.length > 0).length,
    [staffList]
  );

  const isBusy = parentLoading || loading;

  const getInitials = (name: string) =>
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() || '')
      .join('') || 'S';

  return (
    <div className="space-y-4">
      {/* Summary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Card className="border-slate-200/80 shadow-sm">
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
                Department Staff
              </p>
              <p className="text-2xl font-bold text-slate-900 mt-0.5">{staffList.length}</p>
            </div>
            <div className="w-10 h-10 rounded-lg bg-teal-50 text-teal-700 flex items-center justify-center">
              <Users className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="border-slate-200/80 shadow-sm">
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
                With Subject Allocations
              </p>
              <p className="text-2xl font-bold text-slate-900 mt-0.5">{assignedStaffCount}</p>
            </div>
            <div className="w-10 h-10 rounded-lg bg-indigo-50 text-indigo-700 flex items-center justify-center">
              <Briefcase className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="border-slate-200/80 shadow-sm">
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
                Unique Subjects Covered
              </p>
              <p className="text-2xl font-bold text-slate-900 mt-0.5">{totalAssignedSubjects}</p>
            </div>
            <div className="w-10 h-10 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center">
              <BookOpen className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Main Directory Card */}
      <Card className="border-slate-200/80 shadow-sm">
        <CardHeader className="pb-4 space-y-3">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div>
              <CardTitle className="text-lg font-bold flex items-center gap-2">
                <Briefcase className="w-5 h-5 text-teal-700" />
                Department Staff Directory ({filtered.length})
              </CardTitle>
              <CardDescription className="text-xs">
                Staff members, designations, and assigned subjects for {department}
              </CardDescription>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                className="h-9 text-xs bg-teal-700 hover:bg-teal-800 text-white"
                onClick={() => void openAddDialog()}
              >
                <Plus className="w-3.5 h-3.5 mr-1.5" />
                Add Staff
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="h-9 text-xs"
                onClick={() => void loadAllocations()}
                disabled={isBusy}
              >
                <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${isBusy ? 'animate-spin' : ''}`} />
                Refresh
              </Button>
              <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
                <button
                  type="button"
                  onClick={() => setViewMode('table')}
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                    viewMode === 'table'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                  aria-label="Table view"
                >
                  <List className="w-3.5 h-3.5" /> Table
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('cards')}
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                    viewMode === 'cards'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                  aria-label="Card view"
                >
                  <LayoutGrid className="w-3.5 h-3.5" /> Cards
                </button>
              </div>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
            <div className="relative flex-1">
              <Search className="w-4 h-4 absolute left-3 top-2.5 text-muted-foreground" />
              <Input
                placeholder="Search by staff name, subject, designation, employee ID, or class..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-9 h-9 text-xs"
              />
            </div>

            <div className="flex items-center gap-1.5">
              {(
                [
                  { id: 'all', label: 'All Staff' },
                  { id: 'assigned', label: 'Assigned Subjects' },
                  { id: 'unassigned', label: 'No Subjects' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setAllocationFilter(opt.id)}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium border transition-colors ${
                    allocationFilter === opt.id
                      ? 'bg-teal-700 text-white border-teal-700'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </CardHeader>

        <CardContent>
          {isBusy ? (
            <div className="flex flex-col items-center justify-center py-14 gap-2 text-sm text-slate-500">
              <Loader2 className="w-6 h-6 animate-spin text-teal-700" />
              <p>Loading department staff and subject allocations...</p>
            </div>
          ) : error ? (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-5 text-center space-y-2.5">
              <AlertCircle className="w-6 h-6 text-rose-600 mx-auto" />
              <p className="text-sm font-semibold text-rose-900">
                Unable to load subject allocations
              </p>
              <p className="text-xs text-rose-700 max-w-md mx-auto">{error}</p>
              <Button size="sm" variant="outline" onClick={() => void loadAllocations()}>
                <RefreshCw className="w-3.5 h-3.5 mr-1.5" /> Retry
              </Button>
            </div>
          ) : filtered.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 py-12 px-4 text-center space-y-1.5">
              <Users className="w-7 h-7 text-slate-400 mx-auto" />
              <p className="text-sm font-semibold text-slate-700">No matching staff found</p>
              <p className="text-xs text-slate-500">
                {staffList.length === 0
                  ? `No staff members are currently assigned to ${department}.`
                  : 'Try adjusting your search query or subject filter.'}
              </p>
            </div>
          ) : viewMode === 'table' ? (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="bg-slate-50 text-xs">
                    <TableHead>Staff Member</TableHead>
                    <TableHead>Designation &amp; ID</TableHead>
                    <TableHead>Assigned Subject(s)</TableHead>
                    <TableHead>Classes &amp; Contact</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.map((s) => (
                    <TableRow key={s.id} className="text-xs align-top">
                      <TableCell>
                        <div className="flex items-center gap-2.5">
                          {s.avatarUrl ? (
                            <img
                              src={s.avatarUrl}
                              alt={s.name}
                              className="w-8 h-8 rounded-full object-cover border border-slate-200 shrink-0"
                            />
                          ) : (
                            <div className="w-8 h-8 rounded-full bg-teal-50 text-teal-800 border border-teal-100 flex items-center justify-center text-[11px] font-bold shrink-0">
                              {getInitials(s.name)}
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="font-semibold text-slate-900">{s.name}</p>
                            <p className="text-[11px] text-slate-500 truncate">{s.department}</p>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell>
                        <p className="font-medium text-slate-800">{s.designation}</p>
                        <p className="text-[11px] text-slate-500">ID: {s.employeeCode}</p>
                        {s.qualification && (
                          <p className="text-[11px] text-slate-500 flex items-center gap-1 mt-0.5">
                            <GraduationCap className="w-3 h-3 text-slate-400" />
                            {s.qualification}
                          </p>
                        )}
                        {s.employmentType && (
                          <Badge variant="outline" className="text-[10px] mt-1">
                            {s.employmentType}
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell className="min-w-[200px]">
                        {s.subjectAllocations.length === 0 && s.subjects.length === 0 ? (
                          <span className="text-slate-400 italic">No subjects assigned</span>
                        ) : (
                          <div className="flex flex-wrap gap-1">
                            {s.subjectAllocations.length > 0
                              ? s.subjectAllocations.map((a, idx) => (
                                  <Badge
                                    key={`${a.subject}-${a.className}-${idx}`}
                                    variant="secondary"
                                    className="bg-teal-50 text-teal-800 border border-teal-200/70 text-[10px] font-medium"
                                    title={a.className || undefined}
                                  >
                                    {a.subject}
                                    {a.sessionType ? ` (${a.sessionType})` : ''}
                                  </Badge>
                                ))
                              : s.subjects.map((subj) => (
                                  <Badge
                                    key={subj}
                                    variant="secondary"
                                    className="bg-teal-50 text-teal-800 border border-teal-200/70 text-[10px] font-medium"
                                  >
                                    {subj}
                                  </Badge>
                                ))}
                          </div>
                        )}
                      </TableCell>
                      <TableCell>
                        <div className="space-y-1">
                          {s.classes.length > 0 && (
                            <div className="flex flex-wrap gap-1 mb-1">
                              {s.classes.slice(0, 3).map((cls) => (
                                <Badge key={cls} variant="outline" className="text-[10px]">
                                  {cls}
                                </Badge>
                              ))}
                              {s.classes.length > 3 && (
                                <Badge variant="outline" className="text-[10px]">
                                  +{s.classes.length - 3} more
                                </Badge>
                              )}
                            </div>
                          )}
                          <p className="flex items-center gap-1 text-slate-700 text-[11px]">
                            <Mail className="w-3 h-3 text-slate-400 shrink-0" /> {s.email}
                          </p>
                          <p className="flex items-center gap-1 text-slate-500 text-[11px]">
                            <Phone className="w-3 h-3 text-slate-400 shrink-0" /> {s.phone}
                          </p>
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant="outline"
                          className={
                            s.status === 'active'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200 text-[10px] capitalize'
                              : 'bg-slate-100 text-slate-600 text-[10px] capitalize'
                          }
                        >
                          {s.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-7 w-7"
                            title="Edit Teacher"
                            onClick={() => openEditDialog(s)}
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-7 w-7 text-rose-600 hover:text-rose-700 hover:bg-rose-50"
                            title="Remove from Department"
                            disabled={removingId === s.id}
                            onClick={() => void handleRemoveTeacher(s)}
                          >
                            {removingId === s.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Trash2 className="w-3.5 h-3.5" />
                            )}
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {filtered.map((s) => {
                const isExpanded = Boolean(expandedSubjects[s.id]);
                const MAX_VISIBLE_SUBJECTS = 3;
                const totalSubjects = s.subjects.length;
                const visibleSubjects = isExpanded
                  ? s.subjects
                  : s.subjects.slice(0, MAX_VISIBLE_SUBJECTS);
                const hiddenCount = Math.max(0, totalSubjects - MAX_VISIBLE_SUBJECTS);

                return (
                  <div
                    key={s.id}
                    className="group relative flex flex-col h-full overflow-hidden rounded-2xl border border-[#7EB5E4]/40 bg-white shadow-2xs transition-all duration-300 hover:-translate-y-1 hover:border-[#1E56A0]/60 hover:shadow-[0_14px_28px_-12px_rgba(11, 35, 64,0.22)]"
                  >
                    {/* Top Accent Bar */}
                    <div className="h-1 w-full bg-gradient-to-r from-[#0B2340] via-[#1E56A0] to-[#7EB5E4]" />

                    <div className="flex flex-col flex-1 p-5 gap-4">
                      {/* Profile Header */}
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          {s.avatarUrl ? (
                            <img
                              src={s.avatarUrl}
                              alt={s.name}
                              className="w-14 h-14 rounded-2xl object-cover border-2 border-[#E6F0FA] shadow-xs shrink-0"
                            />
                          ) : (
                            <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-[#0B2340] to-[#1E56A0] text-[#E6F0FA] flex items-center justify-center text-base font-bold shadow-xs shrink-0">
                              {getInitials(s.name)}
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-[#0B2340] truncate">{s.name}</p>
                            <p className="text-xs font-medium text-[#0B2340]/75 truncate mt-0.5">
                              {s.designation}
                            </p>
                            <span className="inline-flex items-center mt-1 rounded-md bg-[#E6F0FA]/70 border border-[#7EB5E4]/50 px-1.5 py-0.5 text-[10px] font-mono font-semibold text-[#0B2340]">
                              ID: {s.employeeCode}
                            </span>
                          </div>
                        </div>
                        <Badge
                          variant="outline"
                          className={
                            s.status === 'active'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200 text-[10px] font-semibold capitalize shrink-0'
                              : 'bg-slate-100 text-slate-600 border-slate-200 text-[10px] font-semibold capitalize shrink-0'
                          }
                        >
                          {s.status}
                        </Badge>
                      </div>

                      {/* Qualification & Employment Type */}
                      {(s.qualification || s.employmentType) && (
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#0B2340]/70">
                          {s.qualification && (
                            <span className="inline-flex items-center gap-1">
                              <GraduationCap className="w-3.5 h-3.5 text-[#1E56A0] shrink-0" />
                              <span className="truncate">{s.qualification}</span>
                            </span>
                          )}
                          {s.employmentType && (
                            <span className="text-[10.5px] text-[#0B2340]/55">
                              {s.employmentType}
                              {s.dateOfJoining ? ` • Joined ${s.dateOfJoining}` : ''}
                            </span>
                          )}
                        </div>
                      )}

                      {/* Contact Details */}
                      <div className="rounded-xl bg-[#F7F4EE] border border-[#7EB5E4]/35 px-3 py-2.5 space-y-1.5 text-[11.5px]">
                        <p className="flex items-center gap-2 text-[#0B2340] truncate">
                          <Mail className="w-3.5 h-3.5 text-[#1E56A0] shrink-0" />
                          <span className="truncate">{s.email}</span>
                        </p>
                        <p className="flex items-center gap-2 text-[#0B2340]/80 truncate">
                          <Phone className="w-3.5 h-3.5 text-[#1E56A0] shrink-0" />
                          <span className="truncate">{s.phone}</span>
                        </p>
                      </div>

                      {/* Assigned Subjects (max 3 chips + View All toggle) */}
                      <div className="space-y-2 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#0B2340]/60">
                            Assigned Subjects ({totalSubjects})
                          </span>
                          {hiddenCount > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedSubjects((prev) => ({
                                  ...prev,
                                  [s.id]: !prev[s.id],
                                }))
                              }
                              className="text-[11px] font-semibold text-[#1E56A0] hover:text-[#0B2340] transition-colors"
                            >
                              {isExpanded ? 'Show Less' : `View All (+${hiddenCount})`}
                            </button>
                          )}
                        </div>

                        {totalSubjects === 0 ? (
                          <p className="text-[11px] text-[#0B2340]/45 italic">
                            No subjects assigned yet
                          </p>
                        ) : (
                          <div className="flex flex-wrap gap-1.5">
                            {visibleSubjects.map((subj) => (
                              <Badge
                                key={subj}
                                variant="secondary"
                                className="bg-[#E6F0FA]/75 text-[#0B2340] border border-[#7EB5E4]/55 text-[10.5px] font-medium hover:bg-[#E6F0FA]"
                              >
                                {subj}
                              </Badge>
                            ))}
                          </div>
                        )}

                        {s.classes.length > 0 && (
                          <p className="text-[10.5px] text-[#0B2340]/55 truncate pt-0.5">
                            Classes: {s.classes.slice(0, 2).join(', ')}
                            {s.classes.length > 2 ? ` +${s.classes.length - 2}` : ''}
                          </p>
                        )}
                      </div>

                      {/* Card Footer Actions */}
                      <div className="mt-auto pt-3 border-t border-[#E6F0FA] flex items-center gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          className="flex-1 h-8 rounded-xl text-xs font-semibold border-[#7EB5E4]/60 text-[#0B2340] hover:bg-[#E6F0FA] hover:text-[#0B2340]"
                          onClick={() => openEditDialog(s)}
                        >
                          <Pencil className="w-3.5 h-3.5 mr-1.5 text-[#1E56A0]" /> Edit
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-8 px-2.5 rounded-xl text-xs text-rose-600 hover:text-rose-700 hover:bg-rose-50"
                          disabled={removingId === s.id}
                          onClick={() => void handleRemoveTeacher(s)}
                          title="Remove from department"
                        >
                          {removingId === s.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Trash2 className="w-3.5 h-3.5" />
                          )}
                        </Button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Add Staff Dialog (matches Admin Department-wise Staff Management, scoped to HOD dept) */}
      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Add Staff to {department}</DialogTitle>
            <DialogDescription>
              Search and select an existing teacher account to automatically fetch their details and assign them to {department}.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-xs">
            <div className="space-y-1.5">
              <Label>Search Teacher</Label>
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-muted-foreground" />
                <Input
                  value={assignSearch}
                  onChange={(e) => setAssignSearch(e.target.value)}
                  placeholder="Search by name, email, employee ID, or department..."
                  className="pl-8 h-9 text-xs"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Select Teacher *</Label>
              {loadingAvailable ? (
                <div className="flex items-center gap-2 py-2 text-muted-foreground">
                  <Loader2 className="w-4 h-4 animate-spin" /> Loading teachers...
                </div>
              ) : (
                <Select
                  value={selectedTeacherId}
                  onValueChange={(val) => {
                    setSelectedTeacherId(val);
                    const match = availableTeachers.find((t) => t.id === val);
                    setAssignPhone(match?.phone || '');
                    setAssignDesignation(match?.designation || match?.preferences?.designation || '');
                  }}
                >
                  <SelectTrigger>
                    <SelectValue
                      placeholder={
                        filteredAvailableTeachers.length === 0
                          ? 'No matching teachers available'
                          : 'Choose teacher'
                      }
                    />
                  </SelectTrigger>
                  <SelectContent>
                    {filteredAvailableTeachers.map((t) => (
                      <SelectItem key={t.id} value={t.id}>
                        {t.name} {t.department ? `(${t.department})` : '(Unassigned)'}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </div>

            {selectedTeacher && (
              <div className="rounded-xl border border-teal-200 bg-teal-50/40 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {selectedTeacher.avatar_url ? (
                      <img
                        src={selectedTeacher.avatar_url}
                        alt={selectedTeacher.name}
                        className="w-10 h-10 rounded-full object-cover border border-white shadow-sm shrink-0"
                      />
                    ) : (
                      <div className="w-10 h-10 rounded-full bg-teal-600 text-white flex items-center justify-center text-xs font-bold shrink-0">
                        {getInitials(selectedTeacher.name || 'S')}
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900 truncate">{selectedTeacher.name}</p>
                      <p className="text-[11px] font-medium text-teal-800 truncate">
                        {selectedTeacher.designation || 'Faculty'}
                        {selectedTeacher.employee_code ? ` • ${selectedTeacher.employee_code}` : ''}
                      </p>
                    </div>
                  </div>
                  <Badge variant="outline" className="bg-white text-emerald-700 border-emerald-200 text-[10px] shrink-0">
                    <CheckCircle2 className="w-3 h-3 mr-1" /> Fetched
                  </Badge>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs pt-2 border-t border-teal-200/60">
                  <div>
                    <span className="text-slate-500">Email:</span>{' '}
                    <span className="font-medium text-slate-800">{selectedTeacher.email || '—'}</span>
                  </div>
                  <div>
                    <span className="text-slate-500">Phone:</span>{' '}
                    <span className="font-medium text-slate-800">{selectedTeacher.phone || '—'}</span>
                  </div>
                  <div>
                    <span className="text-slate-500">Current Dept:</span>{' '}
                    <span className="font-medium text-slate-800">{selectedTeacher.department || 'Unassigned'}</span>
                  </div>
                  <div>
                    <span className="text-slate-500">Qualification:</span>{' '}
                    <span className="font-medium text-slate-800">{selectedTeacher.qualification || '—'}</span>
                  </div>
                </div>

                {selectedTeacher.department && (
                  <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-2.5 py-1.5">
                    This teacher is currently assigned to <strong>{selectedTeacher.department}</strong>. Assigning will move them to <strong>{department}</strong>.
                  </p>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Designation (optional)</Label>
                <Input
                  value={assignDesignation}
                  onChange={(e) => setAssignDesignation(e.target.value)}
                  placeholder="e.g. Assistant Professor"
                />
              </div>
              <div className="space-y-1">
                <Label>Phone (optional)</Label>
                <Input
                  value={assignPhone}
                  onChange={(e) => setAssignPhone(e.target.value)}
                  placeholder="Phone number"
                />
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAddOpen(false)}>Cancel</Button>
            <Button
              className="bg-teal-700 hover:bg-teal-800 text-white"
              onClick={() => void handleAssignTeacher()}
              disabled={savingAdd || !selectedTeacherId}
            >
              {savingAdd ? <><Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" /> Assigning...</> : `Assign to ${department}`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit Department Teacher Dialog */}
      <Dialog open={!!editTarget} onOpenChange={(o) => { if (!o) setEditTarget(null); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Manage Department Teacher</DialogTitle>
            <DialogDescription>
              Update details for {editTarget?.name} in {department}.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-xs">
            <div className="space-y-1">
              <Label>Name</Label>
              <Input value={editName} onChange={(e) => setEditName(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>Designation</Label>
              <Input value={editDesignation} onChange={(e) => setEditDesignation(e.target.value)} placeholder="e.g. Lecturer" />
            </div>
            <div className="space-y-1">
              <Label>Phone</Label>
              <Input value={editPhone} onChange={(e) => setEditPhone(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>Status</Label>
              <Select value={editStatus} onValueChange={(v) => setEditStatus(v as 'active' | 'inactive')}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="active">Active</SelectItem>
                  <SelectItem value="inactive">Inactive</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditTarget(null)}>Cancel</Button>
            <Button onClick={() => void handleSaveEdit()} disabled={savingEdit}>
              {savingEdit ? <><Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" /> Saving...</> : 'Save Changes'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
