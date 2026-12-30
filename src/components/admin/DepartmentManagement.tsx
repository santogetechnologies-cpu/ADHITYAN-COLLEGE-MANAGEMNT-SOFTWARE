import { useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/hooks/queries/queryKeys';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Plus, Edit, Trash2, Building, Clock, Users, BookOpen, GraduationCap, CheckCircle, Search, X, Phone, Mail, ChevronDown, ChevronRight, ArrowRight, FlaskConical, Stethoscope, LayoutGrid, HeartPulse, Microscope, Brain, Activity, Pill, Eye, Cpu, BarChart3, Briefcase, Languages, Atom } from 'lucide-react';
import { useInstitutionContacts } from '@/hooks/useInstitutionContacts';
import { resolveDepartmentContact, formatTelHref, formatMailtoHref } from '@/services/institutionContactService';
import {
  useDepartments,
  useCreateDepartment,
  useUpdateDepartment,
  useDeleteDepartment,
  useTeachers,
} from '@/hooks/queries/useDepartments';
import { DataState } from '@/components/shared/DataState';
import { ConfirmDeleteDialog } from '@/components/shared/ConfirmDeleteDialog';
import { useZodForm, z } from '@/lib/forms';
import { createMutationToast } from '@/lib/mutationToast';
import { supabase } from '@/lib/supabase';
import { useToast } from '@/hooks/use-toast';
import { departmentSubjectsService, type DepartmentSubjectsMap, type SemesterSubjectsMap } from '@/services/departmentSubjectsService';
import { resolveEmployeeId, formatEmployeeLabel } from '@/services/employeeDirectoryService';

const createDepartmentSchema = z.object({
  name: z.string().trim().min(2, 'Department name must be at least 2 characters'),
  duration: z.coerce.number().int().min(1, 'Duration must be at least 1 year').max(6, 'Max duration is 6 years'),
  code: z.string().trim().optional(),
  sectionsCount: z.coerce.number().int().min(1).max(10).default(1),
});

type CreateDepartmentFormData = z.infer<typeof createDepartmentSchema>;

const editDepartmentSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(3, 'Course name must be at least 3 characters'),
  duration: z.coerce.number().int().min(1).max(6),
  code: z.string().trim().optional(),
});

type EditDepartmentFormData = z.infer<typeof editDepartmentSchema>;

