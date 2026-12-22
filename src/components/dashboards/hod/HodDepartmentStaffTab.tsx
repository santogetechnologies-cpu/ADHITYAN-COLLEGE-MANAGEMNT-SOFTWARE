import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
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
  GraduationCap,
  LayoutGrid,
  List,
  Loader2,
  Mail,
  Phone,
  RefreshCw,
  Search,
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
}: HodDepartmentStaffTabProps) {
  const [search, setSearch] = useState('');
  const [viewMode, setViewMode] = useState<'table' | 'cards'>('table');
  const [allocationFilter, setAllocationFilter] = useState<'all' | 'assigned' | 'unassigned'>('all');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [timetableRows, setTimetableRows] = useState<TimetableLookup[]>([]);
  const [serviceRows, setServiceRows] = useState<StaffServiceLookup[]>([]);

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
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {filtered.map((s) => (
                <div
                  key={s.id}
                  className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm hover:border-teal-300 transition-colors flex flex-col gap-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      {s.avatarUrl ? (
                        <img
                          src={s.avatarUrl}
                          alt={s.name}
                          className="w-10 h-10 rounded-full object-cover border border-slate-200 shrink-0"
                        />
                      ) : (
                        <div className="w-10 h-10 rounded-full bg-teal-50 text-teal-800 border border-teal-100 flex items-center justify-center text-xs font-bold shrink-0">
                          {getInitials(s.name)}
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-slate-900 truncate">{s.name}</p>
                        <p className="text-[11px] font-medium text-teal-700 truncate">
                          {s.designation}
                        </p>
                      </div>
                    </div>
                    <Badge
                      variant="outline"
                      className={
                        s.status === 'active'
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200 text-[10px] capitalize shrink-0'
                          : 'bg-slate-100 text-slate-600 text-[10px] capitalize shrink-0'
                      }
                    >
                      {s.status}
                    </Badge>
                  </div>

                  <div className="text-[11px] text-slate-600 space-y-1 border-t border-slate-100 pt-2.5">
                    <p>
                      <span className="text-slate-400">ID:</span>{' '}
                      <span className="font-medium text-slate-800">{s.employeeCode}</span>
                      {s.employmentType ? ` • ${s.employmentType}` : ''}
                    </p>
                    {s.qualification && (
                      <p className="flex items-center gap-1.5">
                        <GraduationCap className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span className="truncate">{s.qualification}</span>
                      </p>
                    )}
                    <p className="flex items-center gap-1.5">
                      <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="truncate">{s.email}</span>
                    </p>
                    <p className="flex items-center gap-1.5">
                      <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span>{s.phone}</span>
                    </p>
                  </div>

                  <div className="border-t border-slate-100 pt-2.5 space-y-1.5 mt-auto">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                      Assigned Subject(s)
                    </p>
                    {s.subjects.length === 0 ? (
                      <p className="text-xs text-slate-400 italic">No subjects assigned</p>
                    ) : (
                      <div className="flex flex-wrap gap-1">
                        {s.subjects.map((subj) => (
                          <Badge
                            key={subj}
                            variant="secondary"
                            className="bg-teal-50 text-teal-800 border border-teal-200/70 text-[10px]"
                          >
                            {subj}
                          </Badge>
                        ))}
                      </div>
                    )}
                    {s.classes.length > 0 && (
                      <p className="text-[11px] text-slate-500 pt-1">
                        <span className="font-medium text-slate-700">Classes:</span>{' '}
                        {s.classes.join(', ')}
                      </p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
