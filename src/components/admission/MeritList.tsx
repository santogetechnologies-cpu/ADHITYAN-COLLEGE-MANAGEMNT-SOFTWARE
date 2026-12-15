import { useCallback, useEffect, useMemo, useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { AlertTriangle, Loader2, Trophy } from 'lucide-react';
import { db } from '@/services/supabase/database';
import { useToast } from '@/hooks/use-toast';
import { STATUS_STYLE, type AdmissionStatus } from '@/lib/admissionWorkflow';
import { supabase } from '@/lib/supabase';
import { askConfirm, askText } from '@/lib/dialogs';
import { useRealtimeSubscription } from '@/hooks/useRealtimeSubscription';
import { admissionConfigService, DEFAULT_ADMISSION_CONFIG, type AdmissionSetupConfigPayload } from '@/services/admissionConfigService';
import { evaluateEntranceTestResult } from '@/lib/admissionConfigHelpers';

const ANY_QUOTA = '__all__';
const ALL_FILTER = '__all__';

const EXCLUDED_STATUSES = ['Rejected', 'Withdrawn', 'Cancelled'];

export const MeritList = () => {
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [applications, setApplications] = useState<any[]>([]);
  const [merit, setMerit] = useState<any[]>([]);
  const [tests, setTests] = useState<any[]>([]);
  const [coursesList, setCoursesList] = useState<any[]>([]);
  const [admConfig, setAdmConfig] = useState<AdmissionSetupConfigPayload>(DEFAULT_ADMISSION_CONFIG);

  const [department, setDepartment] = useState(ALL_FILTER);
  const [course, setCourse] = useState(ALL_FILTER);
  const [year, setYear] = useState('all');
  const [seats, setSeats] = useState('');
  const [quota, setQuota] = useState(ANY_QUOTA);
  const [quotas, setQuotas] = useState<{ code: string; name: string }[]>([]);
  const [weightQ, setWeightQ] = useState('0');
  const [generating, setGenerating] = useState(false);
  const [applying, setApplying] = useState(false);
  const [excluded, setExcluded] = useState<{ name: string; reason: string }[]>([]);
  const [skipped, setSkipped] = useState<{ name: string; reason: string }[]>([]);

  const load = useCallback(async () => {
    try {
      const [apps, rows, q, testRows, cfg, crs] = await Promise.all([
        db.getAdmissionApplications(),
        db.getAdmissionMeritLists(),
        supabase.from('admission_quotas' as any).select('code, name').eq('active', true).order('sort_order'),
        db.getAdmissionEntranceTests(),
        admissionConfigService.getConfig(),
        db.getCourses(),
      ]);
      setApplications(apps as any[]);
      setMerit(rows);
      setQuotas(((q as any).data || []) as any[]);
      setTests((testRows || []) as any[]);
      setAdmConfig(cfg);
      setCoursesList((crs || []) as any[]);
      setLoadError(null);
    } catch (err: any) {
      setLoadError(err?.message || 'Could not load the merit list.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    const onUpdated = () => { void load(); };
    window.addEventListener('admission_setup_updated', onUpdated);
    return () => window.removeEventListener('admission_setup_updated', onUpdated);
  }, [load]);

  useRealtimeSubscription({ table: 'app_settings', onChange: load });
  useRealtimeSubscription({ table: 'admission_applications', onChange: load });
  useRealtimeSubscription({ table: 'admission_entrance_tests', onChange: load });
  useRealtimeSubscription({ table: 'admission_merit_lists', onChange: load });

  const courseDeptMap = useMemo(() => {
    const map = new Map<string, string>();
    coursesList.forEach((c) => {
      if (c?.name && c?.department) {
        map.set(String(c.name).trim().toLowerCase(), String(c.department).trim());
      }
      if (c?.code && c?.department) {
        map.set(String(c.code).trim().toLowerCase(), String(c.department).trim());
      }
    });
    return map;
  }, [coursesList]);

  const getAppCourse = useCallback((a: any): string => {
    return String(a?.class_name || a?.class_applied || a?.program || '').trim();
  }, []);

  const getAppDepartment = useCallback((a: any): string => {
    if (a?.department && String(a.department).trim()) return String(a.department).trim();
    const crs = getAppCourse(a);
    if (!crs) return '';
    return courseDeptMap.get(crs.toLowerCase()) || '';
  }, [courseDeptMap, getAppCourse]);

  const testByAppId = useMemo(() => {
    const map = new Map<string, any>();
    tests.forEach((t) => {
      if (!t?.application_id) return;
      const existing = map.get(t.application_id);
      if (!existing || (t.status === 'Completed' && existing.status !== 'Completed')) {
        map.set(t.application_id, t);
      }
    });
    return map;
  }, [tests]);

  const passedTestAppIds = useMemo(() => {
    const set = new Set<string>();
    testByAppId.forEach((t, appId) => {
      if (t.status !== 'Completed') return;
      const evalRes = evaluateEntranceTestResult(
        t.score,
        t.max_score,
        admConfig.general.entranceTestMaxMarks,
        admConfig.general.entranceTestPassMarks
      );
      if (evalRes.status === 'Pass') set.add(appId);
    });
    return set;
  }, [testByAppId, admConfig.general.entranceTestMaxMarks, admConfig.general.entranceTestPassMarks]);

  const allEligibleApps = useMemo(
    () =>
      applications.filter(
        (a) => !EXCLUDED_STATUSES.includes(a.status) && passedTestAppIds.has(a.id)
      ),
    [applications, passedTestAppIds]
  );

  const departments = useMemo(() => {
    const set = new Set<string>();
    allEligibleApps.forEach((a) => {
      const d = getAppDepartment(a);
      if (d) set.add(d);
    });
    coursesList.forEach((c) => {
      if (c?.department) set.add(String(c.department).trim());
    });
    return Array.from(set).sort();
  }, [allEligibleApps, coursesList, getAppDepartment]);

  const courses = useMemo(() => {
    const set = new Set<string>();
    applications.forEach((a) => {
      if (EXCLUDED_STATUSES.includes(a.status)) return;
      const crs = getAppCourse(a);
      if (!crs) return;
      if (department !== ALL_FILTER && getAppDepartment(a) !== department) return;
      set.add(crs);
    });
    return Array.from(set).sort();
  }, [applications, department, getAppCourse, getAppDepartment]);

  useEffect(() => {
    if (course !== ALL_FILTER && courses.length > 0 && !courses.includes(course)) {
      setCourse(ALL_FILTER);
    }
  }, [courses, course]);

  const years = useMemo(
    () =>
      Array.from(
        new Set(
          applications
            .filter((a) => {
              if (department !== ALL_FILTER && getAppDepartment(a) !== department) return false;
              if (course !== ALL_FILTER && getAppCourse(a) !== course) return false;
              return true;
            })
            .map((a) => a.academic_year)
            .filter(Boolean)
        )
      ).sort() as string[],
    [applications, department, course, getAppDepartment, getAppCourse]
  );

  const meritByAppId = useMemo(() => {
    const map = new Map<string, any>();
    merit.forEach((m) => {
      if (m.application_id) map.set(m.application_id, m);
    });
    return map;
  }, [merit]);

  const filteredEligible = useMemo(() => {
    return allEligibleApps
      .filter((a) => {
        if (department !== ALL_FILTER && getAppDepartment(a) !== department) return false;
        if (course !== ALL_FILTER && getAppCourse(a) !== course) return false;
        if (year !== 'all' && a.academic_year !== year) return false;
        if (quota !== ANY_QUOTA && a.quota !== quota) return false;
        return true;
      })
      .map((a) => {
        const testRec = testByAppId.get(a.id);
        const rawScore = Number(testRec?.score ?? 0);
        const maxScore = Number(testRec?.max_score || admConfig.general.entranceTestMaxMarks || 100);
        const pct = maxScore > 0 ? (rawScore / maxScore) * 100 : 0;
        const meritRec = meritByAppId.get(a.id);
        return {
          application: a,
          testRec,
          rawScore,
          maxScore,
          pct,
          department: getAppDepartment(a) || '—',
          course: getAppCourse(a) || '—',
          applicationNo: a.application_no || a.application_number || '—',
          studentName: a.name || a.applicant_name || '—',
          meritRec,
        };
      })
      .sort((x, y) => {
        if (y.rawScore !== x.rawScore) return y.rawScore - x.rawScore;
        if (y.pct !== x.pct) return y.pct - x.pct;
        return String(x.applicationNo).localeCompare(String(y.applicationNo));
      });
  }, [
    allEligibleApps,
    department,
    course,
    year,
    quota,
    getAppDepartment,
    getAppCourse,
    testByAppId,
    admConfig.general.entranceTestMaxMarks,
    meritByAppId,
  ]);

  const rows = merit
    .filter(
      (m) =>
        (department === ALL_FILTER || courses.includes(m.course_name)) &&
        (course === ALL_FILTER || m.course_name === course) &&
        (year === 'all' || m.academic_year === year) &&
        (quota === ANY_QUOTA || m.quota === quota)
    )
    .filter((m) => !m.application_id || passedTestAppIds.has(m.application_id));
  const selected = rows.filter((r) => r.status === 'Selected').length;

  const seatsBlank = seats.trim() === '';
  const seatsNum = Number(seats);
  const wq = Number(weightQ);
  const seatsValid = seatsBlank || (Number.isInteger(seatsNum) && seatsNum >= 1);
  const weightValid = Number.isInteger(wq) && wq >= 0 && wq <= 100;

  const targetCourses = useMemo(() => {
    if (course !== ALL_FILTER) return [course];
    return Array.from(new Set(filteredEligible.map((e) => e.course).filter((c) => c && c !== '—'))).sort();
  }, [course, filteredEligible]);

  const applyTargetCourses = useMemo(() => {
    if (course !== ALL_FILTER) return [course];
    return Array.from(new Set(rows.map((r) => r.course_name).filter(Boolean))).sort() as string[];
  }, [course, rows]);

  const generate = async () => {
    if (!seatsValid || !weightValid) {
      toast({
        title: 'Check the inputs',
        description: 'Seats (when entered) must be a whole number of at least 1, and Qualifying weight % must be a whole number from 0 to 100.',
        variant: 'destructive',
      });
      return;
    }
    if (targetCourses.length === 0) {
      toast({
        title: 'No eligible applicants',
        description: 'There are no eligible applicants who passed the Entrance Test for the selected filters.',
        variant: 'destructive',
      });
      return;
    }
    const confirmScope = course === ALL_FILTER ? `${targetCourses.length} course(s)` : course;
    if (rows.length > 0 && !(await askConfirm(`This replaces the current merit list for ${confirmScope}. Continue?`, { title: 'Replace merit list', confirmLabel: 'Replace' }))) return;

    setGenerating(true);
    try {
      let totalRanked = 0;
      let totalSelected = 0;
      let totalWaitlisted = 0;
      const allExcluded: { name: string; reason: string }[] = [];

      for (const crs of targetCourses) {
        const crsCount = filteredEligible.filter((e) => e.course === crs).length;
        const useSeatMatrix = seatsBlank && quota !== ANY_QUOTA && year !== 'all';
        const effectiveSeats = seatsBlank ? (useSeatMatrix ? undefined : Math.max(1, crsCount)) : seatsNum;
        const r = await db.publishMeritList({
          course: crs,
          academicYear: year === 'all' ? undefined : year,
          seats: effectiveSeats,
          weightQualifying: wq,
          quota: quota === ANY_QUOTA ? undefined : quota,
        });
        totalRanked += Number(r.ranked ?? 0);
        totalSelected += Number(r.selected ?? 0);
        totalWaitlisted += Number(r.waitlisted ?? 0);
        if (Array.isArray(r.excluded)) {
          allExcluded.push(...r.excluded);
        }
      }

      setExcluded(allExcluded);
      setSkipped([]);
      toast({
        title: 'Merit list generated',
        description: `${totalRanked} ranked across ${targetCourses.length} course${targetCourses.length === 1 ? '' : 's'}: ${totalSelected} selected, ${totalWaitlisted} waitlisted${allExcluded.length ? `, ${allExcluded.length} excluded` : ''}.`,
      });
      await load();
    } catch (err: any) {
      toast({ title: 'Merit list not generated', description: err?.message || 'Failed to generate merit list.', variant: 'destructive' });
    } finally {
      setGenerating(false);
    }
  };

  const apply = async () => {
    if (applyTargetCourses.length === 0) {
      toast({
        title: 'No merit list to apply',
        description: 'Generate the merit ranking first before applying decisions to applications.',
        variant: 'destructive',
      });
      return;
    }
    if (!(await askConfirm('Selected applicants will be marked Approved and the rest Waitlisted. Continue?', { title: 'Apply merit decisions', confirmLabel: 'Apply' }))) return;
    setApplying(true);
    try {
      let totalUpdated = 0;
      const allSkipped: { name: string; reason: string }[] = [];

      for (const crs of applyTargetCourses) {
        const r = await db.applyMeritDecisions({
          course: crs,
          academicYear: year === 'all' ? undefined : year,
          quota: quota === ANY_QUOTA ? undefined : quota,
        });
        totalUpdated += Number(r.updated ?? 0);
        if (Array.isArray(r.skipped)) {
          allSkipped.push(...r.skipped);
        }
      }

      setSkipped(allSkipped);
      toast({
        title: 'Decisions applied',
        description: `${totalUpdated} application${totalUpdated === 1 ? '' : 's'} updated${allSkipped.length ? `, ${allSkipped.length} left unchanged (see below)` : ''}.`,
      });
      await load();
    } catch (err: any) {
      toast({ title: 'Decisions not applied', description: err?.message || 'Failed to apply merit decisions.', variant: 'destructive' });
    } finally {
      setApplying(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-semibold">Merit List</h2>
        <p className="text-muted-foreground">Rank applicants of a course from their qualifying marks and entrance-test score, then apply the result.</p>
      </div>

      {loadError ? (
        <Card><CardContent className="p-8 text-center">
          <p className="text-sm text-destructive flex items-center justify-center gap-1.5"><AlertTriangle className="h-4 w-4" /> {loadError}</p>
          <Button size="sm" variant="outline" className="mt-3" onClick={() => { setLoading(true); void load(); }}>Retry</Button>
        </CardContent></Card>
      ) : loading ? (
        <div className="flex justify-center py-10"><Loader2 className="w-5 h-5 animate-spin text-muted-foreground" /></div>
      ) : (
        <>
          <Card>
            <CardHeader className="pb-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle className="text-lg flex items-center gap-2"><Trophy className="h-5 w-5 text-amber-500" /> Ranking settings</CardTitle>
                <Badge variant="outline" className="text-xs font-mono">
                  Entrance Pass Cutoff: {admConfig.general.entranceTestPassMarks} / {admConfig.general.entranceTestMaxMarks}
                </Badge>
              </div>
              <CardDescription>
                Only candidates who passed the Entrance Test ({admConfig.general.entranceTestPassMarks}/{admConfig.general.entranceTestMaxMarks}) are included, ranked by entrance test score in descending order.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 md:grid-cols-6 gap-3 items-end">
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">Department</Label>
                  <Select value={department} onValueChange={(v) => { setDepartment(v); setCourse(ALL_FILTER); setYear('all'); setExcluded([]); setSkipped([]); }}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value={ALL_FILTER}>All departments</SelectItem>
                      {departments.map((d) => <SelectItem key={d} value={d}>{d}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">Course</Label>
                  <Select value={course} onValueChange={(v) => { setCourse(v); setYear('all'); setExcluded([]); setSkipped([]); }}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value={ALL_FILTER}>All courses</SelectItem>
                      {courses.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">Academic year</Label>
                  <Select value={year} onValueChange={setYear}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All</SelectItem>
                      {years.map((y) => <SelectItem key={y} value={y}>{y}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">Quota</Label>
                  <Select value={quota} onValueChange={(v) => { setQuota(v); setExcluded([]); setSkipped([]); }}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value={ANY_QUOTA}>All quotas</SelectItem>
                      {quotas.map((q) => <SelectItem key={q.code} value={q.code}>{q.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">Seats</Label>
                  <Input type="number" min="1" step="1" value={seats} onChange={(e) => setSeats(e.target.value)} className="font-mono" placeholder="from seat matrix" />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">Qualifying weight %</Label>
                  <Input type="number" min="0" max="100" step="1" value={weightQ} onChange={(e) => setWeightQ(e.target.value)} className="font-mono" />
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 mt-4">
                <Button onClick={generate} disabled={generating || applying || filteredEligible.length === 0}>
                  {generating ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : null}
                  {rows.length > 0 ? 'Regenerate ranking' : 'Generate ranking'}
                </Button>
                <Button variant="outline" onClick={apply} disabled={applying || generating || rows.length === 0}>
                  {applying ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : null}
                  Apply to applications
                </Button>
                <span className="text-xs text-muted-foreground">
                  {filteredEligible.length} eligible applicant{filteredEligible.length === 1 ? '' : 's'} passed entrance test
                  {rows.length > 0 ? ` · ${rows.length} ranked` : ''}
                </span>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-lg">
                Merit Ranking ({filteredEligible.length} eligible{rows.length > 0 ? ` — ${selected} selected, ${rows.length - selected} waitlisted` : ''})
              </CardTitle>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-24">Merit Rank</TableHead>
                    <TableHead>Student Name</TableHead>
                    <TableHead>Application ID</TableHead>
                    <TableHead>Department</TableHead>
                    <TableHead>Course</TableHead>
                    <TableHead>Entrance Test Score</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredEligible.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={7} className="text-center py-8 text-muted-foreground">
                        No eligible students found. Applicants appear automatically once their Entrance Test score meets the pass mark ({admConfig.general.entranceTestPassMarks} / {admConfig.general.entranceTestMaxMarks}).
                      </TableCell>
                    </TableRow>
                  ) : filteredEligible.map((item, idx) => {
                    const meritRank = item.meritRec?.rank ?? idx + 1;
                    return (
                      <TableRow key={item.application.id}>
                        <TableCell className="font-mono font-semibold">#{meritRank}</TableCell>
                        <TableCell className="text-sm font-medium">{item.studentName}</TableCell>
                        <TableCell className="font-mono text-xs">{item.applicationNo}</TableCell>
                        <TableCell className="text-sm">{item.department}</TableCell>
                        <TableCell className="text-sm">{item.course}</TableCell>
                        <TableCell className="font-mono text-xs">
                          <span className="inline-flex items-center gap-1.5">
                            <span>{item.rawScore} / {item.maxScore}</span>
                            <span className="text-muted-foreground">({item.pct.toFixed(1)}%)</span>
                            <Badge className="bg-emerald-600 text-white text-[10px]">Pass</Badge>
                          </span>
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-wrap items-center gap-1.5">
                            {item.meritRec?.status ? (
                              <Badge variant="outline" className={item.meritRec.status === 'Selected' ? 'bg-emerald-100 text-emerald-800 border-emerald-200' : 'bg-orange-100 text-orange-800 border-orange-200'}>
                                {item.meritRec.status}
                              </Badge>
                            ) : (
                              <Badge variant="outline" className="bg-sky-50 text-sky-800 border-sky-200">
                                Eligible
                              </Badge>
                            )}
                            <Badge variant="outline" className={STATUS_STYLE[item.application.status as AdmissionStatus] ?? ''}>
                              {item.application.status}
                            </Badge>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </CardContent>
          </Card>

          {excluded.length > 0 && (
            <Card className="border-amber-200">
              <CardHeader className="pb-2"><CardTitle className="text-base flex items-center gap-2"><AlertTriangle className="h-4 w-4 text-amber-600" /> Could not be ranked ({excluded.length})</CardTitle></CardHeader>
              <CardContent className="text-sm space-y-1">
                {excluded.map((e, i) => <p key={i}><span className="font-medium">{e.name}</span> — {e.reason}</p>)}
              </CardContent>
            </Card>
          )}
          {skipped.length > 0 && (
            <Card className="border-amber-200">
              <CardHeader className="pb-2"><CardTitle className="text-base flex items-center gap-2"><AlertTriangle className="h-4 w-4 text-amber-600" /> Left unchanged ({skipped.length})</CardTitle></CardHeader>
              <CardContent className="text-sm space-y-1">
                {skipped.map((e, i) => <p key={i}><span className="font-medium">{e.name}</span> — {e.reason}</p>)}
              </CardContent>
            </Card>
          )}
        </>
      )}
    </div>
  );
};
