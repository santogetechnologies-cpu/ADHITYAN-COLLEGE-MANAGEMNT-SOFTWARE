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
import { getCourseSemesters, type CollegeCourse } from '@/constants/courses';
import { ArrowUpCircle, CheckCircle2, Loader2, Search, Users } from 'lucide-react';
import type { LifecycleStudentRow } from './types';

const ALL = '__all__';

interface PromotionSectionProps {
  students: LifecycleStudentRow[];
  courses: CollegeCourse[];
  loading: boolean;
  onRefresh: () => Promise<void>;
}

export function PromotionSection({ students, courses, loading, onRefresh }: PromotionSectionProps) {
  const { toast } = useToast();

  const [department, setDepartment] = useState(ALL);
  const [entryYear, setEntryYear] = useState(ALL);
  const [currentSem, setCurrentSem] = useState<string>('1');
  const [academicYear, setAcademicYear] = useState(
    `${new Date().getFullYear()}-${String(new Date().getFullYear() + 1).slice(2)}`
  );
  const [search, setSearch] = useState('');
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [confirmIds, setConfirmIds] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);

  const departments = useMemo(() => {
    const set = new Set<string>();
    courses.forEach((c) => {
      if (c.department) set.add(c.department);
    });
    students.forEach((s) => {
      if (s.department) set.add(s.department);
    });
    return Array.from(set).sort();
  }, [courses, students]);

  const filteredCourses = useMemo(() => {
    if (department === ALL) return courses;
    return courses.filter(
      (c) =>
        (c.department && c.department.toLowerCase() === department.toLowerCase()) ||
        c.name.toLowerCase() === department.toLowerCase()
    );
  }, [courses, department]);

  const years = useMemo(() => {
    const set = new Set<string>();
    students.forEach((s) => {
      if (s.entry_academic_year) set.add(s.entry_academic_year);
    });
    return Array.from(set).sort().reverse();
  }, [students]);

  const maxSemForSelection = useMemo(() => {
    if (department !== ALL) {
      const found = courses.find((c) => c.name === department || c.department === department);
      if (found?.durationYears) return found.durationYears * 2;
      const list = getCourseSemesters(department);
      if (list.length > 0) return list.length;
    }
    return 6;
  }, [department, courses]);

  const semesterOptions = useMemo(() => {
    const opts: string[] = [];
    for (let i = 1; i < maxSemForSelection; i++) {
      opts.push(String(i));
    }
    return opts.length > 0 ? opts : ['1', '2', '3', '4', '5'];
  }, [maxSemForSelection]);

  const classStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return students.filter((s) => {
      if (s.status !== 'active') return false;
      if (department !== ALL && (s.department || '').toLowerCase() !== department.toLowerCase()) return false;
      if (entryYear !== ALL && (s.entry_academic_year || '') !== entryYear) return false;
      if (currentSem !== ALL && s.current_semester !== Number(currentSem)) return false;

      const evalRes = evaluatePromotionEligibility(s.current_semester, maxSemForSelection);
      if (!evalRes.canPromote) return false;

      if (q) {
        const hit =
          s.name.toLowerCase().includes(q) ||
          s.student_id.toLowerCase().includes(q) ||
          (s.roll_number || '').toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [students, department, entryYear, currentSem, maxSemForSelection, search]);

  useEffect(() => {
    setPicked(new Set(classStudents.map((s) => s.id)));
  }, [classStudents]);

  const toggle = (id: string) => {
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const executePromotion = async () => {
    if (!confirmIds || confirmIds.length === 0 || busy) return;
    setBusy(true);
    try {
      const res = await campusOpsService.promote(
        confirmIds,
        'promote',
        maxSemForSelection,
        academicYear.trim() || undefined
      );

      const syncPayloads = confirmIds
        .map((sid) => {
          const st = students.find((x) => x.id === sid);
          if (!st || st.status !== 'active' || st.current_semester >= maxSemForSelection) return null;
          const nextSem = st.current_semester + 1;
          return {
            studentId: st.id,
            userId: st.user_id,
            email: st.email,
            semester: nextSem,
            className: buildPromotedClassName(st.class_name, st.department, nextSem),
            department: st.department,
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
              title: 'Semester Promotion Confirmed',
              message: `You have been promoted to Semester ${st.current_semester + 1} for Academic Year ${academicYear}.`,
              type: 'success',
              priority: 'high',
              is_read: false,
            })
            .catch(() => undefined);
        })
      );

      toast({
        title: 'Semester Promotion Completed',
        description: `${res.moved} student(s) promoted${res.skipped ? `, ${res.skipped} skipped (already promoted or final semester)` : ''}.`,
      });
      setConfirmIds(null);
      await onRefresh();
    } catch (e: any) {
      toast({
        title: 'Promotion Failed',
        description: e?.message || 'Could not promote selected students.',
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
            <ArrowUpCircle className="w-4 h-4 text-emerald-600" />
            Class-wise Semester Promotion
          </CardTitle>
          <CardDescription>
            Select Department, Course, Year, and Current Semester to promote selected students or the entire class. No Pass/Fail conditions apply; previous semester records remain intact.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Department</Label>
              <Select value={department} onValueChange={setDepartment}>
                <SelectTrigger className="text-xs"><SelectValue placeholder="All departments" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>All Departments</SelectItem>
                  {departments.map((d) => (
                    <SelectItem key={d} value={d}>{d}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold">Entry / Batch Year</Label>
              <Select value={entryYear} onValueChange={setEntryYear}>
                <SelectTrigger className="text-xs"><SelectValue placeholder="All years" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>All Years</SelectItem>
                  {years.map((y) => (
                    <SelectItem key={y} value={y}>{y}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold">Current Semester</Label>
              <Select value={currentSem} onValueChange={setCurrentSem}>
                <SelectTrigger className="text-xs"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>All Non-Final Semesters</SelectItem>
                  {semesterOptions.map((s) => (
                    <SelectItem key={s} value={s}>Semester {s} → Semester {Number(s) + 1}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold">Promotion Academic Year</Label>
              <Input
                value={academicYear}
                onChange={(e) => setAcademicYear(e.target.value)}
                placeholder="2026-27"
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
                placeholder="Filter students by name or ID..."
                className="pl-8 h-9 text-xs"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                disabled={picked.size === 0 || busy}
                onClick={() => setConfirmIds(Array.from(picked))}
                className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs"
              >
                <ArrowUpCircle className="w-3.5 h-3.5 mr-1.5" />
                Promote Selected ({picked.size})
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={classStudents.length === 0 || busy}
                onClick={() => setConfirmIds(classStudents.map((s) => s.id))}
                className="text-xs"
              >
                <Users className="w-3.5 h-3.5 mr-1.5" />
                Promote Entire Class ({classStudents.length})
              </Button>
            </div>
          </div>

          {loading ? (
            <div className="py-10 flex justify-center text-muted-foreground">
              <Loader2 className="w-5 h-5 animate-spin" />
            </div>
          ) : classStudents.length === 0 ? (
            <EmptyState
              title="No promotable students in this class"
              description="Adjust Department, Course, Year, or Current Semester filters. Final-semester students appear in the Graduation tab."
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
                        aria-label="Select all class students"
                        checked={classStudents.length > 0 && classStudents.every((s) => picked.has(s.id))}
                        onChange={(e) =>
                          setPicked(e.target.checked ? new Set(classStudents.map((s) => s.id)) : new Set())
                        }
                      />
                    </TableHead>
                    <TableHead>Student</TableHead>
                    <TableHead>Department / Class</TableHead>
                    <TableHead>Year</TableHead>
                    <TableHead>Current → Next Semester</TableHead>
                    <TableHead className="text-right">Quick Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {classStudents.map((s) => (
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
                      <TableCell className="text-xs">
                        <div>{s.department || '—'}</div>
                        <div className="text-muted-foreground">{s.class_name || `Semester ${s.current_semester}`}</div>
                      </TableCell>
                      <TableCell className="text-xs font-mono">{s.entry_academic_year || '—'}</TableCell>
                      <TableCell>
                        <Badge variant="outline" className="bg-emerald-50 text-emerald-700 border-emerald-200 text-xs">
                          <CheckCircle2 className="w-3 h-3 mr-1" />
                          Semester {s.current_semester} → Semester {s.current_semester + 1}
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
                          Promote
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

      <AlertDialog open={!!confirmIds} onOpenChange={(o) => !o && !busy && setConfirmIds(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Promote {confirmIds?.length ?? 0} student(s) to the next semester?
            </AlertDialogTitle>
            <AlertDialogDescription>
              This updates each student&apos;s current semester and class across all role portals while preserving all historical attendance, marks, and fee records. Duplicate promotions are blocked automatically.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={executePromotion} disabled={busy} className="bg-emerald-600 hover:bg-emerald-700">
              {busy ? <Loader2 className="w-4 h-4 mr-1.5 animate-spin" /> : null}
              Confirm Promotion
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
