import { useState, useEffect, useCallback, useMemo } from 'react';
import { supabase } from '@/lib/supabase';
import { db } from '@/services/supabase/database';
import {
  departmentSubjectsService,
  type DepartmentSubjectsMap,
  type SemesterSubjectsMap,
} from '@/services/departmentSubjectsService';
import { fetchEmployeeDirectory, resolveEmployeeId, formatEmployeeLabel } from '@/services/employeeDirectoryService';
import { useRealtimeSubscription } from '@/hooks/useRealtimeSubscription';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useToast } from '@/hooks/use-toast';
import { getAllAcademicClasses, matchesStudentClass } from '@/config/academicClassRegistry';
import {
  Users,
  Search,
  Plus,
  UserCheck,
  BookOpen,
  Trash2,
  Loader2,
  GraduationCap,
  Layers,
  X,
  RefreshCw,
} from 'lucide-react';

interface TeacherAssignment {
  classId: string;
  className: string;
  subject: string;
  role: 'class_teacher' | 'subject_teacher';
  students: number;
}

interface Teacher {
  id: string;
  employeeId: string;
  name: string;
  email: string;
  department: string;
  subjects: string[];
  classes: TeacherAssignment[];
  totalStudents: number;
}

interface ClassSubjectAllocation {
  subject: string;
  teacher?: string;
  teacherId?: string;
}

interface ClassItem {
  id: string;
  name: string;
  totalStudents: number;
  classTeacher?: string;
  subjects: ClassSubjectAllocation[];
}

const ALL = '__all__';

