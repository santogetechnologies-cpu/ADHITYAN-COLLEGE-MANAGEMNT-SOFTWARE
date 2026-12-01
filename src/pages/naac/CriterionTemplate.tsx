import { useMemo, useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Progress } from '@/components/ui/progress';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  Loader2,
  Pencil,
  Plus,
  Trash2,
  Upload,
  FileText,
  AlertTriangle,
  CheckCircle2,
  Search,
  Send,
  XCircle,
} from 'lucide-react';
import { useNAAC } from '@/context/NAACContext';
import {
  naacService,
  type NaacMetric,
  type NaacVerificationStatus,
} from '@/services/naacService';
import { EvidenceActions } from '@/components/naac/EvidenceActions';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/hooks/use-toast';
import { askConfirm, askText } from '@/lib/dialogs';

interface CriterionTemplateProps {
  criterionNumber: number;
  title: string;
  description: string;
  icon: React.ElementType;
}

const STATUSES: NaacMetric['status'][] = ['Pending', 'In progress', 'Completed'];
const VERIFICATION_STATUSES: NaacVerificationStatus[] = ['Draft', 'Pending', 'Verified', 'Rejected'];

const verificationBadgeClass: Record<NaacVerificationStatus, string> = {
  Draft: 'bg-slate-100 text-slate-700 border-slate-200',
  Pending: 'bg-amber-50 text-amber-700 border-amber-200',
  Verified: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Rejected: 'bg-rose-50 text-rose-700 border-rose-200',
};

