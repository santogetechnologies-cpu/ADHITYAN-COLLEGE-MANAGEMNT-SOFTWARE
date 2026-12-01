import { useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { exportToCSV, printDocument } from '@/lib/exportUtils';
import { useNAAC } from '@/context/NAACContext';
import { Link } from 'react-router-dom';
import { 
  FileText, 
  Download, 
  BarChart3,
  TrendingUp,
  Calendar,
  Award,
  AlertTriangle,
  Building2,
  ArrowRight
} from 'lucide-react';

const reportTypes = [
  {
    id: 'ssr',
    name: 'Self Study Report (SSR)',
    description: 'Comprehensive institutional report for NAAC submission',
    format: 'PDF & Excel',
  },
  {
    id: 'aqar',
    name: 'Annual Quality Assurance Report (AQAR)',
    description: 'Annual quality assurance report with year-wise metrics',
    format: 'PDF & Excel',
  },
  {
    id: 'criterion-wise',
    name: 'Criterion-wise Analysis',
    description: 'Completion, metrics, and evidence count across Criteria 1–7',
    format: 'PDF & Excel',
  },
  {
    id: 'metric-wise',
    name: 'Metric-wise Report',
    description: 'Detailed metric status, verification, assigned staff & values',
    format: 'PDF & Excel',
  },
  {
    id: 'academic-year',
    name: 'Academic-Year-wise Report',
    description: `Filtered metrics and evidence for ${'selected year'}`,
    format: 'PDF & Excel',
  },
  {
    id: 'evidence-summary',
    name: 'Evidence & Missing Data Report',
    description: 'Uploaded documents, missing evidence, and pending verifications',
    format: 'PDF & Excel',
  },
];

const academicYears = (() => {
  const y = new Date().getFullYear(); const start = new Date().getMonth() >= 5 ? y : y - 1;
  return Array.from({ length: 6 }, (_, i) => `${start - i}-${String(start - i + 1).slice(2)}`);
})();

export default function Reports() {
  const { naacData, extendedConfig, validationIssues } = useNAAC();
  const [selectedAcademicYear, setSelectedAcademicYear] = useState(
    extendedConfig.settings.academicYears[0] || academicYears[0]
  );
  const [generatingReport, setGeneratingReport] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState('reports');

  const handleGenerateReport = async (reportId: string, format: 'pdf' | 'excel' = 'pdf') => {
    setGeneratingReport(`${reportId}-${format}`);
    try {
      const esc = (v: unknown) =>
        String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
      const yearMetrics = naacData.metrics.filter(
        (m) => !m.academic_year || m.academic_year === selectedAcademicYear
      );
      const docCountByMetric = (code: string) =>
        naacData.documents.filter((d) => d.metricCode === code).length;

      if (format === 'excel') {
        if (reportId === 'criterion-wise') {
          exportToCSV(
            `naac-criterion-wise-${selectedAcademicYear}`,
            ['Criterion', 'Completed Metrics', 'Total Metrics', 'Completion %', 'Evidence Files'],
            naacData.criterionProgress.map((p) => [
              `Criterion ${p.criterionNumber}`,
              p.completedMetrics,
              p.totalMetrics,
              `${p.completionPercentage}%`,
              naacData.documents.filter((d) => d.criterionNumber === p.criterionNumber).length,
            ])
          );
          return;
        }
        if (reportId === 'evidence-summary') {
          exportToCSV(
            `naac-evidence-summary-${selectedAcademicYear}`,
            ['Criterion', 'Metric Code', 'Document Title', 'Filename', 'Evidence Type', 'Uploaded Date'],
            naacData.documents.map((d) => [
              `Criterion ${d.criterionNumber}`,
              d.metricCode,
              d.title,
              d.filename,
              d.evidenceType,
              d.uploadDate,
            ])
          );
          return;
        }
        const rowsSource = reportId === 'academic-year' ? yearMetrics : naacData.metrics;
        exportToCSV(
          `naac-${reportId}-${selectedAcademicYear}`,
          ['Criterion', 'Metric Code', 'Title', 'Status', 'Verification', 'Assigned Staff', 'Academic Year', 'Value', 'Evidence Files'],
          rowsSource.map((m) => [
            m.criterion_number,
            m.metric_code,
            m.title,
            m.status,
            extendedConfig.metricMeta[m.id]?.verificationStatus || 'Draft',
            extendedConfig.metricMeta[m.id]?.assignedStaffName || 'Unassigned',
            m.academic_year || '—',
            m.quantitative_value ?? '',
            docCountByMetric(m.metric_code),
          ])
        );
        return;
      }

      const progressRows = naacData.criterionProgress
        .map(
          (p) =>
            `<tr><td>Criterion ${p.criterionNumber}</td><td>${p.completedMetrics}/${p.totalMetrics}</td><td>${p.completionPercentage}%</td><td>${naacData.documents.filter((d) => d.criterionNumber === p.criterionNumber).length}</td></tr>`
        )
        .join('');
      const summary = `<h3>Progress by criterion</h3><table border="1" cellpadding="6" style="border-collapse:collapse"><tr><th>Criterion</th><th>Metrics completed</th><th>Complete</th><th>Evidence files</th></tr>${progressRows}</table>`;

      const targetMetrics = reportId === 'academic-year' ? yearMetrics : naacData.metrics;
      const detail = targetMetrics
        .map((m) => {
          const vStatus = extendedConfig.metricMeta[m.id]?.verificationStatus || 'Draft';
          const staff = extendedConfig.metricMeta[m.id]?.assignedStaffName || '—';
          return `<tr><td>${esc(m.metric_code)}</td><td>${esc(m.title)}</td><td>${esc(m.status)} (${esc(vStatus)})</td><td>${esc(staff)}</td><td>${esc(m.quantitative_value ?? '')}</td><td>${docCountByMetric(m.metric_code)}</td></tr>`;
        })
        .join('');

      if (reportId === 'criterion-wise') {
        printDocument(`NAAC Criterion-wise Report ${selectedAcademicYear}`, `<h2>Criterion-wise Analysis — ${esc(selectedAcademicYear)}</h2>${summary}`);
        return;
      }
      if (reportId === 'evidence-summary') {
        const missing = naacData.metrics
          .filter((m) => docCountByMetric(m.metric_code) === 0 || extendedConfig.metricMeta[m.id]?.verificationStatus !== 'Verified')
          .map((m) => `<tr><td>${esc(m.metric_code)}</td><td>${esc(m.title)}</td><td>${docCountByMetric(m.metric_code)}</td><td>${esc(extendedConfig.metricMeta[m.id]?.verificationStatus || 'Draft')}</td></tr>`)
          .join('');
        const evidence = naacData.documents
          .map((d) => `<tr><td>${esc(d.metricCode)}</td><td>${esc(d.title)}</td><td>${esc(d.evidenceType)}</td><td>${esc(d.uploadDate)}</td></tr>`)
          .join('');
        printDocument(
          `NAAC Evidence & Missing Data Report ${selectedAcademicYear}`,
          `<h2>Evidence &amp; Missing Data Summary — ${esc(selectedAcademicYear)}</h2><h3>Missing Evidence / Pending Verification</h3><table border="1" cellpadding="6" style="border-collapse:collapse"><tr><th>Metric</th><th>Title</th><th>Evidence Count</th><th>Verification</th></tr>${missing || '<tr><td colspan="4">All metrics have verified evidence.</td></tr>'}</table><h3>Uploaded Evidence Index</h3><table border="1" cellpadding="6" style="border-collapse:collapse"><tr><th>Metric</th><th>Document</th><th>Type</th><th>Uploaded</th></tr>${evidence || '<tr><td colspan="4">No evidence uploaded.</td></tr>'}</table>`
        );
        return;
      }

      const evidence = naacData.documents
        .map((d) => `<tr><td>${esc(d.metricCode)}</td><td>${esc(d.title)}</td><td>${esc(d.evidenceType)}</td><td>${esc(d.uploadDate)}</td></tr>`)
        .join('');
      printDocument(
        `${reportId.toUpperCase()} ${selectedAcademicYear}`,
        `<h2>${esc(reportTypes.find((r) => r.id === reportId)?.name || 'NAAC Report')} — ${esc(selectedAcademicYear)}</h2>${summary}<h3>Metrics Breakdown</h3><table border="1" cellpadding="6" style="border-collapse:collapse"><tr><th>Code</th><th>Title</th><th>Status</th><th>Staff</th><th>Value</th><th>Evidence</th></tr>${detail || '<tr><td colspan="6">No metrics recorded.</td></tr>'}</table><h3>Evidence Index</h3><table border="1" cellpadding="6" style="border-collapse:collapse"><tr><th>Metric</th><th>Document</th><th>Type</th><th>Uploaded</th></tr>${evidence || '<tr><td colspan="4">No evidence uploaded.</td></tr>'}</table>`
      );
    } finally {
      setGeneratingReport(null);
    }
  };

  const overallCompletionRate = Math.round(
    naacData.criterionProgress.reduce((acc, p) => acc + p.completionPercentage, 0) / 7
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3 sm:gap-4 min-w-0">
          <div className="w-11 h-11 sm:w-12 sm:h-12 shrink-0 bg-gradient-primary rounded-lg flex items-center justify-center">
            <FileText className="w-5 h-5 sm:w-6 sm:h-6 text-primary-foreground" />
          </div>
          <div className="min-w-0">
            <h1 className="text-2xl sm:text-3xl font-bold text-foreground truncate">Reports &amp; Analytics</h1>
            <p className="text-sm sm:text-base text-muted-foreground">Generate SSR/AQAR reports and performance analytics</p>
          </div>
        </div>
        <div className="shrink-0">
          <Select value={selectedAcademicYear} onValueChange={setSelectedAcademicYear}>
            <SelectTrigger className="w-full sm:w-48">
              <Calendar className="w-4 h-4 mr-2 shrink-0" />
              <SelectValue placeholder="Select academic year" />
            </SelectTrigger>
            <SelectContent>
              {academicYears.map(year => (
                <SelectItem key={year} value={year}>
                  {year}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Overview Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">NAAC Readiness</CardTitle>
            <Award className="w-4 h-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{overallCompletionRate}%</div>
            <p className="text-xs text-muted-foreground">
              Overall completion rate
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Documents</CardTitle>
            <FileText className="w-4 h-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{naacData.documents.length}</div>
            <p className="text-xs text-muted-foreground">
              Evidence documents
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Completed Criteria</CardTitle>
            <TrendingUp className="w-4 h-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {naacData.criterionProgress.filter(p => p.completionPercentage >= 90).length}/7
            </div>
            <p className="text-xs text-muted-foreground">
              ≥90% completion
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Metrics</CardTitle>
            <BarChart3 className="w-4 h-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {naacData.criterionProgress.reduce((acc, p) => acc + p.completedMetrics, 0)}/
              {naacData.criterionProgress.reduce((acc, p) => acc + p.totalMetrics, 0)}
            </div>
            <p className="text-xs text-muted-foreground">
              Completed metrics
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Tabs for Reports, Validation Audit, and Institutional Breakdown */}
      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
        <TabsList className="w-full sm:w-auto grid grid-cols-3 sm:inline-flex">
          <TabsTrigger value="reports">SSR / AQAR &amp; Reports</TabsTrigger>
          <TabsTrigger value="validation">Validation Audit ({validationIssues.length})</TabsTrigger>
          <TabsTrigger value="departments">Departments ({naacData.departments.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="reports" className="space-y-6">
      {/* Report Generation */}
      <Card>
        <CardHeader>
          <CardTitle>Generate Reports</CardTitle>
          <CardDescription>Create comprehensive reports for NAAC submission and internal analysis</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6">
            {reportTypes.map((report) => (
              <Card key={report.id} className="p-4 flex flex-col justify-between h-full">
                <div className="flex items-start justify-between mb-4">
                  <div className="flex-1 min-w-0">
                    <h3 className="font-semibold text-base sm:text-lg">{report.name}</h3>
                    <p className="text-sm text-muted-foreground mt-1 mb-2">{report.description}</p>
                    <div className="flex items-center space-x-4 text-xs sm:text-sm text-muted-foreground">
                      <span>Format: {report.format}</span>
                    </div>
                  </div>
                </div>
                <div className="flex space-x-2">
                  <Button
                    variant="outline"
                    onClick={() => handleGenerateReport(report.id, 'pdf')}
                    disabled={generatingReport === `${report.id}-pdf`}
                    className="flex-1"
                  >
                    <Download className="w-4 h-4 mr-1.5" />
                    {generatingReport === `${report.id}-pdf` ? 'Generating...' : 'PDF'}
                  </Button>
                  <Button
                    onClick={() => handleGenerateReport(report.id, 'excel')}
                    disabled={generatingReport === `${report.id}-excel`}
                    className="flex-1"
                  >
                    <Download className="w-4 h-4 mr-1.5" />
                    {generatingReport === `${report.id}-excel` ? 'Exporting...' : 'Excel'}
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Criteria Performance Table */}
      <Card>
        <CardHeader>
          <CardTitle>Criteria Performance Summary</CardTitle>
          <CardDescription>Detailed breakdown of progress for each NAAC criterion</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="w-full overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="whitespace-nowrap">Criterion</TableHead>
                  <TableHead className="min-w-[220px]">Title</TableHead>
                  <TableHead className="min-w-[160px]">Progress</TableHead>
                  <TableHead className="whitespace-nowrap">Metrics</TableHead>
                  <TableHead className="whitespace-nowrap">Documents</TableHead>
                  <TableHead className="whitespace-nowrap">Last Updated</TableHead>
                  <TableHead className="whitespace-nowrap">Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {naacData.criterionProgress.map((criterion) => {
                  const documentsCount = naacData.documents.filter(
                    d => d.criterionNumber === criterion.criterionNumber
                  ).length;

                  const getStatusBadge = (percentage: number) => {
                    if (percentage >= 90) return <Badge className="bg-success">Complete</Badge>;
                    if (percentage >= 50) return <Badge variant="secondary">In Progress</Badge>;
                    return <Badge variant="outline">Pending</Badge>;
                  };

                  return (
                    <TableRow key={criterion.criterionNumber}>
                      <TableCell className="font-medium whitespace-nowrap">
                        {criterion.criterionNumber}
                      </TableCell>
                      <TableCell>
                        {criterion.criterionNumber === 1 && 'Curricular Aspects'}
                        {criterion.criterionNumber === 2 && 'Teaching-Learning & Evaluation'}
                        {criterion.criterionNumber === 3 && 'Research, Innovations & Extension'}
                        {criterion.criterionNumber === 4 && 'Infrastructure & Learning Resources'}
                        {criterion.criterionNumber === 5 && 'Student Support & Progression'}
                        {criterion.criterionNumber === 6 && 'Governance, Leadership & Management'}
                        {criterion.criterionNumber === 7 && 'Institutional Values & Best Practices'}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-2 min-w-[140px]">
                          <div className="w-11 text-sm font-medium shrink-0">
                            {criterion.completionPercentage}%
                          </div>
                          <div className="flex-1 bg-muted rounded-full h-2">
                            <div 
                              className="bg-primary rounded-full h-2 transition-all"
                              style={{ width: `${criterion.completionPercentage}%` }}
                            />
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        {criterion.completedMetrics}/{criterion.totalMetrics}
                      </TableCell>
                      <TableCell className="whitespace-nowrap">{documentsCount}</TableCell>
                      <TableCell className="whitespace-nowrap">{criterion.lastUpdated}</TableCell>
                      <TableCell className="whitespace-nowrap">
                        {getStatusBadge(criterion.completionPercentage)}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      {/* Quick Stats */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card className="flex flex-col">
          <CardHeader>
            <CardTitle>Document Distribution</CardTitle>
            <CardDescription>Documents by criterion</CardDescription>
          </CardHeader>
          <CardContent className="flex-1">
            <div className="space-y-3">
              {[1, 2, 3, 4, 5, 6, 7].map(criterionNum => {
                const count = naacData.documents.filter(d => d.criterionNumber === criterionNum).length;
                const percentage = naacData.documents.length > 0 ? 
                  Math.round((count / naacData.documents.length) * 100) : 0;
                
                return (
                  <div key={criterionNum} className="flex items-center justify-between gap-3">
                    <span className="text-sm whitespace-nowrap">Criterion {criterionNum}</span>
                    <div className="flex items-center gap-2">
                      <div className="w-24 sm:w-32 bg-muted rounded-full h-2">
                        <div 
                          className="bg-primary rounded-full h-2"
                          style={{ width: `${percentage}%` }}
                        />
                      </div>
                      <span className="text-sm font-medium w-8 text-right">{count}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>

        <Card className="flex flex-col">
          <CardHeader>
            <CardTitle>Readiness Score</CardTitle>
            <CardDescription>Institution's NAAC readiness assessment</CardDescription>
          </CardHeader>
          <CardContent className="flex-1 flex flex-col items-center justify-center text-center py-6">
            <div className="text-5xl sm:text-6xl font-bold text-primary mb-2">
              {overallCompletionRate}%
            </div>
            <div className="text-base sm:text-lg text-muted-foreground mb-3">
              Overall Readiness
            </div>
            <div className="text-sm text-muted-foreground">
              {overallCompletionRate >= 80 ? 
                'Excellent - Ready for NAAC assessment' :
                overallCompletionRate >= 60 ?
                'Good - Minor improvements needed' :
                'Needs Attention - Significant work required'
              }
            </div>
          </CardContent>
        </Card>
      </div>
        </TabsContent>

        <TabsContent value="validation" className="space-y-4">
          <Card>
            <CardHeader>
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <AlertTriangle className="w-5 h-5 text-amber-600" />
                    Institutional Data Validation Audit
                  </CardTitle>
                  <CardDescription>
                    Automated check for missing academic years, empty metrics, missing evidence, and duplicate uploads
                  </CardDescription>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={validationIssues.length === 0}
                  onClick={() =>
                    exportToCSV(
                      `naac-validation-audit-${selectedAcademicYear}`,
                      ['Severity', 'Category', 'Criterion', 'Metric', 'Issue', 'Detail'],
                      validationIssues.map((i) => [i.severity, i.category, i.criterionNumber, i.metricCode, i.title, i.detail])
                    )
                  }
                >
                  <Download className="w-4 h-4 mr-1.5" />
                  Export CSV
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              <div className="w-full overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="whitespace-nowrap">Severity</TableHead>
                      <TableHead className="whitespace-nowrap">Criterion</TableHead>
                      <TableHead className="whitespace-nowrap">Metric</TableHead>
                      <TableHead className="min-w-[200px]">Issue</TableHead>
                      <TableHead className="min-w-[240px]">Actionable Detail</TableHead>
                      <TableHead className="text-right whitespace-nowrap">Fix</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {validationIssues.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={6} className="text-center py-8 text-sm text-muted-foreground">
                          All registered metrics and evidence passed validation checks.
                        </TableCell>
                      </TableRow>
                    ) : validationIssues.map((issue) => (
                      <TableRow key={issue.id}>
                        <TableCell className="whitespace-nowrap">
                          <Badge variant={issue.severity === 'error' ? 'destructive' : 'secondary'} className="uppercase text-[10px]">
                            {issue.severity}
                          </Badge>
                        </TableCell>
                        <TableCell className="whitespace-nowrap">Criterion {issue.criterionNumber}</TableCell>
                        <TableCell className="font-medium whitespace-nowrap">{issue.metricCode}</TableCell>
                        <TableCell>{issue.title}</TableCell>
                        <TableCell className="text-sm text-muted-foreground">{issue.detail}</TableCell>
                        <TableCell className="text-right whitespace-nowrap">
                          <Button variant="ghost" size="sm" asChild>
                            <Link to={issue.route}>
                              Open <ArrowRight className="w-3.5 h-3.5 ml-1" />
                            </Link>
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="departments" className="space-y-4">
          <Card>
            <CardHeader>
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <Building2 className="w-5 h-5 text-primary" />
                    Academic Departments &amp; NAAC Contributors
                  </CardTitle>
                  <CardDescription>
                    Live departments and authorized academic/IQAC staff from Supabase
                  </CardDescription>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={naacData.departments.length === 0}
                  onClick={() =>
                    exportToCSV(
                      `naac-departments-${selectedAcademicYear}`,
                      ['Department', 'Code', 'Authorized Staff'],
                      naacData.departments.map((d) => [
                        d.name,
                        d.code || '',
                        naacData.staff.filter((s) => s.department_id === d.id).map((s) => `${s.name} (${s.role})`).join('; ')
                      ])
                    )
                  }
                >
                  <Download className="w-4 h-4 mr-1.5" />
                  Export Departments
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              <div className="w-full overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="min-w-[200px]">Department</TableHead>
                      <TableHead className="whitespace-nowrap">Code</TableHead>
                      <TableHead className="whitespace-nowrap">Authorized Staff</TableHead>
                      <TableHead className="min-w-[220px]">Coordinators / HOD / Faculty</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {naacData.departments.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={4} className="text-center py-8 text-sm text-muted-foreground">
                          No departments found in institutional records.
                        </TableCell>
                      </TableRow>
                    ) : naacData.departments.map((dept) => {
                      const deptStaff = naacData.staff.filter((s) => s.department_id === dept.id);
                      return (
                        <TableRow key={dept.id}>
                          <TableCell className="font-medium">{dept.name}</TableCell>
                          <TableCell className="whitespace-nowrap">{dept.code || '—'}</TableCell>
                          <TableCell className="whitespace-nowrap">{deptStaff.length}</TableCell>
                          <TableCell className="text-sm text-muted-foreground">
                            {deptStaff.length > 0
                              ? deptStaff.slice(0, 4).map((s) => `${s.name} (${s.role})`).join(', ')
                              : 'No department-linked staff'}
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
      </Tabs>
    </div>
  );
}