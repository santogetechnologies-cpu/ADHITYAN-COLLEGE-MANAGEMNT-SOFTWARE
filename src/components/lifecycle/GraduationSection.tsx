import { useEffect, useMemo, useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { useToast } from '@/hooks/use-toast';
import { db } from '@/services/supabase/database';
import { campusOpsService } from '@/services/campusOpsService';
import { buildPromotedClassName, evaluatePromotionEligibility } from '@/lib/promotionHelpers';
import type { CollegeCourse } from '@/constants/courses';
import { Award, CheckCircle2, GraduationCap, Loader2, Search } from 'lucide-react';
import type { LifecycleStudentRow } from './types';

const ALL = '__all__';

interface GraduationSectionProps {
  students: LifecycleStudentRow[];
  courses: CollegeCourse[];
  loading: boolean;
  onRefresh: () => Promise<void>;
}

export function GraduationSection({ students, courses, loading, onRefresh }: GraduationSectionProps) {
  const { toast } = useToast();

  const [department, setDepartment] = useState(ALL);
  const [entryYear, setEntryYear] = useState(ALL);
  const [finalSemester, setFinalSemester] = useState<number>(6);
  const [academicYear, setAcademicYear] = useState(
    `${new Date().getFullYear()}-${String(new Date().getFullYear() + 1).slice(2)}`
  );
  const [search, setSearch] = useState('');
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [confirmIds, setConfirmIds] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);

  const departments = useMemo(() => {
    const set = new Set<string>();
    courses.forEach((c) => set.add(c.name));
    students.forEach((s) => {
      if (s.department) set.add(s.department);
    });
    return Array.from(set).sort();
  }, [courses, students]);

  const years = useMemo(() => {
    const set = new Set<string>();
    students.forEach((s) => {
      if (s.entry_academic_year) set.add(s.entry_academic_year);
    });
    return Array.from(set).sort().reverse();
  }, [students]);

  const eligibleFinalists = useMemo(() => {
    const q = search.trim().toLowerCase();
    return students.filter((s) => {
      if (s.status !== 'active') return false;
      if (department !== ALL && (s.department || '').toLowerCase() !== department.toLowerCase()) return false;
      if (entryYear !== ALL && (s.entry_academic_year || '') !== entryYear) return false;
      if (!evaluatePromotionEligibility(s.current_semester, finalSemester).canGraduate) return false;
      if (q) {
        const hit =
          s.name.toLowerCase().includes(q) ||
          s.student_id.toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [students, department, entryYear, finalSemester, search]);

  const graduatedList = useMemo(() => {
    return students.filter((s) => {
      if (s.status !== 'graduated') return false;
      if (department !== ALL && (s.department || '').toLowerCase() !== department.toLowerCase()) return false;
      if (entryYear !== ALL && (s.entry_academic_year || '') !== entryYear) return false;
      return true;
    });
  }, [students, department, entryYear]);

  useEffect(() => {
    setPicked(new Set(eligibleFinalists.map((s) => s.id)));
  }, [eligibleFinalists]);

  const toggle = (id: string) => {
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const executeGraduation = async () => {
    if (!confirmIds || confirmIds.length === 0 || busy) return;
    setBusy(true);
    try {
      const res = await campusOpsService.promote(
        confirmIds,
        'graduate',
        finalSemester,
        academicYear.trim() || undefined
      );

      const syncPayloads = confirmIds
        .map((sid) => {
          const st = students.find((x) => x.id === sid);
          if (!st) return null;
          return {
            studentId: st.id,
            userId: st.user_id,
            email: st.email,
            semester: st.current_semester,
            className: buildPromotedClassName(st.class_name, st.department, st.current_semester),
            department: st.department,
            status: 'graduated',
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);

      if (syncPayloads.length > 0) {
        await campusOpsService.syncStudentSemesters(syncPayloads);
      }

      await Promise.all(
        confirmIds.map((sid) => {
          const st = students.find((x) => x.id === sid);
          if (!st?.user_id) return Promise.resolve();
          return db
            .createNotification({
              user_id: st.user_id,
              title: 'Graduation Confirmed',
              message: `Congratulations! Your course completion and graduation status have been recorded for Academic Year ${academicYear}.`,
              type: 'success',
              priority: 'high',
              is_read: false,
            })
            .catch(() => undefined);
        })
      );

      toast({
        title: 'Graduation Recorded',
        description: `${res.moved} final-semester student(s) marked as Graduated${res.skipped ? `, ${res.skipped} skipped` : ''}.`,
      });
      setConfirmIds(null);
      await onRefresh();
    } catch (e: any) {
      toast({
        title: 'Graduation Failed',
        description: e?.message || 'Could not graduate selected students.',
        variant: 'destructive',
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <GraduationCap className="w-4 h-4 text-blue-600" />
            Final-Semester Graduation
          </CardTitle>
          <CardDescription>
            Only active students who have reached the final semester (Semester {finalSemester}+) can be marked as Graduated after completing their course.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Department / Course</Label>
              <Select
                value={department}
                onValueChange={(v) => {
                  setDepartment(v);
                  const found = courses.find((c) => c.name === v);
                  if (found?.durationYears) setFinalSemester(found.durationYears * 2);
                }}
              >
                <SelectTrigger className="text-xs"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>All Courses / Departments</SelectItem>
                  {departments.map((d) => (
                    <SelectItem key={d} value={d}>{d}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold">Entry / Batch Year</Label>
              <Select value={entryYear} onValueChange={setEntryYear}>
                <SelectTrigger className="text-xs"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>All Years</SelectItem>
                  {years.map((y) => (
                    <SelectItem key={y} value={y}>{y}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold">Final Semester Cutoff</Label>
              <Input
                type="number"
                min={1}
                max={12}
                value={finalSemester}
                onChange={(e) => setFinalSemester(Math.max(1, Number(e.target.value) || 6))}
                className="text-xs font-mono"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold">Graduation Year</Label>
              <Input
                value={academicYear}
                onChange={(e) => setAcademicYear(e.target.value)}
                className="text-xs font-mono"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t">
            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-3 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search final-semester students..."
                className="pl-8 h-9 text-xs"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                disabled={picked.size === 0 || busy}
                onClick={() => setConfirmIds(Array.from(picked))}
                className="bg-blue-600 hover:bg-blue-700 text-white text-xs"
              >
                <GraduationCap className="w-3.5 h-3.5 mr-1.5" />
                Graduate Selected ({picked.size})
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={eligibleFinalists.length === 0 || busy}
                onClick={() => setConfirmIds(eligibleFinalists.map((s) => s.id))}
                className="text-xs"
              >
                <Award className="w-3.5 h-3.5 mr-1.5" />
                Graduate Entire Cohort ({eligibleFinalists.length})
              </Button>
            </div>
          </div>

          {loading ? (
            <div className="py-10 flex justify-center text-muted-foreground">
              <Loader2 className="w-5 h-5 animate-spin" />
            </div>
          ) : eligibleFinalists.length === 0 ? (
            <EmptyState
              title="No final-semester students awaiting graduation"
              description={`Only active students in Semester ${finalSemester} or higher are eligible for graduation.`}
              size="sm"
            />
          ) : (
            <div className="overflow-x-auto border rounded-lg">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-10">
                      <input
                        type="checkbox"
                        aria-label="Select all graduating students"
                        checked={eligibleFinalists.length > 0 && eligibleFinalists.every((s) => picked.has(s.id))}
                        onChange={(e) =>
                          setPicked(e.target.checked ? new Set(eligibleFinalists.map((s) => s.id)) : new Set())
                        }
                      />
                    </TableHead>
                    <TableHead>Student</TableHead>
                    <TableHead>Department / Course</TableHead>
                    <TableHead>Current Semester</TableHead>
                    <TableHead className="text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {eligibleFinalists.map((s) => (
                    <TableRow key={s.id}>
                      <TableCell>
                        <input
                          type="checkbox"
                          aria-label={`Select ${s.name}`}
                          checked={picked.has(s.id)}
                          onChange={() => toggle(s.id)}
                        />
                      </TableCell>
                      <TableCell>
                        <div className="font-medium text-sm">{s.name}</div>
                        <div className="text-xs font-mono text-muted-foreground">{s.student_id}</div>
                      </TableCell>
                      <TableCell className="text-xs">{s.department || '—'}</TableCell>
                      <TableCell>
                        <Badge variant="outline" className="bg-blue-50 text-blue-700 border-blue-200 text-xs">
                          <CheckCircle2 className="w-3 h-3 mr-1" />
                          Semester {s.current_semester} (Final)
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 text-xs"
                          disabled={busy}
                          onClick={() => setConfirmIds([s.id])}
                        >
                          Mark Graduated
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

      {/* Graduated Alumni / Completed Cohort */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Graduated Students ({graduatedList.length})</CardTitle>
        </CardHeader>
        <CardContent>
          {graduatedList.length === 0 ? (
            <EmptyState title="No graduated students recorded yet" size="sm" />
          ) : (
            <div className="overflow-x-auto border rounded-lg">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Student</TableHead>
                    <TableHead>Department / Course</TableHead>
                    <TableHead>Completed Semester</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {graduatedList.slice(0, 100).map((s) => (
                    <TableRow key={s.id}>
                      <TableCell>
                        <div className="font-medium text-sm">{s.name}</div>
                        <div className="text-xs font-mono text-muted-foreground">{s.student_id}</div>
                      </TableCell>
                      <TableCell className="text-xs">{s.department || '—'}</TableCell>
                      <TableCell className="text-xs">Semester {s.current_semester}</TableCell>
                      <TableCell>
                        <Badge className="bg-blue-600 text-white text-xs">Graduated</Badge>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <AlertDialog open={!!confirmIds} onOpenChange={(o) => !o && !busy && setConfirmIds(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Mark {confirmIds?.length ?? 0} student(s) as Graduated?</AlertDialogTitle>
            <AlertDialogDescription>
              Only final-semester students are marked as Graduated. All previous semester attendance, marks, and academic records remain preserved in Supabase.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={executeGraduation} disabled={busy} className="bg-blue-600 hover:bg-blue-700">
              {busy ? <Loader2 className="w-4 h-4 mr-1.5 animate-spin" /> : null}
              Confirm Graduation
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
