import { useState, useEffect, useCallback, useMemo } from 'react';
import { Navigation } from '@/components/Navigation';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { BookOpen, Plus, X, Loader2, Calendar, Trash2, Search, ShieldCheck, History, ArrowLeft } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/context/AuthContext';
import { db } from '@/services/supabase/database';
import { supabase } from '@/lib/supabase';
import { useRealtimeSubscription } from '@/hooks/useRealtimeSubscription';
import { departmentSubjectsService } from '@/services/departmentSubjectsService';
import {
  formatCohortLabel,
  matchesStudentTeachingUpdate,
  matchesTeacherRelevantUpdate,
  parseCohortLabel,
} from '@/lib/teachingUpdateMatching';
import type { DailyTeachingUpdate as TeachingUpdateItem, Department } from '@/types/database.types';

interface TeachingUpdateState {
  date: string;
  subject: string;
  class: string;
  topicsCovered: string[];
  importantTopics: string[];
  pyq: string[];
  nextClassPrep: string;
  notes: string;
}

interface DailyTeachingUpdateProps {
  selectedClass?: string;
  embedded?: boolean;
}

const ADMIN_ROLES = new Set(['admin', 'super_admin', 'principal', 'hod', 'coe']);

export function DailyTeachingUpdate({ selectedClass, embedded = false }: DailyTeachingUpdateProps = {}) {
  const { toast } = useToast();
  const { user } = useAuth();
  const roleLower = (user?.role || '').toLowerCase();
  const isAdminRole = ADMIN_ROLES.has(roleLower);

  const [submitting, setSubmitting] = useState(false);
  const [loadingUpdates, setLoadingUpdates] = useState(true);
  const [pastUpdates, setPastUpdates] = useState<TeachingUpdateItem[]>([]);
  const [feedSearch, setFeedSearch] = useState('');

  // Admin cascading selectors (Department -> Course/Class -> Year -> Semester -> Subject)
  const [departments, setDepartments] = useState<Department[]>([]);
  const [adminDepartment, setAdminDepartment] = useState<string>('');
  const [adminCourseClass, setAdminCourseClass] = useState<string>('');
  const [adminYear, setAdminYear] = useState<number>(1);
  const [adminSemester, setAdminSemester] = useState<string>('Semester 1');

  // Teacher assigned classes & subjects
  const [subjects, setSubjects] = useState<string[]>([]);
  const [classes, setClasses] = useState<string[]>([]);
  const [teacherAssignedClasses, setTeacherAssignedClasses] = useState<string[]>([]);
  const [teacherAssignedSubjects, setTeacherAssignedSubjects] = useState<string[]>([]);

  const [update, setUpdate] = useState<TeachingUpdateState>({
    date: new Date().toISOString().split('T')[0],
    subject: '',
    class: selectedClass || '',
    topicsCovered: [],
    importantTopics: [],
    pyq: [],
    nextClassPrep: '',
    notes: '',
  });

  useEffect(() => {
    if (selectedClass && !isAdminRole) {
      setUpdate((prev) => ({ ...prev, class: selectedClass }));
    }
  }, [selectedClass, isAdminRole]);

  const [currentTopic, setCurrentTopic] = useState('');
  const [currentImportant, setCurrentImportant] = useState('');
  const [currentPyq, setCurrentPyq] = useState('');
  const [showFullHistory, setShowFullHistory] = useState(false);

  const selectedDeptObj = useMemo(
    () => departments.find((d) => d.name === adminDepartment) || null,
    [departments, adminDepartment]
  );

  const adminDurationYears = useMemo(
    () => Math.max(selectedDeptObj?.duration || 3, 1),
    [selectedDeptObj]
  );

  const adminYearOptions = useMemo(
    () => Array.from({ length: adminDurationYears }, (_, i) => i + 1),
    [adminDurationYears]
  );

  const adminSemesterOptions = useMemo(
    () => [`Semester ${2 * adminYear - 1}`, `Semester ${2 * adminYear}`],
    [adminYear]
  );

  const adminCourseClassOptions = useMemo(() => {
    if (!adminDepartment) return [];
    const fromSections = (selectedDeptObj?.sections || []).map((s) =>
      s.name.toLowerCase().includes(adminDepartment.toLowerCase())
        ? s.name
        : `${adminDepartment} (${s.name})`
    );
    const canonical = `${adminDepartment} (${adminSemester})`;
    return Array.from(new Set([canonical, adminDepartment, ...fromSections].filter(Boolean)));
  }, [adminDepartment, adminSemester, selectedDeptObj]);

  // 1a. Load Admin Departments from Supabase
  const loadAdminDepartments = useCallback(async () => {
    if (!isAdminRole) return;
    try {
      const list = await db.getDepartments();
      setDepartments(list || []);
      if (list && list.length > 0) {
        setAdminDepartment((prev) => (prev && list.some((d) => d.name === prev) ? prev : list[0].name));
      }
    } catch (err) {
      console.warn('Failed to load departments for DailyTeachingUpdate:', err);
    }
  }, [isAdminRole]);

  // Sync adminYear/adminSemester/adminCourseClass when department changes
  useEffect(() => {
    if (!isAdminRole || !adminDepartment) return;
    setAdminYear((prev) => (prev >= 1 && prev <= adminDurationYears ? prev : 1));
  }, [isAdminRole, adminDepartment, adminDurationYears]);

  useEffect(() => {
    if (!isAdminRole) return;
    if (!adminSemesterOptions.includes(adminSemester)) {
      setAdminSemester(adminSemesterOptions[0]);
    }
  }, [isAdminRole, adminSemesterOptions, adminSemester]);

  useEffect(() => {
    if (!isAdminRole || !adminDepartment) return;
    const defaultCohort = formatCohortLabel(adminDepartment, '', adminYear, adminSemester);
    setAdminCourseClass(defaultCohort);
    setUpdate((prev) => ({ ...prev, class: defaultCohort }));
  }, [isAdminRole, adminDepartment, adminYear, adminSemester]);

  // Load semester-specific subjects for Admin selection
  const loadAdminSubjects = useCallback(async () => {
    if (!isAdminRole || !adminDepartment) return;
    try {
      const list = await departmentSubjectsService.getSubjectsForCourse(adminDepartment, adminSemester);
      setSubjects(list);
      setUpdate((prev) => ({
        ...prev,
        subject: list.includes(prev.subject) ? prev.subject : list[0] || '',
      }));
    } catch {
      setSubjects([]);
    }
  }, [isAdminRole, adminDepartment, adminSemester]);

  useEffect(() => {
    if (isAdminRole) {
      void loadAdminDepartments();
    }
  }, [isAdminRole, loadAdminDepartments]);

  useEffect(() => {
    if (isAdminRole) {
      void loadAdminSubjects();
    }
  }, [isAdminRole, loadAdminSubjects]);

  // 1b. Load Classes & Subjects for Teacher from Supabase (strictly assigned classes & subjects only)
  const initTeacherOptions = useCallback(async () => {
    if (isAdminRole || !user?.id) return;
    try {
      const { assignedClasses, assignedSubjects, classSubjectPairs } =
        await db.getTeacherAssignedClassesAndSubjects(user.id, user.name);
      setTeacherAssignedClasses(assignedClasses);
      setTeacherAssignedSubjects(assignedSubjects);

      if (assignedClasses.length > 0) {
        setClasses(assignedClasses);
        setUpdate((prev) => ({
          ...prev,
          class: prev.class && assignedClasses.includes(prev.class) ? prev.class : assignedClasses[0],
        }));
      } else {
        setClasses([]);
        setUpdate((prev) => ({ ...prev, class: '' }));
      }

      const activeCls =
        update.class && assignedClasses.includes(update.class)
          ? update.class
          : assignedClasses[0] || '';
      const activeClsLow = activeCls.trim().toLowerCase();

      // Strictly filter subjects assigned to this teacher for the selected class
      const subjectsForClass = Array.from(
        new Set(
          (classSubjectPairs || [])
            .filter((p) => String(p.className || '').trim().toLowerCase() === activeClsLow)
            .map((p) => p.subject)
            .filter(Boolean)
        )
      );

      const finalSubjects =
        subjectsForClass.length > 0 ? subjectsForClass : assignedSubjects;

      if (finalSubjects.length > 0) {
        setSubjects(finalSubjects);
        setUpdate((prev) => ({
          ...prev,
          subject: prev.subject && finalSubjects.includes(prev.subject) ? prev.subject : finalSubjects[0],
        }));
      } else {
        setSubjects([]);
        setUpdate((prev) => ({ ...prev, subject: '' }));
      }
    } catch (err) {
      console.warn('Failed to load teacher classes/subjects for daily update:', err);
    }
  }, [isAdminRole, user?.id, user?.name, update.class]);

  useEffect(() => {
    if (!isAdminRole) {
      void initTeacherOptions();
    }
  }, [isAdminRole, initTeacherOptions]);

  useRealtimeSubscription({
    table: 'profiles',
    onChange: isAdminRole ? loadAdminDepartments : initTeacherOptions,
    onReconnect: isAdminRole ? loadAdminDepartments : initTeacherOptions,
  });

  useRealtimeSubscription({
    table: 'departments',
    onChange: loadAdminDepartments,
    onReconnect: loadAdminDepartments,
  });

  useRealtimeSubscription({
    table: 'app_settings',
    onChange: isAdminRole ? loadAdminSubjects : initTeacherOptions,
    onReconnect: isAdminRole ? loadAdminSubjects : initTeacherOptions,
  });

  useEffect(() => {
    const handleSync = () => {
      if (isAdminRole) {
        void loadAdminDepartments();
        void loadAdminSubjects();
      } else {
        void initTeacherOptions();
      }
    };
    window.addEventListener('teacher-assignments-changed', handleSync);
    window.addEventListener('department_subjects_updated', handleSync);
    window.addEventListener('college_data_updated', handleSync);
    return () => {
      window.removeEventListener('teacher-assignments-changed', handleSync);
      window.removeEventListener('department_subjects_updated', handleSync);
      window.removeEventListener('college_data_updated', handleSync);
    };
  }, [isAdminRole, loadAdminDepartments, loadAdminSubjects, initTeacherOptions]);

  // 2. Load Past Daily Updates (filtered by role)
  const loadPastUpdates = useCallback(async () => {
    try {
      const data = await db.getDailyTeachingUpdates();
      if (isAdminRole) {
        setPastUpdates(data || []);
      } else {
        const filtered = (data || []).filter((d) =>
          matchesTeacherRelevantUpdate(
            d,
            user?.id,
            teacherAssignedClasses,
            teacherAssignedSubjects,
            user?.department
          )
        );
        setPastUpdates(filtered);
      }
    } catch (err) {
      console.warn('Failed to load past updates:', err);
      setPastUpdates([]);
    } finally {
      setLoadingUpdates(false);
    }
  }, [isAdminRole, user?.id, user?.department, teacherAssignedClasses, teacherAssignedSubjects]);

  useEffect(() => {
    void loadPastUpdates();
  }, [loadPastUpdates]);

  useRealtimeSubscription({
    table: 'daily_teaching_updates',
    onChange: loadPastUpdates,
    onReconnect: loadPastUpdates,
  });

  const addTopic = (
    type: 'topicsCovered' | 'importantTopics' | 'pyq',
    value: string,
    setValue: (val: string) => void
  ) => {
    if (value.trim()) {
      setUpdate((prev) => ({
        ...prev,
        [type]: [...prev[type], value.trim()],
      }));
      setValue('');
    }
  };

  const removeTopic = (type: 'topicsCovered' | 'importantTopics' | 'pyq', index: number) => {
    setUpdate((prev) => ({
      ...prev,
      [type]: prev[type].filter((_, i) => i !== index),
    }));
  };

  const dispatchCohortNotifications = async (
    targetClassName: string,
    targetSubject: string,
    includeTeachers: boolean
  ) => {
    const parsedTarget = parseCohortLabel(targetClassName);
    const targetDept = adminDepartment || parsedTarget.department;
    const targetSem = parsedTarget.semester ?? (isAdminRole ? Number(adminSemester.replace(/\D/g, '')) || null : null);
    const targetYear = parsedTarget.year ?? (isAdminRole ? adminYear : null);

    // 1. Notify matching students
    const allStudents = await db.getAllStudents();
    const matchingStudents = allStudents.filter((stu) =>
      matchesStudentTeachingUpdate(
        { class_name: targetClassName, subject: targetSubject },
        {
          department: stu.department,
          class_name: stu.class_name,
          current_semester: (stu as any).current_semester ?? null,
          year: (stu as any).year ?? null,
        }
      )
    );

    const notifiedUserIds = new Set<string>();
    for (const stu of matchingStudents) {
      const uid = (stu as any).user_id || stu.id;
      if (!uid || notifiedUserIds.has(uid)) continue;
      notifiedUserIds.add(uid);
      await db
        .createNotification({
          user_id: uid,
          title: `New Daily Update: ${targetSubject}`,
          message: `${user?.name || (isAdminRole ? 'Admin' : 'Your teacher')} published a teaching update for ${targetClassName}.`,
          type: 'info',
          priority: 'medium',
          is_read: false,
        })
        .catch(() => undefined);
    }

    // 2. If Admin published, notify relevant teachers (assigned to department/class/semester/subject)
    if (includeTeachers) {
      const { data: teacherRows } = await supabase
        .from('profiles')
        .select('id, name, department, class_name, preferences')
        .in('role', ['teacher', 'hod']);

      const targetDeptLower = (targetDept || '').toLowerCase();
      const targetSubjLower = targetSubject.toLowerCase();

      for (const t of teacherRows || []) {
        if (!t?.id || t.id === user?.id || notifiedUserIds.has(t.id)) continue;
        const prefs = (t.preferences && typeof t.preferences === 'object' ? t.preferences : {}) as Record<string, any>;
        const tClasses: string[] = [
          ...(t.class_name ? [t.class_name] : []),
          ...(Array.isArray(prefs.assigned_classes) ? prefs.assigned_classes : []),
          ...(Array.isArray(prefs.class_teacher_of) ? prefs.class_teacher_of : []),
        ];
        const tSubjects: string[] = Array.isArray(prefs.subjects_taught) ? prefs.subjects_taught : [];

        const deptMatch =
          Boolean(targetDeptLower && t.department) &&
          t.department.toLowerCase().includes(targetDeptLower);
        const classMatch = tClasses.some((c) => {
          const p = parseCohortLabel(c);
          const sameDept = p.department && targetDeptLower && p.department.toLowerCase().includes(targetDeptLower);
          if (!sameDept) return false;
          if (targetSem && p.semester && p.semester !== targetSem) return false;
          if (targetYear && p.year && p.year !== targetYear) return false;
          return true;
        });
        const subjMatch = tSubjects.some((s) => s.toLowerCase() === targetSubjLower);

        if (deptMatch || classMatch || subjMatch) {
          notifiedUserIds.add(t.id);
          await db
            .createNotification({
              user_id: t.id,
              title: `Admin Teaching Update: ${targetSubject}`,
              message: `${user?.name || 'Admin'} published a teaching update for ${targetClassName}.`,
              type: 'info',
              priority: 'medium',
              is_read: false,
            })
            .catch(() => undefined);
        }
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetClassName = isAdminRole
      ? formatCohortLabel(adminDepartment, adminCourseClass, adminYear, adminSemester)
      : update.class;

    if (!update.subject || !targetClassName) {
      toast({
        title: 'Missing Fields',
        description: isAdminRole
          ? 'Please select Department, Year, Semester, and Subject.'
          : 'Please select both a subject and class.',
        variant: 'destructive',
      });
      return;
    }

    setSubmitting(true);
    try {
      await db.createDailyTeachingUpdate({
        subject: update.subject,
        class_name: targetClassName,
        date: update.date,
        topics_covered: update.topicsCovered,
        important_topics: update.importantTopics,
        pyq: update.pyq,
        next_class_prep: update.nextClassPrep,
        notes: update.notes,
        teacher_id: user?.id,
        teacher_name: user?.name || (isAdminRole ? 'Admin' : 'Faculty'),
      });

      await dispatchCohortNotifications(targetClassName, update.subject, isAdminRole).catch(() => undefined);

      toast({
        title: 'Daily Update Published',
        description: isAdminRole
          ? `Update for ${targetClassName} (${update.subject}) synced to relevant teachers and students.`
          : `Teaching update for ${targetClassName} synced with students in real time.`,
      });

      setUpdate((prev) => ({
        ...prev,
        topicsCovered: [],
        importantTopics: [],
        pyq: [],
        nextClassPrep: '',
        notes: '',
      }));

      await loadPastUpdates();
    } catch (err: any) {
      toast({
        title: 'Submission Failed',
        description: err.message || 'Failed to save daily update',
        variant: 'destructive',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteUpdate = async (id: string) => {
    try {
      await db.deleteDailyTeachingUpdate(id);
      toast({ title: 'Update Removed' });
      await loadPastUpdates();
    } catch (err: any) {
      toast({
        title: 'Delete Failed',
        description: err?.message || 'Unable to delete update',
        variant: 'destructive',
      });
    }
  };

  const visibleUpdates = useMemo(() => {
    const q = feedSearch.trim().toLowerCase();
    if (!q) return pastUpdates;
    return pastUpdates.filter(
      (u) =>
        u.subject.toLowerCase().includes(q) ||
        u.class_name.toLowerCase().includes(q) ||
        (u.teacher_name || '').toLowerCase().includes(q) ||
        (u.topics_covered || []).some((t) => t.toLowerCase().includes(q))
    );
  }, [pastUpdates, feedSearch]);

  const mainBody = (
    <div className="space-y-6 max-w-4xl mx-auto" style={{ overflowAnchor: 'none' }}>
      <Card className="shadow-xs border border-slate-200">
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center space-x-2">
              <BookOpen className="w-5 h-5 text-blue-600" />
              <CardTitle>{showFullHistory ? 'Daily Teaching Updates History' : 'Daily Teaching Update'}</CardTitle>
            </div>
            <div className="flex items-center gap-2">
              {isAdminRole && (
                <Badge variant="outline" className="gap-1 text-xs">
                  <ShieldCheck className="w-3.5 h-3.5 text-primary" />
                  Admin Broadcast Mode
                </Badge>
              )}
              <Button
                type="button"
                variant={showFullHistory ? 'outline' : 'secondary'}
                size="sm"
                onClick={() => setShowFullHistory((prev) => !prev)}
                className="h-8 text-xs gap-1.5"
              >
                {showFullHistory ? (
                  <>
                    <ArrowLeft className="w-3.5 h-3.5" />
                    Back to Form
                  </>
                ) : (
                  <>
                    <History className="w-3.5 h-3.5" />
                    History
                  </>
                )}
              </Button>
            </div>
          </div>
          <CardDescription>
            {showFullHistory
              ? 'Complete searchable archive of published daily teaching updates.'
              : isAdminRole
              ? 'Select Department, Year, Semester, and Subject to publish updates to relevant teachers and students in real time.'
              : 'Record curriculum topics taught today for your assigned classes and subjects — synced in real time with students.'}
          </CardDescription>
        </CardHeader>

        {!showFullHistory && (
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-6">
            {isAdminRole ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="date">Date</Label>
                  <Input
                    id="date"
                    type="date"
                    value={update.date}
                    onChange={(e) => setUpdate((prev) => ({ ...prev, date: e.target.value }))}
                    required
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="admin-dept">Department</Label>
                  <Select value={adminDepartment} onValueChange={setAdminDepartment}>
                    <SelectTrigger id="admin-dept">
                      <SelectValue placeholder="Select department" />
                    </SelectTrigger>
                    <SelectContent>
                      {departments.length === 0 ? (
                        <SelectItem value="none" disabled>
                          No departments found
                        </SelectItem>
                      ) : (
                        departments.map((d) => (
                          <SelectItem key={d.id} value={d.name}>
                            {d.name}
                          </SelectItem>
                        ))
                      )}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="admin-year">Year</Label>
                  <Select value={String(adminYear)} onValueChange={(v) => setAdminYear(Number(v))}>
                    <SelectTrigger id="admin-year">
                      <SelectValue placeholder="Select year" />
                    </SelectTrigger>
                    <SelectContent>
                      {adminYearOptions.map((yr) => (
                        <SelectItem key={yr} value={String(yr)}>
                          Year {yr}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="admin-semester">Semester</Label>
                  <Select value={adminSemester} onValueChange={setAdminSemester}>
                    <SelectTrigger id="admin-semester">
                      <SelectValue placeholder="Select semester" />
                    </SelectTrigger>
                    <SelectContent>
                      {adminSemesterOptions.map((sem) => (
                        <SelectItem key={sem} value={sem}>
                          {sem}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="admin-subject">Subject</Label>
                  <Select value={update.subject} onValueChange={(value) => setUpdate((prev) => ({ ...prev, subject: value }))}>
                    <SelectTrigger id="admin-subject">
                      <SelectValue placeholder="Select subject" />
                    </SelectTrigger>
                    <SelectContent>
                      {subjects.length === 0 ? (
                        <SelectItem value="none" disabled>
                          No subjects assigned for {adminSemester}
                        </SelectItem>
                      ) : (
                        subjects.map((subject) => (
                          <SelectItem key={subject} value={subject}>
                            {subject}
                          </SelectItem>
                        ))
                      )}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="date">Date</Label>
                  <Input
                    id="date"
                    type="date"
                    value={update.date}
                    onChange={(e) => setUpdate((prev) => ({ ...prev, date: e.target.value }))}
                    required
                  />
                </div>

                <div className="space-y-2">
                  <Label>Class / Cohort</Label>
                  <Select value={update.class} onValueChange={(value) => setUpdate((prev) => ({ ...prev, class: value }))}>
                    <SelectTrigger>
                      <SelectValue placeholder="Select class" />
                    </SelectTrigger>
                    <SelectContent>
                      {classes.length === 0 ? (
                        <SelectItem value="none" disabled>
                          No assigned classes
                        </SelectItem>
                      ) : (
                        classes.map((cls) => (
                          <SelectItem key={cls} value={cls}>
                            {cls}
                          </SelectItem>
                        ))
                      )}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label>Subject</Label>
                  <Select value={update.subject} onValueChange={(value) => setUpdate((prev) => ({ ...prev, subject: value }))}>
                    <SelectTrigger>
                      <SelectValue placeholder="Select subject" />
                    </SelectTrigger>
                    <SelectContent>
                      {subjects.length === 0 ? (
                        <SelectItem value="none" disabled>
                          No assigned subjects
                        </SelectItem>
                      ) : (
                        subjects.map((subject) => (
                          <SelectItem key={subject} value={subject}>
                            {subject}
                          </SelectItem>
                        ))
                      )}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            )}

            <div className="space-y-4">
              <div>
                <Label>Topics Covered Today</Label>
                <div className="flex gap-2 mt-2">
                  <Input
                    placeholder="Add topic covered (e.g., Matrix Diagonalization)..."
                    value={currentTopic}
                    onChange={(e) => setCurrentTopic(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addTopic('topicsCovered', currentTopic, setCurrentTopic);
                      }
                    }}
                  />
                  <Button
                    type="button"
                    onClick={() => addTopic('topicsCovered', currentTopic, setCurrentTopic)}
                    size="sm"
                  >
                    <Plus className="w-4 h-4" />
                  </Button>
                </div>
                <div className="flex flex-wrap gap-2 mt-2">
                  {update.topicsCovered.map((topic, index) => (
                    <Badge key={index} variant="secondary" className="flex items-center gap-1">
                      {topic}
                      <X
                        className="w-3 h-3 cursor-pointer"
                        onClick={() => removeTopic('topicsCovered', index)}
                      />
                    </Badge>
                  ))}
                </div>
              </div>

              <div>
                <Label>Important Topics for Upcoming Exams</Label>
                <div className="flex gap-2 mt-2">
                  <Input
                    placeholder="Add exam priority topic..."
                    value={currentImportant}
                    onChange={(e) => setCurrentImportant(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addTopic('importantTopics', currentImportant, setCurrentImportant);
                      }
                    }}
                  />
                  <Button
                    type="button"
                    onClick={() => addTopic('importantTopics', currentImportant, setCurrentImportant)}
                    size="sm"
                  >
                    <Plus className="w-4 h-4" />
                  </Button>
                </div>
                <div className="flex flex-wrap gap-2 mt-2">
                  {update.importantTopics.map((topic, index) => (
                    <Badge key={index} variant="default" className="flex items-center gap-1">
                      {topic}
                      <X
                        className="w-3 h-3 cursor-pointer"
                        onClick={() => removeTopic('importantTopics', index)}
                      />
                    </Badge>
                  ))}
                </div>
              </div>

              <div>
                <Label>Previous Year Questions (PYQ Reference)</Label>
                <div className="flex gap-2 mt-2">
                  <Input
                    placeholder="Add PYQ reference (e.g., Nov 2023 - Q4)..."
                    value={currentPyq}
                    onChange={(e) => setCurrentPyq(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addTopic('pyq', currentPyq, setCurrentPyq);
                      }
                    }}
                  />
                  <Button
                    type="button"
                    onClick={() => addTopic('pyq', currentPyq, setCurrentPyq)}
                    size="sm"
                  >
                    <Plus className="w-4 h-4" />
                  </Button>
                </div>
                <div className="flex flex-wrap gap-2 mt-2">
                  {update.pyq.map((qItem, index) => (
                    <Badge key={index} variant="outline" className="flex items-center gap-1">
                      {qItem}
                      <X
                        className="w-3 h-3 cursor-pointer"
                        onClick={() => removeTopic('pyq', index)}
                      />
                    </Badge>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="nextClass">Preparation Needed for Next Class</Label>
                <Input
                  id="nextClass"
                  placeholder="e.g., Review theorem 4.2 and bring calculator"
                  value={update.nextClassPrep}
                  onChange={(e) => setUpdate((prev) => ({ ...prev, nextClassPrep: e.target.value }))}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="notes">Additional Notes</Label>
                <Textarea
                  id="notes"
                  placeholder="General guidance, reference book pages, or announcements..."
                  value={update.notes}
                  onChange={(e) => setUpdate((prev) => ({ ...prev, notes: e.target.value }))}
                />
              </div>
            </div>

            <Button type="submit" className="w-full" disabled={submitting}>
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Publishing Daily Update...
                </>
              ) : (
                'Publish Daily Update'
              )}
            </Button>
          </form>
        </CardContent>
        )}
      </Card>

      {/* Feed of Published Teaching Updates — displayed only in History */}
      {showFullHistory && (
      <Card className="shadow-md">
        <CardHeader>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <CardTitle className="text-lg">
                All Published Teaching Updates
              </CardTitle>
              <CardDescription>
                {isAdminRole
                  ? 'All published updates across departments, synced in real time.'
                  : 'Your updates and Admin updates relevant to your assigned classes and subjects.'}
              </CardDescription>
            </div>
            <Badge variant="outline">{visibleUpdates.length} Records</Badge>
          </div>
          <div className="relative mt-2">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input
              id="daily-update-history-search"
              name="daily-update-history-search"
              aria-label="Search teaching update history"
              value={feedSearch}
              onChange={(e) => setFeedSearch(e.target.value)}
              placeholder="Filter updates by subject, class, teacher, or topic..."
              className="pl-9 h-8 text-xs"
            />
          </div>
        </CardHeader>
        <CardContent>
          {loadingUpdates ? (
            <div className="flex justify-center p-6">
              <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
            </div>
          ) : visibleUpdates.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-6">
              No teaching updates published yet. Fill out the form above to publish an update.
            </p>
          ) : (
            <div className="space-y-4">
              {(showFullHistory ? visibleUpdates : visibleUpdates.slice(0, 15)).map((u) => {
                const isOwnUpdate = Boolean(user?.id && u.teacher_id === user.id);
                return (
                  <div key={u.id} className="p-4 border rounded-lg space-y-2 bg-card">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-sm">{u.subject}</span>
                        <Badge variant="secondary" className="text-xs">
                          {u.class_name}
                        </Badge>
                        {u.teacher_name && (
                          <Badge variant="outline" className="text-[11px]">
                            {u.teacher_name}
                          </Badge>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-muted-foreground flex items-center">
                          <Calendar className="w-3 h-3 mr-1" />
                          {new Date(u.date).toLocaleDateString()}
                        </span>
                        {(isAdminRole || isOwnUpdate) && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive"
                            onClick={() => void handleDeleteUpdate(u.id)}
                            title="Delete update"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        )}
                      </div>
                    </div>

                    {u.topics_covered && u.topics_covered.length > 0 && (
                      <div className="text-xs">
                        <span className="font-medium text-muted-foreground">Topics: </span>
                        <span>{u.topics_covered.join(', ')}</span>
                      </div>
                    )}

                    {u.important_topics && u.important_topics.length > 0 && (
                      <div className="text-xs">
                        <span className="font-medium text-primary">Exam Focus: </span>
                        <span>{u.important_topics.join(', ')}</span>
                      </div>
                    )}

                    {u.pyq && u.pyq.length > 0 && (
                      <div className="text-xs">
                        <span className="font-medium text-amber-700">PYQs: </span>
                        <span>{u.pyq.join(', ')}</span>
                      </div>
                    )}

                    {u.next_class_prep && (
                      <p className="text-xs text-muted-foreground italic">
                        Next Class: {u.next_class_prep}
                      </p>
                    )}

                    {u.notes && <p className="text-xs text-muted-foreground">{u.notes}</p>}
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
      )}
    </div>
  );

  if (embedded) {
    return mainBody;
  }

  return (
    <Navigation className="min-h-screen bg-background">
      <main className="container mx-auto px-4 py-6 max-w-4xl space-y-6">{mainBody}</main>
    </Navigation>
  );
}
