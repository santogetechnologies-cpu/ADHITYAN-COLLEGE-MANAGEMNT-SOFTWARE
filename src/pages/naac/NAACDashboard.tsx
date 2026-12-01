import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useNAAC } from '@/context/NAACContext';
import { 
  Award, 
  FileText, 
  TrendingUp, 
  CheckCircle2,
  AlertCircle,
  Upload,
  BarChart3,
  AlertTriangle,
  ArrowRight,
  Clock,
  ShieldCheck
} from 'lucide-react';
import { Link } from 'react-router-dom';

export default function NAACDashboard() {
  const { naacData, validationIssues, canUpload } = useNAAC();

  const overallProgress = Math.round(
    naacData.criterionProgress.reduce((acc, p) => acc + p.completionPercentage, 0) / 7
  );

  const completedCriteria = naacData.criterionProgress.filter(p => p.completionPercentage >= 90).length;
  const inProgressCriteria = naacData.criterionProgress.filter(p => p.completionPercentage >= 50 && p.completionPercentage < 90).length;
  const pendingCriteria = naacData.criterionProgress.filter(p => p.completionPercentage < 50).length;

  const pendingTasks = naacData.metrics
    .filter(m => m.status !== 'Completed')
    .slice(0, 6);

  const errorIssues = validationIssues.filter(i => i.severity === 'error');
  const topAlerts = validationIssues.slice(0, 6);

  const recentDocuments = [...naacData.documents]
    .sort((a, b) => new Date(b.uploadDate).getTime() - new Date(a.uploadDate).getTime())
    .slice(0, 5);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 mb-1">
            <h1 className="text-2xl sm:text-3xl font-bold text-foreground">NAAC Dashboard</h1>
            <Badge variant="outline" className="text-xs">
              AY {naacData.academicYear}
            </Badge>
            <Badge variant={errorIssues.length === 0 ? 'default' : 'secondary'} className="text-xs">
              <ShieldCheck className="w-3.5 h-3.5 mr-1" />
              {naacData.metrics.length} Metrics • {naacData.documents.length} Evidence
            </Badge>
          </div>
          <p className="text-sm sm:text-base text-muted-foreground truncate">
            {naacData.institutionName} — Live NAAC accreditation status, tasks &amp; validation alerts
          </p>
        </div>
        <div className="flex flex-wrap gap-2 shrink-0">
          {canUpload && (
            <Button asChild>
              <Link to="/admin/naac/repository">
                <Upload className="w-4 h-4 mr-2" />
                Upload Documents
              </Link>
            </Button>
          )}
          <Button variant="outline" asChild>
            <Link to="/admin/naac/reports">
              <BarChart3 className="w-4 h-4 mr-2" />
              SSR / AQAR &amp; Reports
            </Link>
          </Button>
        </div>
      </div>

      {/* Overview Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Overall Progress</CardTitle>
            <Award className="w-4 h-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{overallProgress}%</div>
            <Progress value={overallProgress} className="mt-2" />
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Completed Criteria</CardTitle>
            <CheckCircle2 className="w-4 h-4 text-success" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{completedCriteria}/7</div>
            <p className="text-xs text-muted-foreground mt-1">
              ≥90% completion
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">In Progress</CardTitle>
            <TrendingUp className="w-4 h-4 text-warning" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{inProgressCriteria}</div>
            <p className="text-xs text-muted-foreground mt-1">
              50-89% completion
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Pending</CardTitle>
            <AlertCircle className="w-4 h-4 text-destructive" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{pendingCriteria}</div>
            <p className="text-xs text-muted-foreground mt-1">
              &lt;50% completion
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Criteria Progress */}
        <Card>
          <CardHeader>
            <CardTitle>Criteria Progress</CardTitle>
            <CardDescription>Live progress across all 7 NAAC criteria</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {naacData.criterionProgress.map((criterion) => (
              <Link
                key={criterion.criterionNumber}
                to={`/admin/naac/criterion-${criterion.criterionNumber}`}
                className="block space-y-1.5 rounded-md p-1.5 -mx-1.5 hover:bg-muted/50 transition-colors"
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium">
                    Criterion {criterion.criterionNumber}
                  </span>
                  <span className="text-sm text-muted-foreground">
                    {criterion.completionPercentage}% ({criterion.completedMetrics}/{criterion.totalMetrics})
                  </span>
                </div>
                <Progress value={criterion.completionPercentage} className="h-2" />
              </Link>
            ))}
          </CardContent>
        </Card>

        {/* Recent Documents */}
        <Card className="flex flex-col">
          <CardHeader>
            <CardTitle>Recent Documents</CardTitle>
            <CardDescription>Recently uploaded evidence documents</CardDescription>
          </CardHeader>
          <CardContent className="flex-1">
            <div className="space-y-3">
              {recentDocuments.map((doc) => (
                <div key={doc.id} className="flex items-center gap-3 p-3 rounded-lg border bg-card/50">
                  <FileText className="w-7 h-7 text-primary shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate">{doc.title}</p>
                    <p className="text-xs text-muted-foreground truncate">
                      Criterion {doc.criterionNumber} • {doc.metricCode} • {doc.uploadDate}
                    </p>
                  </div>
                  <div className="text-xs text-muted-foreground shrink-0 whitespace-nowrap">
                    {doc.fileSize}
                  </div>
                </div>
              ))}
              {recentDocuments.length === 0 && (
                <p className="text-sm text-muted-foreground text-center py-8">
                  No documents uploaded yet
                </p>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Pending Tasks & Data Validation Alerts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card className="flex flex-col">
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <Clock className="w-5 h-5 text-warning" />
                  Pending Metric Tasks
                </CardTitle>
                <CardDescription>Metrics in Pending or In progress state</CardDescription>
              </div>
              <Badge variant="outline">{naacData.metrics.filter(m => m.status !== 'Completed').length} open</Badge>
            </div>
          </CardHeader>
          <CardContent className="flex-1">
            {pendingTasks.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-6">
                {naacData.metrics.length === 0
                  ? 'No metrics registered yet. Open any Criterion to add NAAC metrics.'
                  : 'All registered metrics are marked Completed.'}
              </p>
            ) : (
              <div className="space-y-2.5">
                {pendingTasks.map((m) => (
                  <Link
                    key={m.id}
                    to={`/admin/naac/criterion-${m.criterion_number}`}
                    className="flex items-center justify-between gap-3 p-2.5 rounded-lg border hover:bg-muted/50 transition-colors"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-primary">{m.metric_code}</span>
                        <Badge variant={m.status === 'In progress' ? 'secondary' : 'outline'} className="text-[11px]">
                          {m.status}
                        </Badge>
                      </div>
                      <p className="text-sm truncate mt-0.5">{m.title}</p>
                    </div>
                    <ArrowRight className="w-4 h-4 text-muted-foreground shrink-0" />
                  </Link>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="flex flex-col">
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <AlertTriangle className="w-5 h-5 text-destructive" />
                  Data Validation &amp; Alerts
                </CardTitle>
                <CardDescription>Missing data, unmapped evidence, and duplicate checks</CardDescription>
              </div>
              <Badge variant={errorIssues.length > 0 ? 'destructive' : 'secondary'}>
                {validationIssues.length} alert{validationIssues.length === 1 ? '' : 's'}
              </Badge>
            </div>
          </CardHeader>
          <CardContent className="flex-1">
            {topAlerts.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-6">
                No validation warnings or missing evidence detected.
              </p>
            ) : (
              <div className="space-y-2.5">
                {topAlerts.map((issue) => (
                  <Link
                    key={issue.id}
                    to={issue.route}
                    className="flex items-center justify-between gap-3 p-2.5 rounded-lg border hover:bg-muted/50 transition-colors"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <Badge variant={issue.severity === 'error' ? 'destructive' : 'secondary'} className="text-[10px] uppercase">
                          {issue.severity}
                        </Badge>
                        <span className="text-sm font-medium truncate">{issue.title}</span>
                      </div>
                      <p className="text-xs text-muted-foreground truncate mt-0.5">{issue.detail}</p>
                    </div>
                    <ArrowRight className="w-4 h-4 text-muted-foreground shrink-0" />
                  </Link>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Quick Actions */}
      <Card>
        <CardHeader>
          <CardTitle>Quick Actions</CardTitle>
          <CardDescription>Common tasks and shortcuts</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Button variant="outline" className="h-full min-h-[120px] p-5 flex flex-col items-center justify-center" asChild>
              <Link to="/admin/naac/criterion-1">
                <div className="text-center space-y-1.5">
                  <Award className="w-8 h-8 mx-auto text-primary" />
                  <div className="font-medium">Start Criterion 1</div>
                  <div className="text-xs text-muted-foreground">Curricular Aspects</div>
                </div>
              </Link>
            </Button>
            
            <Button variant="outline" className="h-full min-h-[120px] p-5 flex flex-col items-center justify-center" asChild>
              <Link to="/admin/naac/repository">
                <div className="text-center space-y-1.5">
                  <Upload className="w-8 h-8 mx-auto text-primary" />
                  <div className="font-medium">Upload Evidence</div>
                  <div className="text-xs text-muted-foreground">Add supporting documents</div>
                </div>
              </Link>
            </Button>
            
            <Button variant="outline" className="h-full min-h-[120px] p-5 flex flex-col items-center justify-center" asChild>
              <Link to="/admin/naac/reports">
                <div className="text-center space-y-1.5">
                  <FileText className="w-8 h-8 mx-auto text-primary" />
                  <div className="font-medium">Generate SSR</div>
                  <div className="text-xs text-muted-foreground">Self Study Report</div>
                </div>
              </Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}