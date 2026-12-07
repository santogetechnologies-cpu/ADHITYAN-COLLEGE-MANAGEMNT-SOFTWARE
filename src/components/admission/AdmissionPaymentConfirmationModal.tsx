import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { CheckCircle2, Download, FileText, GraduationCap, Printer, Receipt, Users } from 'lucide-react';
import type { FeeReceipt } from '@/types/database.types';

export interface SubmittedAdmissionSummary {
  student: {
    studentId: string;
    name: string;
    email: string;
    phone: string;
    dateOfBirth: string;
    gender: string;
    bloodGroup: string;
    address: string;
    previousSchool: string;
  };
  parent: {
    name: string;
    relationship: string;
    phone: string;
    email: string;
    occupation: string;
    annualIncome: string;
  };
  academic: {
    courseName: string;
    academicYear: string;
    admissionBatch: string;
    qualifyingBoard: string;
    passingYear: string;
    qualifyingScore: string;
    scienceScore: string;
    meritCategory: string;
    admissionType: string;
    quota: string;
  };
  customFieldEntries: Array<{ label: string; value: string }>;
  uploadedDocNames: string[];
  receipt: FeeReceipt | null;
  amountPaid: number;
  paymentMode: string;
}

interface AdmissionPaymentConfirmationModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  summary: SubmittedAdmissionSummary | null;
  onOpenPrintableReceipt?: () => void;
}

