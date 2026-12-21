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
import { Plus, Edit, Trash2, Building, Clock, Users, BookOpen, GraduationCap, CheckCircle, Search, X, Phone, Mail } from 'lucide-react';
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

    createMutation.mutate({ ...values, name: trimmedName } as any, {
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

  return (
    <div className="space-y-6 min-w-0 max-w-full">
      {/* Header & Add Button */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Department & Course Management</h1>
          <p className="text-muted-foreground text-sm">
            Manage the college's 9 official vocational programs, academic sections, and clinical faculty
          </p>
        </div>

        <Dialog open={isCreateOpen} onOpenChange={setIsCreateOpen}>
          <DialogTrigger asChild>
            <Button className="flex items-center gap-2">
              <Plus className="w-4 h-4" />
              Add Department / Course
            </Button>
          </DialogTrigger>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>Add New Department</DialogTitle>
              <DialogDescription>
                Enter a new department name and configure its duration and semesters.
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

              <div className="grid grid-cols-2 gap-4">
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

                <div className="space-y-1">
                  <Label htmlFor="create-sections">Semester</Label>
                  <Select 
                    value={createForm.watch('sectionsCount').toString()} 
                    onValueChange={(value) => createForm.setValue('sectionsCount', parseInt(value))}
                  >
                    <SelectTrigger id="create-sections">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {Array.from({ length: 6 }, (_, i) => i + 1).map(count => (
                        <SelectItem key={count} value={count.toString()}>{count} Semester{count > 1 ? 's' : ''}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <Button type="submit" disabled={createMutation.isPending} className="w-full mt-2">
                {createMutation.isPending ? 'Saving to Database...' : 'Save & Initialize Department'}
              </Button>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      {/* Metrics Overview Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <Card>
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs text-muted-foreground font-medium">Registered Programs</p>
              <p className="text-2xl font-bold">{isLoading ? '…' : departments.length}</p>
            </div>
            <GraduationCap className="w-8 h-8 text-primary opacity-80" />
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs text-muted-foreground font-medium">Active Semesters</p>
              <p className="text-2xl font-bold">{isLoading ? '…' : totalSections}</p>
            </div>
            <BookOpen className="w-8 h-8 text-blue-600 opacity-80" />
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs text-muted-foreground font-medium">Assigned Faculty</p>
              <p className="text-2xl font-bold">{isLoading ? '…' : assignedCount}</p>
            </div>
            <Users className="w-8 h-8 text-green-600 opacity-80" />
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs text-muted-foreground font-medium">Supabase Persistence</p>
              <div className="flex items-center gap-1 mt-1 text-green-600 font-semibold text-sm">
                <CheckCircle className="w-4 h-4" /> Real DB
              </div>
            </div>
            <Building className="w-8 h-8 text-indigo-600 opacity-80" />
          </CardContent>
        </Card>
      </div>

      {/* Search & Duration Filter Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search programs and departments..."
            className="pl-9 pr-8"
          />
          {searchTerm && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => setSearchTerm('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
        <Select value={durationFilter} onValueChange={setDurationFilter}>
          <SelectTrigger className="w-full sm:w-44">
            <SelectValue placeholder="Filter by Duration" />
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

      {/* Standardized DataState Wrapper */}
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
        <div className="space-y-6">
          {filteredDepartments.map((department) => {
            const durationYears = Math.max(department.duration || 1, 1);
            const selectedYear = getSelectedYear(department.id, durationYears);
            const semestersForSelectedYear = getSemestersForYear(selectedYear);
            const selectedSemester = getSelectedSemester(department.id, durationYears);
            const activeSection = department.sections.find(
              (s) => s.name.trim().toLowerCase() === selectedSemester.toLowerCase()
            );
            const yearGridCols =
              durationYears === 1
                ? 'grid-cols-1'
                : durationYears === 2
                  ? 'grid-cols-1 md:grid-cols-2'
                  : durationYears === 3
                    ? 'grid-cols-1 md:grid-cols-2 xl:grid-cols-3'
                    : 'grid-cols-1 md:grid-cols-2 xl:grid-cols-4';

            return (
              <Card key={department.id} className="shadow-sm overflow-hidden">
                <CardHeader className="pb-4 border-b bg-muted/20">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center space-x-3">
                      <Building className="w-6 h-6 text-primary shrink-0" />
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <CardTitle className="text-lg">{department.name}</CardTitle>
                          {department.code && (
                            <Badge variant="outline" className="font-mono text-[10px]">
                              {department.code}
                            </Badge>
                          )}
                        </div>
                        <CardDescription className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-1">
                          <span className="flex items-center space-x-1">
                            <Clock className="w-3.5 h-3.5" />
                            <span>{durationYears} Year{durationYears > 1 ? 's' : ''}</span>
                          </span>
                          <span className="flex items-center space-x-1">
                            <BookOpen className="w-3.5 h-3.5" />
                            <span>{durationYears * 2} Semesters</span>
                          </span>
                        </CardDescription>
                      </div>
                    </div>
                    <div className="flex space-x-2 shrink-0">
                      <Button
                        variant="outline"
                        size="sm"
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
                        variant="outline"
                        size="sm"
                        onClick={() => setDepartmentToDelete({ id: department.id, name: department.name })}
                        title="Delete Department"
                      >
                        <Trash2 className="w-4 h-4 text-destructive" />
                      </Button>
                    </div>
                  </div>
                </CardHeader>

                <CardContent className="p-4 sm:p-5 space-y-5">
                  {(() => {
                    const deptContact = resolveDepartmentContact(instContacts, department.name);
                    if (!deptContact) return null;
                    const telHref = formatTelHref(deptContact.mobile);
                    const mailHref = formatMailtoHref(deptContact.email);
                    return (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/20 px-3 py-2 text-xs">
                        <span className="font-semibold text-foreground">
                          {deptContact.officeName || `${department.name} Office`}
                        </span>
                        <div className="flex flex-wrap items-center gap-4">
                          {deptContact.mobile && telHref && (
                            <a href={telHref} className="inline-flex items-center gap-1 text-primary hover:underline font-medium">
                              <Phone className="h-3.5 w-3.5" />
                              {deptContact.mobile}
                            </a>
                          )}
                          {deptContact.email && mailHref && (
                            <a href={mailHref} className="inline-flex items-center gap-1 text-primary hover:underline font-medium">
                              <Mail className="h-3.5 w-3.5" />
                              {deptContact.email}
                            </a>
                          )}
                        </div>
                      </div>
                    );
                  })()}
                  {/* Year & Semester Assignment Toolbar */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 p-3.5 rounded-lg bg-muted/40 border">
                    <div className="space-y-1">
                      <Label className="text-[11px] font-medium text-muted-foreground">1. Select Year</Label>
                      <Select
                        value={String(selectedYear)}
                        onValueChange={(val) => {
                          const yr = Number(val);
                          setSelectedYearByDept((prev) => ({ ...prev, [department.id]: yr }));
                          setSelectedSemByDept((prev) => ({ ...prev, [department.id]: `Semester ${2 * yr - 1}` }));
                        }}
                      >
                        <SelectTrigger className="h-8 text-xs bg-background">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {Array.from({ length: durationYears }, (_, idx) => idx + 1).map((yr) => (
                            <SelectItem key={yr} value={String(yr)}>
                              Year {yr}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-1">
                      <Label className="text-[11px] font-medium text-muted-foreground">2. Select Semester</Label>
                      <Select
                        value={selectedSemester}
                        onValueChange={(val) =>
                          setSelectedSemByDept((prev) => ({ ...prev, [department.id]: val }))
                        }
                      >
                        <SelectTrigger className="h-8 text-xs bg-background">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {semestersForSelectedYear.map((sem) => (
                            <SelectItem key={sem} value={sem}>
                              {sem}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-1">
                      <Label htmlFor={`toolbar-teacher-${department.id}`} className="text-[11px] font-medium text-muted-foreground">
                        3. Class Teacher ({selectedSemester})
                      </Label>
                      <Select
                        disabled={assigningTeacherKey === `${department.id}:${selectedSemester}`}
                        value={(() => {
                          const sec = department.sections.find(
                            (s) => s.name.trim().toLowerCase() === selectedSemester.toLowerCase()
                          );
                          return (
                            sec?.assignedTeacherId ||
                            activeTeachers.find((t) => t.name === sec?.assignedTeacher)?.id ||
                            ''
                          );
                        })()}
                        onValueChange={(teacherId) =>
                          assignCourseClassTeacher(department, selectedSemester, teacherId)
                        }
                      >
                        <SelectTrigger id={`toolbar-teacher-${department.id}`} className="h-8 text-xs bg-background">
                          <SelectValue placeholder={`Assign ${selectedSemester} Class Teacher...`} />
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

                    <div className="space-y-1">
                      <Label className="text-[11px] font-medium text-muted-foreground">
                        4. Add Subject ({selectedSemester})
                      </Label>
                      <div className="flex gap-1.5">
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
                          className="h-8 text-xs bg-background"
                        />
                        <Button
                          type="button"
                          size="sm"
                          disabled={
                            savingSubjectsDept === department.id ||
                            !(newSubjectByDept[department.id] || '').trim()
                          }
                          onClick={() => handleAddSubject(department.id, durationYears)}
                          className="h-8 text-xs px-2.5 shrink-0"
                        >
                          <Plus className="w-3.5 h-3.5 mr-1" />
                          Add
                        </Button>
                      </div>
                    </div>
                  </div>

                  {/* Separate Year Columns (2 Semesters per Year) */}
                  <div className={`grid ${yearGridCols} gap-4`}>
                    {Array.from({ length: durationYears }, (_, idx) => idx + 1).map((yr) => {
                      const yearSemesters = getSemestersForYear(yr);
                      return (
                        <div key={yr} className="border rounded-lg bg-card flex flex-col overflow-hidden">
                          <div className="px-3.5 py-2 bg-muted/50 border-b flex items-center justify-between">
                            <span className="font-semibold text-xs uppercase tracking-wider text-foreground">
                              Year {yr}
                            </span>
                            <span className="text-[11px] text-muted-foreground">2 Semesters</span>
                          </div>
                          <div className="p-3 space-y-3 flex-1">
                            {yearSemesters.map((semLabel) => {
                              const sec = department.sections.find(
                                (s) => s.name.trim().toLowerCase() === semLabel.toLowerCase()
                              );
                              const semClassTeacherName = sec?.assignedTeacher;
                              const semSubjs = semesterSubjects[department.id]?.[semLabel] || [];
                              const isSelected = selectedSemester === semLabel;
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
                                  onClick={() => {
                                    setSelectedYearByDept((prev) => ({ ...prev, [department.id]: yr }));
                                    setSelectedSemByDept((prev) => ({ ...prev, [department.id]: semLabel }));
                                  }}
                                  className={`rounded-md border p-2.5 space-y-2 text-xs cursor-pointer transition-colors ${
                                    isSelected
                                      ? 'border-primary bg-primary/5 ring-1 ring-primary/20'
                                      : 'bg-background hover:bg-muted/30'
                                  }`}
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="font-semibold text-xs">{semLabel}</span>
                                    {(() => {
                                      const semCount = department.semesterCounts?.[semLabel] ?? sec?.currentStudents ?? 0;
                                      return (
                                        <Badge variant="secondary" className="text-[10px]">
                                          {semCount} {semCount === 1 ? 'Student' : 'Students'}
                                        </Badge>
                                      );
                                    })()}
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
                                        <span className="text-muted-foreground italic">No Class Teacher assigned</span>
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
                                        className="h-7 text-[11px] bg-background"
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

                                  <div className="pt-1 border-t">
                                    <div className="text-[10px] font-medium text-muted-foreground uppercase tracking-wider mb-1.5">
                                      Subjects ({semSubjs.length})
                                    </div>
                                    {semSubjs.length === 0 ? (
                                      <span className="text-[11px] text-muted-foreground italic">
                                        No subjects assigned
                                      </span>
                                    ) : (
                                      <div className="flex flex-wrap gap-1">
                                        {semSubjs.map((subj) => (
                                          <Badge
                                            key={subj}
                                            variant="secondary"
                                            className="text-[11px] gap-1 py-0.5 px-2"
                                          >
                                            <span>{subj}</span>
                                            <button
                                              type="button"
                                              disabled={savingSubjectsDept === department.id}
                                              onClick={(e) => {
                                                e.stopPropagation();
                                                void handleRemoveSubject(department.id, semLabel, subj);
                                              }}
                                              className="text-muted-foreground hover:text-destructive"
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
                      );
                    })}
                  </div>
                </CardContent>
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