export function CriterionTemplate({
  criterionNumber,
  title,
  description,
  icon: Icon,
}: CriterionTemplateProps) {
  const {
    naacData,
    extendedConfig,
    validationIssues,
    reload,
    saveMetricMeta,
    canEdit,
    canUpload,
    isLoading,
    loadError,
  } = useNAAC();
  const { user } = useAuth();
  const { toast } = useToast();

  const [tab, setTab] = useState('metrics');
  const [busy, setBusy] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [newM, setNewM] = useState({
    code: `${criterionNumber}.`,
    title: '',
    description: '',
    requirements: '',
    academic_year: extendedConfig.settings.academicYears[0] || naacData.academicYear,
    quantitative_value: '',
    assignedStaffId: '',
  });

  const [edit, setEdit] = useState<NaacMetric | null>(null);
  const [editMeta, setEditMeta] = useState<{
    verificationStatus: NaacVerificationStatus;
    assignedStaffId: string;
    requirements: string;
  }>({ verificationStatus: 'Draft', assignedStaffId: '', requirements: '' });

  const [uploadMetric, setUploadMetric] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | NaacMetric['status']>('all');

  const progress = naacData.criterionProgress.find((p) => p.criterionNumber === criterionNumber);
  const metrics = useMemo(
    () => naacData.metrics.filter((m) => m.criterion_number === criterionNumber),
    [naacData.metrics, criterionNumber]
  );

  const filteredMetrics = useMemo(
    () =>
      metrics.filter((m) => {
        const matchesSearch =
          !searchQuery.trim() ||
          m.metric_code.toLowerCase().includes(searchQuery.toLowerCase()) ||
          m.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
          (m.description || '').toLowerCase().includes(searchQuery.toLowerCase());
        const matchesStatus = statusFilter === 'all' || m.status === statusFilter;
        return matchesSearch && matchesStatus;
      }),
    [metrics, searchQuery, statusFilter]
  );

  const docs = naacData.documents.filter((d) => d.criterionNumber === criterionNumber);
  const evidenceCount = (code: string) => docs.filter((d) => d.metricCode === code).length;
  const metricWarnings = (code: string) =>
    validationIssues.filter((i) => i.metricCode === code && i.category !== 'incomplete_metric');

  const run = async (fn: () => Promise<void>, ok: string, after?: () => void) => {
    setBusy(true);
    try {
      await fn();
      toast({ title: ok });
      after?.();
      await reload();
    } catch (e: any) {
      toast({ title: 'Not saved', description: e.message, variant: 'destructive' });
    } finally {
      setBusy(false);
    }
  };

  const addMetric = () => {
    const code = newM.code.trim();
    if (!new RegExp(`^${criterionNumber}\\.\\d+(\\.\\d+)?$`).test(code)) {
      return toast({ title: `Metric code must look like ${criterionNumber}.1.1`, variant: 'destructive' });
    }
    if (!newM.title.trim()) {
      return toast({ title: 'Enter a title', variant: 'destructive' });
    }

    const assignedStaff = naacData.staff.find((s) => s.id === newM.assignedStaffId);
    void run(
      async () => {
        const created = await naacService.addMetric({
          criterion_number: criterionNumber,
          metric_code: code,
          title: newM.title.trim(),
          description: newM.description.trim() || null,
          academic_year: newM.academic_year || null,
          quantitative_value: newM.quantitative_value ? Number(newM.quantitative_value) : null,
          status: 'Pending',
        });
        if (created?.id) {
          await saveMetricMeta(created.id, {
            verificationStatus: 'Draft',
            assignedStaffId: assignedStaff?.id,
            assignedStaffName: assignedStaff
              ? `${assignedStaff.employeeId ? `${assignedStaff.employeeId} — ` : ''}${assignedStaff.name}`
              : undefined,
            requirements: newM.requirements.trim() || undefined,
          });
        }
      },
      'Metric added',
      () => {
        setAddOpen(false);
        setNewM({
          code: `${criterionNumber}.`,
          title: '',
          description: '',
          requirements: '',
          academic_year: extendedConfig.settings.academicYears[0] || naacData.academicYear,
          quantitative_value: '',
          assignedStaffId: '',
        });
      }
    );
  };

  const openEditModal = (m: NaacMetric) => {
    const meta = extendedConfig.metricMeta[m.id];
    setEdit(m);
    setEditMeta({
      verificationStatus: meta?.verificationStatus || (m.status === 'Completed' ? 'Verified' : 'Draft'),
      assignedStaffId: meta?.assignedStaffId || '',
      requirements: meta?.requirements || '',
    });
  };

  const saveEditModal = () => {
    if (!edit) return;
    const assignedStaff = naacData.staff.find((s) => s.id === editMeta.assignedStaffId);
    const nextStatus: NaacMetric['status'] =
      editMeta.verificationStatus === 'Verified'
        ? 'Completed'
        : editMeta.verificationStatus === 'Pending'
        ? 'In progress'
        : edit.status;

    void run(
      async () => {
        await naacService.updateMetric(edit.id, {
          title: edit.title,
          academic_year: edit.academic_year || null,
          quantitative_value: edit.quantitative_value,
          description: edit.description || null,
          remarks: edit.remarks || null,
          status: nextStatus,
        });
        await saveMetricMeta(edit.id, {
          verificationStatus: editMeta.verificationStatus,
          assignedStaffId: assignedStaff?.id || undefined,
          assignedStaffName: assignedStaff
            ? `${assignedStaff.employeeId ? `${assignedStaff.employeeId} — ` : ''}${assignedStaff.name}`
            : undefined,
          requirements: editMeta.requirements.trim() || undefined,
        });
      },
      'Metric saved',
      () => setEdit(null)
    );
  };

  const upload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;
    if (!uploadMetric) {
      return toast({ title: 'Choose the metric this evidence supports', variant: 'destructive' });
    }
    void run(async () => {
      for (const file of files) {
        await naacService.addEvidence(file, {
          title: file.name.replace(/\.[^.]+$/, ''),
          criterion: criterionNumber,
          metricCode: uploadMetric,
          evidenceType: 'Supporting Document',
          tags: [],
          userId: user?.id,
        });
      }
    }, `${files.length} document${files.length > 1 ? 's' : ''} uploaded`);
  };

  const requestCorrections = async (m: NaacMetric) => {
    const reason = await askText(
      `Enter correction remarks for metric ${m.metric_code}:`,
      { title: 'Request Corrections', required: true, minLength: 3, confirmLabel: 'Send Back' }
    );
    if (!reason) return;
    const stamp = `[Corrections requested by ${user?.name || user?.role || 'Reviewer'} on ${new Date().toISOString().slice(0, 10)}]: ${reason}`;
    void run(async () => {
      await naacService.updateMetric(m.id, {
        status: 'In progress',
        remarks: m.remarks ? `${m.remarks}\n${stamp}` : stamp,
      });
      await saveMetricMeta(m.id, { verificationStatus: 'Rejected' });
    }, 'Metric returned for corrections');
  };

  if (isLoading) {
    return (
      <div className="flex justify-center py-16">
        <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3 sm:gap-4 min-w-0">
          <div className="w-11 h-11 sm:w-12 sm:h-12 shrink-0 bg-gradient-primary rounded-lg flex items-center justify-center">
            <Icon className="w-5 h-5 sm:w-6 sm:h-6 text-primary-foreground" />
          </div>
          <div className="min-w-0">
            <h1 className="text-2xl sm:text-3xl font-bold text-foreground leading-tight">
              Criterion {criterionNumber}: {title}
            </h1>
            <p className="text-sm sm:text-base text-muted-foreground">{description}</p>
          </div>
        </div>
        <div className="flex sm:flex-col items-baseline sm:items-end justify-between sm:justify-center shrink-0 px-3 py-2 sm:p-0 rounded-lg bg-muted/40 sm:bg-transparent">
          <div className="text-2xl font-bold text-primary">{progress?.completionPercentage ?? 0}%</div>
          <p className="text-sm text-muted-foreground">Complete</p>
        </div>
      </div>

      {loadError && (
        <p className="text-sm text-destructive flex items-center gap-1">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          {loadError}
        </p>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Criterion Progress</CardTitle>
          <CardDescription>
            {progress?.completedMetrics ?? 0} of {progress?.totalMetrics ?? 0} metrics completed • {docs.length} evidence files
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Progress value={progress?.completionPercentage ?? 0} className="w-full" />
        </CardContent>
      </Card>

      <Tabs value={tab} onValueChange={setTab} className="space-y-6">
        <TabsList className="w-full sm:w-auto grid grid-cols-2 sm:inline-flex">
          <TabsTrigger value="metrics">Metrics ({metrics.length})</TabsTrigger>
          <TabsTrigger value="evidence">Evidence ({docs.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="metrics">
          <Card>
            <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <CardTitle>NAAC Metrics &amp; Data Entry</CardTitle>
                <CardDescription>
                  Create, edit, assign staff, upload supporting evidence, and manage verification workflows.
                </CardDescription>
              </div>
              {canEdit && (
                <Button size="sm" onClick={() => setAddOpen(true)} className="self-start sm:self-auto shrink-0">
                  <Plus className="w-4 h-4 mr-1" />
                  Add metric
                </Button>
              )}
            </CardHeader>

            <CardContent className="space-y-4">
              {metrics.length > 0 && (
                <div className="flex flex-col sm:flex-row gap-3">
                  <div className="relative flex-1">
                    <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      placeholder="Search by metric code, title, or description..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="pl-9 h-9"
                    />
                  </div>
                  <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v as any)}>
                    <SelectTrigger className="w-full sm:w-44 h-9">
                      <SelectValue placeholder="All statuses" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All statuses</SelectItem>
                      {STATUSES.map((s) => (
                        <SelectItem key={s} value={s}>
                          {s}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}

              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Metric</TableHead>
                      <TableHead>Title &amp; Staff</TableHead>
                      <TableHead>Year &amp; Value</TableHead>
                      <TableHead>Verification</TableHead>
                      <TableHead>Evidence</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {metrics.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={6} className="text-center py-8 text-sm text-muted-foreground">
                          No metrics recorded for Criterion {criterionNumber} yet.
                        </TableCell>
                      </TableRow>
                    ) : filteredMetrics.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={6} className="text-center py-8 text-sm text-muted-foreground">
                          No metrics match your search or filter.
                        </TableCell>
                      </TableRow>
                    ) : (
                      filteredMetrics.map((m) => {
                        const meta = extendedConfig.metricMeta[m.id];
                        const vStatus: NaacVerificationStatus =
                          meta?.verificationStatus || (m.status === 'Completed' ? 'Verified' : 'Draft');
                        const count = evidenceCount(m.metric_code);
                        const warns = metricWarnings(m.metric_code);

                        return (
                          <TableRow key={m.id}>
                            <TableCell className="font-mono font-semibold align-top">
                              <div className="flex items-center gap-1.5">
                                {m.metric_code}
                                {warns.length > 0 && (
                                  <span title={warns.map((w) => w.detail).join(' · ')} className="text-amber-600">
                                    <AlertTriangle className="h-3.5 w-3.5" />
                                  </span>
                                )}
                              </div>
                            </TableCell>
                            <TableCell className="align-top max-w-xs">
                              <div className="font-medium text-foreground">{m.title}</div>
                              {m.description && (
                                <p className="text-xs text-muted-foreground line-clamp-2 mt-0.5">{m.description}</p>
                              )}
                              {meta?.assignedStaffName && (
                                <div className="text-[11px] text-blue-700 font-medium mt-1">
                                  Owner: {meta.assignedStaffName}
                                </div>
                              )}
                              {m.remarks && (
                                <div className="text-[11px] text-amber-700 mt-1 line-clamp-1">
                                  Remarks: {m.remarks}
                                </div>
                              )}
                            </TableCell>
                            <TableCell className="align-top text-xs">
                              <div className="font-medium">{m.academic_year || '—'}</div>
                              <div className="font-mono text-muted-foreground mt-0.5">
                                Value: {m.quantitative_value ?? '—'}
                              </div>
                            </TableCell>
                            <TableCell className="align-top">
                              <div className="space-y-1.5">
                                <Badge variant="outline" className={`text-[11px] ${verificationBadgeClass[vStatus]}`}>
                                  {vStatus}
                                </Badge>
                                {canEdit && (
                                  <Select
                                    value={m.status}
                                    onValueChange={(v) =>
                                      void run(
                                        () => naacService.updateMetric(m.id, { status: v as NaacMetric['status'] }),
                                        'Status updated'
                                      )
                                    }
                                  >
                                    <SelectTrigger className="w-28 h-7 text-xs">
                                      <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                      {STATUSES.map((s) => (
                                        <SelectItem key={s} value={s} className="text-xs">
                                          {s}
                                        </SelectItem>
                                      ))}
                                    </SelectContent>
                                  </Select>
                                )}
                              </div>
                            </TableCell>
                            <TableCell className="align-top">
                              <Badge variant={count > 0 ? 'secondary' : 'outline'} className="text-xs">
                                {count > 0 ? `${count} files` : 'Missing'}
                              </Badge>
                            </TableCell>
                            <TableCell className="text-right align-top whitespace-nowrap">
                              <div className="flex items-center justify-end gap-1">
                                {canEdit && (
                                  <>
                                    <Button
                                      variant="ghost"
                                      size="sm"
                                      title="Edit metric & details"
                                      onClick={() => openEditModal(m)}
                                    >
                                      <Pencil className="w-4 h-4" />
                                    </Button>
                                    {vStatus !== 'Pending' && vStatus !== 'Verified' && (
                                      <Button
                                        variant="ghost"
                                        size="sm"
                                        title="Submit for verification"
                                        className="text-blue-600 hover:text-blue-700"
                                        onClick={() =>
                                          void run(async () => {
                                            await naacService.updateMetric(m.id, { status: 'In progress' });
                                            await saveMetricMeta(m.id, { verificationStatus: 'Pending' });
                                          }, 'Submitted for verification')
                                        }
                                      >
                                        <Send className="w-4 h-4" />
                                      </Button>
                                    )}
                                    {vStatus !== 'Verified' && (
                                      <Button
                                        variant="ghost"
                                        size="sm"
                                        title="Verify & mark Completed"
                                        className="text-emerald-600 hover:text-emerald-700"
                                        onClick={() =>
                                          void run(async () => {
                                            const stamp = `[Verified by ${user?.name || user?.role || 'Reviewer'} on ${new Date().toISOString().slice(0, 10)}]`;
                                            await naacService.updateMetric(m.id, {
                                              status: 'Completed',
                                              remarks: m.remarks ? `${m.remarks}\n${stamp}` : stamp,
                                            });
                                            await saveMetricMeta(m.id, { verificationStatus: 'Verified' });
                                          }, 'Metric verified & marked Completed')
                                        }
                                      >
                                        <CheckCircle2 className="w-4 h-4" />
                                      </Button>
                                    )}
                                    <Button
                                      variant="ghost"
                                      size="sm"
                                      title="Request corrections"
                                      className="text-rose-600 hover:text-rose-700"
                                      onClick={() => void requestCorrections(m)}
                                    >
                                      <XCircle className="w-4 h-4" />
                                    </Button>
                                    <Button
                                      variant="ghost"
                                      size="sm"
                                      title="Delete metric"
                                      onClick={async () => {
                                        if (
                                          await askConfirm(
                                            `Delete metric ${m.metric_code}? Its evidence files stay in the repository.`,
                                            { title: 'Delete metric', confirmLabel: 'Delete', destructive: true }
                                          )
                                        ) {
                                          void run(() => naacService.deleteMetric(m.id), 'Metric deleted');
                                        }
                                      }}
                                    >
                                      <Trash2 className="w-4 h-4" />
                                    </Button>
                                  </>
                                )}
                              </div>
                            </TableCell>
                          </TableRow>
                        );
                      })
                    )}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="evidence">
          <Card>
            <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <CardTitle>Supporting Evidence</CardTitle>
                <CardDescription>
                  Upload single or multiple PDFs, documents, images, and certificates linked to Criterion {criterionNumber}.
                </CardDescription>
              </div>
              {canUpload && (
                <div className="flex items-center gap-2 w-full sm:w-auto">
                  <Select value={uploadMetric} onValueChange={setUploadMetric}>
                    <SelectTrigger className="flex-1 sm:w-44 h-9">
                      <SelectValue placeholder="Choose metric…" />
                    </SelectTrigger>
                    <SelectContent>
                      {metrics.map((m) => (
                        <SelectItem key={m.id} value={m.metric_code}>
                          {m.metric_code}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <input
                    type="file"
                    multiple
                    id={`naac-upload-${criterionNumber}`}
                    className="hidden"
                    onChange={upload}
                    accept=".pdf,.doc,.docx,.xls,.xlsx,.jpg,.jpeg,.png"
                  />
                  <Button
                    size="sm"
                    className="shrink-0"
                    disabled={busy || metrics.length === 0}
                    onClick={() => document.getElementById(`naac-upload-${criterionNumber}`)?.click()}
                  >
                    <Upload className="w-4 h-4 mr-1" />
                    Upload Files
                  </Button>
                </div>
              )}
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Document</TableHead>
                    <TableHead>Metric</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead className="whitespace-nowrap">Uploaded</TableHead>
                    <TableHead>Size</TableHead>
                    <TableHead>Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {docs.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={6} className="text-center py-8 text-sm text-muted-foreground">
                        No evidence uploaded yet.
                      </TableCell>
                    </TableRow>
                  ) : (
                    docs.map((d) => (
                      <TableRow key={d.id}>
                        <TableCell>
                          <div className="flex items-center gap-2">
                            <FileText className="w-4 h-4 shrink-0 text-primary" />
                            <div>
                              <div className="font-medium">{d.title}</div>
                              <div className="text-xs text-muted-foreground">{d.filename}</div>
                            </div>
                          </div>
                        </TableCell>
                        <TableCell className="font-mono">{d.metricCode}</TableCell>
                        <TableCell>{d.evidenceType}</TableCell>
                        <TableCell className="whitespace-nowrap">{d.uploadDate}</TableCell>
                        <TableCell>{d.fileSize}</TableCell>
                        <TableCell>
                          <EvidenceActions doc={d} />
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Add Metric Dialog */}
      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent className="w-[95vw] max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Add Metric to Criterion {criterionNumber}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Metric code *</Label>
                <Input
                  value={newM.code}
                  onChange={(e) => setNewM({ ...newM, code: e.target.value })}
                  placeholder={`${criterionNumber}.1.1`}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Academic year</Label>
                <Select
                  value={newM.academic_year}
                  onValueChange={(val) => setNewM({ ...newM, academic_year: val })}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select academic year" />
                  </SelectTrigger>
                  <SelectContent>
                    {extendedConfig.settings.academicYears.map((yr) => (
                      <SelectItem key={yr} value={yr}>
                        {yr}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Title *</Label>
              <Input
                value={newM.title}
                onChange={(e) => setNewM({ ...newM, title: e.target.value })}
                placeholder="Metric title"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Numerical value</Label>
                <Input
                  type="number"
                  value={newM.quantitative_value}
                  onChange={(e) => setNewM({ ...newM, quantitative_value: e.target.value })}
                  placeholder="Optional number"
                />
              </div>
              <div className="space-y-1.5">
                <Label>Assign responsible staff</Label>
                <Select
                  value={newM.assignedStaffId}
                  onValueChange={(val) => setNewM({ ...newM, assignedStaffId: val })}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select staff member" />
                  </SelectTrigger>
                  <SelectContent>
                    {naacData.staff.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.employeeId ? `${s.employeeId} — ${s.name}` : s.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Description</Label>
              <Textarea
                rows={2}
                value={newM.description}
                onChange={(e) => setNewM({ ...newM, description: e.target.value })}
                placeholder="Institutional data summary or metric context"
              />
            </div>

            <div className="space-y-1.5">
              <Label>Evidence &amp; metric requirements</Label>
              <Textarea
                rows={2}
                value={newM.requirements}
                onChange={(e) => setNewM({ ...newM, requirements: e.target.value })}
                placeholder="Required documents, templates, or verification criteria"
              />
            </div>
          </div>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" onClick={() => setAddOpen(false)}>
              Cancel
            </Button>
            <Button disabled={busy} onClick={addMetric}>
              Add metric
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit Metric Dialog */}
      <Dialog open={!!edit} onOpenChange={(o) => !o && setEdit(null)}>
        <DialogContent className="w-[95vw] max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Edit Metric {edit?.metric_code}</DialogTitle>
          </DialogHeader>
          {edit && (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label>Metric title</Label>
                <Input
                  value={edit.title}
                  onChange={(e) => setEdit({ ...edit, title: e.target.value })}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Academic year</Label>
                  <Input
                    value={edit.academic_year ?? ''}
                    onChange={(e) => setEdit({ ...edit, academic_year: e.target.value })}
                    placeholder="2025-26"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Numerical value</Label>
                  <Input
                    type="number"
                    value={edit.quantitative_value ?? ''}
                    onChange={(e) =>
                      setEdit({
                        ...edit,
                        quantitative_value: e.target.value ? Number(e.target.value) : null,
                      })
                    }
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Responsible staff</Label>
                  <Select
                    value={editMeta.assignedStaffId}
                    onValueChange={(val) => setEditMeta({ ...editMeta, assignedStaffId: val })}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Assign staff member" />
                    </SelectTrigger>
                    <SelectContent>
                      {naacData.staff.map((s) => (
                        <SelectItem key={s.id} value={s.id}>
                          {s.employeeId ? `${s.employeeId} — ${s.name}` : s.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>Verification status</Label>
                  <Select
                    value={editMeta.verificationStatus}
                    onValueChange={(val) =>
                      setEditMeta({ ...editMeta, verificationStatus: val as NaacVerificationStatus })
                    }
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {VERIFICATION_STATUSES.map((vs) => (
                        <SelectItem key={vs} value={vs}>
                          {vs}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label>Description</Label>
                <Textarea
                  rows={3}
                  value={edit.description ?? ''}
                  onChange={(e) => setEdit({ ...edit, description: e.target.value })}
                />
              </div>

              <div className="space-y-1.5">
                <Label>Requirements</Label>
                <Textarea
                  rows={2}
                  value={editMeta.requirements}
                  onChange={(e) => setEditMeta({ ...editMeta, requirements: e.target.value })}
                  placeholder="Required evidence checklist"
                />
              </div>

              <div className="space-y-1.5">
                <Label>Reviewer remarks / notes</Label>
                <Textarea
                  rows={2}
                  value={edit.remarks ?? ''}
                  onChange={(e) => setEdit({ ...edit, remarks: e.target.value })}
                />
              </div>
            </div>
          )}
          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" onClick={() => setEdit(null)}>
              Cancel
            </Button>
            <Button disabled={busy} onClick={saveEditModal}>
              Save changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
