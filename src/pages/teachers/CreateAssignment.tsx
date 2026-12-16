import { useState, useEffect, useCallback, useMemo } from 'react';
import { Navigation } from '@/components/Navigation';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Checkbox } from '@/components/ui/checkbox';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/context/AuthContext';
import { db } from '@/services/supabase/database';
import { supabase } from '@/lib/supabase';
import {
  departmentSubjectsService,
  type DepartmentSubjectsMap,
  type SemesterSubjectsMap,
} from '@/services/departmentSubjectsService';
import {
  areClassNamesEquivalent,
  extractSemesterNumber,
  normalizeAcademicCourseKey,
} from '@/lib/promotionHelpers';
import { SubjectCombobox } from '@/components/shared/SubjectCombobox';
import { useRealtimeSubscription } from '@/hooks/useRealtimeSubscription';
import { useNavigate } from 'react-router-dom';
import { 
  BookOpen, 
  Calendar as CalendarIcon, 
  Clock, 
  FileText,
  Upload,
  Plus,
  X,
  Loader2,
  History,
  Search,
  ExternalLink,
  ArrowLeft,
  Paperclip
} from 'lucide-react';
import { storageService } from '@/services/storageService';
import type { Assignment } from '@/types/database.types';
import { format } from 'date-fns';
import { FileUpload } from '@/components/ui/file-upload';
import { askConfirm, askText } from '@/lib/dialogs';