export function AdmissionPaymentConfirmationModal({
  open,
  onOpenChange,
  summary,
  onOpenPrintableReceipt,
}: AdmissionPaymentConfirmationModalProps) {
  if (!summary) return null;

  const receiptNo = summary.receipt?.receipt_number || 'VERIFIED';

  const handleDownloadTextReceipt = () => {
    const lines = [
      'ADMISSION PAYMENT & ENROLMENT CONFIRMATION',
      '==========================================',
      `Receipt Number : ${receiptNo}`,
      `Payment Status : Verified & Paid`,
      `Payment Mode   : ${summary.paymentMode.replace(/_/g, ' ')}`,
      `Amount Paid    : INR ${summary.amountPaid.toLocaleString('en-IN')}`,
      `Date           : ${new Date().toLocaleString('en-IN')}`,
      '',
      'STUDENT DETAILS',
      '---------------',
      `Student ID     : ${summary.student.studentId}`,
      `Full Name      : ${summary.student.name}`,
      `Email          : ${summary.student.email}`,
      `Phone          : ${summary.student.phone}`,
      `Date of Birth  : ${summary.student.dateOfBirth || '—'}`,
      `Gender         : ${summary.student.gender}`,
      `Blood Group    : ${summary.student.bloodGroup}`,
      `Address        : ${summary.student.address || '—'}`,
      `Prev. School   : ${summary.student.previousSchool || '—'}`,
      '',
      'PARENT / GUARDIAN DETAILS',
      '-------------------------',
      `Name           : ${summary.parent.name} (${summary.parent.relationship})`,
      `Phone          : ${summary.parent.phone}`,
      `Email          : ${summary.parent.email || '—'}`,
      `Occupation     : ${summary.parent.occupation || '—'}`,
      '',
      'ACADEMIC & COURSE DETAILS',
      '-------------------------',
      `Course         : ${summary.academic.courseName}`,
      `Academic Year  : ${summary.academic.academicYear}`,
      `Batch          : ${summary.academic.admissionBatch}`,
      `Route / Quota  : ${summary.academic.admissionType || '—'} / ${summary.academic.quota || '—'}`,
      `Qualifying     : ${summary.academic.qualifyingBoard} (${summary.academic.passingYear})`,
      `Aggregate %    : ${summary.academic.qualifyingScore || '—'}`,
    ];
    if (summary.customFieldEntries.length > 0) {
      lines.push('', 'ADDITIONAL FORM FIELDS', '----------------------');
      summary.customFieldEntries.forEach((f) => lines.push(`${f.label}: ${f.value}`));
    }

    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `admission_receipt_${summary.student.studentId}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto p-6">
        <DialogHeader className="pb-3 border-b">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <div>
              <DialogTitle className="text-lg font-bold">
                Payment Verified &amp; Admission Confirmed
              </DialogTitle>
              <DialogDescription className="text-xs">
                All student details and verified payment have been recorded in Supabase.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="space-y-4 py-2 text-xs">
          {/* Verified Payment Banner */}
          <div className="p-3.5 rounded-xl border border-emerald-200 bg-emerald-50/70 flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5">
              <div className="font-bold text-emerald-900 flex items-center gap-1.5">
                <Receipt className="w-4 h-4 text-emerald-600" />
                Receipt #{receiptNo}
              </div>
              <p className="text-emerald-800">
                Mode: <strong>{summary.paymentMode.replace(/_/g, ' ')}</strong> • Paid:{' '}
                <strong className="font-mono">₹{summary.amountPaid.toLocaleString('en-IN')}</strong>
              </p>
            </div>
            <Badge className="bg-emerald-600 text-white">Verified &amp; Paid</Badge>
          </div>

          {/* Student Details */}
          <div className="rounded-xl border p-3.5 space-y-2">
            <div className="font-bold text-slate-800 flex items-center gap-1.5">
              <GraduationCap className="w-4 h-4 text-blue-600" /> Student Details
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              <div><span className="text-muted-foreground block">Student ID</span><strong className="font-mono">{summary.student.studentId}</strong></div>
              <div><span className="text-muted-foreground block">Full Name</span><strong>{summary.student.name}</strong></div>
              <div><span className="text-muted-foreground block">Email</span><strong>{summary.student.email}</strong></div>
              <div><span className="text-muted-foreground block">Phone</span><strong>{summary.student.phone}</strong></div>
              <div><span className="text-muted-foreground block">Date of Birth</span><strong>{summary.student.dateOfBirth || '—'}</strong></div>
              <div><span className="text-muted-foreground block">Gender / Blood Group</span><strong>{summary.student.gender} / {summary.student.bloodGroup}</strong></div>
              <div className="sm:col-span-2"><span className="text-muted-foreground block">Address</span><strong>{summary.student.address || '—'}</strong></div>
              <div><span className="text-muted-foreground block">Previous School</span><strong>{summary.student.previousSchool || '—'}</strong></div>
            </div>
          </div>

          {/* Parent & Academic Details */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="rounded-xl border p-3.5 space-y-2">
              <div className="font-bold text-slate-800 flex items-center gap-1.5">
                <Users className="w-4 h-4 text-violet-600" /> Parent / Guardian
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div><span className="text-muted-foreground block">Name</span><strong>{summary.parent.name}</strong></div>
                <div><span className="text-muted-foreground block">Relationship</span><strong>{summary.parent.relationship}</strong></div>
                <div><span className="text-muted-foreground block">Phone</span><strong>{summary.parent.phone}</strong></div>
                <div><span className="text-muted-foreground block">Email</span><strong>{summary.parent.email || '—'}</strong></div>
              </div>
            </div>

            <div className="rounded-xl border p-3.5 space-y-2">
              <div className="font-bold text-slate-800 flex items-center gap-1.5">
                <FileText className="w-4 h-4 text-indigo-600" /> Academic &amp; Course
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="col-span-2"><span className="text-muted-foreground block">Course</span><strong>{summary.academic.courseName}</strong></div>
                <div><span className="text-muted-foreground block">Academic Year</span><strong>{summary.academic.academicYear}</strong></div>
                <div><span className="text-muted-foreground block">Route / Quota</span><strong>{summary.academic.admissionType || '—'} / {summary.academic.quota || '—'}</strong></div>
                <div><span className="text-muted-foreground block">Qualifying Board</span><strong>{summary.academic.qualifyingBoard}</strong></div>
                <div><span className="text-muted-foreground block">Aggregate %</span><strong>{summary.academic.qualifyingScore ? `${summary.academic.qualifyingScore}%` : '—'}</strong></div>
              </div>
            </div>
          </div>

          {/* Dynamic Form Fields & Documents */}
          {(summary.customFieldEntries.length > 0 || summary.uploadedDocNames.length > 0) && (
            <div className="rounded-xl border p-3.5 space-y-2">
              {summary.customFieldEntries.length > 0 && (
                <div className="space-y-1">
                  <div className="font-bold text-slate-800">Additional Form Responses</div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {summary.customFieldEntries.map((f) => (
                      <div key={f.label}>
                        <span className="text-muted-foreground block">{f.label}</span>
                        <strong>{f.value || '—'}</strong>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              {summary.uploadedDocNames.length > 0 && (
                <div className="pt-1">
                  <span className="text-muted-foreground">Uploaded Documents ({summary.uploadedDocNames.length}): </span>
                  <span className="font-medium">{summary.uploadedDocNames.join(', ')}</span>
                </div>
              )}
            </div>
          )}
        </div>

        <DialogFooter className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t">
          <div className="flex flex-wrap items-center gap-2">
            {summary.receipt && onOpenPrintableReceipt && (
              <Button type="button" variant="outline" size="sm" onClick={onOpenPrintableReceipt} className="text-xs">
                <Printer className="w-3.5 h-3.5 mr-1.5" />
                Print Receipt (Optional)
              </Button>
            )}
            <Button type="button" variant="outline" size="sm" onClick={handleDownloadTextReceipt} className="text-xs">
              <Download className="w-3.5 h-3.5 mr-1.5" />
              Download Receipt (Optional)
            </Button>
          </div>
          <Button type="button" onClick={() => onOpenChange(false)} className="text-xs bg-blue-600 hover:bg-blue-700 text-white">
            Done
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