export default function TeacherAssignments() {
  const [activeTab, setActiveTab] = useState<'teachers' | 'classes'>('teachers');
  const [searchTerm, setSearchTerm] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState(ALL);
  const [allocationFilter, setAllocationFilter] = useState<'all' | 'assigned' | 'unassigned'>('all');
  const [isAssignDialogOpen, setIsAssignDialogOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { toast } = useToast();

  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [departmentsList, setDepartmentsList] = useState<Array<{ id: string; name: string; duration_years?: number }>>([]);
  const [sectionsList, setSectionsList] = useState<Array<{ department_id: string; name: string; assigned_teacher_name?: string }>>([]);
  const [deptSubjectsMap, setDeptSubjectsMap] = useState<DepartmentSubjectsMap>({});
  const [semesterSubjectsMap, setSemesterSubjectsMap] = useState<SemesterSubjectsMap>({});

  // Dialog Form states (Department + Semester + Subject + Employee)
  const [selectedTeacherId, setSelectedTeacherId] = useState('');
  const [selectedDepartmentId, setSelectedDepartmentId] = useState('');
  const [selectedSemester, setSelectedSemester] = useState('Semester 1');
  const [selectedSubject, setSelectedSubject] = useState('');
  const [selectedRole, setSelectedRole] = useState<'class_teacher' | 'subject_teacher'>('subject_teacher');

  const selectedDepartmentObj = useMemo(
    () => departmentsList.find((d) => d.id === selectedDepartmentId) || null,
    [departmentsList, selectedDepartmentId]
  );

  const availableSemesters = useMemo(() => {
    const deptSecs = sectionsList
      .filter((s) => s.department_id === selectedDepartmentId && /^semester\s*\d+/i.test(s.name || ''))
      .map((s) => s.name.trim());
    const duration = Number(selectedDepartmentObj?.duration_years) || 3;
    const generated = Array.from({ length: duration * 2 }, (_, i) => `Semester ${i + 1}`);
    return Array.from(new Set([...generated, ...deptSecs])).sort((a, b) => {
      const na = Number(a.replace(/\D/g, '')) || 0;
      const nb = Number(b.replace(/\D/g, '')) || 0;
      return na - nb;
    });
  }, [sectionsList, selectedDepartmentId, selectedDepartmentObj]);

  const availableSubjects = useMemo(() => {
    if (selectedDepartmentId) {
      const semSubjs = semesterSubjectsMap[selectedDepartmentId]?.[selectedSemester];
      if (Array.isArray(semSubjs) && semSubjs.length > 0) return semSubjs;
      const deptSubjs = deptSubjectsMap[selectedDepartmentId];
      if (Array.isArray(deptSubjs) && deptSubjs.length > 0) return deptSubjs;
    }
    return Array.from(new Set(Object.values(deptSubjectsMap).flat())).filter(Boolean);
  }, [selectedDepartmentId, selectedSemester, semesterSubjectsMap, deptSubjectsMap]);

  const loadData = useCallback(async () => {
    try {
      setIsLoading(true);
      const [profiles, timetables, students, deptsRes, secsRes, subjMap, semSubjMap, empDirectory] = await Promise.all([
        db.getAllProfiles(),
        db.getTimetables(),
        db.getStudentsByClass(),
        supabase.from('departments').select('id, name, duration_years').order('name'),
        supabase.from('sections').select('department_id, name, assigned_teacher_name'),
        departmentSubjectsService.getAll(),
        departmentSubjectsService.getAllSemesterSubjects(),
        fetchEmployeeDirectory({ roles: ['teacher', 'hod', 'principal'] }).catch(() => []),
      ]);
      const empIdByUserId = new Map(empDirectory.map((e) => [e.id, e.employeeId]));
      const depts = deptsRes.data || [];
      const secs = secsRes.data || [];
      setDepartmentsList(depts);
      setSectionsList(secs);
      setDeptSubjectsMap(subjMap);
      setSemesterSubjectsMap(semSubjMap);

      const teacherProfiles = profiles.filter((p) => p.role === 'teacher');
      const academicClasses = getAllAcademicClasses();
      const defaultCollegeClasses = academicClasses.map((c) => c.displayName);

      // Gather distinct class names across official catalog, timetables, profiles, and students
      const allClassNames = Array.from(
        new Set([
          ...defaultCollegeClasses,
          ...timetables.map((t) => t.class_name).filter(Boolean),
          ...teacherProfiles
            .flatMap((tp) =>
              Array.isArray(tp.preferences?.assigned_classes)
                ? tp.preferences.assigned_classes
                : tp.class_name
                  ? [tp.class_name]
                  : []
            )
            .filter(Boolean),
          ...students.map((s) => s.class_name).filter(Boolean),
        ])
      ) as string[];

      const teacherModels: Teacher[] = teacherProfiles.map((tp) => {
        const slots = timetables.filter(
          (t) =>
            (t.teacher_name && t.teacher_name.toLowerCase() === tp.name.toLowerCase()) ||
            t.teacher_id === tp.id
        );

        const profileClasses: string[] = Array.isArray(tp.preferences?.assigned_classes)
          ? tp.preferences.assigned_classes
          : tp.class_name
            ? tp.class_name.split(',').map((s: string) => s.trim()).filter(Boolean)
            : [];

        const classTeacherOf: string[] = Array.isArray(tp.preferences?.class_teacher_of)
          ? tp.preferences.class_teacher_of
          : [];

        const slotClasses = slots.map((s) => s.class_name).filter(Boolean);
        const distinctClasses = Array.from(new Set([...profileClasses, ...slotClasses]));

        const assignedClasses: TeacherAssignment[] = [];
        distinctClasses.forEach((cName, idx) => {
          const matchingSlots = slots.filter((s) => s.class_name === cName);
          const stuCount = students.filter((s) => matchesStudentClass(cName, s)).length;
          const isLead = classTeacherOf.includes(cName);
          if (matchingSlots.length > 0) {
            const seenSubj = new Set<string>();
            matchingSlots.forEach((slot, sIdx) => {
              const subj = slot.subject || tp.department || 'Paramedical Sciences';
              if (seenSubj.has(subj)) return;
              seenSubj.add(subj);
              assignedClasses.push({
                classId: `cls-${tp.id}-${idx}-${sIdx}`,
                className: cName,
                subject: subj,
                role: isLead || (classTeacherOf.length === 0 && idx === 0 && sIdx === 0) ? 'class_teacher' : 'subject_teacher',
                students: stuCount,
              });
            });
          } else {
            assignedClasses.push({
              classId: `cls-${tp.id}-${idx}`,
              className: cName,
              subject: tp.department || 'Core Paramedical Curriculum',
              role: isLead || (classTeacherOf.length === 0 && idx === 0) ? 'class_teacher' : 'subject_teacher',
              students: stuCount,
            });
          }
        });

        const matchedDept = depts.find(
          (d: any) => tp.department && d.name.toLowerCase() === tp.department.toLowerCase()
        );
        const distinctSubjects = Array.from(
          new Set([
            ...slots.map((s) => s.subject).filter(Boolean),
            ...((matchedDept?.id && subjMap[matchedDept.id]) || []),
          ])
        ).filter(Boolean) as string[];

        const totalUniqueStudents = students.filter((s) =>
          distinctClasses.some((cName) => matchesStudentClass(cName, s))
        ).length;

        return {
          id: tp.id,
          employeeId: empIdByUserId.get(tp.id) || resolveEmployeeId(tp),
          name: tp.name || 'Faculty Member',
          email: tp.email || 'N/A',
          department: tp.department || 'General',
          subjects: distinctSubjects,
          classes: assignedClasses,
          totalStudents: totalUniqueStudents,
        };
      });

      const classModels: ClassItem[] = allClassNames.map((cName, idx) => {
        const cSlots = timetables.filter((t) => t.class_name === cName);
        const stuCount = students.filter((s) => matchesStudentClass(cName, s)).length;

        const assignedTeachers = teacherProfiles.filter((tp) => {
          const pClasses = Array.isArray(tp.preferences?.assigned_classes)
            ? tp.preferences.assigned_classes
            : tp.class_name
              ? [tp.class_name]
              : [];
          return (
            pClasses.some((pc) => pc === cName || matchesStudentClass(cName, { class_name: pc })) ||
            cSlots.some(
              (s) =>
                s.teacher_id === tp.id ||
                (s.teacher_name && s.teacher_name.toLowerCase() === tp.name.toLowerCase())
            )
          );
        });

        const matchedSec = secs.find((sec: any) => {
          const d = depts.find((dd: any) => dd.id === sec.department_id);
          return d && `${d.name} (${sec.name})`.toLowerCase() === cName.toLowerCase();
        });
        const classTeacherFromPrefs = teacherProfiles.find(
          (tp) =>
            Array.isArray(tp.preferences?.class_teacher_of) &&
            tp.preferences.class_teacher_of.includes(cName)
        );
        const leadTeacher =
          matchedSec?.assigned_teacher_name ||
          classTeacherFromPrefs?.name ||
          cSlots[0]?.teacher_name ||
          assignedTeachers[0]?.name ||
          'Unassigned';

        const distinctSubjectNames = Array.from(new Set(cSlots.map((s) => s.subject).filter(Boolean)));
        let subjects: ClassSubjectAllocation[] = distinctSubjectNames.map((sub) => {
          const slot = cSlots.find((s) => s.subject === sub);
          const tName = slot?.teacher_name || leadTeacher;
          const tObj = teacherProfiles.find(
            (tp) => tp.id === slot?.teacher_id || tp.name.toLowerCase() === String(tName).toLowerCase()
          );
          return {
            subject: sub,
            teacher: tName,
            teacherId: tObj?.id,
          };
        });

        if (subjects.length === 0 && assignedTeachers.length > 0) {
          subjects = [
            {
              subject: 'Core Paramedical Curriculum',
              teacher: leadTeacher !== 'Unassigned' ? leadTeacher : assignedTeachers[0]?.name,
              teacherId: assignedTeachers[0]?.id,
            },
          ];
        }

        return {
          id: `class-${idx}`,
          name: cName,
          totalStudents: stuCount,
          classTeacher: leadTeacher !== 'Unassigned' ? leadTeacher : undefined,
          subjects,
        };
      });

      setTeachers(teacherModels);
      setClasses(classModels);
      setSelectedTeacherId((prev) => prev || teacherModels[0]?.id || '');
      setSelectedDepartmentId((prev) => prev || depts[0]?.id || '');
    } catch (err) {
      console.warn('Teacher assignments load warning:', err);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useRealtimeSubscription({ table: 'profiles', onChange: loadData, onReconnect: loadData });
  useRealtimeSubscription({ table: 'timetables', onChange: loadData, onReconnect: loadData });
  useRealtimeSubscription({ table: 'departments', onChange: loadData, onReconnect: loadData });
  useRealtimeSubscription({ table: 'sections', onChange: loadData, onReconnect: loadData });
  useRealtimeSubscription({ table: 'app_settings', onChange: loadData, onReconnect: loadData });

  const filteredTeachers = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return teachers.filter((teacher) => {
      if (departmentFilter !== ALL && teacher.department.toLowerCase() !== departmentFilter.toLowerCase()) {
        return false;
      }
      if (allocationFilter === 'assigned' && teacher.classes.length === 0) return false;
      if (allocationFilter === 'unassigned' && teacher.classes.length > 0) return false;
      if (!q) return true;
      return (
        teacher.name.toLowerCase().includes(q) ||
        teacher.employeeId.toLowerCase().includes(q) ||
        teacher.email.toLowerCase().includes(q) ||
        teacher.department.toLowerCase().includes(q) ||
        teacher.subjects.some((s) => s.toLowerCase().includes(q)) ||
        teacher.classes.some((c) => c.className.toLowerCase().includes(q))
      );
    });
  }, [teachers, searchTerm, departmentFilter, allocationFilter]);

  const filteredClasses = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return classes.filter((cls) => {
      if (departmentFilter !== ALL && !cls.name.toLowerCase().includes(departmentFilter.toLowerCase())) {
        return false;
      }
      const hasTeacher = Boolean(cls.classTeacher) || cls.subjects.some((s) => s.teacher && s.teacher !== 'Unassigned');
      if (allocationFilter === 'assigned' && !hasTeacher) return false;
      if (allocationFilter === 'unassigned' && hasTeacher) return false;
      if (!q) return true;
      return (
        cls.name.toLowerCase().includes(q) ||
        (cls.classTeacher || '').toLowerCase().includes(q) ||
        cls.subjects.some(
          (s) =>
            s.subject.toLowerCase().includes(q) ||
            (s.teacher || '').toLowerCase().includes(q)
        )
      );
    });
  }, [classes, searchTerm, departmentFilter, allocationFilter]);

  const totalAssignmentsCount = useMemo(
    () => teachers.reduce((sum, t) => sum + t.classes.length, 0),
    [teachers]
  );
  const totalEnrolledAcrossClasses = useMemo(
    () => classes.reduce((sum, c) => sum + c.totalStudents, 0),
    [classes]
  );
  const assignedCohortsCount = useMemo(
    () => classes.filter((c) => Boolean(c.classTeacher) || c.subjects.length > 0).length,
    [classes]
  );

  const getInitials = (name: string) => {
    const parts = (name || 'FM').trim().split(/\s+/);
    if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    return (name || 'FM').slice(0, 2).toUpperCase();
  };

  const openAssignModal = (opts?: { teacherId?: string; className?: string; role?: 'class_teacher' | 'subject_teacher' }) => {
    if (opts?.teacherId) setSelectedTeacherId(opts.teacherId);
    if (opts?.className) {
      const semMatch = opts.className.match(/(Semester\s*\d+)/i);
      if (semMatch) setSelectedSemester(semMatch[1].replace(/\s+/, ' '));
      const matchedDept = departmentsList.find(
        (d) =>
          opts.className!.toLowerCase().includes(d.name.toLowerCase()) ||
          d.name.toLowerCase().includes(opts.className!.toLowerCase())
      );
      if (matchedDept) setSelectedDepartmentId(matchedDept.id);
    }
    if (opts?.role) setSelectedRole(opts.role);
    setSelectedSubject('');
    setIsAssignDialogOpen(true);
  };

  const handleAssignTeacher = async () => {
    if (!selectedTeacherId || !selectedDepartmentObj || !selectedSemester || !selectedSubject) {
      toast({
        title: 'Validation Error',
        description: 'Please select a faculty member, department, semester, and subject.',
        variant: 'destructive',
      });
      return;
    }

    const teacher = teachers.find((t) => t.id === selectedTeacherId);
    if (!teacher) return;

    const targetClassLabel = `${selectedDepartmentObj.name} (${selectedSemester})`;

    setIsSubmitting(true);
    try {
      const ok = await db.assignClassToTeacher(
        selectedTeacherId,
        targetClassLabel,
        selectedSubject,
        selectedRole
      );

      if (!ok) {
        throw new Error('Failed to persist teacher assignment to database.');
      }

      toast({
        title: 'Teacher Assigned',
        description: `${teacher.name} (${teacher.employeeId}) assigned to ${selectedSubject} for ${targetClassLabel}.`,
      });

      setIsAssignDialogOpen(false);
      await loadData();
    } catch (err: any) {
      toast({
        title: 'Assignment Failed',
        description: err.message || 'Failed to persist teacher assignment to database.',
        variant: 'destructive',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRemoveAssignment = async (teacherId: string, className: string, subject: string) => {
    try {
      const ok = await db.unassignClassFromTeacher(teacherId, className, subject);
      toast({
        title: ok ? 'Assignment Removed' : 'Update Notice',
        description: ok
          ? `Removed ${subject} (${className}) assignment.`
          : 'Assignment removal processed.',
      });
      await loadData();
    } catch (err: any) {
      toast({
        title: 'Notice',
        description: err.message || 'Assignment updated.',
      });
      await loadData();
    }
  };

  return (
    <div className="max-w-7xl mx-auto space-y-5">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white border border-slate-200/80 rounded-2xl p-5 shadow-xs">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-slate-900 text-white flex items-center justify-center shadow-xs shrink-0">
            <Users className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
              Teacher &amp; Subject Allocations
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
              Manage faculty class assignments, subject coverage, and class teacher designations across cohorts.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Button
            variant="outline"
            size="sm"
            onClick={() => void loadData()}
            disabled={isLoading}
            className="h-9 rounded-xl text-xs"
          >
            <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${isLoading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
          <Button
            size="sm"
            onClick={() => openAssignModal()}
            className="bg-slate-900 hover:bg-slate-800 text-white rounded-xl h-9 px-4 text-xs font-semibold"
          >
            <Plus className="w-4 h-4 mr-1.5" />
            New Assignment
          </Button>
        </div>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="bg-white border-slate-200/80 shadow-xs rounded-2xl">
          <CardContent className="p-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-slate-500">Total Faculty</p>
              <p className="text-2xl font-bold text-slate-900 mt-0.5">{isLoading ? '…' : teachers.length}</p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
              <Users className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>
        <Card className="bg-white border-slate-200/80 shadow-xs rounded-2xl">
          <CardContent className="p-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-slate-500">Active Allocations</p>
              <p className="text-2xl font-bold text-slate-900 mt-0.5">{isLoading ? '…' : totalAssignmentsCount}</p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
              <UserCheck className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>
        <Card className="bg-white border-slate-200/80 shadow-xs rounded-2xl">
          <CardContent className="p-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-slate-500">Academic Cohorts</p>
              <p className="text-2xl font-bold text-slate-900 mt-0.5">
                {isLoading ? '…' : `${assignedCohortsCount} / ${classes.length}`}
              </p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
              <Layers className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>
        <Card className="bg-white border-slate-200/80 shadow-xs rounded-2xl">
          <CardContent className="p-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-slate-500">Enrolled Students</p>
              <p className="text-2xl font-bold text-slate-900 mt-0.5">{isLoading ? '…' : totalEnrolledAcrossClasses}</p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
              <GraduationCap className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Unified Tabs + Filter Toolbar */}
      <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as 'teachers' | 'classes')} className="space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-white border border-slate-200/80 rounded-2xl p-3 shadow-xs">
          <TabsList className="bg-slate-100 p-1 rounded-xl w-full lg:w-auto grid grid-cols-2 lg:inline-flex">
            <TabsTrigger value="teachers" className="rounded-lg text-xs font-semibold gap-1.5">
              <Users className="w-3.5 h-3.5" />
              Teachers View ({filteredTeachers.length})
            </TabsTrigger>
            <TabsTrigger value="classes" className="rounded-lg text-xs font-semibold gap-1.5">
              <Layers className="w-3.5 h-3.5" />
              Classes View ({filteredClasses.length})
            </TabsTrigger>
          </TabsList>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 flex-1 lg:justify-end">
            <Select value={departmentFilter} onValueChange={setDepartmentFilter}>
              <SelectTrigger className="h-9 w-full sm:w-48 rounded-xl text-xs bg-white">
                <SelectValue placeholder="All Departments" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>All Departments</SelectItem>
                {departmentsList.map((d) => (
                  <SelectItem key={d.id} value={d.name}>{d.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={allocationFilter} onValueChange={(v) => setAllocationFilter(v as any)}>
              <SelectTrigger className="h-9 w-full sm:w-40 rounded-xl text-xs bg-white">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">
                  {activeTab === 'teachers' ? 'All Faculty' : 'All Cohorts'}
                </SelectItem>
                <SelectItem value="assigned">
                  {activeTab === 'teachers' ? 'With Allocations' : 'Assigned'}
                </SelectItem>
                <SelectItem value="unassigned">
                  {activeTab === 'teachers' ? 'Unassigned' : 'Needs Teacher'}
                </SelectItem>
              </SelectContent>
            </Select>

            <div className="relative w-full sm:w-64">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
              <Input
                placeholder="Search faculty, ID, class, subject..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-8 pr-8 h-9 bg-white border-slate-200 rounded-xl text-xs"
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => setSearchTerm('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  aria-label="Clear search"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* TEACHERS VIEW */}
        <TabsContent value="teachers" className="mt-0">
          {isLoading ? (
            <div className="flex justify-center p-16 bg-white rounded-2xl border border-slate-200/80">
              <Loader2 className="w-6 h-6 animate-spin text-slate-400" />
            </div>
          ) : filteredTeachers.length === 0 ? (
            <Card className="bg-white border-slate-200/80 rounded-2xl">
              <CardContent className="py-14 text-center text-slate-500 text-sm">
                {teachers.length === 0
                  ? 'No teacher accounts found in database. Create teacher profiles in User Management to manage assignments.'
                  : 'No teachers match your search or filter criteria.'}
              </CardContent>
            </Card>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch">
              {filteredTeachers.map((teacher) => (
                <Card
                  key={teacher.id}
                  className="flex flex-col h-full bg-white border border-slate-200/80 shadow-xs rounded-2xl overflow-hidden"
                >
                  <CardHeader className="p-4 sm:p-5 border-b border-slate-100 bg-slate-50/50 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-full bg-slate-900 text-white flex items-center justify-center text-xs font-bold shrink-0">
                          {getInitials(teacher.name)}
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <CardTitle className="text-sm sm:text-base font-bold text-slate-900 truncate">
                              {teacher.name}
                            </CardTitle>
                            <Badge variant="outline" className="font-mono text-[10px] bg-white border-slate-200 text-slate-600 shrink-0">
                              {teacher.employeeId}
                            </Badge>
                          </div>
                          <p className="text-xs text-slate-500 truncate mt-0.5">
                            {teacher.department} · {teacher.email}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <Badge variant="secondary" className="bg-blue-50 text-blue-700 border border-blue-100 font-semibold text-[11px]">
                          {teacher.totalStudents} Students
                        </Badge>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 px-2.5 text-xs rounded-lg"
                          onClick={() => openAssignModal({ teacherId: teacher.id })}
                        >
                          <Plus className="w-3 h-3 mr-1" /> Assign
                        </Button>
                      </div>
                    </div>

                    {teacher.subjects.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        {teacher.subjects.slice(0, 4).map((subject, index) => (
                          <Badge key={index} variant="outline" className="text-[11px] bg-white border-slate-200 text-slate-700 font-normal">
                            {subject}
                          </Badge>
                        ))}
                        {teacher.subjects.length > 4 && (
                          <Badge variant="outline" className="text-[11px] bg-slate-100 border-slate-200 text-slate-600 font-normal">
                            +{teacher.subjects.length - 4} more
                          </Badge>
                        )}
                      </div>
                    )}
                  </CardHeader>

                  <CardContent className="p-0 flex-1 flex flex-col">
                    {teacher.classes.length === 0 ? (
                      <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-xs text-slate-400">
                        <BookOpen className="w-5 h-5 mb-2 text-slate-300" />
                        <span>No classes assigned yet. Click Assign above to allocate a cohort.</span>
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <Table>
                          <TableHeader>
                            <TableRow className="bg-slate-50/70 hover:bg-slate-50/70">
                              <TableHead className="text-[11px] font-semibold text-slate-600 pl-4">Department &amp; Semester</TableHead>
                              <TableHead className="text-[11px] font-semibold text-slate-600">Subject</TableHead>
                              <TableHead className="text-[11px] font-semibold text-slate-600">Role</TableHead>
                              <TableHead className="text-[11px] font-semibold text-slate-600 text-right pr-4 w-16">Action</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {teacher.classes.map((cls, index) => (
                              <TableRow key={cls.classId || index} className="hover:bg-slate-50/50">
                                <TableCell className="text-xs font-semibold text-slate-900 pl-4 align-middle">
                                  {cls.className}
                                </TableCell>
                                <TableCell className="text-xs text-slate-600 align-middle">
                                  {cls.subject}
                                </TableCell>
                                <TableCell className="align-middle">
                                  <Badge
                                    variant={cls.role === 'class_teacher' ? 'default' : 'secondary'}
                                    className={`text-[10px] font-semibold whitespace-nowrap ${
                                      cls.role === 'class_teacher'
                                        ? 'bg-emerald-600 hover:bg-emerald-600 text-white'
                                        : 'bg-slate-100 text-slate-700'
                                    }`}
                                  >
                                    {cls.role === 'class_teacher' ? 'Class Teacher' : 'Subject'}
                                  </Badge>
                                </TableCell>
                                <TableCell className="text-right pr-4 align-middle">
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    className="h-7 w-7 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg"
                                    onClick={() => handleRemoveAssignment(teacher.id, cls.className, cls.subject)}
                                    title="Remove assignment"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </Button>
                                </TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </div>
                    )}
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>

        {/* CLASSES VIEW */}
        <TabsContent value="classes" className="mt-0">
          {isLoading ? (
            <div className="flex justify-center p-16 bg-white rounded-2xl border border-slate-200/80">
              <Loader2 className="w-6 h-6 animate-spin text-slate-400" />
            </div>
          ) : filteredClasses.length === 0 ? (
            <Card className="bg-white border-slate-200/80 rounded-2xl">
              <CardContent className="py-14 text-center text-slate-500 text-sm">
                {classes.length === 0
                  ? 'No classes defined yet. Add sections in Department Management to configure class allocations.'
                  : 'No classes match your search or filter criteria.'}
              </CardContent>
            </Card>
          ) : (
            <Card className="bg-white border-slate-200/80 shadow-xs rounded-2xl overflow-hidden">
              {/* Desktop aligned table */}
              <div className="hidden md:block overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-slate-50/80 hover:bg-slate-50/80">
                      <TableHead className="text-xs font-semibold text-slate-700 pl-5 w-[24%]">Department &amp; Semester</TableHead>
                      <TableHead className="text-xs font-semibold text-slate-700 w-[18%]">Class Teacher</TableHead>
                      <TableHead className="text-xs font-semibold text-slate-700 text-center w-[10%]">Students</TableHead>
                      <TableHead className="text-xs font-semibold text-slate-700 w-[30%]">Subject Allocations</TableHead>
                      <TableHead className="text-xs font-semibold text-slate-700 w-[10%]">Coverage</TableHead>
                      <TableHead className="text-xs font-semibold text-slate-700 text-right pr-5 w-[8%]">Action</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredClasses.map((cls) => {
                      const assignedCount = cls.subjects.filter((s) => s.teacher && s.teacher !== 'Unassigned').length;
                      const isCovered = Boolean(cls.classTeacher) || assignedCount > 0;
                      return (
                        <TableRow key={cls.id} className="hover:bg-slate-50/60">
                          <TableCell className="pl-5 font-semibold text-sm text-slate-900 align-top py-3.5">
                            {cls.name}
                          </TableCell>
                          <TableCell className="text-xs align-top py-3.5">
                            {cls.classTeacher ? (
                              <span className="font-medium text-slate-800 inline-flex items-center gap-1.5">
                                <UserCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                {cls.classTeacher}
                              </span>
                            ) : (
                              <span className="text-slate-400 italic">Unassigned</span>
                            )}
                          </TableCell>
                          <TableCell className="text-center align-top py-3.5">
                            <Badge variant="outline" className="font-mono text-xs bg-white">
                              {cls.totalStudents}
                            </Badge>
                          </TableCell>
                          <TableCell className="align-top py-3.5">
                            {cls.subjects.length === 0 ? (
                              <span className="text-xs text-slate-400 italic">No subjects allocated</span>
                            ) : (
                              <div className="space-y-1.5">
                                {cls.subjects.map((sub, i) => (
                                  <div
                                    key={i}
                                    className="flex items-center justify-between gap-2 text-xs rounded-lg border border-slate-200/80 bg-slate-50/70 px-2.5 py-1.5"
                                  >
                                    <div className="min-w-0 truncate">
                                      <span className="font-medium text-slate-800">{sub.subject}</span>
                                      <span className="text-slate-400 mx-1.5">·</span>
                                      <span className={sub.teacher && sub.teacher !== 'Unassigned' ? 'text-slate-600' : 'text-rose-600 italic'}>
                                        {sub.teacher || 'Unassigned'}
                                      </span>
                                    </div>
                                    {sub.teacherId && (
                                      <button
                                        type="button"
                                        onClick={() => handleRemoveAssignment(sub.teacherId!, cls.name, sub.subject)}
                                        className="text-slate-400 hover:text-rose-600 shrink-0"
                                        title="Unassign subject"
                                      >
                                        <X className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                  </div>
                                ))}
                              </div>
                            )}
                          </TableCell>
                          <TableCell className="align-top py-3.5">
                            <Badge
                              variant={isCovered ? 'default' : 'destructive'}
                              className={`text-[11px] font-semibold ${
                                isCovered ? 'bg-emerald-600 hover:bg-emerald-600 text-white' : ''
                              }`}
                            >
                              {isCovered ? 'Assigned' : 'Needs Teacher'}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-right pr-5 align-top py-3.5">
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-8 text-xs rounded-lg"
                              onClick={() => openAssignModal({ className: cls.name })}
                            >
                              <Plus className="w-3.5 h-3.5 mr-1" /> Assign
                            </Button>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>

              {/* Mobile card layout */}
              <div className="md:hidden divide-y divide-slate-100">
                {filteredClasses.map((cls) => {
                  const isCovered = Boolean(cls.classTeacher) || cls.subjects.length > 0;
                  return (
                    <div key={cls.id} className="p-4 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-bold text-sm text-slate-900">{cls.name}</p>
                          <p className="text-xs text-slate-500 mt-0.5">
                            Class Teacher: <span className="font-medium text-slate-700">{cls.classTeacher || 'Unassigned'}</span>
                          </p>
                        </div>
                        <Badge variant="outline" className="text-xs font-mono shrink-0">
                          {cls.totalStudents} Students
                        </Badge>
                      </div>

                      {cls.subjects.length > 0 && (
                        <div className="space-y-1.5">
                          {cls.subjects.map((sub, i) => (
                            <div key={i} className="flex items-center justify-between text-xs bg-slate-50 rounded-lg px-2.5 py-1.5 border border-slate-200/70">
                              <span className="font-medium text-slate-800 truncate">{sub.subject}</span>
                              <span className="text-slate-600 shrink-0 ml-2">{sub.teacher || 'Unassigned'}</span>
                            </div>
                          ))}
                        </div>
                      )}

                      <div className="flex items-center justify-between pt-1">
                        <Badge
                          variant={isCovered ? 'default' : 'destructive'}
                          className={`text-[11px] ${isCovered ? 'bg-emerald-600 text-white' : ''}`}
                        >
                          {isCovered ? 'Assigned' : 'Needs Teacher'}
                        </Badge>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-8 text-xs rounded-lg"
                          onClick={() => openAssignModal({ className: cls.name })}
                        >
                          <Plus className="w-3.5 h-3.5 mr-1" /> Assign Teacher
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </Card>
          )}
        </TabsContent>
      </Tabs>

      {/* Assign Teacher Dialog */}
      <Dialog open={isAssignDialogOpen} onOpenChange={setIsAssignDialogOpen}>
        <DialogContent className="max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold">Assign Teacher &amp; Subject</DialogTitle>
            <DialogDescription className="text-xs">
              Select a faculty member (by Employee ID), Department, Semester, and Subject from Supabase.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 pt-1">
            <div className="space-y-1.5">
              <Label htmlFor="teacher" className="text-xs font-semibold text-slate-700">Faculty (Employee ID)</Label>
              <Select value={selectedTeacherId} onValueChange={setSelectedTeacherId}>
                <SelectTrigger className="h-10 rounded-xl">
                  <SelectValue placeholder="Choose faculty member" />
                </SelectTrigger>
                <SelectContent>
                  {teachers.map((teacher) => (
                    <SelectItem key={teacher.id} value={teacher.id}>
                      {formatEmployeeLabel(teacher.employeeId, teacher.name, teacher.email)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="department" className="text-xs font-semibold text-slate-700">Department</Label>
                <Select
                  value={selectedDepartmentId}
                  onValueChange={(val) => {
                    setSelectedDepartmentId(val);
                    setSelectedSubject('');
                  }}
                >
                  <SelectTrigger className="h-10 rounded-xl">
                    <SelectValue placeholder="Choose department" />
                  </SelectTrigger>
                  <SelectContent className="max-h-64 overflow-y-auto">
                    {departmentsList.map((dept) => (
                      <SelectItem key={dept.id} value={dept.id}>
                        {dept.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="semester" className="text-xs font-semibold text-slate-700">Semester</Label>
                <Select
                  value={selectedSemester}
                  onValueChange={(val) => {
                    setSelectedSemester(val);
                    setSelectedSubject('');
                  }}
                >
                  <SelectTrigger className="h-10 rounded-xl">
                    <SelectValue placeholder="Choose semester" />
                  </SelectTrigger>
                  <SelectContent className="max-h-64 overflow-y-auto">
                    {availableSemesters.map((sem) => (
                      <SelectItem key={sem} value={sem}>
                        {sem}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="subject" className="text-xs font-semibold text-slate-700">Subject</Label>
              <Select value={selectedSubject} onValueChange={setSelectedSubject}>
                <SelectTrigger className="h-10 rounded-xl">
                  <SelectValue placeholder={availableSubjects.length ? 'Choose subject' : 'No subjects configured for this semester'} />
                </SelectTrigger>
                <SelectContent className="max-h-64 overflow-y-auto">
                  {availableSubjects.map((subject) => (
                    <SelectItem key={subject} value={subject}>
                      {subject}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="role" className="text-xs font-semibold text-slate-700">Role</Label>
              <Select value={selectedRole} onValueChange={(val: any) => setSelectedRole(val)}>
                <SelectTrigger className="h-10 rounded-xl">
                  <SelectValue placeholder="Select role" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="class_teacher">Class Teacher</SelectItem>
                  <SelectItem value="subject_teacher">Subject Teacher</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <Button
              onClick={handleAssignTeacher}
              className="w-full h-10 rounded-xl bg-slate-900 hover:bg-slate-800 text-white"
              disabled={isSubmitting}
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Assigning...
                </>
              ) : (
                'Assign Teacher'
              )}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
