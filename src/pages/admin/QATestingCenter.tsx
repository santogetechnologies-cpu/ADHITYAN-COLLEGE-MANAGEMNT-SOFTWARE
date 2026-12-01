import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  Activity,
  AlertTriangle,
  Ban,
  Bug,
  CheckCircle2,
  CircleDashed,
  Clock,
  Database,
  Download,
  FileSpreadsheet,
  History,
  Image as ImageIcon,
  Play,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Terminal,
  XCircle,
} from 'lucide-react';
import {
  ERP_20_ROLES,
  INITIAL_MANUAL_QA_CASES,
  type QABugSeverity,
  type QADiscipline,
  type QAExecutionType,
  type QAReportPayload,
  type QARunSummary,
  type QATestCase,
  type QATestStatus,
} from '@/data/qaCatalog';
import { supabase } from '@/lib/supabase';
import { exportToCSV, printDocument } from '@/lib/exportUtils';
import { useToast } from '@/hooks/use-toast';

const MANUAL_STORAGE_KEY = 'adhityan_qa_manual_verdicts_v1';
const PROBE_STORAGE_KEY = 'adhityan_qa_live_probes_v1';

const DISCIPLINES: QADiscipline[] = ['UI', 'Functional', 'Database', 'Security', 'Integration', 'Performance'];

function statusBadge(status: QATestStatus) {
  switch (status) {
    case 'Passed':
      return <Badge className="bg-emerald-600 hover:bg-emerald-600 text-white"><CheckCircle2 className="w-3 h-3 mr-1" />Passed</Badge>;
    case 'Failed':
      return <Badge variant="destructive"><XCircle className="w-3 h-3 mr-1" />Failed</Badge>;
    case 'Blocked':
      return <Badge className="bg-amber-600 hover:bg-amber-600 text-white"><Ban className="w-3 h-3 mr-1" />Blocked</Badge>;
    default:
      return <Badge variant="outline" className="text-muted-foreground"><CircleDashed className="w-3 h-3 mr-1" />Untested</Badge>;
  }
}

function executionBadge(type: QAExecutionType) {
  if (type === 'Manual') {
    return <Badge variant="secondary" className="text-[11px]">Manual QA</Badge>;
  }
  if (type === 'Live Probe (Read-Only)') {
    return <Badge variant="outline" className="text-[11px] border-sky-300 text-sky-700 bg-sky-50">Live Probe</Badge>;
  }
  return <Badge variant="outline" className="text-[11px] border-indigo-300 text-indigo-700 bg-indigo-50">{type}</Badge>;
}

function defaultUntestedRoleTests(): QATestCase[] {
  return ERP_20_ROLES.map((r) => ({
    id: `pw-role-${r.role}`,
    name: `Playwright portal render & layout check for ${r.label} (${r.portalRoute})`,
    module: r.keyModules[0] || 'Role Portal',
    role: r.role,
    discipline: 'UI',
    executionType: 'Automated (Playwright)',
    status: 'Untested',
    affectedFiles: ['src/App.tsx'],
  }));
}

