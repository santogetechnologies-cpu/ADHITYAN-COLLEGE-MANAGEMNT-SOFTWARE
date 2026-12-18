import { useCallback, useEffect, useMemo, useState } from 'react';
import { Navigation } from '@/components/Navigation';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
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
import { supabase } from '@/lib/supabase';
import { db } from '@/services/supabase/database';
import { useCollegeCourses } from '@/hooks/useCollegeCourses';
import { getCourseSemesters } from '@/constants/courses';
import { exportToCSV, printDocument } from '@/lib/exportUtils';
import { GraduationCap, ArrowUpCircle, Undo2, Loader2, Download, Printer, CheckCircle2, AlertTriangle } from 'lucide-react';
import { campusOpsService, PromotionBatch, PromotionCandidate } from '@/services/campusOpsService';

const ALL = '__all__';

interface EnrichedCandidate extends PromotionCandidate {
  attendancePct: number | null;
  avgMarksPct: number | null;
  eligibleForPromotion: boolean;
  eligibleForGraduation: boolean;
  ineligibilityReasons: string[];
}

export default function StudentPromotion() {
  const { toast } = useToast();
  const { collegeCourses } = useCollegeCourses();

  const [dept, setDept] = useState(ALL);
  const [cls, setCls] = useState('');
  const [sem, setSem] = useState(ALL);
  const [maxSem, setMaxSem] = useState(6);
  const [year, setYear] = useState(`${new Date().getFullYear()}-${String(new Date().getFullYear() + 1).slice(2)}`);

  // Eligibility rules
  const [minAttendance, setMinAttendance] = useState(75);
  const [maxArrearsAllowed, setMaxArrearsAllowed] = useState(2);
  const [blockWithDues, setBlockWithDues] = useState(true);

  const [rows, setRows] = useState<PromotionCandidate[]>([]);
  const [attendanceMap, setAttendanceMap] = useState<Map<string, number>>(new Map());
  const [marksMap, setMarksMap] = useState<Map<string, number>>(new Map());

  const [searchQuery, setSearchQuery] = useState('');
  const [eligibilityFilter, setEligibilityFilter] = useState<'all' | 'eligible' | 'ineligible'>('all');
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [history, setHistory] = useState<PromotionBatch[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<{ action: 'promote' | 'graduate'; ids: string[] } | null>(null);
  const [undo, setUndo] = useState<PromotionBatch | null>(null);
  const [busy, setBusy] = useState(false);

  const availableSemesters = useMemo(() => {
    if (dept === ALL) return ['1', '2', '3', '4', '5', '6', '7', '8'];
    return getCourseSemesters(dept).map((s) => s.replace(/\D/g, '')).filter(Boolean);
  }, [dept]);

  const loadHistory = useCallback(() => {
    campusOpsService.promotionHistory().then(setHistory).catch(() => setHistory([]));
  }, []);

  const loadStudentTelemetry = useCallback(async (studentIds: string[]) => {
    if (studentIds.length === 0) return;
    try {
      const [attRes, resRes] = await Promise.all([
        supabase.from('student_attendance').select('student_id, status').in('student_id', studentIds),
        supabase.from('exam_results').select('student_id, marks_obtained, max_marks').in('student_id', studentIds),
      ]);

      const attBuckets = new Map<string, { present: number; total: number }>();
      for (const a of (attRes.data || []) as any[]) {
        if (!a.student_id) continue;
        const cur = attBuckets.get(a.student_id) || { present: 0, total: 0 };
        cur.total += 1;
        if (['present', 'late', 'excused'].includes(String(a.status || '').toLowerCase())) {
          cur.present += 1;
        }
        attBuckets.set(a.student_id, cur);
      }
      const nextAtt = new Map<string, number>();
      attBuckets.forEach((v, k) => {
        if (v.total > 0) nextAtt.set(k, Math.round((v.present / v.total) * 100));
      });
      setAttendanceMap(nextAtt);

      const marksBuckets = new Map<string, { sumPct: number; count: number }>();
      for (const r of (resRes.data || []) as any[]) {
        if (!r.student_id || Number(r.max_marks || 0) <= 0) continue;
        const cur = marksBuckets.get(r.student_id) || { sumPct: 0, count: 0 };
        cur.sumPct += (Number(r.marks_obtained || 0) / Number(r.max_marks)) * 100;
        cur.count += 1;
        marksBuckets.set(r.student_id, cur);
      }
      const nextMarks = new Map<string, number>();
      marksBuckets.forEach((v, k) => {
        if (v.count > 0) nextMarks.set(k, Math.round(v.sumPct / v.count));
      });
      setMarksMap(nextMarks);
    } catch (err) {
      console.warn('Telemetry fetch warning:', err);
    }
  }, []);

  const search = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await campusOpsService.promotionPreview({
        department: dept === ALL ? '' : dept.trim(),
        className: cls.trim(),
        semester: sem === ALL ? null : Number(sem),
      });
      setRows(list);
      await loadStudentTelemetry(list.map((r) => r.id));
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [dept, cls, sem, loadStudentTelemetry]);

  useEffect(() => {
    loadHistory();
    void search();
  }, [loadHistory, search]);

  const enrichedRows: EnrichedCandidate[] = useMemo(() => {
    return rows.map((r) => {
      const att = attendanceMap.has(r.id) ? attendanceMap.get(r.id)! : null;
      const avgMarks = marksMap.has(r.id) ? marksMap.get(r.id)! : null;
      const reasons: string[] = [];

      if (att !== null && att < minAttendance) {
        reasons.push(`Attendance ${att}% < ${minAttendance}%`);
      }
      if (r.arrear_subjects > maxArrearsAllowed) {
        reasons.push(`${r.arrear_subjects} failed/arrear subject(s) > ${maxArrearsAllowed}`);
      }
      if (blockWithDues && Number(r.dues) > 0) {
        reasons.push(`Pending dues ₹${Number(r.dues).toLocaleString('en-IN')}`);
      }

      const isFinalSem = r.semester >= maxSem;
      const eligibleForGraduation = isFinalSem && reasons.length === 0;
      const eligibleForPromotion = !isFinalSem && reasons.length === 0;
      if (isFinalSem && reasons.length === 0) {
        reasons.push(`Final semester (${r.semester}/${maxSem}) — Ready to Graduate`);
      }

      return {
        ...r,
        attendancePct: att,
        avgMarksPct: avgMarks,
        eligibleForPromotion,
        eligibleForGraduation,
        ineligibilityReasons: reasons,
      };
    });
  }, [rows, attendanceMap, marksMap, minAttendance, maxArrearsAllowed, blockWithDues, maxSem]);

  // Pre-select eligible students whenever eligibility results update
  useEffect(() => {
    setPicked(
      new Set(
        enrichedRows
          .filter((r) => r.eligibleForPromotion || r.eligibleForGraduation)
          .map((r) => r.id)
      )
    );
  }, [enrichedRows]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return enrichedRows.filter((r) => {
      if (q && !r.name.toLowerCase().includes(q) && !r.student_id.toLowerCase().includes(q)) {
        return false;
      }
      const isElig = r.eligibleForPromotion || r.eligibleForGraduation;
      if (eligibilityFilter === 'eligible' && !isElig) return false;
      if (eligibilityFilter === 'ineligible' && isElig) return false;
      return true;
    });
  }, [enrichedRows, searchQuery, eligibilityFilter]);

  const stats = useMemo(() => {
    const eligiblePromo = enrichedRows.filter((r) => r.eligibleForPromotion).length;
    const eligibleGrad = enrichedRows.filter((r) => r.eligibleForGraduation).length;
    const ineligible = enrichedRows.filter((r) => !r.eligibleForPromotion && !r.eligibleForGraduation).length;
    return { eligiblePromo, eligibleGrad, ineligible };
  }, [enrichedRows]);

  const toggle = (id: string) =>
    setPicked((p) => {
      const n = new Set(p);
      if (n.has(id)) {
        n.delete(id);
      } else {
        n.add(id);
      }
      return n;
    });

  const run = async () => {
    if (!confirm || confirm.ids.length === 0) return;
    setBusy(true);
    try {
      const r = await campusOpsService.promote(confirm.ids, confirm.action, maxSem, year);
      // Notify processed students
      await Promise.all(
        confirm.ids.map((sid) =>
          db
            .createNotification({
              user_id: sid,
              title: confirm.action === 'promote' ? 'Academic Promotion Confirmed' : 'Graduation Confirmed',
              message:
                confirm.action === 'promote'
                  ? `You have been promoted to the next semester for academic year ${year}.`
                  : `Congratulations! Your graduation status has been recorded for academic year ${year}.`,
              type: 'success',
              priority: 'high',
              is_read: false,
            })
            .catch(() => undefined)
        )
      );

      toast({
        title: confirm.action === 'promote' ? 'Promotion completed' : 'Graduation completed',
        description: `${r.moved} updated${r.skipped ? `, ${r.skipped} skipped` : ''}.`,
      });
      setConfirm(null);
      await search();
      loadHistory();
    } catch (e: any) {
      toast({ title: 'Could not complete that', description: e.message, variant: 'destructive' });
    } finally {
      setBusy(false);
    }
  };

  const doUndo = async () => {
    if (!undo) return;
    setBusy(true);
    try {
      const r = await campusOpsService.promotionUndo(undo.batch_id);
      toast({ title: 'Promotion undone', description: `${r.restored} students restored.` });
      setUndo(null);
      await search();
      loadHistory();
    } catch (e: any) {
      toast({ title: 'Could not undo', description: e.message, variant: 'destructive' });
    } finally {
      setBusy(false);
    }
  };

  const exportPreviewCSV = () => {
    exportToCSV(
      `promotion-eligibility-${year}`,
      ['Student ID', 'Name', 'Department', 'Class', 'Semester', 'Attendance %', 'Avg Marks %', 'Dues', 'Arrears', 'Status', 'Notes'],
      filteredRows.map((r) => [
        r.student_id,
        r.name,
        r.department || '',
        r.class_name || '',
        r.semester,
        r.attendancePct !== null ? `${r.attendancePct}%` : '—',
        r.avgMarksPct !== null ? `${r.avgMarksPct}%` : '—',
        r.dues,
        r.arrear_subjects,
        r.eligibleForGraduation ? 'Eligible (Graduate)' : r.eligibleForPromotion ? 'Eligible (Promote)' : 'Ineligible',
        r.ineligibilityReasons.join('; '),
      ])
    );
  };

  const exportPreviewPDF = () => {
    const esc = (v: unknown) =>
      String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
    const htmlRows = filteredRows
      .map(
        (r) =>
          `<tr><td>${esc(r.name)} (${esc(r.student_id)})</td><td>${esc(r.class_name || '—')}</td><td>Sem ${r.semester}</td><td>${r.attendancePct !== null ? `${r.attendancePct}%` : '—'}</td><td>₹${Number(r.dues).toLocaleString('en-IN')}</td><td>${r.eligibleForGraduation ? 'Graduate' : r.eligibleForPromotion ? 'Promote' : 'Ineligible'}</td><td>${esc(r.ineligibilityReasons.join(', ') || 'Eligible')}</td></tr>`
      )
      .join('');
    printDocument(
      `Year-End Promotion Report ${year}`,
      `<h2>Year-End Promotion &amp; Graduation Eligibility (${esc(year)})</h2><table border="1" cellpadding="6" style="width:100%;border-collapse:collapse;"><tr><th>Student</th><th>Class</th><th>Sem</th><th>Attendance</th><th>Dues</th><th>Eligibility</th><th>Remarks</th></tr>${htmlRows || '<tr><td colspan="7">No students listed.</td></tr>'}</table>`
    );
  };

  return (
    <Navigation className="min-h-screen bg-slate-50">
      <main className="max-w-6xl mx-auto p-4 sm:p-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
              <GraduationCap className="w-6 h-6" /> Year-End Promotion &amp; Graduation
            </h1>
            <p className="text-sm text-slate-500">
              Evaluate attendance, exam marks, arrears, and fee dues from Supabase before promoting or graduating students.
            </p>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={exportPreviewCSV} disabled={filteredRows.length === 0}>
              <Download className="w-4 h-4 mr-1.5" /> Export CSV
            </Button>
            <Button variant="outline" size="sm" onClick={exportPreviewPDF} disabled={filteredRows.length === 0}>
              <Printer className="w-4 h-4 mr-1.5" /> Export PDF
            </Button>
          </div>
        </div>

        {/* Summary Stats */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <Card><CardContent className="p-4"><div className="text-xs text-slate-500">Total Listed</div><div className="text-2xl font-bold mt-1">{enrichedRows.length}</div></CardContent></Card>
          <Card><CardContent className="p-4"><div className="text-xs text-slate-500">Eligible to Promote</div><div className="text-2xl font-bold text-emerald-600 mt-1">{stats.eligiblePromo}</div></CardContent></Card>
          <Card><CardContent className="p-4"><div className="text-xs text-slate-500">Ready to Graduate</div><div className="text-2xl font-bold text-blue-600 mt-1">{stats.eligibleGrad}</div></CardContent></Card>
          <Card><CardContent className="p-4"><div className="text-xs text-slate-500">Ineligible / Flagged</div><div className="text-2xl font-bold text-rose-600 mt-1">{stats.ineligible}</div></CardContent></Card>
        </div>

        {/* Filter & Eligibility Configuration */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">1. Select Cohort &amp; Eligibility Criteria</CardTitle>
            <CardDescription>Filter by Admin-created course/department and semester, and configure promotion rules.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5 items-end">
              <div className="space-y-1">
                <Label>Department / Course</Label>
                <Select
                  value={dept}
                  onValueChange={(val) => {
                    setDept(val);
                    const found = collegeCourses.find((c) => c.name === val);
                    if (found?.durationYears) setMaxSem(found.durationYears * 2);
                  }}
                >
                  <SelectTrigger><SelectValue placeholder="All departments" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value={ALL}>All departments</SelectItem>
                    {collegeCourses.map((c) => (
                      <SelectItem key={c.id} value={c.name}>{c.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Class Filter</Label>
                <Input value={cls} onChange={(e) => setCls(e.target.value)} placeholder="Optional class filter" />
              </div>
              <div className="space-y-1">
                <Label>Current Semester</Label>
                <Select value={sem} onValueChange={setSem}>
                  <SelectTrigger><SelectValue placeholder="All semesters" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value={ALL}>All semesters</SelectItem>
                    {availableSemesters.map((s) => (
                      <SelectItem key={s} value={s}>Semester {s}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Final Semester</Label>
                <Input type="number" min={1} max={12} value={maxSem} onChange={(e) => setMaxSem(Number(e.target.value) || 6)} />
              </div>
              <Button onClick={search} disabled={loading}>
                {loading ? 'Loading…' : 'Load Students'}
              </Button>
            </div>

            <div className="grid gap-3 sm:grid-cols-3 pt-2 border-t items-center">
              <div className="flex items-center gap-2">
                <Label className="text-xs whitespace-nowrap">Min Attendance %:</Label>
                <Input
                  type="number"
                  min={0}
                  max={100}
                  value={minAttendance}
                  onChange={(e) => setMinAttendance(Number(e.target.value) || 0)}
                  className="h-8 w-20 font-mono text-xs"
                />
              </div>
              <div className="flex items-center gap-2">
                <Label className="text-xs whitespace-nowrap">Max Arrears Allowed:</Label>
                <Input
                  type="number"
                  min={0}
                  max={20}
                  value={maxArrearsAllowed}
                  onChange={(e) => setMaxArrearsAllowed(Number(e.target.value) || 0)}
                  className="h-8 w-20 font-mono text-xs"
                />
              </div>
              <label className="flex items-center justify-between gap-2 text-xs font-medium">
                <span>Flag Pending Fee Dues as Ineligible</span>
                <Switch checked={blockWithDues} onCheckedChange={setBlockWithDues} />
              </label>
            </div>
          </CardContent>
        </Card>

        {/* Review & Execute */}
        <Card>
          <CardHeader className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <CardTitle className="text-base">2. Review Eligibility &amp; Process</CardTitle>
              <CardDescription>
                {filteredRows.length
                  ? `${picked.size} of ${enrichedRows.length} selected for batch action`
                  : 'No students matching filters.'}
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-end gap-2">
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search name or ID..."
                className="h-9 w-44"
              />
              <Select value={eligibilityFilter} onValueChange={(v) => setEligibilityFilter(v as any)}>
                <SelectTrigger className="h-9 w-36 text-xs"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Students</SelectItem>
                  <SelectItem value="eligible">Eligible Only</SelectItem>
                  <SelectItem value="ineligible">Ineligible Only</SelectItem>
                </SelectContent>
              </Select>
              <div>
                <Label className="text-[11px]">Academic Year</Label>
                <Input className="h-9 w-28" value={year} onChange={(e) => setYear(e.target.value)} />
              </div>
              <Button disabled={!picked.size || busy} onClick={() => setConfirm({ action: 'promote', ids: [...picked] })}>
                <ArrowUpCircle className="w-4 h-4 mr-1.5" /> Promote Selected
              </Button>
              <Button variant="outline" disabled={!picked.size || busy} onClick={() => setConfirm({ action: 'graduate', ids: [...picked] })}>
                <GraduationCap className="w-4 h-4 mr-1.5" /> Graduate Selected
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            {error ? (
              <div className="text-sm text-red-600 text-center py-6">{error}</div>
            ) : loading ? (
              <div className="py-10 flex justify-center text-slate-400">
                <Loader2 className="w-5 h-5 animate-spin" />
              </div>
            ) : filteredRows.length === 0 ? (
              <EmptyState title="No students listed" description="Adjust filters or press Load Students." size="sm" />
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-10">
                        <input
                          type="checkbox"
                          aria-label="Select all"
                          checked={filteredRows.length > 0 && filteredRows.every((r) => picked.has(r.id))}
                          onChange={(e) =>
                            setPicked(e.target.checked ? new Set(filteredRows.map((r) => r.id)) : new Set())
                          }
                        />
                      </TableHead>
                      <TableHead>Student</TableHead>
                      <TableHead>Class &amp; Sem</TableHead>
                      <TableHead className="text-right">Attendance</TableHead>
                      <TableHead className="text-right">Avg Marks</TableHead>
                      <TableHead className="text-right">Dues</TableHead>
                      <TableHead>Eligibility &amp; Reasons</TableHead>
                      <TableHead className="text-right">Action</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredRows.map((r) => {
                      const isElig = r.eligibleForPromotion || r.eligibleForGraduation;
                      return (
                        <TableRow key={r.id}>
                          <TableCell>
                            <input
                              type="checkbox"
                              aria-label={`Select ${r.name}`}
                              checked={picked.has(r.id)}
                              onChange={() => toggle(r.id)}
                            />
                          </TableCell>
                          <TableCell>
                            <div className="font-medium">{r.name}</div>
                            <div className="text-xs text-slate-500 font-mono">{r.student_id}</div>
                          </TableCell>
                          <TableCell>
                            <div className="text-sm">{r.class_name || r.department || '—'}</div>
                            <div className="text-xs text-slate-500">Semester {r.semester}</div>
                          </TableCell>
                          <TableCell className="text-right font-mono text-xs">
                            {r.attendancePct !== null ? `${r.attendancePct}%` : '—'}
                          </TableCell>
                          <TableCell className="text-right font-mono text-xs">
                            {r.avgMarksPct !== null ? `${r.avgMarksPct}%` : '—'}
                          </TableCell>
                          <TableCell className="text-right">
                            {Number(r.dues) > 0 ? (
                              <Badge variant="outline" className="text-rose-700 border-rose-300">
                                ₹{Number(r.dues).toLocaleString('en-IN')}
                              </Badge>
                            ) : (
                              <span className="text-xs text-slate-400">Clear</span>
                            )}
                          </TableCell>
                          <TableCell>
                            {isElig ? (
                              <Badge variant="outline" className="bg-emerald-50 text-emerald-700 border-emerald-200 text-xs">
                                <CheckCircle2 className="w-3 h-3 mr-1" />
                                {r.eligibleForGraduation ? 'Eligible to Graduate' : 'Eligible to Promote'}
                              </Badge>
                            ) : (
                              <div className="space-y-1">
                                <Badge variant="outline" className="bg-rose-50 text-rose-700 border-rose-200 text-xs">
                                  <AlertTriangle className="w-3 h-3 mr-1" /> Ineligible
                                </Badge>
                                <div className="text-[11px] text-rose-700">
                                  {r.ineligibilityReasons.join(' · ')}
                                </div>
                              </div>
                            )}
                          </TableCell>
                          <TableCell className="text-right whitespace-nowrap">
                            {r.semester >= maxSem ? (
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 text-xs"
                                disabled={busy}
                                onClick={() => setConfirm({ action: 'graduate', ids: [r.id] })}
                              >
                                Graduate
                              </Button>
                            ) : (
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 text-xs"
                                disabled={busy}
                                onClick={() => setConfirm({ action: 'promote', ids: [r.id] })}
                              >
                                Promote
                              </Button>
                            )}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Promotion & Graduation History */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Promotion &amp; Graduation History</CardTitle>
          </CardHeader>
          <CardContent>
            {history.length === 0 ? (
              <EmptyState title="No promotions yet" size="sm" />
            ) : (
              <ul className="divide-y">
                {history.map((h) => (
                  <li key={h.batch_id} className="py-2.5 flex items-center justify-between gap-3 text-sm">
                    <div>
                      <span className="font-medium capitalize">{h.action}d</span> · {h.count} student(s)
                      {h.academic_year ? ` · ${h.academic_year}` : ''}
                      <div className="text-xs text-slate-500">{new Date(h.at).toLocaleString()}</div>
                    </div>
                    {h.undone ? (
                      <Badge variant="outline">Undone</Badge>
                    ) : (
                      <Button variant="outline" size="sm" onClick={() => setUndo(h)}>
                        <Undo2 className="w-3.5 h-3.5 mr-1" /> Undo
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </main>

      <AlertDialog open={!!confirm} onOpenChange={(o) => !o && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirm?.action === 'promote'
                ? `Promote ${confirm.ids.length} student(s) to the next semester?`
                : `Graduate ${confirm?.ids.length || 0} student(s)?`}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirm?.action === 'promote'
                ? `Students already in semester ${maxSem} are skipped; graduate them instead.`
                : 'Graduated students leave the active roll. You can undo this batch afterwards.'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={run} disabled={busy}>Confirm</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!undo} onOpenChange={(o) => !o && setUndo(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Undo this batch?</AlertDialogTitle>
            <AlertDialogDescription>
              Students whose semester or status has not changed since are put back. Anyone changed afterwards is left alone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep</AlertDialogCancel>
            <AlertDialogAction onClick={doUndo} disabled={busy}>Undo</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Navigation>
  );
}
