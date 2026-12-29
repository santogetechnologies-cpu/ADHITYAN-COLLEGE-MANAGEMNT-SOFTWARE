import { useCallback, useEffect, useMemo, useState } from 'react';
import { Navigation } from '@/components/Navigation';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { EmptyState } from '@/components/ui/empty-state';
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
import { useToast } from '@/hooks/use-toast';
import { useRealtimeSubscription } from '@/hooks/useRealtimeSubscription';
import { supabase } from '@/lib/supabase';
import { useCollegeCourses } from '@/hooks/useCollegeCourses';
import { campusOpsService, type LifecycleEvent, type PromotionBatch } from '@/services/campusOpsService';
import { buildPromotedClassName } from '@/lib/promotionHelpers';
import { exportToCSV, printDocument } from '@/lib/exportUtils';
import { PromotionSection } from '@/components/lifecycle/PromotionSection';
import { DiscontinuationSection } from '@/components/lifecycle/DiscontinuationSection';
import { GraduationSection } from '@/components/lifecycle/GraduationSection';
import type { LifecycleStudentRow } from '@/components/lifecycle/types';
import {
  ArrowUpCircle,
  Download,
  GraduationCap,
  History,
  Loader2,
  Printer,
  Undo2,
  UserX,
} from 'lucide-react';

