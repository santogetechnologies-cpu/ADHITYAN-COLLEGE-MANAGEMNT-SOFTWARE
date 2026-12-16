import { useMemo, useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { EvidenceActions } from '@/components/naac/EvidenceActions';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { naacService } from '@/services/naacService';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/hooks/use-toast';
import { useNAAC, type NAACDocument } from '@/context/NAACContext';
import { 
  Upload, 
  Search,
  Filter,
  FileText,
  FolderOpen,
  AlertTriangle
} from 'lucide-react';

const evidenceTypes = [
  'Policy Document',
  'Data Sheet',
  'Supporting Document',
  'Photograph',
  'Certificate',
  'Report',
  'Presentation',
  'Other'
];

const metricCodes = [
  '1.1.1', '1.1.2', '1.2.1', '1.2.2', '1.3.1', '1.3.2',
  '2.1.1', '2.1.2', '2.2.1', '2.2.2', '2.3.1', '2.3.2',
  '3.1.1', '3.1.2', '3.2.1', '3.2.2', '3.3.1', '3.3.2',
  '4.1.1', '4.1.2', '4.2.1', '4.2.2', '4.3.1', '4.3.2',
  '5.1.1', '5.1.2', '5.2.1', '5.2.2', '5.3.1', '5.3.2',
  '6.1.1', '6.1.2', '6.2.1', '6.2.2', '6.3.1', '6.3.2',
  '7.1.1', '7.1.2', '7.2.1', '7.2.2', '7.3.1', '7.3.2'
];

export default function Repository() {
  const { naacData, extendedConfig, validationIssues, reload, saveDocumentMeta, canUpload } = useNAAC();
  const { user } = useAuth();
  const { toast } = useToast();
  const [showUploadForm, setShowUploadForm] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterCriterion, setFilterCriterion] = useState('all');
  const [filterType, setFilterType] = useState('all');
  const [filterDepartment, setFilterDepartment] = useState('all');
  const [filterYear, setFilterYear] = useState('all');

  const [editingDoc, setEditingDoc] = useState<NAACDocument | null>(null);
  const [editDocForm, setEditDocForm] = useState({
    title: '',
    criterionNumber: 1,
    metricCode: '',
    evidenceType: '',
    department: '',
    academicYear: '',
    tags: '',
  });
  const [savingEdit, setSavingEdit] = useState(false);

  const activeEvidenceTypes = extendedConfig.settings.evidenceCategories.length > 0
    ? extendedConfig.settings.evidenceCategories
    : evidenceTypes;

  const missingEvidenceMetrics = useMemo(() => {
    const covered = new Set(naacData.documents.map((d) => d.metricCode));
    return naacData.metrics.filter((m) => !covered.has(m.metric_code));
  }, [naacData.metrics, naacData.documents]);

  const availableMetricCodes = useMemo(() => {
    const set = new Set<string>(metricCodes);
    naacData.metrics.forEach((m) => set.add(m.metric_code));
    return Array.from(set).sort();
  }, [naacData.metrics]);

  const duplicateAlerts = useMemo(
    () => validationIssues.filter((i) => i.category === 'duplicate_evidence'),
    [validationIssues]
  );

  const [uploadForm, setUploadForm] = useState({
    title: '',
    description: '',
    criterionNumber: 1,
    metricCode: '',
    evidenceType: '',
    department: '',
    academicYear: extendedConfig.settings.academicYears[0] || naacData.academicYear,
    tags: ''
  });

  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!uploadForm.title.trim() || !uploadForm.metricCode.trim() || !uploadForm.evidenceType) {
      toast({ title: 'Fill in title, metric code and evidence type first', variant: 'destructive' });
      return;
    }
    try {
      const docId = await naacService.addEvidence(file, {
        title: uploadForm.title.trim(),
        criterion: uploadForm.criterionNumber,
        metricCode: uploadForm.metricCode.trim(),
        evidenceType: uploadForm.evidenceType,
        tags: uploadForm.tags.split(',').map(t => t.trim()).filter(Boolean),
        userId: user?.id
      });
      if (docId && (uploadForm.department || uploadForm.academicYear || uploadForm.description)) {
        await saveDocumentMeta(docId, {
          department: uploadForm.department || undefined,
          academicYear: uploadForm.academicYear || undefined,
          description: uploadForm.description.trim() || undefined,
        });
      }
      toast({ title: 'Document uploaded' });
      setUploadForm({
        title: '',
        description: '',
        criterionNumber: 1,
        metricCode: '',
        evidenceType: '',
        department: '',
        academicYear: extendedConfig.settings.academicYears[0] || naacData.academicYear,
        tags: '',
      });
      setShowUploadForm(false);
      await reload();
    } catch (e: any) {
      toast({ title: 'Upload failed', description: e.message, variant: 'destructive' });
    }
  };

  const openEditDoc = (doc: NAACDocument) => {
    const meta = extendedConfig.documentMeta[doc.id];
    setEditingDoc(doc);
    setEditDocForm({
      title: doc.title,
      criterionNumber: doc.criterionNumber,
      metricCode: doc.metricCode,
      evidenceType: doc.evidenceType,
      department: meta?.department || '',
      academicYear: meta?.academicYear || '',
      tags: doc.tags.join(', '),
    });
  };

  const handleSaveEditDoc = async () => {
    if (!editingDoc) return;
    setSavingEdit(true);
    try {
      await naacService.updateEvidence(editingDoc.id, {
        title: editDocForm.title.trim(),
        criterion_number: editDocForm.criterionNumber,
        metric_code: editDocForm.metricCode.trim(),
        evidence_type: editDocForm.evidenceType,
        tags: editDocForm.tags.split(',').map((t) => t.trim()).filter(Boolean),
      });
      await saveDocumentMeta(editingDoc.id, {
        department: editDocForm.department || undefined,
        academicYear: editDocForm.academicYear || undefined,
      });
      toast({ title: 'Document metadata updated' });
      setEditingDoc(null);
      await reload();
    } catch (e: any) {
      toast({ title: 'Update failed', description: e.message, variant: 'destructive' });
    } finally {
      setSavingEdit(false);
    }
  };

  const filteredDocuments = naacData.documents.filter(doc => {
    const q = searchQuery.toLowerCase();
    const meta = extendedConfig.documentMeta[doc.id];
    const matchesSearch = doc.title.toLowerCase().includes(q) ||
                         doc.filename.toLowerCase().includes(q) ||
                         doc.metricCode.toLowerCase().includes(q) ||
                         (meta?.department || '').toLowerCase().includes(q) ||
                         doc.tags.some(t => t.toLowerCase().includes(q));
    
    const matchesCriterion = filterCriterion === 'all' || 
                            doc.criterionNumber.toString() === filterCriterion;
    
    const matchesType = filterType === 'all' || doc.evidenceType === filterType;
    const matchesDept = filterDepartment === 'all' || meta?.department === filterDepartment;
    const matchesYear = filterYear === 'all' || meta?.academicYear === filterYear;
    
    return matchesSearch && matchesCriterion && matchesType && matchesDept && matchesYear;
  });

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3 sm:gap-4 min-w-0">
          <div className="w-11 h-11 sm:w-12 sm:h-12 shrink-0 bg-gradient-primary rounded-lg flex items-center justify-center">
            <FolderOpen className="w-5 h-5 sm:w-6 sm:h-6 text-primary-foreground" />
          </div>
          <div className="min-w-0">
            <h1 className="text-2xl sm:text-3xl font-bold text-foreground truncate">Central Repository</h1>
            <p className="text-sm sm:text-base text-muted-foreground">Document Management &amp; Evidence Storage</p>
          </div>
        </div>
        {canUpload && (
          <Button onClick={() => setShowUploadForm(true)} className="self-start sm:self-auto shrink-0">
            <Upload className="w-4 h-4 mr-2" />
            Upload Document
          </Button>
        )}
      </div>

      {duplicateAlerts.length > 0 && (
        <div className="flex items-start gap-3 p-3.5 rounded-lg border border-amber-300 bg-amber-50/70 text-amber-900 text-sm">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
          <div>
            <span className="font-medium">{duplicateAlerts.length} duplicate evidence file(s) detected:</span>{' '}
            {duplicateAlerts[0].detail}
          </div>
        </div>
      )}

      {/* Stats Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Documents</CardTitle>
            <FileText className="w-4 h-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{naacData.documents.length}</div>
          </CardContent>
        </Card>

        {[1, 2, 3, 4, 5, 6, 7].map(criterion => (
          <Card key={criterion}>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Criterion {criterion}</CardTitle>
              <FileText className="w-4 h-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">
                {naacData.documents.filter(d => d.criterionNumber === criterion).length}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Upload Form Modal */}
      {showUploadForm && (
        <Card>
          <CardHeader>
            <CardTitle>Upload New Document</CardTitle>
            <CardDescription>Add evidence document to the repository</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="title">Document Title *</Label>
                <Input
                  id="title"
                  value={uploadForm.title}
                  onChange={(e) => setUploadForm(prev => ({ ...prev, title: e.target.value }))}
                  placeholder="Enter document title"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="criterion">Criterion Number *</Label>
                <Select 
                  value={uploadForm.criterionNumber.toString()}
                  onValueChange={(value) => setUploadForm(prev => ({ ...prev, criterionNumber: parseInt(value) }))}
                >
                  <SelectTrigger id="criterion">
                    <SelectValue placeholder="Select criterion" />
                  </SelectTrigger>
                  <SelectContent>
                    {[1, 2, 3, 4, 5, 6, 7].map(num => (
                      <SelectItem key={num} value={num.toString()}>
                        Criterion {num}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="metric">Metric Code *</Label>
                <Select 
                  value={uploadForm.metricCode}
                  onValueChange={(value) => setUploadForm(prev => ({ ...prev, metricCode: value }))}
                >
                  <SelectTrigger id="metric">
                    <SelectValue placeholder="Select metric code" />
                  </SelectTrigger>
                  <SelectContent>
                    {availableMetricCodes.filter(code => code.startsWith(uploadForm.criterionNumber.toString())).map(code => (
                      <SelectItem key={code} value={code}>
                        {code}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="evidence-type">Evidence Type *</Label>
                <Select 
                  value={uploadForm.evidenceType}
                  onValueChange={(value) => setUploadForm(prev => ({ ...prev, evidenceType: value }))}
                >
                  <SelectTrigger id="evidence-type">
                    <SelectValue placeholder="Select evidence type" />
                  </SelectTrigger>
                  <SelectContent>
                    {activeEvidenceTypes.map(type => (
                      <SelectItem key={type} value={type}>
                        {type}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label>Department (Optional)</Label>
                <Select
                  value={uploadForm.department}
                  onValueChange={(value) => setUploadForm(prev => ({ ...prev, department: value }))}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="All / Institutional" />
                  </SelectTrigger>
                  <SelectContent>
                    {naacData.departments.map((d) => (
                      <SelectItem key={d.id} value={d.name}>
                        {d.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label>Academic Year</Label>
                <Select
                  value={uploadForm.academicYear}
                  onValueChange={(value) => setUploadForm(prev => ({ ...prev, academicYear: value }))}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select year" />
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
              <Label htmlFor="description">Description</Label>
              <Textarea
                id="description"
                value={uploadForm.description}
                onChange={(e) => setUploadForm(prev => ({ ...prev, description: e.target.value }))}
                placeholder="Optional description of the document"
                rows={3}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="tags">Tags (comma-separated)</Label>
              <Input
                id="tags"
                value={uploadForm.tags}
                onChange={(e) => setUploadForm(prev => ({ ...prev, tags: e.target.value }))}
                placeholder="e.g., policy, curriculum, academic"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="file">Select File *</Label>
              <input
                type="file"
                id="file"
                onChange={handleFileUpload}
                accept=".pdf,.doc,.docx,.xlsx,.xls,.jpg,.jpeg,.png,.gif"
                className="block w-full text-sm text-muted-foreground file:mr-4 file:py-2 file:px-4 file:rounded-md file:border-0 file:text-sm file:font-semibold file:bg-primary file:text-primary-foreground hover:file:bg-primary/90"
              />
            </div>

            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="outline" onClick={() => setShowUploadForm(false)}>
                Cancel
              </Button>
              <Button 
                onClick={() => document.getElementById('file')?.click()}
                disabled={!uploadForm.title || !uploadForm.metricCode || !uploadForm.evidenceType}
              >
                Upload File
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Search and Filters */}
      <Card>
        <CardHeader>
          <CardTitle>Document Library</CardTitle>
          <CardDescription>Search and filter documents</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex flex-col md:flex-row gap-3 mb-6">
            <div className="flex-1 min-w-0">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                <Input
                  placeholder="Search documents..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-10"
                />
              </div>
            </div>
            
            <Select value={filterCriterion} onValueChange={setFilterCriterion}>
              <SelectTrigger className="w-full md:w-48">
                <Filter className="w-4 h-4 mr-2 shrink-0" />
                <SelectValue placeholder="Filter by criterion" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Criteria</SelectItem>
                {[1, 2, 3, 4, 5, 6, 7].map(num => (
                  <SelectItem key={num} value={num.toString()}>
                    Criterion {num}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={filterType} onValueChange={setFilterType}>
              <SelectTrigger className="w-full md:w-48">
                <SelectValue placeholder="Filter by type" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Types</SelectItem>
                {evidenceTypes.map(type => (
                  <SelectItem key={type} value={type}>
                    {type}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Documents Table */}
          <div className="w-full overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="min-w-[220px]">Document</TableHead>
                  <TableHead className="whitespace-nowrap">Criterion</TableHead>
                  <TableHead className="whitespace-nowrap">Metric</TableHead>
                  <TableHead className="whitespace-nowrap">Type</TableHead>
                  <TableHead className="whitespace-nowrap">Upload Date</TableHead>
                  <TableHead className="whitespace-nowrap">Size</TableHead>
                  <TableHead className="min-w-[120px]">Tags</TableHead>
                  <TableHead className="text-right whitespace-nowrap">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredDocuments.map((doc) => (
                  <TableRow key={doc.id}>
                    <TableCell>
                      <div className="flex items-center gap-2.5 min-w-0">
                        <FileText className="w-4 h-4 shrink-0 text-primary" />
                        <div className="min-w-0">
                          <div className="font-medium truncate max-w-[260px]">{doc.title}</div>
                          <div className="text-xs text-muted-foreground truncate max-w-[260px]">{doc.filename}</div>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      <Badge variant="outline">
                        Criterion {doc.criterionNumber}
                      </Badge>
                    </TableCell>
                    <TableCell className="whitespace-nowrap">{doc.metricCode}</TableCell>
                    <TableCell className="whitespace-nowrap">{doc.evidenceType}</TableCell>
                    <TableCell className="whitespace-nowrap">{doc.uploadDate}</TableCell>
                    <TableCell className="whitespace-nowrap">{doc.fileSize}</TableCell>
                    <TableCell>
                      <div className="flex gap-1 flex-wrap">
                        {doc.tags.slice(0, 2).map((tag, index) => (
                          <Badge key={index} variant="secondary" className="text-xs">
                            {tag}
                          </Badge>
                        ))}
                        {doc.tags.length > 2 && (
                          <Badge variant="secondary" className="text-xs">
                            +{doc.tags.length - 2}
                          </Badge>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="text-right whitespace-nowrap">
                      <EvidenceActions doc={doc} onEditMeta={openEditDoc} />
                    </TableCell>
                  </TableRow>
                ))}
                {filteredDocuments.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={8} className="text-center py-8">
                      <div className="flex flex-col items-center space-y-2">
                        <div className="w-12 h-12 rounded-full bg-muted flex items-center justify-center">
                          <Search className="w-6 h-6 text-muted-foreground" />
                        </div>
                        <p className="text-muted-foreground">No documents found matching your criteria.</p>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setSearchQuery('');
                            setFilterCriterion('all');
                            setFilterType('all');
                            setFilterDepartment('all');
                            setFilterYear('all');
                          }}
                        >
                          Clear Filters
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      {/* Metrics Missing Evidence */}
      {missingEvidenceMetrics.length > 0 && (
        <Card className="border-amber-200 bg-amber-50/40">
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2 text-amber-900">
              <AlertTriangle className="w-4 h-4 text-amber-600" />
              Metrics With Missing Evidence ({missingEvidenceMetrics.length})
            </CardTitle>
            <CardDescription>
              These saved NAAC metrics currently have zero supporting documents attached.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex flex-wrap gap-2">
              {missingEvidenceMetrics.slice(0, 12).map((m) => (
                <Button
                  key={m.id}
                  variant="outline"
                  size="sm"
                  className="h-8 text-xs bg-white border-amber-200 hover:bg-amber-50"
                  onClick={() => {
                    setUploadForm((prev) => ({
                      ...prev,
                      criterionNumber: m.criterion_number,
                      metricCode: m.metric_code,
                      title: `${m.metric_code} Supporting Evidence`,
                    }));
                    setShowUploadForm(true);
                  }}
                >
                  <Upload className="w-3 h-3 mr-1.5 text-amber-600" />
                  {m.metric_code}: {m.title.slice(0, 32)}{m.title.length > 32 ? '…' : ''}
                </Button>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Edit Metadata Dialog */}
      <Dialog open={!!editingDoc} onOpenChange={(o) => !o && setEditingDoc(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Edit Document Metadata</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label>Title *</Label>
              <Input
                value={editDocForm.title}
                onChange={(e) => setEditDocForm((prev) => ({ ...prev, title: e.target.value }))}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Criterion</Label>
                <Select
                  value={editDocForm.criterionNumber.toString()}
                  onValueChange={(v) => setEditDocForm((prev) => ({ ...prev, criterionNumber: parseInt(v, 10) }))}
                >
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {[1, 2, 3, 4, 5, 6, 7].map((n) => (
                      <SelectItem key={n} value={n.toString()}>Criterion {n}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Metric Code</Label>
                <Input
                  value={editDocForm.metricCode}
                  onChange={(e) => setEditDocForm((prev) => ({ ...prev, metricCode: e.target.value }))}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Evidence Type</Label>
                <Select
                  value={editDocForm.evidenceType}
                  onValueChange={(v) => setEditDocForm((prev) => ({ ...prev, evidenceType: v }))}
                >
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {activeEvidenceTypes.map((t) => (
                      <SelectItem key={t} value={t}>{t}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Academic Year</Label>
                <Select
                  value={editDocForm.academicYear}
                  onValueChange={(v) => setEditDocForm((prev) => ({ ...prev, academicYear: v }))}
                >
                  <SelectTrigger><SelectValue placeholder="Select year" /></SelectTrigger>
                  <SelectContent>
                    {extendedConfig.settings.academicYears.map((yr) => (
                      <SelectItem key={yr} value={yr}>{yr}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Department</Label>
              <Select
                value={editDocForm.department}
                onValueChange={(v) => setEditDocForm((prev) => ({ ...prev, department: v }))}
              >
                <SelectTrigger><SelectValue placeholder="Institutional / All" /></SelectTrigger>
                <SelectContent>
                  {naacData.departments.map((d) => (
                    <SelectItem key={d.id} value={d.name}>{d.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Tags (comma-separated)</Label>
              <Input
                value={editDocForm.tags}
                onChange={(e) => setEditDocForm((prev) => ({ ...prev, tags: e.target.value }))}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditingDoc(null)}>Cancel</Button>
            <Button disabled={savingEdit} onClick={handleSaveEditDoc}>Save Metadata</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}