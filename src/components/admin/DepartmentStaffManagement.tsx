import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/context/AuthContext';
import { adminUserService } from '@/services/adminUserService';
import { resolveEmployeeId } from '@/services/employeeDirectoryService';
import { useRealtimeSubscription } from '@/hooks/useRealtimeSubscription';
import { useToast } from '@/hooks/use-toast';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Activity,
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Building2,
  CheckCircle2,
  Eye,
  FlaskConical,
  GraduationCap,
  HeartPulse,
  Loader2,
  Mail,
  Microscope,
  Pencil,
  Phone,
  Pill,
  RefreshCw,
  Scan,
  Search,
  Stethoscope,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
} from 'lucide-react';

interface DepartmentRow {
  id: string;
  name: string;
  code?: string | null;
  duration?: number | null;
}

interface StaffProfileRow {
  id: string;
  name?: string | null;
  email?: string | null;
  phone?: string | null;
  role: string;
  department?: string | null;
  class_name?: string | null;
  status?: string | null;
  avatar_url?: string | null;
  preferences?: Record<string, any> | null;
}

interface ServiceRecordRow {
  user_id: string;
  employee_code?: string | null;
  designation?: string | null;
  qualification?: string | null;
  employment_type?: string | null;
  date_of_joining?: string | null;
}

interface TimetableRow {
  teacher_id?: string | null;
  teacher_name?: string | null;
  subject?: string | null;
  class_name?: string | null;
  session_type?: string | null;
}

interface StaffMember {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: string;
  department: string;
  designation: string;
  employeeCode: string;
  qualification: string;
  employmentType: string;
  dateOfJoining: string;
  status: string;
  avatarUrl?: string;
  subjects: string[];
  subjectAllocations: Array<{ subject: string; className: string; sessionType?: string }>;
  classes: string[];
  preferences: Record<string, any>;
}