export default function QATestingCenter() {
  const { toast } = useToast();
  const [activeTab, setActiveTab] = useState('overview');
  const [report, setReport] = useState<QAReportPayload | null>(null);
  const [history, setHistory] = useState<QARunSummary[]>([]);
  const [loadingReport, setLoadingReport] = useState(true);
  const [runningProbes, setRunningProbes] = useState(false);

  const [manualCases, setManualCases] = useState<QATestCase[]>(() => {
    try {
      const raw = localStorage.getItem(MANUAL_STORAGE_KEY);
      if (raw) return JSON.parse(raw);
    } catch { /* ignore */ }
    return INITIAL_MANUAL_QA_CASES;
  });

  const [liveProbes, setLiveProbes] = useState<QATestCase[]>(() => {
    try {
      const raw = localStorage.getItem(PROBE_STORAGE_KEY);
      if (raw) return JSON.parse(raw);
    } catch { /* ignore */ }
    return [];
  });

  const [searchQuery, setSearchQuery] = useState('');
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [filterDiscipline, setFilterDiscipline] = useState<string>('all');
  const [filterExecType, setFilterExecType] = useState<string>('all');
  const [screenshotModal, setScreenshotModal] = useState<{ title: string; src: string } | null>(null);

  const loadReports = useCallback(async () => {
    setLoadingReport(true);
    try {
      const [latestRes, historyRes] = await Promise.all([
        fetch(`/qa-reports/latest.json?t=${Date.now()}`),
        fetch(`/qa-reports/history.json?t=${Date.now()}`).catch(() => null),
      ]);
      if (latestRes.ok) {
        const data = (await latestRes.json()) as QAReportPayload;
        setReport(data);
      } else {
        setReport(null);
      }
      if (historyRes && historyRes.ok) {
        const h = (await historyRes.json()) as QARunSummary[];
        setHistory(Array.isArray(h) ? h : []);
      }
    } catch {
      setReport(null);
    } finally {
      setLoadingReport(false);
    }
  }, []);

  useEffect(() => {
    void loadReports();
  }, [loadReports]);

  useEffect(() => {
    try {
      localStorage.setItem(MANUAL_STORAGE_KEY, JSON.stringify(manualCases));
    } catch { /* ignore */ }
  }, [manualCases]);

  useEffect(() => {
    try {
      localStorage.setItem(PROBE_STORAGE_KEY, JSON.stringify(liveProbes));
    } catch { /* ignore */ }
  }, [liveProbes]);

  const allTests: QATestCase[] = useMemo(() => {
    const automated = report?.tests?.length ? report.tests : defaultUntestedRoleTests();
    return [...automated, ...liveProbes, ...manualCases];
  }, [report, liveProbes, manualCases]);

  const counts = useMemo(() => {
    const passed = allTests.filter((t) => t.status === 'Passed').length;
    const failed = allTests.filter((t) => t.status === 'Failed').length;
    const blocked = allTests.filter((t) => t.status === 'Blocked').length;
    const untested = allTests.filter((t) => t.status === 'Untested').length;
    const total = allTests.length;
    const executed = passed + failed + blocked;
    const passRate = executed > 0 ? Math.round((passed / executed) * 100) : 0;
    return { passed, failed, blocked, untested, total, executed, passRate };
  }, [allTests]);

  const filteredTests = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return allTests.filter((t) => {
      const matchSearch =
        !q ||
        t.name.toLowerCase().includes(q) ||
        t.module.toLowerCase().includes(q) ||
        t.role.toLowerCase().includes(q) ||
        (t.error && t.error.toLowerCase().includes(q));
      const matchStatus = filterStatus === 'all' || t.status === filterStatus;
      const matchDisc = filterDiscipline === 'all' || t.discipline === filterDiscipline;
      const matchExec =
        filterExecType === 'all' ||
        (filterExecType === 'Automated' && t.executionType.startsWith('Automated')) ||
        t.executionType === filterExecType;
      return matchSearch && matchStatus && matchDisc && matchExec;
    });
  }, [allTests, searchQuery, filterStatus, filterDiscipline, filterExecType]);

  const bugs = useMemo(
    () => allTests.filter((t) => t.status === 'Failed' || t.status === 'Blocked'),
    [allTests]
  );

  const runLiveReadOnlyProbes = async () => {
    setRunningProbes(true);
    const now = new Date().toISOString();
    const probes: QATestCase[] = [];

    const dbTables: Array<{ table: string; module: string; discipline: QADiscipline }> = [
      { table: 'profiles', module: 'User Accounts & Roles', discipline: 'Database' },
      { table: 'departments', module: 'Departments & Curriculum', discipline: 'Database' },
      { table: 'naac_criterion_progress', module: 'NAAC Accreditation Suite', discipline: 'Database' },
      { table: 'institutional_settings', module: 'Settings & Profile (20 Roles)', discipline: 'Integration' },
    ];

    for (const item of dbTables) {
      const t0 = performance.now();
      try {
        const { error } = await (supabase as any).from(item.table).select('id', { count: 'exact', head: true });
        const ms = Math.round(performance.now() - t0);
        if (error) {
          probes.push({
            id: `probe-db-${item.table}`,
            name: `Read-only Supabase probe: ${item.table}`,
            module: item.module,
            role: 'admin',
            discipline: item.discipline,
            executionType: 'Live Probe (Read-Only)',
            status: 'Failed',
            durationMs: ms,
            error: error.message,
            severity: 'High',
            affectedFiles: ['src/services/supabase/database.ts'],
            lastRunAt: now,
          });
        } else {
          probes.push({
            id: `probe-db-${item.table}`,
            name: `Read-only Supabase probe: ${item.table}`,
            module: item.module,
            role: 'admin',
            discipline: item.discipline,
            executionType: 'Live Probe (Read-Only)',
            status: 'Passed',
            durationMs: ms,
            lastRunAt: now,
          });
        }
      } catch (e: any) {
        probes.push({
          id: `probe-db-${item.table}`,
          name: `Read-only Supabase probe: ${item.table}`,
          module: item.module,
          role: 'admin',
          discipline: item.discipline,
          executionType: 'Live Probe (Read-Only)',
          status: 'Blocked',
          durationMs: Math.round(performance.now() - t0),
          error: e?.message || 'Network/Supabase unreachable',
          severity: 'High',
          lastRunAt: now,
        });
      }
    }

    // Performance & Layout probe in current browser
    const tPerf = performance.now();
    const hasOverflow = document.documentElement.scrollWidth > window.innerWidth + 2;
    const navEntry = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
    const domLoadMs = navEntry ? Math.round(navEntry.domContentLoadedEventEnd) : Math.round(performance.now() - tPerf);
    probes.push({
      id: 'probe-perf-layout',
      name: 'Live viewport overflow & DOM timing check',
      module: 'QA Testing Centre',
      role: 'admin',
      discipline: 'Performance',
      executionType: 'Live Probe (Read-Only)',
      status: hasOverflow ? 'Failed' : 'Passed',
      durationMs: domLoadMs,
      error: hasOverflow ? `Horizontal overflow detected: scrollWidth=${document.documentElement.scrollWidth} > innerWidth=${window.innerWidth}` : undefined,
      severity: hasOverflow ? 'Medium' : undefined,
      affectedFiles: ['src/pages/admin/QATestingCenter.tsx'],
      lastRunAt: now,
    });

    setLiveProbes(probes);
    setRunningProbes(false);
    const failedCount = probes.filter((p) => p.status !== 'Passed').length;
    toast({
      title: failedCount === 0 ? 'Live Read-Only Probes Passed' : `Live Probes Completed (${failedCount} issue${failedCount > 1 ? 's' : ''})`,
      description: `Executed ${probes.length} non-destructive Supabase & browser probes.`,
      variant: failedCount > 0 ? 'destructive' : 'default',
    });
  };

  const updateManualVerdict = (id: string, status: QATestStatus, severity?: QABugSeverity) => {
    setManualCases((prev) =>
      prev.map((c) =>
        c.id === id
          ? {
              ...c,
              status,
              severity: status === 'Failed' || status === 'Blocked' ? severity || c.severity || 'Medium' : undefined,
              lastRunAt: status === 'Untested' ? undefined : new Date().toISOString(),
            }
          : c
      )
    );
  };

  const handleExportExcel = () => {
    exportToCSV(
      `adhityan-qa-report-${new Date().toISOString().slice(0, 10)}`,
      ['ID', 'Test Case', 'Module', 'Role', 'Discipline', 'Execution Type', 'Status', 'Duration (ms)', 'Severity', 'Error', 'Last Run'],
      allTests.map((t) => [
        t.id,
        t.name,
        t.module,
        t.role,
        t.discipline,
        t.executionType,
        t.status,
        t.durationMs ?? '',
        t.severity ?? '',
        t.error ?? '',
        t.lastRunAt ?? '',
      ])
    );
  };

  const handleExportPDF = () => {
    const esc = (v: unknown) =>
      String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
    const rows = allTests
      .map(
        (t) =>
          `<tr><td>${esc(t.executionType)}</td><td>${esc(t.role)}</td><td>${esc(t.discipline)}</td><td>${esc(t.name)}</td><td><strong>${esc(t.status)}</strong></td><td>${esc(t.error ?? '')}</td></tr>`
      )
      .join('');
    printDocument(
      'ADHITYAN ERP - QA Testing Centre Report',
      `<h2>QA Execution Summary</h2>
       <p>Total: ${counts.total} | Passed: ${counts.passed} | Failed: ${counts.failed} | Blocked: ${counts.blocked} | Untested: ${counts.untested}</p>
       <table border="1" cellpadding="6" style="border-collapse:collapse;width:100%;font-size:12px">
         <tr><th>Type</th><th>Role</th><th>Discipline</th><th>Test Case</th><th>Status</th><th>Error</th></tr>
         ${rows}
       </table>`
    );
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 mb-1">
            <h1 className="text-2xl sm:text-3xl font-bold text-foreground">QA Testing Centre</h1>
            <Badge variant="outline" className="text-xs border-emerald-300 bg-emerald-50 text-emerald-800">
              <ShieldCheck className="w-3.5 h-3.5 mr-1" />
              Isolated Mode (Zero Production Writes)
            </Badge>
            {report?.generatedAt && (
              <Badge variant="secondary" className="text-xs">
                Last CLI Run: {new Date(report.generatedAt).toLocaleString()}
              </Badge>
            )}
          </div>
          <p className="text-sm sm:text-base text-muted-foreground">
            Live Vitest, React Testing Library, Playwright E2E, read-only Supabase probes, and manual QA tracking across all 20 ERP roles
          </p>
        </div>

        <div className="flex flex-wrap gap-2 shrink-0">
          <Button onClick={runLiveReadOnlyProbes} disabled={runningProbes}>
            {runningProbes ? <RefreshCw className="w-4 h-4 mr-2 animate-spin" /> : <Play className="w-4 h-4 mr-2" />}
            {runningProbes ? 'Probing...' : 'Run Live Probes'}
          </Button>
          <Button variant="outline" onClick={() => void loadReports()} disabled={loadingReport}>
            <RefreshCw className={`w-4 h-4 mr-2 ${loadingReport ? 'animate-spin' : ''}`} />
            Reload CLI Results
          </Button>
          <Button variant="outline" onClick={handleExportExcel}>
            <FileSpreadsheet className="w-4 h-4 mr-2" />
            Excel (CSV)
          </Button>
          <Button variant="outline" onClick={handleExportPDF}>
            <Download className="w-4 h-4 mr-2" />
            PDF Report
          </Button>
        </div>
      </div>

      {/* Live Dashboard KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Passed</CardTitle>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-emerald-700">{counts.passed}</div>
            <p className="text-xs text-muted-foreground mt-1">
              {counts.executed > 0 ? `${counts.passRate}% of executed` : 'No executed runs yet'}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Failed</CardTitle>
            <XCircle className="w-4 h-4 text-destructive" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-destructive">{counts.failed}</div>
            <p className="text-xs text-muted-foreground mt-1">Actionable defects</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Blocked</CardTitle>
            <Ban className="w-4 h-4 text-amber-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-amber-700">{counts.blocked}</div>
            <p className="text-xs text-muted-foreground mt-1">Env / dependency blocks</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Untested</CardTitle>
            <CircleDashed className="w-4 h-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{counts.untested}</div>
            <p className="text-xs text-muted-foreground mt-1">Never marked Passed</p>
          </CardContent>
        </Card>

        <Card className="col-span-2 lg:col-span-1">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Coverage</CardTitle>
            <Activity className="w-4 h-4 text-primary" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{counts.executed}/{counts.total}</div>
            <Progress value={counts.total ? Math.round((counts.executed / counts.total) * 100) : 0} className="h-2 mt-2" />
          </CardContent>
        </Card>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
        <TabsList className="w-full sm:w-auto grid grid-cols-2 sm:inline-flex">
          <TabsTrigger value="overview">20-Role &amp; Discipline Matrix</TabsTrigger>
          <TabsTrigger value="tests">Test Suites ({allTests.length})</TabsTrigger>
          <TabsTrigger value="bugs">Bug Tracker ({bugs.length})</TabsTrigger>
          <TabsTrigger value="history">History &amp; CLI ({history.length})</TabsTrigger>
        </TabsList>

        {/* TAB 1: 20-Role & Discipline Coverage */}
        <TabsContent value="overview" className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {DISCIPLINES.map((disc) => {
              const subset = allTests.filter((t) => t.discipline === disc);
              const p = subset.filter((t) => t.status === 'Passed').length;
              const f = subset.filter((t) => t.status === 'Failed').length;
              const u = subset.filter((t) => t.status === 'Untested').length;
              return (
                <Card key={disc}>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-base">{disc} Testing</CardTitle>
                    <CardDescription>{subset.length} test case(s)</CardDescription>
                  </CardHeader>
                  <CardContent className="flex items-center justify-between text-xs">
                    <span className="text-emerald-700 font-medium">{p} Passed</span>
                    <span className="text-destructive font-medium">{f} Failed</span>
                    <span className="text-muted-foreground">{u} Untested</span>
                  </CardContent>
                </Card>
              );
            })}
          </div>

          <Card>
            <CardHeader>
              <CardTitle>All 20 ERP Roles — Live Verification Matrix</CardTitle>
              <CardDescription>
                Automated Playwright browser checks per role against isolated mock sessions (never mutating production data)
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="w-full overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="whitespace-nowrap">Role Key</TableHead>
                      <TableHead className="whitespace-nowrap">Role Label</TableHead>
                      <TableHead className="whitespace-nowrap">Category</TableHead>
                      <TableHead className="whitespace-nowrap">Portal Route</TableHead>
                      <TableHead className="whitespace-nowrap">Playwright Status</TableHead>
                      <TableHead className="whitespace-nowrap">Load Time</TableHead>
                      <TableHead className="min-w-[200px]">Modules Covered</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {ERP_20_ROLES.map((spec) => {
                      const roleTest = allTests.find(
                        (t) => t.role === spec.role && t.executionType === 'Automated (Playwright)'
                      );
                      return (
                        <TableRow key={spec.role}>
                          <TableCell className="font-mono text-xs whitespace-nowrap">{spec.role}</TableCell>
                          <TableCell className="font-medium whitespace-nowrap">{spec.label}</TableCell>
                          <TableCell className="whitespace-nowrap">
                            <Badge variant="outline" className="text-[11px]">{spec.category}</Badge>
                          </TableCell>
                          <TableCell className="font-mono text-xs whitespace-nowrap">{spec.portalRoute}</TableCell>
                          <TableCell className="whitespace-nowrap">
                            {statusBadge(roleTest?.status ?? 'Untested')}
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                            {roleTest?.durationMs ? `${roleTest.durationMs} ms` : '—'}
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground">
                            {spec.keyModules.join(', ')}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 2: All Test Suites (Automated vs Manual) */}
        <TabsContent value="tests" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Test Execution Explorer</CardTitle>
              <CardDescription>
                Automated (Vitest/RTL/Playwright) and Live Probes reflect real execution; Manual tests require explicit QA sign-off
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-col md:flex-row gap-3">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    placeholder="Search test name, role, module, or error..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="pl-9"
                  />
                </div>
                <Select value={filterExecType} onValueChange={setFilterExecType}>
                  <SelectTrigger className="w-full md:w-48"><SelectValue placeholder="Execution type" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Types</SelectItem>
                    <SelectItem value="Automated">All Automated</SelectItem>
                    <SelectItem value="Automated (Vitest/RTL)">Vitest / RTL</SelectItem>
                    <SelectItem value="Automated (Playwright)">Playwright E2E</SelectItem>
                    <SelectItem value="Live Probe (Read-Only)">Live Probes</SelectItem>
                    <SelectItem value="Manual">Manual QA</SelectItem>
                  </SelectContent>
                </Select>
                <Select value={filterDiscipline} onValueChange={setFilterDiscipline}>
                  <SelectTrigger className="w-full md:w-40"><SelectValue placeholder="Discipline" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Disciplines</SelectItem>
                    {DISCIPLINES.map((d) => <SelectItem key={d} value={d}>{d}</SelectItem>)}
                  </SelectContent>
                </Select>
                <Select value={filterStatus} onValueChange={setFilterStatus}>
                  <SelectTrigger className="w-full md:w-36"><SelectValue placeholder="Status" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Statuses</SelectItem>
                    <SelectItem value="Passed">Passed</SelectItem>
                    <SelectItem value="Failed">Failed</SelectItem>
                    <SelectItem value="Blocked">Blocked</SelectItem>
                    <SelectItem value="Untested">Untested</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="w-full overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="whitespace-nowrap">Source</TableHead>
                      <TableHead className="whitespace-nowrap">Discipline</TableHead>
                      <TableHead className="whitespace-nowrap">Role</TableHead>
                      <TableHead className="min-w-[240px]">Test Case</TableHead>
                      <TableHead className="whitespace-nowrap">Status</TableHead>
                      <TableHead className="whitespace-nowrap">Duration</TableHead>
                      <TableHead className="text-right whitespace-nowrap">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredTests.map((t) => (
                      <TableRow key={t.id}>
                        <TableCell className="whitespace-nowrap">{executionBadge(t.executionType)}</TableCell>
                        <TableCell className="whitespace-nowrap"><Badge variant="outline">{t.discipline}</Badge></TableCell>
                        <TableCell className="font-mono text-xs whitespace-nowrap">{t.role}</TableCell>
                        <TableCell>
                          <div className="font-medium text-sm">{t.name}</div>
                          <div className="text-xs text-muted-foreground">{t.module}</div>
                          {t.error && <div className="text-xs text-destructive mt-1">{t.error}</div>}
                        </TableCell>
                        <TableCell className="whitespace-nowrap">{statusBadge(t.status)}</TableCell>
                        <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                          {t.durationMs !== undefined ? `${t.durationMs} ms` : '—'}
                        </TableCell>
                        <TableCell className="text-right whitespace-nowrap">
                          {t.executionType === 'Manual' ? (
                            <div className="inline-flex gap-1">
                              <Button size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => updateManualVerdict(t.id, 'Passed')}>Pass</Button>
                              <Button size="sm" variant="outline" className="h-7 px-2 text-xs text-destructive" onClick={() => updateManualVerdict(t.id, 'Failed', 'High')}>Fail</Button>
                              <Button size="sm" variant="outline" className="h-7 px-2 text-xs text-amber-700" onClick={() => updateManualVerdict(t.id, 'Blocked', 'Medium')}>Block</Button>
                              {t.status !== 'Untested' && (
                                <Button size="sm" variant="ghost" className="h-7 px-2" title="Reset to Untested" onClick={() => updateManualVerdict(t.id, 'Untested')}>
                                  <RotateCcw className="w-3.5 h-3.5" />
                                </Button>
                              )}
                            </div>
                          ) : (
                            <div className="inline-flex gap-1">
                              {t.screenshot && (
                                <Button size="sm" variant="ghost" className="h-7 px-2" onClick={() => setScreenshotModal({ title: t.name, src: t.screenshot! })}>
                                  <ImageIcon className="w-3.5 h-3.5 mr-1" />View
                                </Button>
                              )}
                              {t.executionType === 'Live Probe (Read-Only)' && (
                                <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => void runLiveReadOnlyProbes()}>
                                  <RotateCcw className="w-3.5 h-3.5 mr-1" />Retest
                                </Button>
                              )}
                            </div>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 3: Bug Tracker */}
        <TabsContent value="bugs" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Bug className="w-5 h-5 text-destructive" />
                Active Defects &amp; Blocked Tests
              </CardTitle>
              <CardDescription>
                Automatically populated from failed/blocked Vitest, Playwright, Live Probe, and Manual QA runs
              </CardDescription>
            </CardHeader>
            <CardContent>
              {bugs.length === 0 ? (
                <div className="text-center py-10 text-sm text-muted-foreground">
                  No Failed or Blocked defects in the current test results.
                </div>
              ) : (
                <div className="w-full overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="whitespace-nowrap">Severity</TableHead>
                        <TableHead className="whitespace-nowrap">Status</TableHead>
                        <TableHead className="min-w-[200px]">Defect / Test</TableHead>
                        <TableHead className="min-w-[220px]">Error Details</TableHead>
                        <TableHead className="min-w-[180px]">Affected Files</TableHead>
                        <TableHead className="text-right whitespace-nowrap">Screenshot / Retest</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {bugs.map((b) => (
                        <TableRow key={b.id}>
                          <TableCell className="whitespace-nowrap">
                            <Badge variant={b.severity === 'Critical' || b.severity === 'High' ? 'destructive' : 'secondary'}>
                              {b.severity || 'Medium'}
                            </Badge>
                          </TableCell>
                          <TableCell className="whitespace-nowrap">{statusBadge(b.status)}</TableCell>
                          <TableCell>
                            <div className="font-medium text-sm">{b.name}</div>
                            <div className="text-xs text-muted-foreground">{b.module} • {b.role}</div>
                          </TableCell>
                          <TableCell className="text-xs text-destructive font-mono">{b.error || 'Marked as failed/blocked'}</TableCell>
                          <TableCell className="text-xs font-mono text-muted-foreground">
                            {b.affectedFiles?.join(', ') || '—'}
                          </TableCell>
                          <TableCell className="text-right whitespace-nowrap">
                            <div className="inline-flex gap-1">
                              {b.screenshot && (
                                <Button size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => setScreenshotModal({ title: b.name, src: b.screenshot! })}>
                                  <ImageIcon className="w-3.5 h-3.5 mr-1" />Screenshot
                                </Button>
                              )}
                              {b.executionType === 'Manual' && (
                                <Button size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => updateManualVerdict(b.id, 'Untested')}>
                                  <RotateCcw className="w-3.5 h-3.5 mr-1" />Retest
                                </Button>
                              )}
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 4: Test History & CLI Execution */}
        <TabsContent value="history" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Terminal className="w-5 h-5 text-primary" />
                Run Full Automated Suites (Vitest + RTL + Playwright)
              </CardTitle>
              <CardDescription>
                Execute the isolated automated QA pipeline locally to refresh <code className="px-1 bg-muted rounded">public/qa-reports/latest.json</code>
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              <div className="p-3 rounded-lg bg-muted font-mono text-xs flex flex-wrap items-center justify-between gap-2">
                <span>npm run qa:run</span>
                <span className="text-muted-foreground">Runs Vitest + RTL unit/component suites + Playwright 20-role E2E suite</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-muted-foreground pt-1">
                <div className="p-2.5 rounded border flex items-center gap-2">
                  <Database className="w-4 h-4 shrink-0 text-primary" />
                  <span>Playwright runs against an isolated mock backend — zero production DB writes.</span>
                </div>
                <div className="p-2.5 rounded border flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
                  <span>Manual QA cases remain Untested until explicitly verified by a tester.</span>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <History className="w-5 h-5" />
                Automated Test Run History
              </CardTitle>
              <CardDescription>Historical snapshots recorded by the QA runner</CardDescription>
            </CardHeader>
            <CardContent>
              {history.length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-8">
                  No CLI test runs recorded yet. Run <code className="px-1 bg-muted rounded">npm run qa:run</code> to generate run history.
                </p>
              ) : (
                <div className="w-full overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="whitespace-nowrap">Run Timestamp</TableHead>
                        <TableHead className="whitespace-nowrap">Passed</TableHead>
                        <TableHead className="whitespace-nowrap">Failed</TableHead>
                        <TableHead className="whitespace-nowrap">Blocked</TableHead>
                        <TableHead className="whitespace-nowrap">Untested</TableHead>
                        <TableHead className="whitespace-nowrap">Duration</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {history.map((run) => (
                        <TableRow key={run.runId}>
                          <TableCell className="whitespace-nowrap text-xs flex items-center gap-1.5">
                            <Clock className="w-3.5 h-3.5 text-muted-foreground" />
                            {new Date(run.timestamp).toLocaleString()}
                          </TableCell>
                          <TableCell className="text-emerald-700 font-medium">{run.passed}</TableCell>
                          <TableCell className="text-destructive font-medium">{run.failed}</TableCell>
                          <TableCell className="text-amber-700 font-medium">{run.blocked}</TableCell>
                          <TableCell className="text-muted-foreground">{run.untested}</TableCell>
                          <TableCell className="text-xs text-muted-foreground">{Math.round(run.durationMs / 1000)}s</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {screenshotModal && (
        <Dialog open onOpenChange={(o) => !o && setScreenshotModal(null)}>
          <DialogContent className="sm:max-w-3xl">
            <DialogHeader>
              <DialogTitle>{screenshotModal.title}</DialogTitle>
            </DialogHeader>
            <img src={screenshotModal.src} alt={screenshotModal.title} className="w-full rounded-lg border" />
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
