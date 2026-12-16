import React, { useState, useRef } from 'react';
import { 
  bulkAccountProvisioningService, 
  StudentBulkImportRow, 
  RowValidationResult, 
  BulkImportExecutionResult 
} from '@/services/bulkAccountProvisioningService';
import { 
  Upload, 
  Download, 
  FileSpreadsheet, 
  CheckCircle2, 
  XCircle, 
  AlertTriangle, 
  UserCheck, 
  Search, 
  RefreshCw,
  Loader2,
  Trash2,
  Lock
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { findMissingRequiredColumns } from '@/lib/importValidation';
import { toast } from 'sonner';

const STUDENT_PREVIEW_COLUMNS = [
  { name: 'Student ID', format: 'Exact Approved Admission Student ID', required: true },
  { name: 'Email', format: 'Must exactly match Admission Email', required: true },
  { name: 'Password', format: 'Minimum 6 characters', required: true },
];

interface StudentBulkImportTabProps {
  onSuccess: () => void;
}

export function StudentBulkImportTab({ onSuccess }: StudentBulkImportTabProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [rawRows, setRawRows] = useState<StudentBulkImportRow[]>([]);
  const [validationResults, setValidationResults] = useState<RowValidationResult<StudentBulkImportRow>[]>([]);
  const [missingColumns, setMissingColumns] = useState<string[]>([]);
  const [isValidating, setIsValidating] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [executionResult, setExecutionResult] = useState<BulkImportExecutionResult | null>(null);
  const [searchPreview, setSearchPreview] = useState('');

  // Handle File Upload
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (event) => {
      try {
        const text = event.target?.result as string;
        const firstLine = (text.split(/\r?\n/)[0] || '').split(',').map((h) => h.replace(/^"|"$/g, '').trim());
        const missing = findMissingRequiredColumns(firstLine, [
          { label: 'Student ID', aliases: ['student_id', 'studentid', 'roll_number', 'roll_no', 'id'] },
          { label: 'Email', aliases: ['student_email', 'email', 'institutional_email'] },
          { label: 'Password', aliases: ['password', 'initial_password', 'temp_password', 'student_password'] },
        ]);
        setMissingColumns(missing);
        if (missing.length > 0) {
          setRawRows([]);
          setValidationResults([]);
          toast.error(`Missing mandatory column(s): ${missing.join(', ')}`);
          return;
        }

        const parsed = bulkAccountProvisioningService.parseCSV(text);

        if (parsed.length === 0) {
          toast.error('The selected file is empty or missing headers.');
          return;
        }

        const mapped: StudentBulkImportRow[] = parsed.map(p => ({
          studentId: p.student_id || p.studentid || p.roll_number || p.roll_no || p.id || '',
          email: p.student_email || p.email || p.institutional_email || '',
          password: p.initial_password || p.password || p.temp_password || p.student_password || '',
        }));

        setRawRows(mapped);
        setExecutionResult(null);

        // Run pre-validation
        setIsValidating(true);
        const validated = await bulkAccountProvisioningService.validateStudentRows(mapped);
        setValidationResults(validated);
        setIsValidating(false);

        const invalidCount = validated.filter(v => v.status === 'invalid').length;
        if (invalidCount > 0) {
          toast.warning(`File loaded with ${mapped.length} rows. ${invalidCount} rows have validation issues.`);
        } else {
          toast.success(`Successfully validated ${mapped.length} student login records!`);
        }
      } catch (err: any) {
        toast.error(`Failed to parse file: ${err.message || 'Unknown error'}`);
      }
    };

    reader.readAsText(file);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  // Run Bulk Provisioning Execution (sends all uploaded rows so backend enforces and reports individual success/failure)
  const handleExecuteImport = async () => {
    if (rawRows.length === 0) {
      toast.error('No rows available to process.');
      return;
    }

    setIsProcessing(true);
    try {
      const res = await bulkAccountProvisioningService.executeStudentBulkImport(rawRows);
      setExecutionResult(res);

      if (res.failureCount === 0) {
        toast.success(`🎉 Successfully provisioned ${res.successCount} student login accounts!`);
      } else {
        toast.warning(`Import complete: ${res.successCount} succeeded, ${res.failureCount} failed.`);
      }

      onSuccess();
    } catch (err: any) {
      toast.error(`Bulk import failed: ${err.message || 'Unknown server error'}`);
    } finally {
      setIsProcessing(false);
    }
  };

  // Download Failed Rows CSV
  const handleDownloadFailedRows = () => {
    if (!executionResult || executionResult.failedRows.length === 0) {
      toast.info('No failed rows to download.');
      return;
    }

    const headers = ['Student Name', 'Student ID', 'Student Email', 'Failure Reason'];
    const rows = executionResult.failedRows.map(r => ({
      student_name: r.name || r.student_name || '',
      student_id: r.student_id || r.studentId || '',
      student_email: r.email || r.student_email || '',
      failure_reason: r.failure_reason || 'Unknown error'
    }));

    const csv = bulkAccountProvisioningService.generateCSV(headers, rows);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `failed_student_logins_${Date.now()}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    toast.success('Downloaded failed rows CSV for correction');
  };

  const validCount = validationResults.filter(v => v.status !== 'invalid').length;
  const invalidCount = validationResults.filter(v => v.status === 'invalid').length;

  const filteredPreview = validationResults.filter(v => {
    const term = searchPreview.toLowerCase();
    return (
      (v.row.name || '').toLowerCase().includes(term) ||
      (v.row.studentId || '').toLowerCase().includes(term) ||
      (v.row.email || '').toLowerCase().includes(term)
    );
  });

  return (
    <div className="space-y-6">
      
      {/* 1. Instructions & Template Card */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-2xs">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h3 className="text-base font-bold text-slate-900 flex items-center">
              <UserCheck className="w-5 h-5 mr-2 text-indigo-600" />
              Student Login Account Bulk Provisioning
            </h3>
            <p className="text-xs text-slate-500 mt-1 max-w-2xl leading-relaxed">
              Upload batches of student credentials to generate portal access. Accounts are mapped to institutional student records via <strong>Student ID</strong> without altering official admission enrollment counts.
            </p>
          </div>

          <div className="flex items-center space-x-2">
            <input
              type="file"
              ref={fileInputRef}
              accept=".csv,.xlsx,.xls"
              onChange={handleFileUpload}
              className="hidden"
            />

            <Button
              size="sm"
              onClick={() => fileInputRef.current?.click()}
              className="h-8 text-xs bg-indigo-600 hover:bg-indigo-700 text-white font-semibold"
            >
              <Upload className="w-3.5 h-3.5 mr-1" /> Upload CSV File
            </Button>
          </div>
        </div>

        {/* Column-Structure Preview (Headers & Formats Only) */}
        <div className="mt-4 space-y-1">
          <div className="text-[11px] font-semibold text-slate-600">Column-Structure Preview (Headers &amp; Formats Only)</div>
          <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
            <table className="w-full text-[11px]">
              <thead className="bg-slate-100 text-slate-800 border-b">
                <tr>
                  {STUDENT_PREVIEW_COLUMNS.map((c) => (
                    <th key={c.name} className="px-2.5 py-1.5 text-left font-semibold whitespace-nowrap border-r last:border-r-0">
                      {c.name}
                      {c.required && <span className="text-rose-600 ml-0.5">*</span>}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr className="text-slate-400 italic">
                  {STUDENT_PREVIEW_COLUMNS.map((c) => (
                    <td key={c.name} className="px-2.5 py-1.5 whitespace-nowrap border-r last:border-r-0">
                      &lt;{c.format}&gt;
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* 2. Interactive Validation & Preview Section */}
      {validationResults.length > 0 && !executionResult && (
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-2xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
            <div className="flex items-center space-x-3">
              <span className="font-bold text-sm text-slate-900">Pre-Import Verification</span>
              <Badge className="bg-emerald-50 text-emerald-800 border-emerald-200 text-xs">
                {validCount} Valid Rows
              </Badge>
              {invalidCount > 0 && (
                <Badge className="bg-rose-50 text-rose-800 border-rose-200 text-xs">
                  {invalidCount} Invalid Rows
                </Badge>
              )}
            </div>

            <div className="flex items-center space-x-2">
              <div className="relative w-48">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <Input
                  id="student-import-filter"
                  name="student-import-filter"
                  aria-label="Filter student import rows"
                  placeholder="Filter rows..."
                  value={searchPreview}
                  onChange={e => setSearchPreview(e.target.value)}
                  className="pl-8 h-8 text-xs bg-slate-50 border-slate-200"
                />
              </div>

              <Button
                variant="ghost"
                size="sm"
                onClick={() => { setRawRows([]); setValidationResults([]); }}
                className="text-xs h-8 text-slate-500"
              >
                Clear
              </Button>

              <Button
                size="sm"
                disabled={rawRows.length === 0 || isProcessing}
                onClick={handleExecuteImport}
                className="h-8 text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
              >
                {isProcessing ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" /> Provisioning...
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5 mr-1" /> Process {rawRows.length} Rows ({validCount} Valid)
                  </>
                )}
              </Button>
            </div>
          </div>

          {/* Table Preview */}
          <div className="overflow-x-auto border border-slate-200 rounded-lg">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-700 font-semibold uppercase text-[10px]">
                <tr>
                  <th className="p-2.5 w-12 text-center">Row</th>
                  <th className="p-2.5">Student ID</th>
                  <th className="p-2.5">Entered Email</th>
                  <th className="p-2.5">Fetched Admission Details</th>
                  <th className="p-2.5">Password</th>
                  <th className="p-2.5">Validation Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredPreview.map((item) => (
                  <tr key={item.index} className={item.status === 'invalid' ? 'bg-rose-50/40' : 'hover:bg-slate-50'}>
                    <td className="p-2.5 text-center font-mono text-slate-400 text-[11px]">{item.index + 1}</td>
                    <td className="p-2.5 font-mono text-indigo-700 font-semibold">{item.row.studentId || <span className="text-rose-500">Missing</span>}</td>
                    <td className="p-2.5 text-slate-600">{item.row.email || <span className="text-rose-500">Missing</span>}</td>
                    <td className="p-2.5 text-slate-700">
                      {item.matchedStudent ? (
                        <div>
                          <div className="font-semibold text-slate-900">{item.matchedStudent.name}</div>
                          <div className="text-[10px] text-slate-500">{item.matchedStudent.class_name}</div>
                        </div>
                      ) : (
                        <span className="text-[11px] text-slate-400 italic">Not matched</span>
                      )}
                    </td>
                    <td className="p-2.5 font-mono text-slate-500 text-[11px]">
                      {item.row.password ? '••••••••' : <span className="text-rose-500">Missing</span>}
                    </td>
                    <td className="p-2.5">
                      {item.status === 'valid' ? (
                        <span className="inline-flex items-center text-emerald-700 text-[11px] font-semibold">
                          <CheckCircle2 className="w-3.5 h-3.5 mr-1 text-emerald-600" /> Ready
                        </span>
                      ) : item.status === 'warning' ? (
                        <span className="inline-flex items-center text-amber-700 text-[11px] font-semibold">
                          <AlertTriangle className="w-3.5 h-3.5 mr-1 text-amber-600" /> {item.warnings[0]}
                        </span>
                      ) : (
                        <span className="inline-flex items-center text-rose-700 text-[11px] font-semibold">
                          <XCircle className="w-3.5 h-3.5 mr-1 text-rose-600 shrink-0" /> {item.errors.join(' • ')}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 3. Execution Results & Failed Rows Download */}
      {executionResult && (
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-2xs space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <div>
              <h4 className="font-bold text-sm text-slate-900">Provisioning Results Report</h4>
              <p className="text-xs text-slate-500">
                Processed {executionResult.totalRows} student account rows: {executionResult.successCount} successful, {executionResult.failureCount} failed.
              </p>
            </div>

            <div className="flex items-center space-x-2">
              {executionResult.failureCount > 0 && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleDownloadFailedRows}
                  className="h-8 text-xs border-rose-300 text-rose-700 hover:bg-rose-50 font-semibold"
                >
                  <Download className="w-3.5 h-3.5 mr-1 text-rose-600" /> Download {executionResult.failureCount} Failed Rows
                </Button>
              )}

              <Button
                variant="secondary"
                size="sm"
                onClick={() => { setExecutionResult(null); setValidationResults([]); setRawRows([]); }}
                className="h-8 text-xs"
              >
                Start New Import
              </Button>
            </div>
          </div>

          <div className="overflow-x-auto border border-slate-200 rounded-lg max-h-80 overflow-y-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-700 font-semibold uppercase text-[10px] sticky top-0">
                <tr>
                  <th className="p-2.5 w-12 text-center">Row</th>
                  <th className="p-2.5">Student ID</th>
                  <th className="p-2.5">Email</th>
                  <th className="p-2.5">Status</th>
                  <th className="p-2.5">Result Detail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {executionResult.results.map((r) => (
                  <tr key={r.index} className={r.success ? 'bg-emerald-50/20' : 'bg-rose-50/40'}>
                    <td className="p-2.5 text-center font-mono text-[11px] text-slate-400">{r.index + 1}</td>
                    <td className="p-2.5 font-mono font-semibold text-slate-800">{r.row.student_id || r.row.studentId}</td>
                    <td className="p-2.5 text-slate-600">{r.row.email || r.row.student_email}</td>
                    <td className="p-2.5">
                      <Badge className={r.success ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'}>
                        {r.success ? 'Created' : 'Failed'}
                      </Badge>
                    </td>
                    <td className="p-2.5 text-slate-600 text-[11px]">{r.message}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

    </div>
  );
}