export default function DepartmentManagement() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [searchTerm, setSearchTerm] = useState('');
  const [durationFilter, setDurationFilter] = useState<string>('all');
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [departmentToDelete, setDepartmentToDelete] = useState<{ id: string; name: string } | null>(null);
  const [deptSubjects, setDeptSubjects] = useState<DepartmentSubjectsMap>({});
  const [semesterSubjects, setSemesterSubjects] = useState<SemesterSubjectsMap>({});
  const [selectedYearByDept, setSelectedYearByDept] = useState<Record<string, number>>({});
  const [selectedSemByDept, setSelectedSemByDept] = useState<Record<string, string>>({});
  const [expandedDeptId, setExpandedDeptId] = useState<string | null>(null);
  const [newSubjectByDept, setNewSubjectByDept] = useState<Record<string, string>>({});
  const [savingSubjectsDept, setSavingSubjectsDept] = useState<string | null>(null);
  const [assigningTeacherKey, setAssigningTeacherKey] = useState<string | null>(null);

  useEffect(() => {
    void departmentSubjectsService.getAll().then(setDeptSubjects);
    void departmentSubjectsService.getAllSemesterSubjects().then(setSemesterSubjects);
  }, []);

  // TanStack Queries (fetch full list once and filter live client-side without DB round-trips per keystroke)
  const {
    data: departments = [],
    isLoading,
    isError,
    error,
    refetch,
  } = useDepartments();

  const { data: teachers = [] } = useTeachers();
  const activeTeachers = teachers.filter((t) => (t.status || 'active') === 'active');
  const { contacts: instContacts } = useInstitutionContacts();

  // TanStack Mutations with standardized toast feedback
  const createMutation = useCreateDepartment();
  const updateMutation = useUpdateDepartment();
  const deleteMutation = useDeleteDepartment();

  // Zod + React Hook Form
  const createForm = useZodForm(createDepartmentSchema, {
    defaultValues: {
      name: '',
      duration: 3,
      code: '',
      sectionsCount: 1,
    },
  });

  const editForm = useZodForm(editDepartmentSchema, {
    defaultValues: {
      id: '',
      name: '',
      duration: 3,
      code: '',
    },
  });

  // Create submission
  const handleCreateSubmit = createForm.handleSubmit(async (values: CreateDepartmentFormData) => {
    const trimmedName = values.name.trim();
    const duplicate = departments.find(
      (d) => d.name.trim().toLowerCase() === trimmedName.toLowerCase()
    );
    if (duplicate) {
      createForm.setError('name', {
        type: 'manual',
        message: `Department "${duplicate.name}" already exists.`,
      });
      return;
    }

    createMutation.mutate({ ...values, name: trimmedName, sectionsCount: Math.max(1, values.duration || 1) * 2 } as any, {
      ...createMutationToast({
        successTitle: 'Department Created',
        successDescription: () => `"${trimmedName}" saved to Supabase.`,
        errorTitle: 'Creation Blocked',
      }),
      onSuccess: () => {
        setIsCreateOpen(false);
        createForm.reset({ name: '', duration: 3, code: '', sectionsCount: 1 });
      },
    });
  });

  // Edit submission
  const handleEditSubmit = editForm.handleSubmit(async (values: EditDepartmentFormData) => {
    updateMutation.mutate(
      {
        id: values.id,
        input: {
          name: values.name,
          duration: values.duration,
          code: values.code,
        },
      },
      {
        ...createMutationToast({
          successTitle: 'Department Updated',
          successDescription: () => `Changes to "${values.name}" saved to the database.`,
          errorTitle: 'Update Blocked',
        }),
        onSuccess: () => {
          setIsEditOpen(false);
        },
      }
    );
  });

  // Delete submission
  const handleConfirmDelete = () => {
    if (!departmentToDelete) return;
    deleteMutation.mutate(departmentToDelete.id, {
      ...createMutationToast({
        successTitle: 'Department Removed',
        successDescription: () => `"${departmentToDelete.name}" and associated sections removed.`,
        errorTitle: 'Delete Blocked',
      }),
      onSettled: () => {
        setDepartmentToDelete(null);
      },
    });
  };

  const getSelectedYear = (deptId: string, duration: number) =>
    Math.min(Math.max(selectedYearByDept[deptId] || 1, 1), Math.max(duration, 1));

  const getSemestersForYear = (year: number) => [
    `Semester ${2 * year - 1}`,
    `Semester ${2 * year}`,
  ];

  const getSelectedSemester = (deptId: string, duration: number) => {
    const yr = getSelectedYear(deptId, duration);
    const sems = getSemestersForYear(yr);
    const current = selectedSemByDept[deptId];
    return current && sems.includes(current) ? current : sems[0];
  };

  // Semester-wise Class Teacher assignment handler (isolated per course + semester)
  const assignCourseClassTeacher = async (
    dept: {
      id: string;
      name: string;
      sections: Array<{ id: string; name: string; assignedTeacher?: string; assignedTeacherId?: string }>;
    },
    semesterName: string,
    selectedTeacherId: string
  ) => {
    const cleanSem = semesterName.trim();
    const isUnassign = !selectedTeacherId || selectedTeacherId === '__unassign__';
    const matchedTeacher = isUnassign
      ? undefined
      : activeTeachers.find((t) => t.id === selectedTeacherId || t.name === selectedTeacherId);

    if (!isUnassign && !matchedTeacher) {
      toast({
        title: 'Teacher Not Eligible',
        description: 'Only active faculty members can be assigned as a semester Class Teacher.',
        variant: 'destructive',
      });
      return;
    }

    const existingSection = dept.sections.find(
      (s) => s.name.trim().toLowerCase() === cleanSem.toLowerCase()
    );
    const currentAssignedId =
      existingSection?.assignedTeacherId ||
      activeTeachers.find((t) => t.name === existingSection?.assignedTeacher)?.id ||
      '';

    // Prevent redundant/duplicate assignment updates for the same semester
    if ((isUnassign && !existingSection?.assignedTeacher) || (!isUnassign && matchedTeacher && currentAssignedId === matchedTeacher.id)) {
      return;
    }

    setAssigningTeacherKey(`${dept.id}:${cleanSem}`);
    try {
      const nextTeacherName = matchedTeacher ? matchedTeacher.name : null;
      const nextTeacherId = matchedTeacher ? matchedTeacher.id : null;

      // Check existing section row directly in DB to prevent duplicate rows per semester
      const { data: dbSections } = await supabase
        .from('sections')
        .select('id, name')
        .eq('department_id', dept.id);

      const matchingDbSections = (dbSections || []).filter(
        (s: any) => String(s.name || '').trim().toLowerCase() === cleanSem.toLowerCase()
      );
      const targetSectionId = existingSection?.id || matchingDbSections[0]?.id;

      if (targetSectionId) {
        const { error: assignError } = await supabase
          .from('sections')
          .update({
            assigned_teacher_name: nextTeacherName,
            assigned_teacher_id: nextTeacherId,
          })
          .eq('id', targetSectionId);
        if (assignError) throw assignError;
      } else if (matchedTeacher) {
        const { error: insertError } = await supabase
          .from('sections')
          .insert({
            department_id: dept.id,
            name: cleanSem,
            assigned_teacher_name: nextTeacherName,
            assigned_teacher_id: nextTeacherId,
            capacity: 60,
          });
        if (insertError) throw insertError;
      }

      // Update class_teacher_of ONLY for this specific course + semester
      const targetLabel = `${dept.name} (${cleanSem})`;
      const targetLow = targetLabel.trim().toLowerCase();

      await Promise.all(
        teachers.map(async (t) => {
          const prefs = (t.preferences && typeof t.preferences === 'object')
            ? (t.preferences as Record<string, any>)
            : {};
          const prevCourseList: string[] = Array.isArray(prefs.class_teacher_of) ? prefs.class_teacher_of : [];
          const filtered = prevCourseList.filter((ct) => String(ct || '').trim().toLowerCase() !== targetLow);

          if (matchedTeacher && t.id === matchedTeacher.id) {
            await (supabase.from('profiles') as any)
              .update({
                preferences: {
                  ...prefs,
                  role_designation: 'Class Teacher',
                  class_teacher_of: Array.from(new Set([...filtered, targetLabel])),
                },
              })
              .eq('id', t.id);
          } else if (filtered.length !== prevCourseList.length) {
            await (supabase.from('profiles') as any)
              .update({
                preferences: {
                  ...prefs,
                  class_teacher_of: filtered,
                },
              })
              .eq('id', t.id);
          }
        })
      );

      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.departments.all }),
        queryClient.invalidateQueries({ queryKey: queryKeys.teachers.all }),
      ]);
      await refetch();

      toast({
        title: matchedTeacher ? 'Semester Class Teacher Assigned' : 'Semester Class Teacher Cleared',
        description: matchedTeacher
          ? `${matchedTeacher.name} assigned as Class Teacher for ${dept.name} (${cleanSem}).`
          : `Class Teacher assignment cleared for ${dept.name} (${cleanSem}).`,
      });
    } catch (err: any) {
      toast({
        title: 'Assignment Failed',
        description: err.message || 'Unable to update Class Teacher assignment',
        variant: 'destructive',
      });
    } finally {
      setAssigningTeacherKey(null);
    }
  };

  const handleAddSubject = async (deptId: string, duration: number) => {
    const raw = (newSubjectByDept[deptId] || '').trim();
    if (!raw) return;
    const semLabel = getSelectedSemester(deptId, duration);
    const deptSemMap = semesterSubjects[deptId] || {};
    const currentSemSubjects = deptSemMap[semLabel] || [];
    if (currentSemSubjects.some((s) => s.toLowerCase() === raw.toLowerCase())) {
      toast({ title: 'Subject already assigned to this semester', variant: 'destructive' });
      return;
    }
    const nextSemMap: SemesterSubjectsMap = {
      ...semesterSubjects,
      [deptId]: {
        ...deptSemMap,
        [semLabel]: [...currentSemSubjects, raw],
      },
    };
    setSavingSubjectsDept(deptId);
    try {
      await departmentSubjectsService.saveAllSemesterSubjects(nextSemMap);
      setSemesterSubjects(nextSemMap);
      const updatedFlat = await departmentSubjectsService.getAll();
      setDeptSubjects(updatedFlat);
      setNewSubjectByDept((prev) => ({ ...prev, [deptId]: '' }));
      toast({ title: 'Subject Assigned', description: `"${raw}" saved to ${semLabel} in Supabase.` });
    } catch (err: any) {
      toast({ title: 'Failed to save subject', description: err?.message || 'Permission or network error', variant: 'destructive' });
    } finally {
      setSavingSubjectsDept(null);
    }
  };

  const handleRemoveSubject = async (deptId: string, semesterLabel: string, subject: string) => {
    const deptSemMap = semesterSubjects[deptId] || {};
    const currentSemSubjects = deptSemMap[semesterLabel] || [];
    const nextSemMap: SemesterSubjectsMap = {
      ...semesterSubjects,
      [deptId]: {
        ...deptSemMap,
        [semesterLabel]: currentSemSubjects.filter((s) => s !== subject),
      },
    };
    setSavingSubjectsDept(deptId);
    try {
      await departmentSubjectsService.saveAllSemesterSubjects(nextSemMap);
      setSemesterSubjects(nextSemMap);
      const updatedFlat = await departmentSubjectsService.getAll();
      setDeptSubjects(updatedFlat);
      toast({ title: 'Subject Removed', description: `"${subject}" removed from ${semesterLabel}.` });
    } catch (err: any) {
      toast({ title: 'Failed to remove subject', description: err?.message, variant: 'destructive' });
    } finally {
      setSavingSubjectsDept(null);
    }
  };

  const filteredDepartments = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();
    return departments.filter((d) => {
      const matchesDuration = durationFilter === 'all' || String(d.duration) === durationFilter;
      if (!matchesDuration) return false;
      if (!query) return true;
      const nameMatch = String(d.name || '').toLowerCase().includes(query);
      const codeMatch = String(d.code || '').toLowerCase().includes(query);
      return nameMatch || codeMatch;
    });
  }, [departments, searchTerm, durationFilter]);

  const totalSections = departments.reduce((sum, d) => sum + Math.max(d.sections.length, d.duration * 2), 0);
  const assignedCount = departments.reduce((sum, d) => sum + d.sections.filter(s => !!s.assignedTeacher).length, 0);

  // Keep academic details hidden by default; clear selection if filtered out
  useEffect(() => {
    if (expandedDeptId && !filteredDepartments.some((d) => d.id === expandedDeptId)) {
      setExpandedDeptId(null);
    }
  }, [filteredDepartments, expandedDeptId]);

  const getProgramIcon = (name: string) => {
    const low = name.toLowerCase();
    if (low.includes('cardiac') || low.includes('heart') || low.includes('ecg')) return HeartPulse;
    if (low.includes('nurs')) return Stethoscope;
    if (low.includes('lab') || low.includes('mlt') || low.includes('patholog') || low.includes('microbio')) return Microscope;
    if (low.includes('radiol') || low.includes('imaging') || low.includes('scan') || low.includes('mri')) return Activity;
    if (low.includes('pharma')) return Pill;
    if (low.includes('opto') || low.includes('eye') || low.includes('vision')) return Eye;
    if (low.includes('neuro') || low.includes('psych')) return Brain;
    if (low.includes('ai') || low.includes('ds') || low.includes('computer') || low.includes('tech') || low.includes('it')) return Cpu;
    if (low.includes('stat') || low.includes('math') || low.includes('data')) return BarChart3;
    if (low.includes('commerc') || low.includes('bba') || low.includes('mba') || low.includes('manage') || low.includes('account')) return Briefcase;
    if (low.includes('english') || low.includes('tamil') || low.includes('lang') || low.includes('b.a')) return Languages;
    if (low.includes('physic') || low.includes('chem') || low.includes('bio') || low.includes('science')) return Atom;
    if (low.includes('dialysis') || low.includes('physio') || low.includes('health') || low.includes('med')) return FlaskConical;
    return BookOpen;
  };

  return (
    <div className="space-y-5 min-w-0 max-w-full pb-8">
      {/* 1. Hero Banner (matches reference layout in active #0B2340 · #1E56A0 · #7EB5E4 · #E6F0FA theme) */}
      <div className="relative overflow-hidden rounded-2xl border border-[#7EB5E4]/45 bg-gradient-to-r from-white via-[#E6F0FA]/65 to-[#7EB5E4]/25 px-5 py-5 sm:px-7 sm:py-6 shadow-xs">
        {/* Subtle campus silhouette & abstract curves SVG */}
        <svg
          aria-hidden="true"
          viewBox="0 0 600 180"
          preserveAspectRatio="xMaxYMid slice"
          className="pointer-events-none absolute right-0 top-0 h-full w-full sm:w-[62%] opacity-90"
        >
          <path d="M120 180 C240 60, 400 140, 600 20 L600 180 Z" fill="#7EB5E4" fillOpacity="0.18" />
          <path d="M220 180 C340 90, 460 150, 600 65 L600 180 Z" fill="#1E56A0" fillOpacity="0.1" />
          <g transform="translate(305, 36)" fill="none" stroke="#0B2340" strokeOpacity="0.16" strokeWidth="1.6" strokeLinejoin="round">
            <path d="M30 48 L120 14 L210 48 Z" fill="#E6F0FA" fillOpacity="0.7" />
            <rect x="44" y="48" width="152" height="10" rx="2" fill="#7EB5E4" fillOpacity="0.3" />
            <rect x="54" y="58" width="14" height="62" />
            <rect x="86" y="58" width="14" height="62" />
            <rect x="118" y="58" width="14" height="62" />
            <rect x="150" y="58" width="14" height="62" />
            <rect x="176" y="58" width="14" height="62" />
            <rect x="34" y="120" width="172" height="12" rx="2" fill="#0B2340" fillOpacity="0.08" />
            <circle cx="120" cy="34" r="6" fill="#1E56A0" fillOpacity="0.25" />
          </g>
        </svg>

        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <div className="flex h-12 w-12 sm:h-14 sm:w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#0B2340] to-[#1E56A0] text-[#E6F0FA] shadow-md">
              <GraduationCap className="h-6 w-6 sm:h-7 sm:w-7" />
            </div>
            <div className="min-w-0">
              <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-[#0B2340] truncate">
                Department & Course Management
              </h1>
              <p className="text-xs sm:text-sm text-[#0B2340]/70 mt-0.5">
                Manage the college's academic structure with ease
              </p>
            </div>
          </div>

          <Dialog open={isCreateOpen} onOpenChange={setIsCreateOpen}>
            <DialogTrigger asChild>
              <Button className="shrink-0 flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#0B2340] to-[#1E56A0] hover:opacity-95 text-[#E6F0FA] font-semibold px-5 h-10 shadow-sm border-0">
                <Plus className="w-4 h-4" />
                Add Department / Course
              </Button>
            </DialogTrigger>
            <DialogContent className="max-w-md">
              <DialogHeader>
                <DialogTitle>Add New Department</DialogTitle>
                <DialogDescription>
                  Enter a new department name and configure its duration.
                </DialogDescription>
              </DialogHeader>

              <form onSubmit={handleCreateSubmit} className="space-y-4 py-2">
                <div className="space-y-1">
                  <Label htmlFor="create-name">Department Name *</Label>
                  <Input
                    id="create-name"
                    placeholder="Enter new department name"
                    {...createForm.register('name')}
                  />
                  {createForm.formState.errors.name && (
                    <p className="text-xs text-destructive">{createForm.formState.errors.name.message}</p>
                  )}
                </div>

                <div className="space-y-1">
                  <Label htmlFor="create-duration">Duration (Years)</Label>
                  <Select 
                    value={createForm.watch('duration').toString()} 
                    onValueChange={(value) => createForm.setValue('duration', parseInt(value))}
                  >
                    <SelectTrigger id="create-duration">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {[1, 2, 3, 4, 5, 6].map(year => (
                        <SelectItem key={year} value={year.toString()}>{year} Year{year > 1 ? 's' : ''}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <Button type="submit" disabled={createMutation.isPending} className="w-full mt-2">
                  {createMutation.isPending ? 'Saving to Database...' : 'Save & Initialize Department'}
                </Button>
              </form>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      {/* 2. KPI Metrics Strip (4 clean cards with curved SVG corner accent) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
        {[
          {
            label: 'Programs',
            value: isLoading ? '…' : departments.length,
            icon: BookOpen,
            iconBg: 'bg-[#E6F0FA] text-[#0B2340]',
            waveColor: '#7EB5E4',
          },
          {
            label: 'Semesters',
            value: isLoading ? '…' : totalSections,
            icon: GraduationCap,
            iconBg: 'bg-[#1E56A0]/15 text-[#1E56A0]',
            waveColor: '#1E56A0',
          },
          {
            label: 'Faculty',
            value: isLoading ? '…' : assignedCount,
            icon: Users,
            iconBg: 'bg-[#0B2340]/10 text-[#0B2340]',
            waveColor: '#0B2340',
          },
          {
            label: 'Academic Structure',
            value: 'Active',
            icon: CheckCircle,
            iconBg: 'bg-[#1E56A0] text-white',
            waveColor: '#7EB5E4',
          },
        ].map((metric) => {
          const Icon = metric.icon;
          return (
            <Card
              key={metric.label}
              className="group relative overflow-hidden rounded-2xl border border-[#7EB5E4]/35 bg-white shadow-2xs transition-all duration-300 hover:-translate-y-1 hover:border-[#1E56A0]/55 hover:shadow-md"
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 180 90"
                className="pointer-events-none absolute -bottom-2 -right-2 h-20 w-36 opacity-25"
              >
                <path d="M20 90 C60 40, 120 75, 180 15 L180 90 Z" fill={metric.waveColor} />
              </svg>
              <CardContent className="relative z-10 flex items-center gap-3.5 p-4 sm:p-5">
                <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition-transform duration-300 group-hover:scale-110 ${metric.iconBg}`}>
                  <Icon className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <p className="text-xl sm:text-2xl font-extrabold tracking-tight text-[#0B2340] leading-tight">
                    {metric.value}
                  </p>
                  <p className="text-xs font-medium text-[#0B2340]/65 truncate mt-0.5">
                    {metric.label}
                  </p>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* 3. Programs Selector Panel (with search + duration filter + 3-col cards) */}
      <Card className="rounded-2xl border border-[#7EB5E4]/35 bg-white/95 backdrop-blur-xs shadow-2xs overflow-hidden">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 px-5 py-4 border-b border-[#E6F0FA]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#0B2340] text-[#E6F0FA]">
              <LayoutGrid className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-[#0B2340] leading-tight">Programs</h2>
              <p className="text-xs text-[#0B2340]/65 mt-0.5">
                Select a program to manage its academic details
              </p>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 w-full md:w-auto">
            <div className="relative flex-1 sm:w-60">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#0B2340]/50" />
              <Input
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search programs..."
                className="h-9 pl-9 pr-8 rounded-xl border-[#7EB5E4]/50 bg-[#F7F4EE] text-sm focus-visible:ring-[#1E56A0]"
              />
              {searchTerm && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => setSearchTerm('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#0B2340]/50 hover:text-[#0B2340]"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <Select value={durationFilter} onValueChange={setDurationFilter}>
              <SelectTrigger className="h-9 w-full sm:w-40 rounded-xl border-[#7EB5E4]/50 bg-[#F7F4EE] text-xs font-medium">
                <SelectValue placeholder="All Durations" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Durations</SelectItem>
                <SelectItem value="1">1 Year (2 Semesters)</SelectItem>
                <SelectItem value="2">2 Years (4 Semesters)</SelectItem>
                <SelectItem value="3">3 Years (6 Semesters)</SelectItem>
                <SelectItem value="4">4 Years (8 Semesters)</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        {!isLoading && filteredDepartments.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 p-5 bg-slate-50/40">
            {filteredDepartments.map((dept) => {
              const Icon = getProgramIcon(dept.name);
              const isExpanded = expandedDeptId === dept.id;
              const durationYears = Math.max(dept.duration || 1, 1);
              return (
                <button
                  key={dept.id}
                  type="button"
                  onClick={() => {
                    const nextId = isExpanded ? null : dept.id;
                    setExpandedDeptId(nextId);
                    if (nextId) {
                      window.setTimeout(() => {
                        const el = document.getElementById(`dept-panel-${dept.id}`);
                        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                      }, 50);
                    }
                  }}
                  className={`group flex flex-col justify-between rounded-xl border bg-white p-5 text-left transition-all duration-200 ease-out ${
                    isExpanded
                      ? 'border-[#1E56A0] shadow-[0_8px_24px_-10px_rgba(30, 86, 160,0.28)] ring-1 ring-[#1E56A0]/25'
                      : 'border-slate-200/85 hover:border-[#1E56A0]/55 hover:-translate-y-0.5 hover:shadow-[0_10px_24px_-12px_rgba(11, 35, 64,0.16)]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div
                        className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border transition-all duration-200 group-hover:scale-105 ${
                          isExpanded
                            ? 'bg-[#0B2340] border-[#0B2340] text-[#E6F0FA]'
                            : 'bg-[#E6F0FA]/55 border-[#7EB5E4]/45 text-[#1E56A0] group-hover:bg-[#E6F0FA]'
                        }`}
                      >
                        <Icon className="h-5 w-5" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-[14.5px] font-bold text-[#0B2340] leading-snug truncate">
                          {dept.name}
                        </p>
                        {dept.code && (
                          <span className="inline-block mt-0.5 font-mono text-[10.5px] text-slate-500 uppercase tracking-wide">
                            {dept.code}
                          </span>
                        )}
                      </div>
                    </div>

                    <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200/80 bg-emerald-50 px-2.5 py-0.5 text-[10.5px] font-semibold text-emerald-700 shrink-0">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                      Active
                    </span>
                  </div>

                  <div className="mt-5 pt-3.5 border-t border-slate-100 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2 text-xs font-medium text-slate-600">
                      <Clock className="h-3.5 w-3.5 text-[#1E56A0]/80 shrink-0" />
                      <span>
                        {durationYears} Year{durationYears > 1 ? 's' : ''}
                      </span>
                      <span className="text-slate-300">•</span>
                      <span>{durationYears * 2} Semesters</span>
                    </div>

                    <span
                      className={`inline-flex items-center gap-1 text-xs font-semibold transition-all duration-200 ${
                        isExpanded
                          ? 'text-[#1E56A0]'
                          : 'text-[#0B2340]/65 group-hover:text-[#1E56A0]'
                      }`}
                    >
                      <span>{isExpanded ? 'Hide' : 'View'}</span>
                      <ArrowRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </Card>

      {/* 4. Progressive Disclosure Accordion List */}
      <DataState
        isLoading={isLoading}
        isError={isError}
        error={error}
        isEmpty={filteredDepartments.length === 0}
        onRetry={() => refetch()}
        emptyTitle={searchTerm.trim() || durationFilter !== 'all' ? 'No matching departments or programs found' : 'No departments configured'}
        emptyDescription={searchTerm.trim() || durationFilter !== 'all' ? 'No courses matching your current search/filter criteria were found.' : 'Click "Add Department" to register college programs.'}
        emptyAction={{
          label: 'Add Department',
          onClick: () => setIsCreateOpen(true),
        }}
      >
        <div className="space-y-3.5">
          {filteredDepartments
            .filter((department) => department.id === expandedDeptId)
            .map((department) => {
            const ProgramIcon = getProgramIcon(department.name);
            const durationYears = Math.max(department.duration || 1, 1);
            const selectedYear = getSelectedYear(department.id, durationYears);
            const semestersForSelectedYear = getSemestersForYear(selectedYear);
            const selectedSemester = getSelectedSemester(department.id, durationYears);
            const isExpanded = expandedDeptId === department.id;

            return (
              <Card
                id={`dept-panel-${department.id}`}
                key={department.id}
                className={`rounded-2xl border bg-white shadow-2xs overflow-hidden transition-all duration-200 ${
                  isExpanded ? 'border-[#1E56A0]/55 shadow-sm' : 'border-[#7EB5E4]/35 hover:border-[#1E56A0]/45'
                }`}
              >
                {/* Accordion Header */}
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => setExpandedDeptId(isExpanded ? null : department.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setExpandedDeptId(isExpanded ? null : department.id);
                    }
                  }}
                  className={`flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 px-5 py-4 cursor-pointer transition-colors ${
                    isExpanded ? 'bg-[#E6F0FA]/40 border-b border-[#7EB5E4]/30' : 'hover:bg-[#E6F0FA]/20'
                  }`}
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-colors ${isExpanded ? 'bg-[#0B2340] text-[#E6F0FA]' : 'bg-[#E6F0FA] text-[#1E56A0]'}`}>
                      <ProgramIcon className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-bold text-[#0B2340] truncate">{department.name}</h3>
                        {department.code && (
                          <Badge variant="outline" className="font-mono text-[10px] border-[#7EB5E4]/60 text-[#0B2340]">
                            {department.code}
                          </Badge>
                        )}
                      </div>
                      <p className="text-xs text-[#0B2340]/65 mt-0.5">
                        {isExpanded
                          ? 'Academic structure for this program'
                          : `${durationYears} Year${durationYears > 1 ? 's' : ''} | ${durationYears * 2} Semesters`}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0" onClick={(e) => e.stopPropagation()}>
                    <Badge className="bg-[#E6F0FA] text-[#0B2340] border border-[#7EB5E4]/70 text-[11px] font-bold hover:bg-[#E6F0FA]">
                      {durationYears * 2} Semesters
                    </Badge>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 rounded-lg text-[#0B2340]/70 hover:bg-[#E6F0FA] hover:text-[#0B2340]"
                      onClick={() => {
                        editForm.reset({
                          id: department.id,
                          name: department.name,
                          duration: department.duration,
                          code: department.code || '',
                        });
                        setIsEditOpen(true);
                      }}
                      title="Edit Department"
                    >
                      <Edit className="w-4 h-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 rounded-lg text-destructive/80 hover:bg-destructive/10 hover:text-destructive"
                      onClick={() => setDepartmentToDelete({ id: department.id, name: department.name })}
                      title="Delete Department"
                    >
                      <Trash2 className="w-4 h-4" />
                    </Button>
                    <button
                      type="button"
                      aria-label={isExpanded ? 'Collapse program' : 'Expand program'}
                      onClick={() => setExpandedDeptId(isExpanded ? null : department.id)}
                      className="flex h-8 w-8 items-center justify-center rounded-lg text-[#0B2340]/70 hover:bg-[#E6F0FA]"
                    >
                      {isExpanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                {/* Expanded Progressive Disclosure Panel */}
                {isExpanded && (
                  <CardContent className="p-4 sm:p-5 space-y-4">
                    {(() => {
                      const deptContact = resolveDepartmentContact(instContacts, department.name);
                      if (!deptContact) return null;
                      const telHref = formatTelHref(deptContact.mobile);
                      const mailHref = formatMailtoHref(deptContact.email);
                      return (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#7EB5E4]/40 bg-[#E6F0FA]/35 px-3.5 py-2 text-xs">
                          <span className="font-semibold text-[#0B2340]">
                            {deptContact.officeName || `${department.name} Office`}
                          </span>
                          <div className="flex flex-wrap items-center gap-4">
                            {deptContact.mobile && telHref && (
                              <a href={telHref} className="inline-flex items-center gap-1 text-[#1E56A0] hover:underline font-medium">
                                <Phone className="h-3.5 w-3.5" />
                                {deptContact.mobile}
                              </a>
                            )}
                            {deptContact.email && mailHref && (
                              <a href={mailHref} className="inline-flex items-center gap-1 text-[#1E56A0] hover:underline font-medium">
                                <Mail className="h-3.5 w-3.5" />
                                {deptContact.email}
                              </a>
                            )}
                          </div>
                        </div>
                      );
                    })()}

                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
                      {/* Left 8 cols: Year Tabs + Semester Cards */}
                      <div className="lg:col-span-8 space-y-3.5">
                        {/* Year Pill Switcher */}
                        <div className="flex flex-wrap items-center gap-2">
                          {Array.from({ length: durationYears }, (_, idx) => idx + 1).map((yr) => {
                            const active = selectedYear === yr;
                            return (
                              <button
                                key={yr}
                                type="button"
                                onClick={() => {
                                  setSelectedYearByDept((prev) => ({ ...prev, [department.id]: yr }));
                                  setSelectedSemByDept((prev) => ({ ...prev, [department.id]: `Semester ${2 * yr - 1}` }));
                                }}
                                className={`inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-xs font-bold transition-all ${
                                  active
                                    ? 'bg-gradient-to-r from-[#0B2340] to-[#1E56A0] text-[#E6F0FA] shadow-xs'
                                    : 'bg-[#E6F0FA]/60 text-[#0B2340] border border-[#7EB5E4]/50 hover:bg-[#E6F0FA]'
                                }`}
                              >
                                <span>Year {yr}</span>
                                <span className={`inline-flex h-4 min-w-[16px] items-center justify-center rounded-full px-1 text-[10px] ${active ? 'bg-white/20 text-white' : 'bg-white text-[#0B2340]'}`}>
                                  2
                                </span>
                              </button>
                            );
                          })}
                        </div>

                        {/* Semester Cards for Selected Year */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {semestersForSelectedYear.map((semLabel) => {
                            const sec = department.sections.find(
                              (s) => s.name.trim().toLowerCase() === semLabel.toLowerCase()
                            );
                            const semClassTeacherName = sec?.assignedTeacher;
                            const semSubjs = semesterSubjects[department.id]?.[semLabel] || [];
                            const isSelected = selectedSemester === semLabel;
                            const semCount = department.semesterCounts?.[semLabel] ?? sec?.currentStudents ?? 0;
                            const matchedTeacher = sec?.assignedTeacherId
                              ? activeTeachers.find((t) => t.id === sec.assignedTeacherId)
                              : semClassTeacherName
                              ? activeTeachers.find((t) => t.name === semClassTeacherName)
                              : undefined;
                            const semTeacherValue = matchedTeacher?.id || sec?.assignedTeacherId || '';
                            const semSelectId = `sem-teacher-${department.id}-${semLabel.replace(/\s+/g, '-').toLowerCase()}`;

                            return (
                              <div
                                key={semLabel}
                                onClick={() =>
                                  setSelectedSemByDept((prev) => ({ ...prev, [department.id]: semLabel }))
                                }
                                className={`rounded-xl border p-3.5 space-y-2.5 text-xs cursor-pointer transition-all ${
                                  isSelected
                                    ? 'border-[#1E56A0] bg-[#E6F0FA]/40 ring-1 ring-[#1E56A0]/25 shadow-xs'
                                    : 'border-[#7EB5E4]/35 bg-[#F7F4EE] hover:border-[#1E56A0]/50'
                                }`}
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <div>
                                    <p className="text-sm font-bold text-[#0B2340]">{semLabel}</p>
                                    <p className="text-[11px] text-[#0B2340]/65 mt-0.5">
                                      {semSubjs.length} {semSubjs.length === 1 ? 'Subject' : 'Subjects'} · {semCount} {semCount === 1 ? 'Student' : 'Students'}
                                    </p>
                                  </div>
                                  <span className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${isSelected ? 'bg-[#1E56A0] text-white' : 'bg-white text-[#0B2340] border border-[#7EB5E4]/50'}`}>
                                    <ArrowRight className="h-3.5 w-3.5" />
                                  </span>
                                </div>

                                <div className="space-y-1.5" onClick={(e) => e.stopPropagation()}>
                                  <div className="text-[11px]">
                                    {semClassTeacherName ? (
                                      <Badge
                                        variant="outline"
                                        className="text-[10px] bg-emerald-50 text-emerald-700 border-emerald-200 max-w-full truncate"
                                      >
                                        Class Teacher:{' '}
                                        {matchedTeacher
                                          ? formatEmployeeLabel(resolveEmployeeId(matchedTeacher), matchedTeacher.name)
                                          : semClassTeacherName}
                                      </Badge>
                                    ) : (
                                      <span className="text-[#0B2340]/55 italic">No Class Teacher assigned</span>
                                    )}
                                  </div>
                                  <Select
                                    disabled={assigningTeacherKey === `${department.id}:${semLabel}`}
                                    value={semTeacherValue}
                                    onValueChange={(teacherId) =>
                                      assignCourseClassTeacher(department, semLabel, teacherId)
                                    }
                                  >
                                    <SelectTrigger
                                      id={semSelectId}
                                      aria-label={`Assign Class Teacher for ${department.name} ${semLabel}`}
                                      className="h-8 text-[11px] bg-white border-[#7EB5E4]/50"
                                    >
                                      <SelectValue placeholder={`Assign ${semLabel} Class Teacher...`} />
                                    </SelectTrigger>
                                    <SelectContent>
                                      <SelectItem value="__unassign__">Unassigned</SelectItem>
                                      {activeTeachers.map((teacher) => (
                                        <SelectItem key={teacher.id} value={teacher.id}>
                                          {formatEmployeeLabel(resolveEmployeeId(teacher), teacher.name)}
                                        </SelectItem>
                                      ))}
                                    </SelectContent>
                                  </Select>
                                </div>

                                <div className="pt-2 border-t border-[#7EB5E4]/30">
                                  <div className="text-[10px] font-bold text-[#0B2340]/60 uppercase tracking-wider mb-1.5">
                                    Subjects ({semSubjs.length})
                                  </div>
                                  {semSubjs.length === 0 ? (
                                    <span className="text-[11px] text-[#0B2340]/50 italic">
                                      No subjects assigned
                                    </span>
                                  ) : (
                                    <div className="flex flex-wrap gap-1.5">
                                      {semSubjs.map((subj) => (
                                        <Badge
                                          key={subj}
                                          variant="secondary"
                                          className="text-[11px] gap-1 py-0.5 px-2 bg-white border border-[#7EB5E4]/50 text-[#0B2340]"
                                        >
                                          <span>{subj}</span>
                                          <button
                                            type="button"
                                            disabled={savingSubjectsDept === department.id}
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              void handleRemoveSubject(department.id, semLabel, subj);
                                            }}
                                            className="text-[#0B2340]/50 hover:text-destructive"
                                            title={`Remove ${subj} from ${semLabel}`}
                                          >
                                            <X className="w-3 h-3" />
                                          </button>
                                        </Badge>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>

                      {/* Right 4 cols: Decorative Academic Quick-Add Subject Card */}
                      <div className="lg:col-span-4 relative overflow-hidden rounded-xl border border-[#7EB5E4]/45 bg-gradient-to-br from-[#E6F0FA]/75 via-[#F7F4EE] to-[#7EB5E4]/25 p-4 flex flex-col justify-between gap-3">
                        <svg
                          aria-hidden="true"
                          viewBox="0 0 180 120"
                          className="pointer-events-none absolute -right-4 -top-2 h-28 w-40 opacity-30"
                        >
                          <path d="M20 80 L90 48 L160 80 L90 112 Z" fill="#0B2340" fillOpacity="0.18" />
                          <path d="M20 62 L90 30 L160 62 L90 94 Z" fill="#1E56A0" fillOpacity="0.22" />
                          <path d="M20 44 L90 12 L160 44 L90 76 Z" fill="#7EB5E4" fillOpacity="0.45" />
                        </svg>

                        <div className="relative z-10 space-y-1">
                          <div className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-white/90 text-[#1E56A0] shadow-2xs border border-[#7EB5E4]/40">
                            <BookOpen className="h-4 w-4" />
                          </div>
                          <h4 className="text-sm font-bold text-[#0B2340]">Quick Add Subject</h4>
                          <p className="text-[11px] text-[#0B2340]/70">
                            Assign a new subject directly to <span className="font-semibold text-[#0B2340]">{selectedSemester}</span>
                          </p>
                        </div>

                        <div className="relative z-10 space-y-2">
                          <Input
                            value={newSubjectByDept[department.id] || ''}
                            onChange={(e) =>
                              setNewSubjectByDept((prev) => ({ ...prev, [department.id]: e.target.value }))
                            }
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                void handleAddSubject(department.id, durationYears);
                              }
                            }}
                            placeholder={`Subject for ${selectedSemester}...`}
                            className="h-9 text-xs bg-white border-[#7EB5E4]/60 rounded-xl"
                          />
                          <Button
                            type="button"
                            size="sm"
                            disabled={
                              savingSubjectsDept === department.id ||
                              !(newSubjectByDept[department.id] || '').trim()
                            }
                            onClick={() => handleAddSubject(department.id, durationYears)}
                            className="w-full h-9 rounded-xl text-xs font-bold bg-[#0B2340] hover:bg-[#1E56A0] text-[#E6F0FA]"
                          >
                            <Plus className="w-3.5 h-3.5 mr-1.5" />
                            Add Subject
                          </Button>
                        </div>
                      </div>
                    </div>
                  </CardContent>
                )}
              </Card>
            );
          })}
        </div>
      </DataState>

      {/* Edit Department Dialog */}
      <Dialog open={isEditOpen} onOpenChange={setIsEditOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit Department Details</DialogTitle>
            <DialogDescription>
              Update course name and institutional program duration
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleEditSubmit} className="space-y-4 py-2">
            <div className="space-y-1">
              <Label htmlFor="edit-name">Department Name *</Label>
              <Input
                id="edit-name"
                {...editForm.register('name')}
              />
              {editForm.formState.errors.name && (
                <p className="text-xs text-destructive">{editForm.formState.errors.name.message}</p>
              )}
            </div>

            <div className="space-y-1">
              <Label htmlFor="edit-duration">Duration (Years)</Label>
              <Select 
                value={editForm.watch('duration').toString()} 
                onValueChange={(value) => editForm.setValue('duration', parseInt(value))}
              >
                <SelectTrigger id="edit-duration">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {[1, 2, 3, 4, 5, 6].map(year => (
                    <SelectItem key={year} value={year.toString()}>{year} Year{year > 1 ? 's' : ''}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <Button type="submit" disabled={updateMutation.isPending} className="w-full">
              {updateMutation.isPending ? 'Saving Changes...' : 'Save Changes'}
            </Button>
          </form>
        </DialogContent>
      </Dialog>

      {/* Standardized Confirm Delete Dialog */}
      <ConfirmDeleteDialog
        open={Boolean(departmentToDelete)}
        onOpenChange={(open) => !open && setDepartmentToDelete(null)}
        itemName={departmentToDelete?.name}
        isDeleting={deleteMutation.isPending}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