export default function CreateAssignment() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState('');
  const [assignmentType, setAssignmentType] = useState<'assignment' | 'homework' | 'project'>('homework');
  const [description, setDescription] = useState('');
  const [dueDate, setDueDate] = useState<Date>(new Date(Date.now() + 3 * 24 * 60 * 60 * 1000));
  const [dueTime, setDueTime] = useState('23:59');
  const [selectedClasses, setSelectedClasses] = useState<string[]>([]);
  const [attachments, setAttachments] = useState<string[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { toast } = useToast();

  const [availableClasses, setAvailableClasses] = useState<{ id: string; name: string; subject: string }[]>([]);
  const [classSubjectPairs, setClassSubjectPairs] = useState<Array<{ className: string; subject: string }>>([]);
  const [assignedSubjectsFallback, setAssignedSubjectsFallback] = useState<string[]>([]);
  const [departmentsList, setDepartmentsList] = useState<Array<{ id: string; name: string; duration?: number }>>([]);
  const [deptSubjectsMap, setDeptSubjectsMap] = useState<DepartmentSubjectsMap>({});
  const [semSubjectsMap, setSemSubjectsMap] = useState<SemesterSubjectsMap>({});
  const [manualSubjects, setManualSubjects] = useState<string[]>([]);
  const [showHistory, setShowHistory] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [assignmentHistory, setAssignmentHistory] = useState<Assignment[]>([]);
  const [historySearch, setHistorySearch] = useState('');
  const [historyClassFilter, setHistoryClassFilter] = useState('all');
  const [historySubjectFilter, setHistorySubjectFilter] = useState('all');

  const handleBack = () => {
    if (window.history.state?.idx > 0) {
      navigate(-1);
    } else {
      navigate('/dashboard/teacher', { replace: true });
    }
  };

  const loadDynamicClasses = useCallback(async () => {
    if (!user?.id) return;
    try {
      const [assignmentData, deptsRes, deptSubjs, semSubjs] = await Promise.all([
        db.getTeacherAssignedClassesAndSubjects(user.id, user.name),
        supabase.from('departments').select('id, name, duration').order('name'),
        departmentSubjectsService.getAll().catch(() => ({} as DepartmentSubjectsMap)),
        departmentSubjectsService.getAllSemesterSubjects().catch(() => ({} as SemesterSubjectsMap)),
      ]);

      const depts = Array.isArray(deptsRes?.data) ? deptsRes.data : [];
      setDepartmentsList(depts);
      setDeptSubjectsMap(deptSubjs || {});
      setSemSubjectsMap(semSubjs || {});
      setClassSubjectPairs(assignmentData.classSubjectPairs || []);
      setAssignedSubjectsFallback(assignmentData.assignedSubjects || []);

      const isAdminOrLeadership = ['admin', 'super_admin', 'principal', 'hod', 'coe'].includes(
        String(user.role || '').toLowerCase()
      );

      let classList = assignmentData.assignedClasses || [];
      if (classList.length === 0 && isAdminOrLeadership && depts.length > 0) {
        const expanded: string[] = [];
        for (const dept of depts) {
          const totalSems = Math.max(1, Number(dept.duration) || 3) * 2;
          for (let sem = 1; sem <= totalSems; sem += 1) {
            expanded.push(`${dept.name} (Semester ${sem})`);
          }
        }
        classList = expanded;
      }

      const resolveClassSubjects = (clsName: string): string[] => {
        const ttSubjs = Array.from(
          new Set(
            (assignmentData.classSubjectPairs || [])
              .filter((p) => areClassNamesEquivalent(p.className, clsName))
              .map((p) => p.subject)
              .filter(Boolean)
          )
        );
        if (ttSubjs.length > 0) return ttSubjs;

        const clsCourseKey = normalizeAcademicCourseKey(clsName);
        const matchedDept = depts.find(
          (d) => normalizeAcademicCourseKey(d.name) === clsCourseKey
        );
        if (matchedDept) {
          const semNum = extractSemesterNumber(clsName, 1) || 1;
          const semLabel = `Semester ${semNum}`;
          const semList = semSubjs?.[matchedDept.id]?.[semLabel] || [];
          const deptList = deptSubjs?.[matchedDept.id] || [];
          const combined = Array.from(new Set([...semList, ...deptList])).filter(Boolean);
          if (combined.length > 0) return combined;
        }
        return assignmentData.assignedSubjects || [];
      };

      const mapped = classList.map((c, i) => {
        const clsSubjs = resolveClassSubjects(c);
        return {
          id: `cls-${i}`,
          name: c,
          subject: clsSubjs.join(', ') || 'Assigned Cohort',
        };
      });
      setAvailableClasses(mapped);

      setSelectedClasses((prev) => {
        if (mapped.length === 0) return [];
        const valid = prev.filter((id) => mapped.some((m) => m.id === id));
        return valid.length > 0 ? valid : [mapped[0].id];
      });
    } catch (err) {
      console.warn('Load dynamic classes notice:', err);
    }
  }, [user?.id, user?.name, user?.role]);

  const availableSubjects = useMemo(() => {
    const activeClassNames = selectedClasses
      .map((id) => availableClasses.find((c) => c.id === id)?.name)
      .filter(Boolean) as string[];
    const targetClasses = activeClassNames.length > 0
      ? activeClassNames
      : availableClasses.slice(0, 1).map((m) => m.name);

    const collected = new Set<string>(manualSubjects);
    for (const clsName of targetClasses) {
      for (const p of classSubjectPairs) {
        if (areClassNamesEquivalent(p.className, clsName) && p.subject) {
          collected.add(p.subject);
        }
      }
      const clsCourseKey = normalizeAcademicCourseKey(clsName);
      const matchedDept = departmentsList.find(
        (d) => normalizeAcademicCourseKey(d.name) === clsCourseKey
      );
      if (matchedDept) {
        const semNum = extractSemesterNumber(clsName, 1) || 1;
        const semLabel = `Semester ${semNum}`;
        for (const s of semSubjectsMap?.[matchedDept.id]?.[semLabel] || []) {
          if (s) collected.add(s);
        }
        for (const s of deptSubjectsMap?.[matchedDept.id] || []) {
          if (s) collected.add(s);
        }
      }
    }

    if (collected.size === 0) {
      for (const s of assignedSubjectsFallback) {
        if (s) collected.add(s);
      }
    }
    return Array.from(collected).sort((a, b) => a.localeCompare(b));
  }, [
    selectedClasses,
    availableClasses,
    classSubjectPairs,
    departmentsList,
    semSubjectsMap,
    deptSubjectsMap,
    assignedSubjectsFallback,
    manualSubjects,
  ]);

  useEffect(() => {
    if (availableSubjects.length > 0) {
      setSubject((prev) => (prev && availableSubjects.includes(prev) ? prev : availableSubjects[0]));
    } else {
      setSubject('');
    }
  }, [availableSubjects]);

  useEffect(() => {
    void loadDynamicClasses();
  }, [loadDynamicClasses]);

  const isSubjectAssignedForClass = useCallback(
    (clsName: string, subjectName: string): boolean => {
      const targetSubj = String(subjectName || '').trim().toLowerCase();
      if (!targetSubj) return false;

      const pairSubjects = classSubjectPairs
        .filter((p) => areClassNamesEquivalent(p.className, clsName) && p.subject)
        .map((p) => p.subject.trim().toLowerCase());
      if (pairSubjects.length > 0) {
        return pairSubjects.includes(targetSubj);
      }

      const clsCourseKey = normalizeAcademicCourseKey(clsName);
      const matchedDept = departmentsList.find(
        (d) => normalizeAcademicCourseKey(d.name) === clsCourseKey
      );
      if (matchedDept) {
        const semNum = extractSemesterNumber(clsName, 1) || 1;
        const semLabel = `Semester ${semNum}`;
        const semSubjs = (semSubjectsMap?.[matchedDept.id]?.[semLabel] || []).map((s) => s.trim().toLowerCase());
        const deptSubjs = (deptSubjectsMap?.[matchedDept.id] || []).map((s) => s.trim().toLowerCase());
        const combined = Array.from(new Set([...semSubjs, ...deptSubjs])).filter(Boolean);
        if (combined.length > 0) {
          return combined.includes(targetSubj);
        }
      }

      if (assignedSubjectsFallback.length > 0) {
        return assignedSubjectsFallback.some((s) => s.trim().toLowerCase() === targetSubj);
      }

      return false;
    },
    [classSubjectPairs, departmentsList, semSubjectsMap, deptSubjectsMap, assignedSubjectsFallback]
  );

  const loadAssignmentHistory = useCallback(async () => {
    if (!user?.id) return;
    setHistoryLoading(true);
    try {
      const isAdminOrLeadership = ['admin', 'super_admin', 'principal', 'hod', 'coe'].includes(
        String(user.role || '').toLowerCase()
      );
      const all = await db.getAssignments(
        isAdminOrLeadership ? undefined : { teacherId: user.id }
      );
      const filtered = isAdminOrLeadership
        ? all
        : all.filter((a) => {
            if (a.teacher_id !== user.id) return false;
            if (!Array.isArray(a.classes) || a.classes.length === 0) return false;
            const matchingClasses = a.classes.filter((cls) =>
              availableClasses.some((ac) => areClassNamesEquivalent(cls, ac.name))
            );
            if (matchingClasses.length === 0) return false;
            return matchingClasses.some((cls) => isSubjectAssignedForClass(cls, a.subject));
          });
      setAssignmentHistory(filtered);
    } catch (err) {
      console.warn('Assignment history load notice:', err);
    } finally {
      setHistoryLoading(false);
    }
  }, [user?.id, user?.role, availableClasses, isSubjectAssignedForClass]);

  useEffect(() => {
    if (showHistory) {
      void loadAssignmentHistory();
    }
  }, [showHistory, loadAssignmentHistory]);

  const historySubjectOptions = useMemo(() => {
    const set = new Set<string>();
    for (const cls of availableClasses) {
      if (historyClassFilter !== 'all' && !areClassNamesEquivalent(cls.name, historyClassFilter)) {
        continue;
      }
      for (const p of classSubjectPairs) {
        if (areClassNamesEquivalent(p.className, cls.name) && p.subject) {
          set.add(p.subject);
        }
      }
    }
    assignmentHistory.forEach((a) => {
      if (
        a.subject &&
        (historyClassFilter === 'all' ||
          (Array.isArray(a.classes) && a.classes.some((c) => areClassNamesEquivalent(c, historyClassFilter))))
      ) {
        set.add(a.subject);
      }
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [availableClasses, classSubjectPairs, assignmentHistory, historyClassFilter]);

  const filteredHistory = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    return assignmentHistory.filter((a) => {
      if (historyClassFilter !== 'all') {
        const matchesCls = Array.isArray(a.classes) && a.classes.some((c) => areClassNamesEquivalent(c, historyClassFilter));
        if (!matchesCls) return false;
      }
      if (historySubjectFilter !== 'all') {
        if (String(a.subject || '').trim().toLowerCase() !== historySubjectFilter.trim().toLowerCase()) {
          return false;
        }
      }
      if (!q) return true;
      return [
        a.title,
        a.subject,
        a.teacher_name || '',
        ...(Array.isArray(a.classes) ? a.classes : []),
        a.description || '',
      ]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [assignmentHistory, historySearch, historyClassFilter, historySubjectFilter]);

  const handleOpenAttachment = async (rawUrl: string) => {
    const resolved = await storageService.resolveAttachmentUrl(rawUrl);
    window.open(resolved, '_blank', 'noopener,noreferrer');
  };

  useEffect(() => {
    const handleSync = () => {
      void loadDynamicClasses();
    };
    window.addEventListener('department_subjects_updated', handleSync);
    window.addEventListener('teacher-assignments-changed', handleSync);
    return () => {
      window.removeEventListener('department_subjects_updated', handleSync);
      window.removeEventListener('teacher-assignments-changed', handleSync);
    };
  }, [loadDynamicClasses]);

  useRealtimeSubscription({ table: 'app_settings', onChange: loadDynamicClasses, onReconnect: loadDynamicClasses });

  const handleClassToggle = (classId: string) => {
    setSelectedClasses(prev => 
      prev.includes(classId) 
        ? prev.filter(id => id !== classId)
        : [...prev, classId]
    );
  };

  const addAttachment = async () => {
    const name = await askText('Enter the attachment title or link', { title: 'Add attachment', required: true, confirmLabel: 'Add' });
    if (name) {
      setAttachments(prev => [...prev, name]);
    }
  };

  const removeAttachment = (index: number) => {
    setAttachments(prev => prev.filter((_, i) => i !== index));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      toast({
        title: "Validation Error",
        description: "Please enter an assignment title.",
        variant: "destructive"
      });
      return;
    }

    setIsSubmitting(true);
    try {
      const selectedClassNames = selectedClasses.map(id => availableClasses.find(c => c.id === id)?.name || id);
      
      const dueDateTime = dueDate ? new Date(dueDate) : new Date();
      const [hours, minutes] = dueTime.split(':').map(Number);
      if (!isNaN(hours) && !isNaN(minutes)) {
        dueDateTime.setHours(hours, minutes, 0, 0);
      }

      await db.createAssignment({
        title: title.trim(),
        subject: subject.charAt(0).toUpperCase() + subject.slice(1),
        description: description.trim(),
        type: assignmentType,
        due_date: dueDateTime.toISOString(),
        classes: selectedClassNames,
        teacher_id: user?.id,
        teacher_name: user?.name || 'Faculty Member',
        attachments,
      });

      // Dispatch real-time notifications to enrolled students
      try {
        const students = (await db.getAllProfiles()).filter(p => p.role === 'student');
        const relevantStudents = students.filter(s => s.class_name && selectedClassNames.includes(s.class_name));
        for (const stu of (relevantStudents.length > 0 ? relevantStudents : students.slice(0, 10))) {
          await db.createNotification({
            user_id: stu.id,
            title: `New Assignment: ${title.trim()}`,
            message: `${subject.toUpperCase()} assignment due on ${dueDateTime.toLocaleDateString()}`,
            type: 'info',
            priority: 'high',
            is_read: false
          });
        }
      } catch (nErr) {
        console.warn('Realtime student notification fallback:', nErr);
      }

      toast({
        title: "Assignment Created",
        description: "Assignment has been successfully saved to Supabase and assigned to selected classes.",
      });

      handleBack();
    } catch (err) {
      toast({
        title: "Creation Failed",
        description: "Could not create assignment in Supabase.",
        variant: "destructive"
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Navigation className="min-h-screen bg-background">
      <main className="container max-w-4xl mx-auto p-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
          <div className="flex items-center space-x-2">
            <BookOpen className="w-6 h-6 text-primary" />
            <h1 className="text-2xl font-bold">
              {showHistory ? 'Faculty Assignment History' : 'Create Assignment'}
            </h1>
          </div>
          <Button
            type="button"
            variant={showHistory ? 'outline' : 'secondary'}
            size="sm"
            onClick={() => setShowHistory((prev) => !prev)}
            className="gap-1.5"
          >
            {showHistory ? (
              <>
                <ArrowLeft className="w-4 h-4" />
                Back to Create Assignment
              </>
            ) : (
              <>
                <History className="w-4 h-4" />
                History
              </>
            )}
          </Button>
        </div>

      {showHistory ? (
        <Card>
          <CardHeader className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle className="text-lg">Submitted Assignments History</CardTitle>
              <Badge variant="outline">{filteredHistory.length} Assignments</Badge>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
              <div className="relative">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <Input
                  id="assignment-history-search"
                  name="assignment-history-search"
                  aria-label="Search assignment history"
                  value={historySearch}
                  onChange={(e) => setHistorySearch(e.target.value)}
                  placeholder="Search by title, subject, or class..."
                  className="pl-9 h-9 text-xs"
                />
              </div>
              <Select
                value={historyClassFilter}
                onValueChange={(val) => {
                  setHistoryClassFilter(val);
                  setHistorySubjectFilter('all');
                }}
              >
                <SelectTrigger id="assignment-history-class" aria-label="Filter history by class" className="h-9 text-xs">
                  <SelectValue placeholder="All Assigned Classes" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all" className="text-xs">All Assigned Classes</SelectItem>
                  {availableClasses.map((cls) => (
                    <SelectItem key={cls.id} value={cls.name} className="text-xs">
                      {cls.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={historySubjectFilter} onValueChange={setHistorySubjectFilter}>
                <SelectTrigger id="assignment-history-subject" aria-label="Filter history by subject" className="h-9 text-xs">
                  <SelectValue placeholder="All Assigned Subjects" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all" className="text-xs">All Assigned Subjects</SelectItem>
                  {historySubjectOptions.map((subj) => (
                    <SelectItem key={subj} value={subj} className="text-xs">
                      {subj}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </CardHeader>
          <CardContent>
            {historyLoading ? (
              <div className="flex justify-center py-10">
                <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
              </div>
            ) : filteredHistory.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-10">
                No submitted assignments found.
              </p>
            ) : (
              <div className="space-y-3">
                {filteredHistory.map((item) => (
                  <div key={item.id} className="p-4 rounded-xl border bg-card space-y-2.5">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-semibold text-sm text-foreground">{item.title}</h3>
                          <Badge variant="outline" className="text-[11px] capitalize">{item.type}</Badge>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                          <Badge variant="secondary" className="text-[11px]">{item.subject}</Badge>
                          {(Array.isArray(item.classes) ? item.classes : []).map((cls, idx) => (
                            <Badge key={idx} variant="outline" className="text-[11px] bg-blue-50 text-blue-700 border-blue-200">
                              {cls}
                            </Badge>
                          ))}
                          {item.teacher_name && (
                            <span>Teacher: <strong className="text-foreground">{item.teacher_name}</strong></span>
                          )}
                        </div>
                      </div>
                      <div className="text-right text-xs text-muted-foreground space-y-0.5 shrink-0">
                        <div>Created: {item.created_at ? new Date(item.created_at).toLocaleDateString() : '—'}</div>
                        <div>Due: {item.due_date ? new Date(item.due_date).toLocaleString() : '—'}</div>
                      </div>
                    </div>

                    {item.description && (
                      <p className="text-xs text-muted-foreground whitespace-pre-wrap">{item.description}</p>
                    )}

                    {Array.isArray(item.attachments) && item.attachments.length > 0 && (
                      <div className="pt-2 border-t flex flex-wrap gap-2">
                        {item.attachments.map((att, idx) => (
                          <Button
                            key={idx}
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-7 text-xs gap-1.5"
                            onClick={() => void handleOpenAttachment(att)}
                          >
                            <Paperclip className="w-3 h-3" />
                            <span>Attachment {idx + 1}</span>
                            <ExternalLink className="w-3 h-3" />
                          </Button>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      ) : (
      <form onSubmit={handleSubmit} className="space-y-6">
        <div className="grid lg:grid-cols-3 gap-6">
          {/* Main Assignment Details */}
          <div className="lg:col-span-2 space-y-6">
            <Card>
              <CardHeader>
                <CardTitle>Assignment Details</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div>
                  <Label htmlFor="title">Assignment Title</Label>
                  <Input 
                    id="title" 
                    placeholder="Enter assignment title"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    required
                  />
                </div>

                <div>
                  <Label htmlFor="assignment-class">Class</Label>
                  <Select
                    value={selectedClasses[0] || ''}
                    onValueChange={(val) => setSelectedClasses(val ? [val] : [])}
                  >
                    <SelectTrigger id="assignment-class">
                      <SelectValue placeholder="Select class" />
                    </SelectTrigger>
                    <SelectContent>
                      {availableClasses.length === 0 ? (
                        <SelectItem value="none" disabled>
                          No assigned classes found
                        </SelectItem>
                      ) : (
                        availableClasses.map((cls) => (
                          <SelectItem key={cls.id} value={cls.id}>
                            {cls.name}
                          </SelectItem>
                        ))
                      )}
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <Label htmlFor="subject">Subject</Label>
                  <SubjectCombobox
                    id="subject"
                    value={subject}
                    onChange={setSubject}
                    subjects={availableSubjects}
                    onSubjectsChange={setManualSubjects}
                    placeholder="Select subject"
                    emptyMessage="No Admin-assigned subjects found for selected class."
                  />
                </div>

                <div>
                  <Label htmlFor="type">Assignment Type</Label>
                  <Select value={assignmentType} onValueChange={(val: any) => setAssignmentType(val)}>
                    <SelectTrigger id="type">
                      <SelectValue placeholder="Select type" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="homework">Homework</SelectItem>
                      <SelectItem value="assignment">Assignment</SelectItem>
                      <SelectItem value="project">Project</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <Label htmlFor="description">Description</Label>
                  <Textarea 
                    id="description" 
                    placeholder="Enter assignment description and instructions"
                    rows={4}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                  />
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <Label htmlFor="totalMarks">Total Marks</Label>
                    <Input 
                      id="totalMarks" 
                      type="number" 
                      placeholder="100"
                    />
                  </div>
                  <div>
                    <Label htmlFor="weightage">Weightage (%)</Label>
                    <Input 
                      id="weightage" 
                      type="number" 
                      placeholder="10"
                    />
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center space-x-2">
                  <Upload className="w-4 h-4" />
                  <span>Attachments</span>
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <FileUpload
                  bucket="attachments"
                  folder="assignments"
                  autoUpload={true}
                  maxFiles={3}
                  onUploadComplete={(items) => {
                    const urls = items.map(i => i.publicUrl);
                    setAttachments(prev => Array.from(new Set([...prev, ...urls])));
                  }}
                />
                {attachments.length > 0 && (
                  <div className="space-y-2 pt-2 border-t border-border">
                    <Label className="text-xs font-semibold">Attached Files & Links</Label>
                    <div className="space-y-2">
                      {attachments.map((attachment, index) => (
                        <div key={index} className="flex items-center justify-between p-2 border rounded-lg text-xs bg-muted/30">
                          <span className="truncate max-w-[280px]">{attachment}</span>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-6 w-6 p-0"
                            onClick={() => removeAttachment(index)}
                          >
                            <X className="w-3.5 h-3.5" />
                          </Button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Sidebar */}
          <div className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center space-x-2">
                  <CalendarIcon className="w-4 h-4" />
                  <span>Due Date & Time</span>
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div>
                  <Label>Due Date</Label>
                  <Popover>
                    <PopoverTrigger asChild>
                      <Button
                        variant="outline"
                        className="w-full justify-start text-left font-normal"
                      >
                        <CalendarIcon className="mr-2 h-4 w-4" />
                        {dueDate ? format(dueDate, "PPP") : "Pick a date"}
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-auto p-0" align="start">
                      <Calendar
                        mode="single"
                        selected={dueDate}
                        onSelect={(date) => date && setDueDate(date)}
                        initialFocus
                      />
                    </PopoverContent>
                  </Popover>
                </div>

                <div>
                  <Label htmlFor="dueTime">Due Time</Label>
                  <Input 
                    id="dueTime" 
                    type="time" 
                    value={dueTime}
                    onChange={(e) => setDueTime(e.target.value)}
                  />
                </div>

                <div className="flex items-center space-x-2">
                  <Checkbox id="allowLateSubmission" />
                  <Label htmlFor="allowLateSubmission" className="text-sm">
                    Allow late submissions
                  </Label>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Submission Settings</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="flex items-center space-x-2">
                  <Checkbox id="enablePlagiarism" />
                  <Label htmlFor="enablePlagiarism" className="text-sm">
                    Enable plagiarism check
                  </Label>
                </div>
                
                <div className="flex items-center space-x-2">
                  <Checkbox id="autoGrade" />
                  <Label htmlFor="autoGrade" className="text-sm">
                    Auto-grade submissions
                  </Label>
                </div>
                
                <div className="flex items-center space-x-2">
                  <Checkbox id="sendNotifications" defaultChecked />
                  <Label htmlFor="sendNotifications" className="text-sm">
                    Send notifications to students
                  </Label>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>

        <div className="flex justify-end space-x-4">
          <Button variant="outline" type="button" onClick={handleBack}>
            Cancel
          </Button>
          <Button type="submit" className="min-w-32" disabled={isSubmitting}>
            {isSubmitting ? (
              <>
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                Creating...
              </>
            ) : (
              'Create Assignment'
            )}
          </Button>
        </div>
      </form>
      )}
      </main>
    </Navigation>
  );
}
