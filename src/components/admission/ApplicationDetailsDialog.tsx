import { resolveDocumentUrl } from '@/lib/privateDocs';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks/use-toast';
import { actionsFor, STATUS_STYLE, type AdmissionAction, type AdmissionStatus } from '@/lib/admissionWorkflow';
import { askConfirm } from '@/lib/dialogs';
import { supabase } from '@/lib/supabase';
import {
  CheckCircle2,
  XCircle,
  Clock,
  FileText,
  User,
  Eye,
  ShieldCheck,
  Loader2,
  CreditCard,
  GraduationCap,
  Users,
} from 'lucide-react';

interface ApplicationDetailsDialogProps {
  application: any;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Runs a pipeline action. Resolves true on success, false when the server refused (the page shows the reason). */
  onAction: (application: any, action: AdmissionAction, remarks?: string) => Promise<boolean>;
}

const inr = (n: number) => `₹${Number(n || 0).toLocaleString('en-IN')}`;

export const ApplicationDetailsDialog = ({
  application,
  open,
  onOpenChange,
  onAction,
}: ApplicationDetailsDialogProps) => {
  const [remarks, setRemarks] = useState('');
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [previewDoc, setPreviewDoc] = useState<{ name: string; url: string } | null>(null);
  const [loadingFull, setLoadingFull] = useState(false);
  const [fullApp, setFullApp] = useState<any>(null);
  const [admissionFees, setAdmissionFees] = useState<any[]>([]);
  const [docVerifications, setDocVerifications] = useState<any[]>([]);
  const [entranceTest, setEntranceTest] = useState<any>(null);
  const { toast } = useToast();

  useEffect(() => {
    if (!open || !application?.id) {
      setFullApp(null);
      setAdmissionFees([]);
      setDocVerifications([]);
      setEntranceTest(null);
      return;
    }

    let cancelled = false;
    setLoadingFull(true);
    (async () => {
      try {
        const [appRes, feesRes, docsRes, testRes] = await Promise.all([
          supabase.from('admission_applications').select('*').eq('id', application.id).maybeSingle(),
          supabase.from('admission_fees').select('*').eq('application_id', application.id).order('created_at', { ascending: false }),
          supabase.from('admission_document_verifications').select('*').eq('application_id', application.id),
          supabase.from('admission_entrance_tests').select('*').eq('application_id', application.id).maybeSingle(),
        ]);

        if (cancelled) return;
        setFullApp(appRes.data || null);
        setAdmissionFees(feesRes.data || []);
        setDocVerifications(docsRes.data || []);
        setEntranceTest(testRes.data || null);
      } catch (err) {
        console.warn('Failed to load full application details:', err);
      } finally {
        if (!cancelled) setLoadingFull(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [open, application?.id]);

  if (!application) return null;

  const merged = { ...application, ...(fullApp || {}) };
  const extra = (merged.extra && typeof merged.extra === 'object' ? merged.extra : {}) as Record<string, any>;
  const customFieldsObj: Record<string, any> =
    (extra.custom_fields && typeof extra.custom_fields === 'object' ? extra.custom_fields : null) ||
    (merged.custom_fields && typeof merged.custom_fields === 'object' ? merged.custom_fields : {});
  const feePaymentMeta =
    (extra.fee_payment && typeof extra.fee_payment === 'object' ? extra.fee_payment : null) ||
    (merged.fee_payment && typeof merged.fee_payment === 'object' ? merged.fee_payment : null);

  const run = async (action: AdmissionAction) => {
    if (action.reasonRequired && !remarks.trim()) {
      toast({
        title: 'A reason is required',
        description: `Enter the reason in the remarks box to ${action.label.toLowerCase()}.`,
        variant: 'destructive',
      });
      return;
    }
    if (action.confirm && !(await askConfirm(action.confirm, { title: action.label }))) return;
    setBusyAction(action.id);
    const ok = await onAction(application, action, remarks.trim() || undefined);
    setBusyAction(null);
    if (ok) {
      setRemarks('');
      onOpenChange(false);
    }
  };

  const getStatusBadge = (status: string) => (
    <Badge
      variant="outline"
      className={`${STATUS_STYLE[status as AdmissionStatus] ?? STATUS_STYLE.Submitted} flex items-center gap-1`}
    >
      {status === 'Enrolled' || status === 'Approved' ? (
        <CheckCircle2 className="w-3 h-3" />
      ) : status === 'Rejected' || status === 'Cancelled' ? (
        <XCircle className="w-3 h-3" />
      ) : (
        <Clock className="w-3 h-3" />
      )}
      {status}
    </Badge>
  );

  const studentId =
    merged.studentId ||
    merged.plannedStudentId ||
    merged.student_id ||
    merged.applicationId ||
    merged.application_number;
  const applicationNumber = merged.application_number || merged.applicationId || merged.application_no || '—';

  const rawDocs: any[] = Array.isArray(merged.documents) ? merged.documents : [];
  const docsList: any[] = [...rawDocs];
  for (const dv of docVerifications) {
    const exists = docsList.some(
      (d) => (d.type || d.document_type) === dv.document_type && (d.file_url || d.document_url) === dv.document_url
    );
    if (!exists) {
      docsList.push({
        type: dv.document_type,
        file_name: dv.document_type,
        file_url: dv.document_url,
        status: dv.status,
      });
    }
  }

  const customFieldEntries = Object.entries(customFieldsObj).filter(
    ([, val]) => val !== undefined && val !== null && String(val).trim() !== ''
  );

  const field = (label: string, value: any) => (
    <div className="min-w-0">
      <span className="text-muted-foreground block text-[11px]">{label}</span>
      <span className="font-semibold text-foreground break-words block">
        {value !== undefined && value !== null && String(value).trim() !== '' ? String(value) : '—'}
      </span>
    </div>
  );

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-[820px] max-h-[92vh] overflow-y-auto p-6">
          <DialogHeader className="pb-3 border-b">
            <div className="flex items-start justify-between gap-2">
              <div>
                <DialogTitle className="text-lg font-bold flex items-center gap-2">
                  <User className="h-5 w-5 text-blue-600" />
                  {merged.applicant_name || merged.name || 'Candidate Application'}
                </DialogTitle>
                <DialogDescription className="text-xs mt-0.5">
                  Application ID: <span className="font-mono font-semibold">{applicationNumber}</span> • Submitted:{' '}
                  {merged.submission_date || merged.date || 'Recent'}
                </DialogDescription>
              </div>
              <div className="shrink-0 flex items-center gap-2">
                {loadingFull && <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />}
                {getStatusBadge(merged.status)}
              </div>
            </div>
          </DialogHeader>

          <div className="space-y-5 pt-1">
            {/* Permanent Student ID Banner */}
            <div className="p-3 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="text-[11px] uppercase tracking-wider font-semibold text-muted-foreground block">
                  Assigned Permanent Student ID / Application No
                </span>
                <span className="font-mono text-sm font-bold text-foreground">
                  {studentId || 'Pending Assignment'}
                </span>
              </div>
              <div className="flex items-center gap-2">
                {merged.eligibility_verified !== undefined && (
                  <Badge
                    variant="outline"
                    className={
                      merged.eligibility_verified
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200 text-xs'
                        : 'bg-amber-50 text-amber-700 border-amber-200 text-xs'
                    }
                  >
                    {merged.eligibility_verified ? 'Eligibility Verified' : 'Eligibility Pending'}
                  </Badge>
                )}
              </div>
            </div>

            {/* 1. Personal Details */}
            <div className="space-y-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground border-b pb-1 flex items-center gap-1.5">
                <User className="w-3.5 h-3.5" /> Personal Details
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                {field('Full Name', merged.applicant_name || merged.name)}
                {field('Email Address', merged.email)}
                {field('Mobile Phone', merged.phone)}
                {field('Date of Birth', merged.date_of_birth || merged.dateOfBirth)}
                {field('Gender', merged.gender)}
                {field('Blood Group', merged.blood_group)}
                {field('Previous Institution', merged.previous_school || merged.previousSchool)}
                <div className="sm:col-span-2">
                  {field('Residential Address', merged.address)}
                </div>
              </div>
            </div>

            {/* 2. Parent / Guardian Details */}
            <div className="space-y-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground border-b pb-1 flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5" /> Parent / Guardian Details
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                {field('Parent / Guardian Name', merged.parent_name || merged.parentName)}
                {field('Relationship', merged.relationship)}
                {field('Parent Phone', merged.parent_phone || merged.parentPhone)}
                {field('Parent Email', merged.parent_email || merged.parentEmail)}
                {field('Occupation', merged.occupation)}
                {field('Annual Income', merged.annual_income)}
              </div>
            </div>

            {/* 3. Academics & Course Details */}
            <div className="space-y-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground border-b pb-1 flex items-center gap-1.5">
                <GraduationCap className="w-3.5 h-3.5" /> Academics &amp; Course Details
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs bg-blue-50/40 dark:bg-blue-950/20 border border-blue-200/60 dark:border-blue-900 rounded-xl p-3">
                {field('Applied Course / Program', merged.class_name || merged.class_applied || merged.class)}
                {field('Academic Year', merged.academic_year)}
                {field('Admission Batch', merged.admission_batch)}
                {field('Admission Route / Type', merged.admission_type || merged.route)}
                {field('Quota', merged.quota)}
                {field('Merit Category', merged.merit_category)}
                {field('Qualifying Board', merged.qualifying_board)}
                {field('Passing Year', merged.passing_year)}
                {field('Qualifying Marks / %', merged.qualifying_marks !== null && merged.qualifying_marks !== undefined ? `${merged.qualifying_marks}%` : '—')}
                {field('Science / Core Score', merged.science_score !== null && merged.science_score !== undefined ? `${merged.science_score}%` : '—')}
                {entranceTest && (
                  <>
                    {field('Entrance Test Status', entranceTest.status)}
                    {field(
                      'Entrance Test Score',
                      entranceTest.score !== null && entranceTest.score !== undefined
                        ? `${entranceTest.score}${entranceTest.max_score ? ` / ${entranceTest.max_score}` : ''}`
                        : '—'
                    )}
                  </>
                )}
              </div>
            </div>

            {/* 4. Custom Admission Form Fields (if any) */}
            {customFieldEntries.length > 0 && (
              <div className="space-y-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground border-b pb-1">
                  Additional Form Details
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  {customFieldEntries.map(([key, val]) => (
                    <div key={key}>
                      {field(key.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()), val)}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* 5. Uploaded Documents */}
            <div className="space-y-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground border-b pb-1">
                Uploaded Candidate Documents ({docsList.length})
              </h4>
              {docsList.length === 0 ? (
                <p className="text-xs text-muted-foreground italic p-2 bg-muted/30 rounded-lg">
                  No digital document uploads recorded with this application.
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {docsList.map((doc, idx) => (
                    <div
                      key={idx}
                      className="p-2.5 rounded-lg border bg-card flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <FileText className="h-4 w-4 text-blue-600 shrink-0" />
                        <div className="min-w-0">
                          <span className="font-semibold block break-words">
                            {doc.type || doc.document_type || 'Certificate'}
                          </span>
                          <span className="text-[10px] text-muted-foreground block break-all">
                            {doc.file_name || doc.document_name || 'Attached Document'}
                            {doc.status ? ` • ${doc.status}` : ''}
                          </span>
                        </div>
                      </div>

                      {(doc.file_url || doc.document_url) && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={async () => {
                            try {
                              setPreviewDoc({
                                name: doc.type || doc.document_type || 'Document Preview',
                                url: await resolveDocumentUrl(doc.file_url || doc.document_url),
                              });
                            } catch (e: any) {
                              toast({
                                title: 'Cannot open the document',
                                description: e.message,
                                variant: 'destructive',
                              });
                            }
                          }}
                          className="h-7 px-2 text-[11px] shrink-0"
                        >
                          <Eye className="h-3 w-3 mr-1 text-blue-600" /> View
                        </Button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* 6. Counter Deposit & Admission Fee Details */}
            <div className="space-y-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground border-b pb-1 flex items-center gap-1.5">
                <CreditCard className="w-3.5 h-3.5" /> Counter Deposit &amp; Fee Details
              </h4>
              {admissionFees.length === 0 && !feePaymentMeta ? (
                <p className="text-xs text-muted-foreground italic p-2 bg-muted/30 rounded-lg">
                  No counter deposit recorded for this application.
                </p>
              ) : (
                <div className="space-y-2">
                  {feePaymentMeta && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs p-3 rounded-xl border bg-slate-50 dark:bg-slate-900">
                      {field('Total Course Fee', feePaymentMeta.total_tuition !== undefined ? inr(feePaymentMeta.total_tuition) : '—')}
                      {field('Application Fee', feePaymentMeta.application_fee !== undefined ? inr(feePaymentMeta.application_fee) : '—')}
                      {field('Configured Deposit', feePaymentMeta.deposit_amount !== undefined ? inr(feePaymentMeta.deposit_amount) : '—')}
                      {field('Payment Method', feePaymentMeta.payment_method)}
                    </div>
                  )}
                  {admissionFees.map((af) => (
                    <div
                      key={af.id}
                      className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs p-3 rounded-xl border bg-emerald-50/40 dark:bg-emerald-950/20 border-emerald-200"
                    >
                      {field('Amount Paid', inr(af.amount))}
                      {field('Payment Status', af.payment_status)}
                      {field('Payment Method', af.payment_method)}
                      {field('Transaction / Ref', af.transaction_id)}
                      {field('Paid At', af.paid_at ? new Date(af.paid_at).toLocaleString('en-IN') : '—')}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Existing Application Remarks */}
            {merged.remarks && (
              <div className="p-2.5 rounded-lg border bg-slate-50 dark:bg-slate-900 text-xs">
                <span className="text-[11px] font-semibold text-muted-foreground block">Application Remarks</span>
                <span className="text-foreground break-words">{merged.remarks}</span>
              </div>
            )}

            {/* Approval / Rejection Decision Section */}
            <div className="border-t pt-3 space-y-3">
              <h4 className="text-xs font-bold uppercase tracking-wider text-foreground">
                Administrative Decision &amp; Remarks
              </h4>

              <Textarea
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="Remarks for the record. Required when rejecting or cancelling."
                rows={2}
                className="text-xs"
              />

              <div className="p-2.5 bg-muted/40 rounded-lg border text-[11px] text-muted-foreground flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-primary shrink-0" />
                <span>
                  <strong>Note:</strong> Approving changes the application status. <strong>Enroll student</strong> creates
                  the permanent student record. Portal login accounts are created separately in Admin User Management.
                </span>
              </div>
            </div>
          </div>

          <DialogFooter className="flex flex-wrap gap-2 justify-between sm:justify-end pt-3 border-t">
            <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>
              Close
            </Button>

            {merged.status === 'Enrolled' && (
              <Badge className="bg-emerald-600 text-white py-1.5 px-3 text-xs flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5" /> Enrolled as {studentId}
              </Badge>
            )}
            {actionsFor(merged.status).map((action) => (
              <Button
                key={action.id}
                type="button"
                size="sm"
                variant={action.tone === 'danger' ? 'destructive' : action.tone === 'neutral' ? 'outline' : 'default'}
                disabled={busyAction !== null}
                onClick={() => run(action)}
                className={`font-semibold text-xs ${
                  action.tone === 'primary' ? 'bg-emerald-600 hover:bg-emerald-700 text-white' : ''
                }`}
              >
                {busyAction === action.id ? <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" /> : null}
                {action.label}
              </Button>
            ))}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* DOCUMENT PREVIEW DIALOG */}
      {previewDoc && (
        <Dialog open={!!previewDoc} onOpenChange={() => setPreviewDoc(null)}>
          <DialogContent className="max-w-3xl max-h-[85vh] p-4 flex flex-col">
            <DialogHeader className="pb-2 border-b">
              <DialogTitle className="text-base font-bold flex items-center gap-2">
                <Eye className="h-4 w-4 text-blue-600" />
                {previewDoc.name}
              </DialogTitle>
            </DialogHeader>
            <div className="flex-1 overflow-auto p-2 flex items-center justify-center min-h-[350px]">
              {previewDoc.url.startsWith('data:application/pdf') || previewDoc.url.toLowerCase().endsWith('.pdf') ? (
                <iframe src={previewDoc.url} className="w-full h-[500px] rounded-lg border" title={previewDoc.name} />
              ) : (
                <img src={previewDoc.url} alt={previewDoc.name} className="max-w-full max-h-[65vh] object-contain rounded-lg" />
              )}
            </div>
            <DialogFooter className="pt-2 border-t flex justify-between">
              <Button variant="outline" size="sm" asChild>
                <a href={previewDoc.url} download={previewDoc.name} target="_blank" rel="noopener noreferrer">
                  Download / Open Original
                </a>
              </Button>
              <Button size="sm" onClick={() => setPreviewDoc(null)}>
                Close Preview
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
};