export default function StudentLifecycle() {
  const { toast } = useToast();
  const { collegeCourses } = useCollegeCourses();

  const [students, setStudents] = useState<LifecycleStudentRow[]>([]);
  const [loadingStudents, setLoadingStudents] = useState(true);
  const [promotionBatches, setPromotionBatches] = useState<PromotionBatch[]>([]);
  const [lifecycleEvents, setLifecycleEvents] = useState<LifecycleEvent[]>([]);
  const [historySearch, setHistorySearch] = useState('');
  const [activeHistoryView, setActiveHistoryView] = useState<'batches' | 'events' | null>(null);
  const [undoBatch, setUndoBatch] = useState<PromotionBatch | null>(null);
  const [undoBusy, setUndoBusy] = useState(false);

  const loadStudents = useCallback(async () => {
    setLoadingStudents(true);
    try {
      const { data, error } = await supabase
        .from('students')
        .select('id,user_id,student_id,roll_number,name,email,department,class_name,current_semester,entry_academic_year,status')
        .order('name');
      if (error) throw error;
      const mapped: LifecycleStudentRow[] = (data || []).map((s: any) => ({
        id: s.id,
        user_id: s.user_id ?? null,
        student_id: s.student_id || s.roll_number || '',
        roll_number: s.roll_number ?? null,
        name: s.name || 'Unnamed Student',
        email: s.email ?? null,
        department: s.department ?? null,
        class_name: s.class_name ?? null,
        current_semester: Number(s.current_semester) || 1,
        entry_academic_year: s.entry_academic_year ?? null,
        status: String(s.status || 'active').toLowerCase(),
      }));
      setStudents(mapped);
    } catch (e: any) {
      toast({
        title: 'Could not load students',
        description: e?.message || 'Failed to fetch students from Supabase.',
        variant: 'destructive',
      });
    } finally {
      setLoadingStudents(false);
    }
  }, [toast]);

  const loadHistory = useCallback(async () => {
    try {
      const [batches, events] = await Promise.all([
        campusOpsService.promotionHistory().catch(() => []),
        campusOpsService.lifecycleHistory().catch(() => []),
      ]);
      setPromotionBatches(batches);
      setLifecycleEvents(events);
    } catch {
      // handled gracefully
    }
  }, []);

  const refreshAll = useCallback(async () => {
    await Promise.all([loadStudents(), loadHistory()]);
  }, [loadStudents, loadHistory]);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  useRealtimeSubscription({ table: 'students', onChange: loadStudents });
  useRealtimeSubscription({ table: 'student_promotions', onChange: loadHistory });
  useRealtimeSubscription({ table: 'student_lifecycle_events', onChange: loadHistory });

  const stats = useMemo(() => {
    const active = students.filter((s) => s.status === 'active').length;
    const withdrawn = students.filter((s) => ['withdrawn', 'inactive'].includes(s.status)).length;
    const graduated = students.filter((s) => s.status === 'graduated').length;
    return { total: students.length, active, withdrawn, graduated };
  }, [students]);

  const filteredEvents = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    if (!q) return lifecycleEvents;
    return lifecycleEvents.filter(
      (e) =>
        (e.name || '').toLowerCase().includes(q) ||
        (e.student_id || '').toLowerCase().includes(q) ||
        (e.reason || '').toLowerCase().includes(q) ||
        (e.event || '').toLowerCase().includes(q)
    );
  }, [lifecycleEvents, historySearch]);

  const confirmUndo = async () => {
    if (!undoBatch || undoBusy) return;
    setUndoBusy(true);
    try {
      const { data: batchRows } = await supabase
        .from('student_promotions' as any)
        .select('student_id, from_semester, from_status')
        .eq('batch_id', undoBatch.batch_id)
        .in('action', ['promote', 'graduate']);

      const res = await campusOpsService.promotionUndo(undoBatch.batch_id);

      const restorePayloads = ((batchRows as any[]) || [])
        .map((row) => {
          const st = students.find((x) => x.id === row.student_id);
          const restoredSem = Number(row.from_semester) || st?.current_semester || 1;
          if (!st) return null;
          return {
            studentId: st.id,
            userId: st.user_id,
            email: st.email,
            semester: restoredSem,
            className: buildPromotedClassName(st.class_name, st.department, restoredSem),
            department: st.department,
            status: row.from_status || 'active',
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);

      if (restorePayloads.length > 0) {
        await campusOpsService.syncStudentSemesters(restorePayloads);
      }

      toast({
        title: 'Promotion Batch Undone',
        description: `${res.restored} student record(s) restored to previous semester/status.`,
      });
      setUndoBatch(null);
      await refreshAll();
    } catch (e: any) {
      toast({
        title: 'Undo Failed',
        description: e?.message || 'Could not undo promotion batch.',
        variant: 'destructive',
      });
    } finally {
      setUndoBusy(false);
    }
  };

  const exportHistoryCSV = () => {
    exportToCSV(
      `student-lifecycle-history-${new Date().toISOString().slice(0, 10)}`,
      ['Date', 'Student', 'Student ID', 'Event', 'Reason / Category', 'Department', 'Class'],
      filteredEvents.map((e) => [
        e.effective_date || (e.at ? new Date(e.at).toISOString().slice(0, 10) : ''),
        e.name,
        e.student_id,
        e.event,
        `${e.reason_type || ''} ${e.reason || ''}`.trim(),
        e.from_department || '',
        e.from_class || '',
      ])
    );
  };

  const printHistory = () => {
    const esc = (v: unknown) =>
      String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
    const rowsHtml = filteredEvents
      .map(
        (e) =>
          `<tr><td>${esc(e.effective_date || new Date(e.at).toLocaleDateString())}</td><td>${esc(e.name)} (${esc(e.student_id)})</td><td>${esc(e.event)}</td><td>${esc(e.reason_type || '—')}</td><td>${esc(e.reason || '—')}</td></tr>`
      )
      .join('');
    printDocument(
      'Student Lifecycle & Academic History',
      `<h2>Student Lifecycle &amp; Academic History</h2><table border="1" cellpadding="6" style="width:100%;border-collapse:collapse;"><tr><th>Date</th><th>Student</th><th>Event</th><th>Category</th><th>Remarks</th></tr>${rowsHtml || '<tr><td colspan="5">No records found.</td></tr>'}</table>`
    );
  };

  return (
    <Navigation className="min-h-screen bg-slate-50">
      <main className="max-w-6xl mx-auto p-4 sm:p-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Student Lifecycle &amp; Transfers</h1>
            <p className="text-sm text-slate-500">
              Manage class-wise semester promotion, individual discontinuation, and final-semester graduation synced across all portals.
            </p>
          </div>
          <Button variant="outline" size="sm" onClick={() => void refreshAll()} disabled={loadingStudents}>
            {loadingStudents ? <Loader2 className="w-4 h-4 mr-1.5 animate-spin" /> : null}
            Refresh Data
          </Button>
        </div>

        {/* Summary KPIs */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <Card>
            <CardContent className="p-4">
              <div className="text-xs text-slate-500">Total Students</div>
              <div className="text-2xl font-bold mt-1">{stats.total}</div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <div className="text-xs text-slate-500">Active</div>
              <div className="text-2xl font-bold text-emerald-600 mt-1">{stats.active}</div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <div className="text-xs text-slate-500">Discontinued / Withdrawn</div>
              <div className="text-2xl font-bold text-rose-600 mt-1">{stats.withdrawn}</div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <div className="text-xs text-slate-500">Graduated</div>
              <div className="text-2xl font-bold text-blue-600 mt-1">{stats.graduated}</div>
            </CardContent>
          </Card>
        </div>

        <Tabs defaultValue="promotion" className="w-full space-y-4">
          <TabsList className="grid w-full grid-cols-2 sm:grid-cols-4 h-auto p-1">
            <TabsTrigger value="promotion" className="py-2 text-xs flex items-center gap-1.5">
              <ArrowUpCircle className="w-3.5 h-3.5 text-emerald-600" />
              Semester Promotion
            </TabsTrigger>
            <TabsTrigger value="discontinuation" className="py-2 text-xs flex items-center gap-1.5">
              <UserX className="w-3.5 h-3.5 text-rose-600" />
              Discontinuation
            </TabsTrigger>
            <TabsTrigger value="graduation" className="py-2 text-xs flex items-center gap-1.5">
              <GraduationCap className="w-3.5 h-3.5 text-blue-600" />
              Graduation
            </TabsTrigger>
            <TabsTrigger value="history" className="py-2 text-xs flex items-center gap-1.5">
              <History className="w-3.5 h-3.5 text-slate-600" />
              Academic History
            </TabsTrigger>
          </TabsList>

          <TabsContent value="promotion">
            <PromotionSection
              students={students}
              courses={collegeCourses}
              loading={loadingStudents}
              onRefresh={refreshAll}
            />
          </TabsContent>

          <TabsContent value="discontinuation">
            <DiscontinuationSection
              students={students}
              loading={loadingStudents}
              onRefresh={refreshAll}
            />
          </TabsContent>

          <TabsContent value="graduation">
            <GraduationSection
              students={students}
              courses={collegeCourses}
              loading={loadingStudents}
              onRefresh={refreshAll}
            />
          </TabsContent>

          <TabsContent value="history" className="space-y-4">
            <div className="flex flex-wrap items-center gap-2.5">
              <Button
                type="button"
                variant={activeHistoryView === 'batches' ? 'default' : 'outline'}
                className="rounded-xl text-xs font-semibold gap-2"
                onClick={() =>
                  setActiveHistoryView((prev) => (prev === 'batches' ? null : 'batches'))
                }
              >
                <GraduationCap className="w-4 h-4" />
                Promotion &amp; Graduation Batches ({promotionBatches.length})
              </Button>
              <Button
                type="button"
                variant={activeHistoryView === 'events' ? 'default' : 'outline'}
                className="rounded-xl text-xs font-semibold gap-2"
                onClick={() =>
                  setActiveHistoryView((prev) => (prev === 'events' ? null : 'events'))
                }
              >
                <UserX className="w-4 h-4" />
                Discontinuation &amp; Lifecycle Events ({filteredEvents.length})
              </Button>
            </div>

            {activeHistoryView === 'batches' && (
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">Promotion &amp; Graduation Batches</CardTitle>
                <CardDescription>
                  Complete audit trail of bulk promotions and graduations. Recent batches can be safely undone if needed.
                </CardDescription>
              </CardHeader>
              <CardContent>
                {promotionBatches.length === 0 ? (
                  <EmptyState title="No promotion or graduation batches recorded yet" size="sm" />
                ) : (
                  <ul className="divide-y">
                    {promotionBatches.map((b) => (
                      <li key={b.batch_id} className="py-2.5 flex items-center justify-between gap-3 text-sm">
                        <div>
                          <span className="font-medium capitalize">{b.action}d</span> · {b.count} student(s)
                          {b.academic_year ? ` · ${b.academic_year}` : ''}
                          <div className="text-xs text-muted-foreground">{new Date(b.at).toLocaleString()}</div>
                        </div>
                        {b.undone ? (
                          <Badge variant="outline">Undone</Badge>
                        ) : (
                          <Button variant="outline" size="sm" onClick={() => setUndoBatch(b)}>
                            <Undo2 className="w-3.5 h-3.5 mr-1" /> Undo
                          </Button>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
            )}

            {activeHistoryView === 'events' && (
            <Card>
              <CardHeader className="pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <CardTitle className="text-base">Discontinuation &amp; Lifecycle Events</CardTitle>
                  <CardDescription>Immutable log of individual discontinuations, reinstatements, and transfers.</CardDescription>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Input
                    value={historySearch}
                    onChange={(e) => setHistorySearch(e.target.value)}
                    placeholder="Search history..."
                    className="h-8 w-48 text-xs"
                  />
                  <Button variant="outline" size="sm" onClick={exportHistoryCSV} disabled={filteredEvents.length === 0}>
                    <Download className="w-3.5 h-3.5 mr-1" /> CSV
                  </Button>
                  <Button variant="outline" size="sm" onClick={printHistory} disabled={filteredEvents.length === 0}>
                    <Printer className="w-3.5 h-3.5 mr-1" /> Print
                  </Button>
                </div>
              </CardHeader>
              <CardContent>
                {filteredEvents.length === 0 ? (
                  <EmptyState title="No lifecycle events recorded" size="sm" />
                ) : (
                  <ul className="divide-y text-sm">
                    {filteredEvents.map((e) => (
                      <li key={e.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="font-medium">
                            {e.name} <span className="font-mono text-xs text-muted-foreground">({e.student_id})</span>
                          </div>
                          <div className="text-xs text-muted-foreground">
                            <span className="capitalize font-semibold">{e.event}</span>
                            {e.reason_type ? ` · ${e.reason_type}` : ''}
                            {e.reason ? ` — ${e.reason}` : ''}
                          </div>
                        </div>
                        <Badge variant="outline" className="text-xs font-mono">
                          {e.effective_date || new Date(e.at).toLocaleDateString()}
                        </Badge>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
            )}
          </TabsContent>
        </Tabs>
      </main>

      <AlertDialog open={!!undoBatch} onOpenChange={(o) => !o && !undoBusy && setUndoBatch(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Undo this promotion batch?</AlertDialogTitle>
            <AlertDialogDescription>
              Students whose semester or status has not changed since this batch will be restored to their previous semester/status across all portals.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={undoBusy}>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={confirmUndo} disabled={undoBusy}>
              {undoBusy ? <Loader2 className="w-4 h-4 mr-1.5 animate-spin" /> : null}
              Confirm Undo
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Navigation>
  );
}