const normalizeText = (value?: string | null) =>
  String(value || '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

const matchesDepartment = (staffDept: string, dept: DepartmentRow) => {
  const s = normalizeText(staffDept);
  if (!s) return false;
  const dName = normalizeText(dept.name);
  const dCode = normalizeText(dept.code);
  if (s === dName || (dCode && s === dCode)) return true;
  if (dName && (s.includes(dName) || dName.includes(s))) return true;
  return false;
};

const getInitials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('') || 'S';

function getDepartmentVisual(name: string, code?: string | null) {
  const key = `${name} ${code || ''}`.toLowerCase();
  if (key.includes('cardiac') || key.includes('heart') || key.includes('echo')) {
    return { Icon: HeartPulse, bg: 'bg-rose-50', text: 'text-rose-600', ring: 'border-rose-100', accent: 'from-rose-500 to-pink-500' };
  }
  if (key.includes('lab') || key.includes('mlt') || key.includes('biochem') || key.includes('chem')) {
    return { Icon: FlaskConical, bg: 'bg-indigo-50', text: 'text-indigo-600', ring: 'border-indigo-100', accent: 'from-indigo-500 to-violet-500' };
  }
  if (key.includes('radio') || key.includes('imaging') || key.includes('scan') || key.includes('x-ray')) {
    return { Icon: Scan, bg: 'bg-sky-50', text: 'text-sky-600', ring: 'border-sky-100', accent: 'from-sky-500 to-cyan-500' };
  }
  if (key.includes('dialysis') || key.includes('renal') || key.includes('physio') || key.includes('emergency') || key.includes('critical')) {
    return { Icon: Activity, bg: 'bg-amber-50', text: 'text-amber-600', ring: 'border-amber-100', accent: 'from-amber-500 to-orange-500' };
  }
  if (key.includes('pharm')) {
    return { Icon: Pill, bg: 'bg-emerald-50', text: 'text-emerald-600', ring: 'border-emerald-100', accent: 'from-emerald-500 to-teal-500' };
  }
  if (key.includes('micro') || key.includes('patho') || key.includes('bio')) {
    return { Icon: Microscope, bg: 'bg-purple-50', text: 'text-purple-600', ring: 'border-purple-100', accent: 'from-purple-500 to-fuchsia-500' };
  }
  if (key.includes('optom') || key.includes('opthal') || key.includes('eye')) {
    return { Icon: Eye, bg: 'bg-cyan-50', text: 'text-cyan-600', ring: 'border-cyan-100', accent: 'from-cyan-500 to-teal-500' };
  }
  if (key.includes('nurs') || key.includes('med') || key.includes('clinic') || key.includes('anaesth') || key.includes('operation')) {
    return { Icon: Stethoscope, bg: 'bg-teal-50', text: 'text-teal-600', ring: 'border-teal-100', accent: 'from-teal-500 to-emerald-500' };
  }
  return { Icon: Building2, bg: 'bg-slate-100', text: 'text-slate-700', ring: 'border-slate-200', accent: 'from-slate-600 to-slate-800' };
}

export default function DepartmentStaffManagement() {
  const { user } = useAuth();
  const { toast } = useToast();
  const isAdmin = user?.role === 'admin';

  const [departments, setDepartments] = useState<DepartmentRow[]>([]);
  const [staffMembers, setStaffMembers] = useState<StaffMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedDeptId, setSelectedDeptId] = useState<string | null>(null);
  const [deptSearch, setDeptSearch] = useState('');
  const [staffSearch, setStaffSearch] = useState('');

  // Assign Existing Teacher Dialog ("Add Staff")
  const [assignOpen, setAssignOpen] = useState(false);
  const [assignSearch, setAssignSearch] = useState('');
  const [selectedTeacherId, setSelectedTeacherId] = useState('');
  const [assignSaving, setAssignSaving] = useState(false);

  // Edit / Reassign Staff Dialog
  const [editingStaff, setEditingStaff] = useState<StaffMember | null>(null);
  const [editSaving, setEditSaving] = useState(false);
  const [editForm, setEditForm] = useState({
    department: '',
    designation: '',
    employeeId: '',
    qualification: '',
  });

  // Confirm Unassign Dialog
  const [removingStaff, setRemovingStaff] = useState<StaffMember | null>(null);
  const [removeSaving, setRemoveSaving] = useState(false);

  // Per-card subject expansion ("View All" toggle)
  const [expandedSubjects, setExpandedSubjects] = useState<Record<string, boolean>>({});

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const sb: any = supabase;
      const [deptRes, profRes, ttRes, srRes] = await Promise.all([
        sb.from('departments').select('id, name, code, duration').order('name', { ascending: true }),
        sb
          .from('profiles')
          .select('id, name, email, phone, role, department, class_name, status, avatar_url, preferences')
          .in('role', ['teacher', 'hod'])
          .order('name', { ascending: true }),
        sb.from('timetables').select('teacher_id, teacher_name, subject, class_name, session_type'),
        sb
          .from('staff_service_records')
          .select('user_id, employee_code, designation, qualification, employment_type, date_of_joining'),
      ]);

      if (deptRes.error) {
        throw new Error(deptRes.error.message || 'Failed to load departments.');
      }
      if (profRes.error) {
        throw new Error(profRes.error.message || 'Failed to load staff profiles.');
      }

      const depts: DepartmentRow[] = Array.isArray(deptRes.data) ? deptRes.data : [];
      const profiles: StaffProfileRow[] = Array.isArray(profRes.data) ? profRes.data : [];
      const timetables: TimetableRow[] = !ttRes.error && Array.isArray(ttRes.data) ? ttRes.data : [];
      const serviceRecords: ServiceRecordRow[] =
        !srRes.error && Array.isArray(srRes.data) ? srRes.data : [];

      const srByUser = new Map<string, ServiceRecordRow>();
      for (const sr of serviceRecords) {
        if (sr.user_id) srByUser.set(sr.user_id, sr);
      }

      const enriched: StaffMember[] = profiles.map((p) => {
        const sr = srByUser.get(p.id);
        const prefs = p.preferences && typeof p.preferences === 'object' ? p.preferences : {};
        const pNameLow = normalizeText(p.name);

        const slots = timetables.filter(
          (slot) =>
            (slot.teacher_id && slot.teacher_id === p.id) ||
            (!slot.teacher_id && pNameLow && normalizeText(slot.teacher_name) === pNameLow)
        );

        const allocMap = new Map<string, { subject: string; className: string; sessionType?: string }>();
        for (const slot of slots) {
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
        const subjects = Array.from(new Set(subjectAllocations.map((a) => a.subject)));

        const prefClasses = Array.isArray(prefs.assigned_classes) ? prefs.assigned_classes : [];
        const classes = Array.from(
          new Set(
            [...prefClasses, p.class_name, ...slots.map((s) => s.class_name)]
              .map((c) => String(c || '').trim())
              .filter(Boolean)
          )
        );

        const defaultDesignation = p.role === 'hod' ? 'Head of Department (HOD)' : 'Faculty';
        const designation =
          sr?.designation?.trim() ||
          (typeof prefs.designation === 'string' ? prefs.designation.trim() : '') ||
          defaultDesignation;

        const qualification =
          sr?.qualification?.trim() ||
          (typeof prefs.qualification === 'string' ? prefs.qualification.trim() : '') ||
          '';

        return {
          id: p.id,
          name: p.name?.trim() || 'Unnamed Staff',
          email: p.email?.trim() || '—',
          phone: p.phone?.trim() || '—',
          role: p.role,
          department: p.department?.trim() || '',
          designation,
          employeeCode: resolveEmployeeId(
            { id: p.id, role: p.role as any, preferences: prefs },
            sr ? ({ employee_code: sr.employee_code || '' } as any) : null
          ),
          qualification,
          employmentType: sr?.employment_type?.trim() || '',
          dateOfJoining: sr?.date_of_joining?.trim() || '',
          status: p.status || 'active',
          avatarUrl: p.avatar_url || undefined,
          subjects,
          subjectAllocations,
          classes,
          preferences: prefs,
        };
      });

      setDepartments(depts);
      setStaffMembers(enriched);
    } catch (err: any) {
      setError(err?.message || 'Unable to load departments and staff from Supabase.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useRealtimeSubscription({ table: 'profiles', onChange: () => void loadData() });
  useRealtimeSubscription({ table: 'departments', onChange: () => void loadData() });
  useRealtimeSubscription({ table: 'timetables', onChange: () => void loadData() });

  const selectedDept = useMemo(
    () => departments.find((d) => d.id === selectedDeptId) || null,
    [departments, selectedDeptId]
  );

  // Department cards with counts and HOD info
  const departmentCards = useMemo(() => {
    const q = normalizeText(deptSearch);
    return departments
      .map((dept) => {
        const members = staffMembers.filter((s) => matchesDepartment(s.department, dept));
        const hod = members.find((s) => s.role === 'hod') || null;
        const activeCount = members.filter((s) => s.status === 'active').length;
        const subjectCount = new Set(
          members.flatMap((m) => m.subjects.map((subj) => subj.toLowerCase()))
        ).size;
        return { dept, members, hod, activeCount, subjectCount };
      })
      .filter((item) => {
        if (!q) return true;
        return (
          normalizeText(item.dept.name).includes(q) ||
          normalizeText(item.dept.code).includes(q) ||
          (item.hod ? normalizeText(item.hod.name).includes(q) : false)
        );
      });
  }, [departments, staffMembers, deptSearch]);

  // Staff assigned to selected department
  const deptStaff = useMemo(() => {
    if (!selectedDept) return [];
    const q = normalizeText(staffSearch);
    return staffMembers
      .filter((s) => matchesDepartment(s.department, selectedDept))
      .filter((s) => {
        if (!q) return true;
        return (
          normalizeText(s.name).includes(q) ||
          normalizeText(s.email).includes(q) ||
          normalizeText(s.phone).includes(q) ||
          normalizeText(s.designation).includes(q) ||
          normalizeText(s.employeeCode).includes(q) ||
          normalizeText(s.qualification).includes(q) ||
          s.subjects.some((subj) => normalizeText(subj).includes(q)) ||
          s.classes.some((cls) => normalizeText(cls).includes(q))
        );
      })
      .sort((a, b) => {
        if (a.role === 'hod' && b.role !== 'hod') return -1;
        if (b.role === 'hod' && a.role !== 'hod') return 1;
        return a.name.localeCompare(b.name);
      });
  }, [selectedDept, staffMembers, staffSearch]);

  // Existing teachers available to assign to selected department (prevent duplicates!)
  const availableTeachers = useMemo(() => {
    if (!selectedDept) return [];
    const q = normalizeText(assignSearch);
    return staffMembers
      .filter((s) => s.role === 'teacher')
      .filter((s) => !matchesDepartment(s.department, selectedDept))
      .filter((s) => {
        if (!q) return true;
        return (
          normalizeText(s.name).includes(q) ||
          normalizeText(s.email).includes(q) ||
          normalizeText(s.employeeCode).includes(q) ||
          normalizeText(s.designation).includes(q) ||
          normalizeText(s.department).includes(q)
        );
      })
      .sort((a, b) => {
        // Show unassigned teachers first for convenience
        const aUnassigned = !a.department;
        const bUnassigned = !b.department;
        if (aUnassigned !== bUnassigned) return aUnassigned ? -1 : 1;
        return a.name.localeCompare(b.name);
      });
  }, [selectedDept, staffMembers, assignSearch]);

  const selectedTeacherPreview = useMemo(
    () => staffMembers.find((s) => s.id === selectedTeacherId) || null,
    [staffMembers, selectedTeacherId]
  );

  const overviewStats = useMemo(
    () => ({
      totalDepts: departments.length,
      totalStaff: staffMembers.length,
      activeStaff: staffMembers.filter((s) => s.status === 'active').length,
      unassignedStaff: staffMembers.filter(
        (s) => s.role === 'teacher' && !departments.some((d) => matchesDepartment(s.department, d))
      ).length,
    }),
    [departments, staffMembers]
  );

  const openAssignDialog = () => {
    setAssignSearch('');
    setSelectedTeacherId('');
    setAssignOpen(true);
  };

  const handleAssignTeacher = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !selectedDept || !selectedTeacherPreview) return;

    if (matchesDepartment(selectedTeacherPreview.department, selectedDept)) {
      toast({
        title: 'Duplicate Assignment Prevented',
        description: `${selectedTeacherPreview.name} is already assigned to ${selectedDept.name}.`,
        variant: 'destructive',
      });
      return;
    }

    setAssignSaving(true);
    try {
      await adminUserService.updateUser(selectedTeacherPreview.id, {
        department: selectedDept.name,
      });

      const sb: any = supabase;
      const { error: updateErr } = await sb
        .from('profiles')
        .update({ department: selectedDept.name })
        .eq('id', selectedTeacherPreview.id);

      if (updateErr) {
        throw new Error(updateErr.message);
      }

      toast({
        title: 'Staff Assigned Successfully',
        description: `${selectedTeacherPreview.name} is now assigned to ${selectedDept.name} and visible in its HOD Portal.`,
      });
      setAssignOpen(false);
      await loadData();
    } catch (err: any) {
      toast({
        title: 'Assignment Failed',
        description: err?.message || 'Could not assign teacher to this department.',
        variant: 'destructive',
      });
    } finally {
      setAssignSaving(false);
    }
  };

  const openEditDialog = (member: StaffMember) => {
    setEditingStaff(member);
    setEditForm({
      department: member.department,
      designation: member.designation,
      employeeId: member.preferences?.employee_id || member.preferences?.staff_id || '',
      qualification: member.qualification,
    });
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !editingStaff) return;

    const cleanDept = editForm.department.trim();
    if (!cleanDept) {
      toast({
        title: 'Department Required',
        description: 'Please select a department.',
        variant: 'destructive',
      });
      return;
    }

    setEditSaving(true);
    try {
      await adminUserService.updateUser(editingStaff.id, {
        department: cleanDept,
        employee_id: editForm.employeeId.trim() || undefined,
      });

      const mergedPrefs: Record<string, any> = {
        ...editingStaff.preferences,
        designation: editForm.designation.trim() || editingStaff.designation,
        qualification: editForm.qualification.trim(),
      };
      if (editForm.employeeId.trim()) {
        mergedPrefs.employee_id = editForm.employeeId.trim();
      }

      const sb: any = supabase;
      const { error: prefErr } = await sb
        .from('profiles')
        .update({ department: cleanDept, preferences: mergedPrefs })
        .eq('id', editingStaff.id);

      if (prefErr) throw new Error(prefErr.message);

      toast({
        title: 'Staff Details Updated',
        description: `${editingStaff.name} updated under ${cleanDept}.`,
      });
      setEditingStaff(null);
      await loadData();
    } catch (err: any) {
      toast({
        title: 'Update Failed',
        description: err?.message || 'Could not update staff details.',
        variant: 'destructive',
      });
    } finally {
      setEditSaving(false);
    }
  };

  const handleRemoveFromDepartment = async () => {
    if (!isAdmin || !removingStaff || !selectedDept) return;
    setRemoveSaving(true);
    try {
      const sb: any = supabase;
      const { error: rmErr } = await sb
        .from('profiles')
        .update({ department: '' })
        .eq('id', removingStaff.id);

      if (rmErr) throw new Error(rmErr.message);

      toast({
        title: 'Removed from Department',
        description: `${removingStaff.name} has been unassigned from ${selectedDept.name}. Their account remains active.`,
      });
      setRemovingStaff(null);
      await loadData();
    } catch (err: any) {
      toast({
        title: 'Action Failed',
        description: err?.message || 'Could not remove staff from department.',
        variant: 'destructive',
      });
    } finally {
      setRemoveSaving(false);
    }
  };

  // =========================================================================
  // LEVEL 2: SELECTED DEPARTMENT STAFF MANAGEMENT VIEW
  // =========================================================================
  if (selectedDept) {
    const visual = getDepartmentVisual(selectedDept.name, selectedDept.code);
    const DeptIcon = visual.Icon;
    const allDeptMembers = staffMembers.filter((s) => matchesDepartment(s.department, selectedDept));
    const hodMember = allDeptMembers.find((s) => s.role === 'hod') || null;
    const deptSubjectsCount = new Set(
      allDeptMembers.flatMap((m) => m.subjects.map((subj) => subj.toLowerCase()))
    ).size;

    return (
      <div className="space-y-6">
        {/* Top Back Navigation & Department Header */}
        <div className="flex flex-col gap-4">
          <Button
            variant="ghost"
            size="sm"
            className="w-fit text-slate-600 hover:text-slate-900 -ml-2"
            onClick={() => {
              setSelectedDeptId(null);
              setStaffSearch('');
            }}
          >
            <ArrowLeft className="w-4 h-4 mr-1.5" />
            Back to All Departments
          </Button>

          <Card className="border-slate-200 shadow-sm overflow-hidden">
            <div className={`h-1.5 w-full bg-gradient-to-r ${visual.accent}`} />
            <CardContent className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex items-start gap-3.5 min-w-0">
                <div
                  className={`w-12 h-12 rounded-xl border flex items-center justify-center shrink-0 ${visual.bg} ${visual.text} ${visual.ring}`}
                >
                  <DeptIcon className="w-6 h-6" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
                      {selectedDept.name}
                    </h1>
                    {selectedDept.code && (
                      <Badge variant="outline" className="font-mono text-[11px]">
                        {selectedDept.code}
                      </Badge>
                    )}
                  </div>
                  <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
                    {hodMember ? `HOD: ${hodMember.name}` : 'No HOD assigned yet'} •{' '}
                    {allDeptMembers.length} Staff Member{allDeptMembers.length === 1 ? '' : 's'} •{' '}
                    Synced live with HOD Portal
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void loadData()}
                  disabled={loading}
                >
                  <RefreshCw className={`w-4 h-4 mr-1.5 ${loading ? 'animate-spin' : ''}`} />
                  Refresh
                </Button>
                {isAdmin && (
                  <Button size="sm" onClick={openAssignDialog}>
                    <UserPlus className="w-4 h-4 mr-1.5" />
                    Add Staff
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Department KPIs */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Card className="border-slate-200/80 shadow-sm">
            <CardContent className="p-4 flex items-center justify-between">
              <div>
                <p className="text-xs text-muted-foreground font-medium">Assigned Staff</p>
                <p className="text-2xl font-bold text-slate-900 mt-0.5">{allDeptMembers.length}</p>
              </div>
              <div className="w-10 h-10 rounded-lg bg-indigo-50 text-indigo-700 flex items-center justify-center">
                <Users className="w-5 h-5" />
              </div>
            </CardContent>
          </Card>
          <Card className="border-slate-200/80 shadow-sm">
            <CardContent className="p-4 flex items-center justify-between">
              <div>
                <p className="text-xs text-muted-foreground font-medium">Active Faculty</p>
                <p className="text-2xl font-bold text-slate-900 mt-0.5">
                  {allDeptMembers.filter((m) => m.status === 'active').length}
                </p>
              </div>
              <div className="w-10 h-10 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center">
                <UserCheck className="w-5 h-5" />
              </div>
            </CardContent>
          </Card>
          <Card className="border-slate-200/80 shadow-sm">
            <CardContent className="p-4 flex items-center justify-between">
              <div>
                <p className="text-xs text-muted-foreground font-medium">Subjects Covered</p>
                <p className="text-2xl font-bold text-slate-900 mt-0.5">{deptSubjectsCount}</p>
              </div>
              <div className="w-10 h-10 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center">
                <BookOpen className="w-5 h-5" />
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Staff Table */}
        <Card className="border-slate-200 shadow-sm">
          <CardHeader className="pb-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <CardTitle className="text-base font-bold">
                  Assigned Staff Members ({deptStaff.length})
                </CardTitle>
                <CardDescription className="text-xs">
                  Complete staff details, designations, and assigned subjects for {selectedDept.name}
                </CardDescription>
              </div>
              <div className="relative w-full sm:w-72">
                <Search className="w-4 h-4 absolute left-3 top-2.5 text-muted-foreground" />
                <Input
                  placeholder="Search name, designation, subject, ID..."
                  value={staffSearch}
                  onChange={(e) => setStaffSearch(e.target.value)}
                  className="pl-9 h-9 text-xs"
                />
              </div>
            </div>
          </CardHeader>

          <CardContent>
            {deptStaff.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 py-14 px-4 text-center space-y-2.5">
                <Users className="w-8 h-8 text-slate-400 mx-auto" />
                <p className="text-sm font-semibold text-slate-700">
                  {allDeptMembers.length === 0
                    ? `No staff assigned to ${selectedDept.name} yet`
                    : 'No staff match your search'}
                </p>
                <p className="text-xs text-muted-foreground max-w-md mx-auto">
                  {allDeptMembers.length === 0 && isAdmin
                    ? 'Click "Add Staff" to select an existing teacher from the Admin system and assign them to this department.'
                    : 'Try clearing or modifying your search query.'}
                </p>
                {allDeptMembers.length === 0 && isAdmin && (
                  <Button size="sm" onClick={openAssignDialog} className="mt-1">
                    <UserPlus className="w-4 h-4 mr-1.5" />
                    Add Staff
                  </Button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {deptStaff.map((member) => {
                  const isExpanded = Boolean(expandedSubjects[member.id]);
                  const MAX_VISIBLE_SUBJECTS = 3;
                  const totalSubjects = member.subjectAllocations.length;
                  const visibleSubjects = isExpanded
                    ? member.subjectAllocations
                    : member.subjectAllocations.slice(0, MAX_VISIBLE_SUBJECTS);
                  const hiddenCount = Math.max(0, totalSubjects - MAX_VISIBLE_SUBJECTS);

                  return (
                    <div
                      key={member.id}
                      className="group relative flex flex-col h-full overflow-hidden rounded-2xl border border-[#7EB5E4]/40 bg-white shadow-2xs transition-all duration-300 hover:-translate-y-1 hover:border-[#1E56A0]/60 hover:shadow-[0_14px_28px_-12px_rgba(11, 35, 64,0.22)]"
                    >
                      {/* Top Accent Bar */}
                      <div className="h-1 w-full bg-gradient-to-r from-[#0B2340] via-[#1E56A0] to-[#7EB5E4]" />

                      <div className="flex flex-col flex-1 p-5 gap-4">
                        {/* Profile Header: Avatar, Name, Designation, ID & Status */}
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            {member.avatarUrl ? (
                              <img
                                src={member.avatarUrl}
                                alt={member.name}
                                className="w-14 h-14 rounded-2xl object-cover border-2 border-[#E6F0FA] shadow-xs shrink-0"
                              />
                            ) : (
                              <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-[#0B2340] to-[#1E56A0] text-[#E6F0FA] flex items-center justify-center text-base font-bold shadow-xs shrink-0">
                                {getInitials(member.name)}
                              </div>
                            )}
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <h3 className="text-sm font-bold text-[#0B2340] truncate">
                                  {member.name}
                                </h3>
                                {member.role === 'hod' && (
                                  <Badge className="bg-[#0B2340] text-[#E6F0FA] border-0 text-[9px] font-bold px-1.5 py-0 h-4 hover:bg-[#0B2340]">
                                    HOD
                                  </Badge>
                                )}
                              </div>
                              <p className="text-xs font-medium text-[#0B2340]/75 truncate mt-0.5">
                                {member.designation}
                              </p>
                              <span className="inline-flex items-center mt-1 rounded-md bg-[#E6F0FA]/70 border border-[#7EB5E4]/50 px-1.5 py-0.5 text-[10px] font-mono font-semibold text-[#0B2340]">
                                ID: {member.employeeCode}
                              </span>
                            </div>
                          </div>

                          <Badge
                            variant="outline"
                            className={
                              member.status === 'active'
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200 text-[10px] font-semibold capitalize shrink-0'
                                : 'bg-slate-100 text-slate-600 border-slate-200 text-[10px] font-semibold capitalize shrink-0'
                            }
                          >
                            {member.status}
                          </Badge>
                        </div>

                        {/* Qualification & Employment Meta */}
                        {(member.qualification || member.employmentType) && (
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#0B2340]/70">
                            {member.qualification && (
                              <span className="inline-flex items-center gap-1">
                                <GraduationCap className="w-3.5 h-3.5 text-[#1E56A0] shrink-0" />
                                <span className="truncate">{member.qualification}</span>
                              </span>
                            )}
                            {member.employmentType && (
                              <span className="text-[10.5px] text-[#0B2340]/55">
                                {member.employmentType}
                                {member.dateOfJoining ? ` • Joined ${member.dateOfJoining}` : ''}
                              </span>
                            )}
                          </div>
                        )}

                        {/* Contact Details */}
                        <div className="rounded-xl bg-[#F7F4EE] border border-[#7EB5E4]/35 px-3 py-2.5 space-y-1.5 text-[11.5px]">
                          <p className="flex items-center gap-2 text-[#0B2340] truncate">
                            <Mail className="w-3.5 h-3.5 text-[#1E56A0] shrink-0" />
                            <span className="truncate">{member.email}</span>
                          </p>
                          <p className="flex items-center gap-2 text-[#0B2340]/80 truncate">
                            <Phone className="w-3.5 h-3.5 text-[#1E56A0] shrink-0" />
                            <span className="truncate">{member.phone}</span>
                          </p>
                        </div>

                        {/* Assigned Subjects (Compact + View All Toggle) */}
                        <div className="space-y-2 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#0B2340]/60 inline-flex items-center gap-1">
                              <BookOpen className="w-3 h-3 text-[#1E56A0]" />
                              Subjects ({totalSubjects})
                            </span>
                            {hiddenCount > 0 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedSubjects((prev) => ({
                                    ...prev,
                                    [member.id]: !prev[member.id],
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
                              {visibleSubjects.map((a, idx) => (
                                <Badge
                                  key={`${a.subject}-${a.className}-${idx}`}
                                  variant="secondary"
                                  className="bg-[#E6F0FA]/75 text-[#0B2340] border border-[#7EB5E4]/55 text-[10.5px] font-medium hover:bg-[#E6F0FA]"
                                  title={a.className || undefined}
                                >
                                  {a.subject}
                                </Badge>
                              ))}
                            </div>
                          )}

                          {member.classes.length > 0 && (
                            <p className="text-[10.5px] text-[#0B2340]/55 truncate">
                              Classes: {member.classes.slice(0, 2).join(', ')}
                              {member.classes.length > 2 ? ` +${member.classes.length - 2}` : ''}
                            </p>
                          )}
                        </div>

                        {/* Card Actions Footer */}
                        {isAdmin && (
                          <div className="mt-auto pt-3 border-t border-[#E6F0FA] flex items-center justify-between gap-2">
                            <Button
                              size="sm"
                              variant="outline"
                              className="flex-1 h-8 rounded-xl text-xs font-semibold border-[#7EB5E4]/60 text-[#0B2340] hover:bg-[#E6F0FA] hover:text-[#0B2340]"
                              onClick={() => openEditDialog(member)}
                            >
                              <Pencil className="w-3.5 h-3.5 mr-1.5 text-[#1E56A0]" />
                              Edit Profile
                            </Button>
                            {member.role === 'teacher' && (
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-8 px-2.5 rounded-xl text-xs text-rose-600 hover:text-rose-700 hover:bg-rose-50"
                                onClick={() => setRemovingStaff(member)}
                                title="Remove from this department"
                              >
                                <UserMinus className="w-3.5 h-3.5" />
                              </Button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Add Staff Dialog — Select Existing Teacher (Auto-fills Read-only Preview) */}
        <Dialog open={assignOpen} onOpenChange={setAssignOpen}>
          <DialogContent className="sm:max-w-xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <UserPlus className="w-5 h-5 text-primary" />
                Add Staff to {selectedDept.name}
              </DialogTitle>
              <DialogDescription className="text-xs">
                Select an existing teacher created in the Admin system. Their details are fetched automatically — duplicate assignments to this department are prevented.
              </DialogDescription>
            </DialogHeader>

            <form onSubmit={handleAssignTeacher} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="assign-teacher-search">Find Existing Teacher</Label>
                <div className="relative">
                  <Search className="w-4 h-4 absolute left-3 top-2.5 text-muted-foreground" />
                  <Input
                    id="assign-teacher-search"
                    placeholder="Filter teachers by name, email, employee ID, or current dept..."
                    value={assignSearch}
                    onChange={(e) => setAssignSearch(e.target.value)}
                    className="pl-9 h-9 text-xs"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="assign-teacher-select">Select Teacher *</Label>
                {availableTeachers.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50 p-4 text-center text-xs text-muted-foreground">
                    No unassigned or eligible teachers found. All existing teachers may already be assigned to {selectedDept.name}.
                  </div>
                ) : (
                  <Select value={selectedTeacherId} onValueChange={setSelectedTeacherId}>
                    <SelectTrigger id="assign-teacher-select">
                      <SelectValue placeholder="Choose an existing teacher..." />
                    </SelectTrigger>
                    <SelectContent className="max-h-64">
                      {availableTeachers.map((t) => (
                        <SelectItem key={t.id} value={t.id}>
                          <span className="font-medium">{t.name}</span>
                          <span className="text-muted-foreground ml-1.5 text-xs">
                            ({t.employeeCode} • {t.department || 'Unassigned'})
                          </span>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </div>

              {/* Automatically fetched existing teacher details */}
              {selectedTeacherPreview && (
                <div className="rounded-xl border border-teal-200 bg-teal-50/40 p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      {selectedTeacherPreview.avatarUrl ? (
                        <img
                          src={selectedTeacherPreview.avatarUrl}
                          alt={selectedTeacherPreview.name}
                          className="w-10 h-10 rounded-full object-cover border border-white shadow-sm shrink-0"
                        />
                      ) : (
                        <div className="w-10 h-10 rounded-full bg-teal-600 text-white flex items-center justify-center text-xs font-bold shrink-0">
                          {getInitials(selectedTeacherPreview.name)}
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-slate-900 truncate">
                          {selectedTeacherPreview.name}
                        </p>
                        <p className="text-[11px] font-medium text-teal-800 truncate">
                          {selectedTeacherPreview.designation} • {selectedTeacherPreview.employeeCode}
                        </p>
                      </div>
                    </div>
                    <Badge
                      variant="outline"
                      className="bg-white text-emerald-700 border-emerald-200 text-[10px] shrink-0"
                    >
                      <CheckCircle2 className="w-3 h-3 mr-1" />
                      Fetched
                    </Badge>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs pt-2 border-t border-teal-200/60">
                    <div>
                      <span className="text-slate-500">Email:</span>{' '}
                      <span className="font-medium text-slate-800">{selectedTeacherPreview.email}</span>
                    </div>
                    <div>
                      <span className="text-slate-500">Phone:</span>{' '}
                      <span className="font-medium text-slate-800">{selectedTeacherPreview.phone}</span>
                    </div>
                    <div>
                      <span className="text-slate-500">Current Dept:</span>{' '}
                      <span className="font-medium text-slate-800">
                        {selectedTeacherPreview.department || 'Unassigned'}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500">Qualification:</span>{' '}
                      <span className="font-medium text-slate-800">
                        {selectedTeacherPreview.qualification || '—'}
                      </span>
                    </div>
                  </div>

                  {selectedTeacherPreview.subjects.length > 0 && (
                    <div className="pt-2 border-t border-teal-200/60">
                      <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 mb-1">
                        Existing Subject Allocations
                      </p>
                      <div className="flex flex-wrap gap-1">
                        {selectedTeacherPreview.subjects.map((subj) => (
                          <Badge key={subj} variant="secondary" className="bg-white text-[10px]">
                            {subj}
                          </Badge>
                        ))}
                      </div>
                    </div>
                  )}

                  {selectedTeacherPreview.department && (
                    <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-2.5 py-1.5">
                      This teacher is currently assigned to{' '}
                      <strong>{selectedTeacherPreview.department}</strong>. Assigning will move them to{' '}
                      <strong>{selectedDept.name}</strong>.
                    </p>
                  )}
                </div>
              )}

              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setAssignOpen(false)}>
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={assignSaving || !selectedTeacherPreview}
                >
                  {assignSaving && <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />}
                  Assign to Department
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>

        {/* Edit / Reassign Staff Dialog */}
        <Dialog open={Boolean(editingStaff)} onOpenChange={(open) => !open && setEditingStaff(null)}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Update Staff Details</DialogTitle>
              <DialogDescription className="text-xs">
                Update designation, employee ID, qualification, or reassign department for{' '}
                {editingStaff?.name}.
              </DialogDescription>
            </DialogHeader>

            <form onSubmit={handleSaveEdit} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="edit-staff-dept">Department *</Label>
                <Select
                  value={editForm.department}
                  onValueChange={(value) => setEditForm((prev) => ({ ...prev, department: value }))}
                >
                  <SelectTrigger id="edit-staff-dept">
                    <SelectValue placeholder="Select department" />
                  </SelectTrigger>
                  <SelectContent>
                    {departments.map((d) => (
                      <SelectItem key={d.id} value={d.name}>
                        {d.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="edit-staff-designation">Designation</Label>
                <Input
                  id="edit-staff-designation"
                  value={editForm.designation}
                  onChange={(e) => setEditForm((prev) => ({ ...prev, designation: e.target.value }))}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="edit-staff-empid">Employee ID</Label>
                  <Input
                    id="edit-staff-empid"
                    value={editForm.employeeId}
                    onChange={(e) => setEditForm((prev) => ({ ...prev, employeeId: e.target.value }))}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="edit-staff-qual">Qualification</Label>
                  <Input
                    id="edit-staff-qual"
                    value={editForm.qualification}
                    onChange={(e) =>
                      setEditForm((prev) => ({ ...prev, qualification: e.target.value }))
                    }
                  />
                </div>
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setEditingStaff(null)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={editSaving}>
                  {editSaving && <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />}
                  Save Changes
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>

        {/* Confirm Unassign Dialog */}
        <Dialog
          open={Boolean(removingStaff)}
          onOpenChange={(open) => !open && setRemovingStaff(null)}
        >
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Remove Staff from Department?</DialogTitle>
              <DialogDescription className="text-xs">
                <strong>{removingStaff?.name}</strong> will be unassigned from{' '}
                <strong>{selectedDept.name}</strong>. Their user account and history remain intact
                and they can be reassigned to any department later.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setRemovingStaff(null)}>
                Cancel
              </Button>
              <Button
                type="button"
                variant="destructive"
                disabled={removeSaving}
                onClick={() => void handleRemoveFromDepartment()}
              >
                {removeSaving && <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />}
                Remove from Department
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    );
  }

  // =========================================================================
  // LEVEL 1: DEPARTMENT CARDS GRID
  // =========================================================================
  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2.5">
            <Building2 className="w-6 h-6 text-primary" />
            Department-wise Staff Management
          </h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Select a department card to view its faculty, details, and assign existing teachers.
          </p>
        </div>

        <Button variant="outline" size="sm" onClick={() => void loadData()} disabled={loading}>
          <RefreshCw className={`w-4 h-4 mr-1.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </Button>
      </div>

      {/* Overview KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="border-slate-200/80 shadow-sm">
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs text-muted-foreground font-medium">Departments</p>
              <p className="text-2xl font-bold text-slate-900 mt-0.5">{overviewStats.totalDepts}</p>
            </div>
            <div className="w-10 h-10 rounded-lg bg-blue-50 text-blue-700 flex items-center justify-center">
              <Building2 className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>
        <Card className="border-slate-200/80 shadow-sm">
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs text-muted-foreground font-medium">Total Staff</p>
              <p className="text-2xl font-bold text-slate-900 mt-0.5">{overviewStats.totalStaff}</p>
            </div>
            <div className="w-10 h-10 rounded-lg bg-indigo-50 text-indigo-700 flex items-center justify-center">
              <Users className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>
        <Card className="border-slate-200/80 shadow-sm">
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs text-muted-foreground font-medium">Active Staff</p>
              <p className="text-2xl font-bold text-slate-900 mt-0.5">{overviewStats.activeStaff}</p>
            </div>
            <div className="w-10 h-10 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center">
              <UserCheck className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>
        <Card className="border-slate-200/80 shadow-sm">
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs text-muted-foreground font-medium">Unassigned Teachers</p>
              <p className="text-2xl font-bold text-slate-900 mt-0.5">
                {overviewStats.unassignedStaff}
              </p>
            </div>
            <div className="w-10 h-10 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center">
              <UserPlus className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Department Search */}
      <div className="relative max-w-md">
        <Search className="w-4 h-4 absolute left-3 top-2.5 text-muted-foreground" />
        <Input
          placeholder="Search departments by name, code, or HOD..."
          value={deptSearch}
          onChange={(e) => setDeptSearch(e.target.value)}
          className="pl-9 h-9 text-sm bg-white"
        />
      </div>

      {/* States & Grid */}
      {loading && departments.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 gap-2 text-sm text-muted-foreground">
          <Loader2 className="w-6 h-6 animate-spin text-primary" />
          <p>Loading departments from Supabase...</p>
        </div>
      ) : error ? (
        <Card className="border-rose-200 bg-rose-50">
          <CardContent className="p-6 text-center space-y-2.5">
            <AlertCircle className="w-6 h-6 text-rose-600 mx-auto" />
            <p className="text-sm font-semibold text-rose-900">Unable to load departments</p>
            <p className="text-xs text-rose-700 max-w-md mx-auto">{error}</p>
            <Button size="sm" variant="outline" onClick={() => void loadData()}>
              Retry
            </Button>
          </CardContent>
        </Card>
      ) : departmentCards.length === 0 ? (
        <Card>
          <CardContent className="p-12 text-center space-y-2">
            <Building2 className="w-8 h-8 text-slate-400 mx-auto" />
            <p className="text-sm font-semibold text-slate-700">No departments found</p>
            <p className="text-xs text-muted-foreground">
              {departments.length === 0
                ? 'Configure academic departments in Departments & Programs first.'
                : 'No departments match your search query.'}
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {departmentCards.map(({ dept, members, hod, activeCount, subjectCount }) => {
            const visual = getDepartmentVisual(dept.name, dept.code);
            const DeptIcon = visual.Icon;
            return (
              <button
                key={dept.id}
                type="button"
                onClick={() => {
                  setSelectedDeptId(dept.id);
                  setStaffSearch('');
                }}
                className="group text-left rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-sm hover:shadow-md hover:border-primary/40 transition-all duration-200 flex flex-col focus:outline-none focus:ring-2 focus:ring-primary/40"
              >
                <div className={`h-1.5 w-full bg-gradient-to-r ${visual.accent}`} />
                <div className="p-5 flex-1 flex flex-col gap-4 w-full">
                  <div className="flex items-start justify-between gap-3">
                    <div
                      className={`w-12 h-12 rounded-xl border flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-105 ${visual.bg} ${visual.text} ${visual.ring}`}
                    >
                      <DeptIcon className="w-6 h-6" />
                    </div>
                    {dept.code && (
                      <Badge variant="outline" className="font-mono text-[10px] shrink-0">
                        {dept.code}
                      </Badge>
                    )}
                  </div>

                  <div className="space-y-1">
                    <h3 className="text-base font-bold text-slate-900 group-hover:text-primary transition-colors leading-snug">
                      {dept.name}
                    </h3>
                    <p className="text-xs text-slate-500 truncate">
                      {hod ? `HOD: ${hod.name}` : 'HOD not assigned'}
                    </p>
                  </div>

                  <div className="grid grid-cols-3 gap-2 pt-3 border-t border-slate-100 mt-auto">
                    <div>
                      <p className="text-lg font-bold text-slate-900 leading-none">
                        {members.length}
                      </p>
                      <p className="text-[10px] text-slate-500 mt-1">Staff</p>
                    </div>
                    <div>
                      <p className="text-lg font-bold text-emerald-700 leading-none">
                        {activeCount}
                      </p>
                      <p className="text-[10px] text-slate-500 mt-1">Active</p>
                    </div>
                    <div>
                      <p className="text-lg font-bold text-amber-700 leading-none">
                        {subjectCount}
                      </p>
                      <p className="text-[10px] text-slate-500 mt-1">Subjects</p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-2 text-xs font-semibold text-primary">
                    <span>Open Staff Management</span>
                    <ArrowRight className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-1" />
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
