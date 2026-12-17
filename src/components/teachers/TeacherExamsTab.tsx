import React, { useState, useEffect, useCallback } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { 
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription
} from '@/components/ui/dialog';
import { 
  Award, 
  BookOpen, 
  CheckCircle2, 
  FileText, 
  Plus, 
  Save, 
  Send, 
  TrendingUp, 
  Users, 
  Loader2,
  RefreshCw,
  AlertCircle,
  ShieldCheck
} from 'lucide-react';
import { db } from '@/services/supabase/database';
import { departmentSubjectsService } from '@/services/departmentSubjectsService';
import { examService } from '@/services/examService';
import { useAuth } from '@/context/AuthContext';
import { Exam, ExamResult, ExamSchedule, Profile } from '@/types/database.types';
import { useToast } from '@/hooks/use-toast';
import { useRealtimeSubscription } from '@/hooks/useRealtimeSubscription';

function normalizeClassStr(v?: string | null): string {
  return (v || '')
    .toLowerCase()
    .replace(/\bsem(?:ester)?\s*(\d+)/g, 'sem$1')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function classMatches(teacherClass?: string | null, scheduleClass?: string | null): boolean {
  const a = normalizeClassStr(teacherClass);
  const b = normalizeClassStr(scheduleClass);
  if (!a || !b) return !scheduleClass;
  if (a === b || a.includes(b) || b.includes(a)) return true;
  const semA = a.match(/sem\d+/)?.[0];
  const semB = b.match(/sem\d+/)?.[0];
  const courseA = a.replace(/year\s*\d+|sem\d+/g, '').trim();
  const courseB = b.replace(/year\s*\d+|sem\d+/g, '').trim();
  if (courseA && courseB && (courseA.includes(courseB) || courseB.includes(courseA))) {
    return !semA || !semB || semA === semB;
  }
  return false;
}

interface StudentMarkRow {
  studentId: string;
  studentName: string;
  rollNumber: string;
  marksObtained: number | string;
  remarks: string;
  resultId?: string;
}

interface TeacherExamsTabProps {
  initialClassName?: string;
}

export function TeacherExamsTab({ initialClassName }: TeacherExamsTabProps = {}) {
  const { user } = useAuth();
  const { toast } = useToast();

  const [assignedClasses, setAssignedClasses] = useState<string[]>([]);
  const [assignedSubjects, setAssignedSubjects] = useState<string[]>([]);
  const [assignedPairs, setAssignedPairs] = useState<Array<{ className: string; subject: string }>>([]);
  const [courseMgmtSubjects, setCourseMgmtSubjects] = useState<string[]>([]);
  const [loadingAssignments, setLoadingAssignments] = useState(true);

  // Selected filters
  const [selectedClass, setSelectedClass] = useState<string>(initialClassName || '');
  const [selectedSubject, setSelectedSubject] = useState<string>('');
  const [selectedExamId, setSelectedExamId] = useState<string>('');

  useEffect(() => {
    if (initialClassName) {
      setSelectedClass(initialClassName);
    }
  }, [initialClassName]);

  const [exams, setExams] = useState<Exam[]>([]);
  const [examSchedules, setExamSchedules] = useState<ExamSchedule[]>([]);
  const [examRows, setExamRows] = useState<StudentMarkRow[]>([]);
  const [maxMarks, setMaxMarks] = useState<number>(100);
  const [loadingRows, setLoadingRows] = useState(false);
  const [saving, setSaving] = useState(false);

  // New Exam Dialog
  const [newExamOpen, setNewExamOpen] = useState(false);
  const [newExamName, setNewExamName] = useState('');
  const [newExamType, setNewExamType] = useState('Unit Assessment');
  const [newExamMaxMarks, setNewExamMaxMarks] = useState(100);
  const [creatingExam, setCreatingExam] = useState(false);

  // 1. Load Teacher's Assigned Classes & Subjects
  const loadTeacherAssignments = useCallback(async () => {
    const teacherId = user?.id;
    const teacherName = user?.name;
    if (!teacherId) return;
    setLoadingAssignments(true);
    try {
      const data = await db.getTeacherAssignedClassesAndSubjects(teacherId, teacherName);
      setAssignedClasses(data.assignedClasses);
      setAssignedSubjects(data.assignedSubjects);
      setAssignedPairs(data.classSubjectPairs || []);

      if (data.assignedClasses.length > 0) {
        setSelectedClass(prev => data.assignedClasses.includes(prev) ? prev : data.assignedClasses[0]);
      }
      if (data.assignedSubjects.length > 0) {
        setSelectedSubject(prev => data.assignedSubjects.includes(prev) ? prev : data.assignedSubjects[0]);
      }
    } catch (err) {
      console.warn('TeacherExamsTab loadAssignments notice:', err);
    } finally {
      setLoadingAssignments(false);
    }
  }, [user?.id, user?.name]);

  useEffect(() => {
    loadTeacherAssignments();
  }, [loadTeacherAssignments]);

  // 2. Load Exams & Scheduled Papers
  const loadExams = useCallback(async () => {
    try {
      const [allExams, allSchedules] = await Promise.all([
        db.getExams(),
        db.getExamSchedules(),
      ]);
      setExams(allExams);
      setExamSchedules(allSchedules);
      if (allExams.length > 0 && !selectedExamId) {
        setSelectedExamId(allExams[0].id);
      }
    } catch (err) {
      console.warn('TeacherExamsTab loadExams notice:', err);
    }
  }, [selectedExamId]);

  useEffect(() => {
    loadExams();
  }, [loadExams]);

  // Real-time synchronization
  useRealtimeSubscription({ table: 'exams', onChange: loadExams, onReconnect: loadExams });
  useRealtimeSubscription({ table: 'exam_schedules', onChange: loadExams, onReconnect: loadExams });
  useRealtimeSubscription({ table: 'timetables', onChange: loadTeacherAssignments, onReconnect: loadTeacherAssignments });

  const loadCourseMgmtSubjects = useCallback(() => {
    if (!selectedClass) {
      setCourseMgmtSubjects([]);
      return;
    }
    void departmentSubjectsService
      .getSubjectsForCourse(selectedClass)
      .then(setCourseMgmtSubjects)
      .catch(() => setCourseMgmtSubjects([]));
  }, [selectedClass]);

  useEffect(() => {
    loadCourseMgmtSubjects();
    window.addEventListener('department_subjects_updated', loadCourseMgmtSubjects);
    return () => window.removeEventListener('department_subjects_updated', loadCourseMgmtSubjects);
  }, [loadCourseMgmtSubjects]);

  useRealtimeSubscription({ table: 'app_settings', onChange: loadCourseMgmtSubjects, onReconnect: loadCourseMgmtSubjects });

  // Merge assigned classes & subjects with Admin-scheduled exam papers for the selected exam/class
  const availableClasses = React.useMemo(() => {
    const set = new Set(assignedClasses);
    const isAdminLike = ['admin', 'principal', 'coe'].includes(user?.role ?? '');
    if (isAdminLike || set.size === 0) {
      examSchedules
        .filter((p) => (!selectedExamId || p.exam_id === selectedExamId) && p.class_name)
        .forEach((p) => { if (p.class_name) set.add(p.class_name); });
    }
    return Array.from(set);
  }, [assignedClasses, examSchedules, selectedExamId, user?.role]);

  const availableSubjects = React.useMemo(() => {
    const isAdminLike = ['admin', 'principal', 'coe'].includes(user?.role ?? '');
    const set = new Set<string>();
    const scheduledForSelection = examSchedules.filter((p) => {
      if (selectedExamId && p.exam_id !== selectedExamId) return false;
      if (!selectedClass) return true;
      return classMatches(selectedClass, p.class_name);
    });

    if (isAdminLike) {
      scheduledForSelection.forEach((p) => {
        if (p.subject) set.add(p.subject);
      });
      courseMgmtSubjects.forEach((s) => set.add(s));
      assignedSubjects.forEach((s) => set.add(s));
      return Array.from(set);
    }

    // For Teachers: strictly subjects assigned to this teacher for the selected class
    const pairsForClass = assignedPairs.filter(
      (p) => !selectedClass || classMatches(selectedClass, p.className)
    );
    const teacherClassSubjects = pairsForClass.map((p) => p.subject).filter(Boolean);
    const baseAssigned = teacherClassSubjects.length > 0 ? teacherClassSubjects : assignedSubjects;
    baseAssigned.forEach((s) => set.add(s));
    return Array.from(set);
  }, [assignedSubjects, assignedPairs, courseMgmtSubjects, examSchedules, selectedExamId, selectedClass, user?.role]);

  useEffect(() => {
    if (availableClasses.length > 0 && !availableClasses.includes(selectedClass)) {
      setSelectedClass(availableClasses[0]);
    }
  }, [availableClasses, selectedClass]);

  useEffect(() => {
    if (availableSubjects.length > 0 && !availableSubjects.includes(selectedSubject)) {
      setSelectedSubject(availableSubjects[0]);
    }
  }, [availableSubjects, selectedSubject]);

  // 3. Load Student Roster and Published Marks for (selectedExamId, selectedClass, selectedSubject)
  const loadMarksRoster = useCallback(async () => {
    if (!selectedClass) {
      setExamRows([]);
      return;
    }

    setLoadingRows(true);
    try {
      const [students, allResults, allSchedules] = await Promise.all([
        db.getStudentsByClass(selectedClass),
        db.getExamResults(),
        selectedExamId ? db.getExamSchedules({ examId: selectedExamId }) : Promise.resolve([]),
      ]);

      // Match paper by exam + normalized class/semester + subject
      const paper = allSchedules.find(
        (p) =>
          p.subject?.trim().toLowerCase() === selectedSubject.trim().toLowerCase() &&
          classMatches(selectedClass, p.class_name)
      ) || allSchedules.find((p) => p.subject?.trim().toLowerCase() === selectedSubject.trim().toLowerCase());
      setMaxMarks(paper?.max_marks && paper.max_marks > 0 ? paper.max_marks : 100);

      const rows: StudentMarkRow[] = students.map((s, idx) => {
        const existing = allResults.find(r => 
          r.student_id === s.id && 
          (r.exam_id === selectedExamId || !selectedExamId) &&
          (!selectedSubject || r.subject === selectedSubject)
        );

        return {
          studentId: s.id,
          studentName: s.name,
          rollNumber: s.roll_number || s.student_id || '',
          marksObtained: existing ? existing.marks_obtained : '',
          remarks: existing?.remarks || '',
          resultId: existing?.id,
        };
      });

      setExamRows(rows);
    } catch (err) {
      console.warn('loadMarksRoster warning:', err);
    } finally {
      setLoadingRows(false);
    }
  }, [selectedClass, selectedExamId, selectedSubject]);

  useEffect(() => {
    loadMarksRoster();
  }, [loadMarksRoster]);

  const handleMarkChange = (studentId: string, val: string) => {
    const effectiveMax = maxMarks > 0 ? maxMarks : 100;
    if (val === '') {
      setExamRows(prev => prev.map(r => r.studentId === studentId ? { ...r, marksObtained: '' } : r));
      return;
    }
    const parsed = Number(val);
    if (!Number.isFinite(parsed)) return;
    const num = Math.max(0, Math.min(effectiveMax, parsed));
    setExamRows(prev => prev.map(r => r.studentId === studentId ? { ...r, marksObtained: num } : r));
  };

  const handleRemarkChange = (studentId: string, remarks: string) => {
    setExamRows(prev => prev.map(r => r.studentId === studentId ? { ...r, remarks } : r));
  };

  const calculateGrade = (obtained: number, max: number): string => {
    const pct = (obtained / max) * 100;
    if (pct >= 90) return 'O';
    if (pct >= 80) return 'A';
    if (pct >= 70) return 'B+';
    if (pct >= 60) return 'B';
    if (pct >= 50) return 'C';
    return 'F';
  };

  // 4. Save marks (server validates against the paper; the Controller of Examinations publishes)
  const handleSaveMarks = async () => {
    if (!selectedExamId || !selectedSubject || !selectedClass) {
      toast({ title: "Missing details", description: "Select an assigned class, subject and examination.", variant: "destructive" });
      return;
    }
    const effectiveMax = maxMarks > 0 ? maxMarks : 100;
    const filledRows = examRows.filter(r => r.marksObtained !== '');
    if (filledRows.length === 0) {
      toast({ title: "No marks entered", description: "Enter marks for at least one student before saving.", variant: "destructive" });
      return;
    }

    setSaving(true);
    try {
      const { saved } = await examService.saveResults(filledRows.map(r => ({
        exam_id: selectedExamId, student_id: r.studentId, subject: selectedSubject,
        marks_obtained: Number(r.marksObtained), total_marks: effectiveMax
      })));
      toast({ title: "Marks saved", description: `${saved} mark(s) saved for ${selectedClass} (${selectedSubject}). Students and parents see them after the Controller of Examinations publishes the results.` });
      await loadMarksRoster();
    } catch (err: any) {
      toast({ title: "Marks not saved", description: err?.message || "Nothing was saved.", variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-white p-5 border border-slate-200 rounded-2xl shadow-2xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-[#1D61E7] flex items-center justify-center font-bold">
              <Award className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-bold text-slate-900">Examinations & Marks Evaluation Desk</h3>
                <Badge variant="outline" className="text-xs bg-primary/5 text-primary border-primary/20">
                  <ShieldCheck className="w-3 h-3 mr-1" /> Assigned Classes & Subjects Only
                </Badge>
              </div>
              <p className="text-xs text-slate-500">Enter marks for your classes. The Controller of Examinations publishes results to students and parents.</p>
            </div>
          </div>

          <div className="flex items-center space-x-2">
            <Button
              size="sm"
              onClick={handleSaveMarks}
              disabled={saving || examRows.length === 0}
              className="h-8 text-xs font-bold bg-[#1D61E7] hover:bg-blue-700 text-white rounded-xl shadow-xs"
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" /> : <Save className="w-3.5 h-3.5 mr-1" />}
              Save marks
            </Button>
          </div>
        </div>

        {/* Filter Selection Row: Strictly Assigned Classes & Subjects */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div>
            <Label className="text-[11px] font-bold text-slate-500">Assigned Class / Batch</Label>
            <Select value={selectedClass} onValueChange={setSelectedClass}>
              <SelectTrigger className="h-8 text-xs mt-1">
                <SelectValue placeholder="Select class" />
              </SelectTrigger>
              <SelectContent>
                {availableClasses.map(c => (
                  <SelectItem key={c} value={c}>{c}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div>
            <Label className="text-[11px] font-bold text-slate-500">Assigned Subject</Label>
            <Select value={selectedSubject} onValueChange={setSelectedSubject}>
              <SelectTrigger className="h-8 text-xs mt-1">
                <SelectValue placeholder="Select subject" />
              </SelectTrigger>
              <SelectContent>
                {availableSubjects.map(s => (
                  <SelectItem key={s} value={s}>{s}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div>
            <Label className="text-[11px] font-bold text-slate-500">Examination Assessment</Label>
            <Select 
              value={selectedExamId} 
              onValueChange={(val) => {
                setSelectedExamId(val);
              }}
            >
              <SelectTrigger className="h-8 text-xs mt-1">
                <SelectValue placeholder="Select exam" />
              </SelectTrigger>
              <SelectContent>
                {exams.map(e => (
                  <SelectItem key={e.id} value={e.id}>{e.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* Summary Metric Strip */}
        <div className="flex flex-wrap items-center justify-between p-3 bg-slate-50 rounded-xl border border-slate-200/80 text-xs gap-2">
          <div className="flex items-center space-x-4">
            <span>Enrolled Students: <strong className="text-slate-900">{examRows.length}</strong></span>
            <span>Max Marks: <strong className="text-[#1D61E7] font-mono">{maxMarks}</strong></span>
            <span>Graded Students: <strong className="text-emerald-700">{examRows.filter(r => r.marksObtained !== '').length}</strong></span>
          </div>
          <div className="text-[11px] text-slate-500">
            Grading Scale: <strong>O (≥90) • A (≥80) • B+ (≥70) • B (≥60) • C (≥50) • F (&lt;50)</strong>
          </div>
        </div>
      </div>

      {/* Marks Entry Ledger Table */}
      {loadingRows ? (
        <div className="flex items-center justify-center py-12 bg-white rounded-2xl border border-slate-200">
          <Loader2 className="w-6 h-6 animate-spin text-[#1D61E7]" />
          <span className="ml-2 text-xs text-slate-600">Loading student roster...</span>
        </div>
      ) : examRows.length === 0 ? (
        <Card className="shadow-sm border-slate-200">
          <CardContent className="p-10 text-center space-y-2 text-slate-500 text-xs">
            <Users className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="font-semibold text-slate-700">No Students Found</p>
            <p>No students enrolled in {selectedClass}.</p>
          </CardContent>
        </Card>
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-2xs">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px] font-bold">
                <tr>
                  <th className="p-3 w-12 text-center">#</th>
                  <th className="p-3">Student Name</th>
                  <th className="p-3">Roll / Reg. No</th>
                  <th className="p-3 w-36">Marks Obtained (Max: {maxMarks})</th>
                  <th className="p-3 w-20 text-center">Grade</th>
                  <th className="p-3">Faculty Remarks</th>
                  <th className="p-3 w-28 text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {examRows.map((row, idx) => {
                  const hasMark = row.marksObtained !== '';
                  const numMark = Number(row.marksObtained);
                  const grade = hasMark ? calculateGrade(numMark, maxMarks) : '-';
                  const passed = numMark >= (maxMarks * 0.5);

                  return (
                    <tr key={row.studentId} className="hover:bg-slate-50/60 transition-colors">
                      <td className="p-3 text-center text-slate-400 font-mono">{idx + 1}</td>
                      <td className="p-3 font-semibold text-slate-800">{row.studentName}</td>
                      <td className="p-3 font-mono text-slate-600">{row.rollNumber}</td>
                      <td className="p-3">
                        <Input
                          type="number"
                          min={0}
                          max={maxMarks}
                          placeholder={`0 - ${maxMarks}`}
                          value={row.marksObtained}
                          onChange={(e) => handleMarkChange(row.studentId, e.target.value)}
                          className="h-8 text-xs font-mono font-bold"
                        />
                      </td>
                      <td className="p-3 text-center">
                        <Badge 
                          variant="outline" 
                          className={`font-mono text-xs font-bold ${
                            !hasMark 
                              ? 'bg-slate-50 text-slate-400' 
                              : passed 
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200' 
                              : 'bg-rose-50 text-rose-700 border-rose-200'
                          }`}
                        >
                          {grade}
                        </Badge>
                      </td>
                      <td className="p-3">
                        <Input
                          type="text"
                          placeholder="Feedback or observations..."
                          value={row.remarks}
                          onChange={(e) => handleRemarkChange(row.studentId, e.target.value)}
                          className="h-8 text-xs"
                        />
                      </td>
                      <td className="p-3 text-center">
                        {row.resultId ? (
                          <Badge variant="secondary" className="text-[10px] bg-emerald-50 text-emerald-700 border-emerald-200">
                            <CheckCircle2 className="w-3 h-3 mr-0.5 inline" /> Published
                          </Badge>
                        ) : hasMark ? (
                          <Badge variant="outline" className="text-[10px] text-amber-700 border-amber-300 bg-amber-50">
                            Pending Save
                          </Badge>
                        ) : (
                          <span className="text-[11px] text-slate-400">Unassessed</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Create Assessment Dialog */}
    </div>
  );
}

