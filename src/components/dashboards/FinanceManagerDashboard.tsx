import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useRealtimeSubscription } from '@/hooks/useRealtimeSubscription';
import { hrPayrollFundService, type HRFundLedger, type HRPayrollRequirement } from '@/services/hrPayrollFundService';
import { corporatePayoutService, type CorporateTransferRecord, type PayoutGatewayStatus } from '@/services/corporatePayoutService';
import { CorporateTreasuryPanel } from '@/components/finance/CorporateTreasuryPanel';
import { DepartmentSemesterFeeManager } from '@/components/finance/DepartmentSemesterFeeManager';
import type { StaffPayrollRun } from '@/types/database.types';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  CreditCard,
  DollarSign,
  TrendingUp,
  TrendingDown,
  Users,
  Wallet,
  PiggyBank,
  FileText,
  AlertCircle,
  Award,
  Receipt,
  Building,
  Globe,
  Loader2,
  Plus,
  Download,
  CheckCircle,
  Bell,
  Search,
  Filter,
  RefreshCw,
  Printer,
  ArrowRightLeft,
  RotateCcw
} from 'lucide-react';
import { db } from '@/services/supabase/database';
import { StudentFee, FinanceTransaction, Profile, FeeReceipt } from '@/types/database.types';
import { useToast } from '@/hooks/use-toast';
import { FeeSetup } from '@/components/finance/FeeSetup';
import { useAuth } from '@/context/AuthContext';
import { FeeAdjustDialog, type AdjustableFee } from '@/components/finance/FeeAdjustDialog';
import { StudentRecordSearch } from '@/components/shared/StudentRecordSearch';
import { ScholarshipManager } from '@/components/finance/ScholarshipManager';
import { MiscExpensesModule } from '@/components/finance/MiscExpensesModule';
import { StudentSearchSelect } from '@/components/shared/StudentSearchSelect';
import { FeeReceiptModal } from '@/components/shared/FeeReceiptModal';
import { useCollegeCourses } from '@/hooks/useCollegeCourses';
import { invalidateRequestCache } from '@/lib/requestCache';

export default function FinanceManagerDashboard() {
  const { toast } = useToast();
  const { collegeCourses } = useCollegeCourses();
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [activeFinanceTab, setActiveFinanceTab] = useState<
    'overview' | 'student_fees' | 'structures' | 'expenses' | 'scholarships' | 'receipts' | 'reports' | 'hr_payroll'
  >('overview');

  // Core Data State
  const [studentFees, setStudentFees] = useState<StudentFee[]>([]);
  const [transactions, setTransactions] = useState<FinanceTransaction[]>([]);
  const [students, setStudents] = useState<Profile[]>([]);
  const [receipts, setReceipts] = useState<FeeReceipt[]>([]);
  const [departmentsList, setDepartmentsList] = useState<string[]>([]);
  const [feeViewMode, setFeeViewMode] = useState<'dept_sem' | 'table'>('dept_sem');
  const [hrFundLedger, setHrFundLedger] = useState<HRFundLedger | null>(null);
  const [hrRequirements, setHrRequirements] = useState<HRPayrollRequirement[]>([]);
  const [payrollRuns, setPayrollRuns] = useState<StaffPayrollRun[]>([]);
  const [corporateTransfers, setCorporateTransfers] = useState<CorporateTransferRecord[]>([]);
  const [gatewayStatus, setGatewayStatus] = useState<PayoutGatewayStatus>({ configured: false, provider: null, accountMasked: null });
  const [allocateFundsOpen, setAllocateFundsOpen] = useState(false);
  const [allocForm, setAllocForm] = useState({ amount: '', reference: '', remarks: '' });

  // Dialog States
  const [collectPaymentOpen, setCollectPaymentOpen] = useState(false);
  const [adjustFee, setAdjustFee] = useState<AdjustableFee | null>(null);
  const { user: currentUser } = useAuth();
  // only these roles may configure fees, bill them, or adjust them (the server enforces the same rule)
  const canConfigureFees = currentUser?.role === 'admin' || currentUser?.role === 'finance_manager';
  const [addFeeInvoiceOpen, setAddFeeInvoiceOpen] = useState(false);
  const [payrollDialogOpen, setPayrollDialogOpen] = useState(false);
  const [refundDialogOpen, setRefundDialogOpen] = useState(false);
  const [selectedReceipt, setSelectedReceipt] = useState<FeeReceipt | null>(null);
  const [receiptModalOpen, setReceiptModalOpen] = useState(false);
  const [reportDialogOpen, setReportDialogOpen] = useState(false);

  // Filters State for Student Fee Ledger
  const [feeSearch, setFeeSearch] = useState('');
  const [feeCourseFilter, setFeeCourseFilter] = useState('all');
  const [feeSemesterFilter, setFeeSemesterFilter] = useState('all');
  const [feeStatusFilter, setFeeStatusFilter] = useState('all');

  // Forms
  const EMPTY_PAYMENT = {
    student_id: '',
    student_record_id: '',
    student_code: '',
    student_name: '',
    student_fee_id: '',
    amount: '',
    payment_method: 'UPI',
    reference: '',
    notes: ''
  };
  const [paymentForm, setPaymentForm] = useState(EMPTY_PAYMENT);
  // One key per payment attempt: a double click / retry after a timeout returns the same receipt.
  const paymentKeyRef = useRef<string>(crypto.randomUUID());

  const [newInvoice, setNewInvoice] = useState({
    student_id: '',
    student_record_id: '',
    student_name: '',
    class_name: '',
    total_due: '',
    due_date: new Date(Date.now() + 30 * 86400000).toISOString().split('T')[0]
  });

  const [refundForm, setRefundForm] = useState({
    student_id: '',
    student_name: '',
    fee_id: '',
    amount: '',
    reason: 'Fee Concession Adjustment',
    payment_method: 'Bank Transfer'
  });

  const [payrollForm, setPayrollForm] = useState({
    department: 'Teaching Faculty',
    employees: '' as string | number,
    amount: '' as string | number,
    type: 'salary'
  });

  const isFinanceRefreshingRef = useRef(false);
  const [refreshing, setRefreshing] = useState(false);

  const loadFinanceData = useCallback(async (options?: { manual?: boolean }) => {
    if (isFinanceRefreshingRef.current) return;
    isFinanceRefreshingRef.current = true;
    const isManual = Boolean(options?.manual);
    if (isManual) {
      invalidateRequestCache();
      setRefreshing(true);
    }

    try {
      const results = await Promise.allSettled([
        db.getStudentFees(),
        db.getFinanceTransactions(),
        db.getAllStudents(),
        db.getFeeReceipts(),
        hrPayrollFundService.getLedger(),
        db.getStaffPayrollRuns(),
        corporatePayoutService.getTransferRecords(),
        corporatePayoutService.checkGatewayStatus(),
        hrPayrollFundService.getPayrollRequirements(),
      ]);

      const [
        feesRes,
        txsRes,
        studentsRes,
        rcptsRes,
        ledgerRes,
        runsRes,
        transfersRes,
        gwRes,
        reqsRes,
      ] = results;

      const failedSections: string[] = [];

      if (feesRes.status === 'fulfilled') setStudentFees(feesRes.value || []);
      else failedSections.push('student fees');

      if (txsRes.status === 'fulfilled') setTransactions(txsRes.value || []);
      else failedSections.push('transactions');

      if (studentsRes.status === 'fulfilled') setStudents(studentsRes.value || []);
      else failedSections.push('students');

      if (rcptsRes.status === 'fulfilled') setReceipts(rcptsRes.value || []);
      else failedSections.push('receipts');

      if (ledgerRes.status === 'fulfilled') setHrFundLedger(ledgerRes.value);
      if (runsRes.status === 'fulfilled') setPayrollRuns(runsRes.value || []);
      if (transfersRes.status === 'fulfilled') setCorporateTransfers(transfersRes.value || []);
      if (gwRes.status === 'fulfilled') setGatewayStatus(gwRes.value);
      if (reqsRes.status === 'fulfilled') setHrRequirements(reqsRes.value || []);

      if (failedSections.length > 0) {
        console.error('Failed to refresh finance sections:', failedSections.join(', '));
        if (isManual) {
          toast({
            title: 'Partial Refresh Failure',
            description: `Could not refresh: ${failedSections.join(', ')}. Existing data was preserved.`,
            variant: 'destructive',
          });
        }
      } else if (isManual) {
        toast({
          title: 'Finance Data Refreshed',
          description: 'Latest Supabase ledger, fees, and receipts loaded.',
        });
      }
    } catch (err: any) {
      console.error('Failed to load finance data:', err);
      if (isManual) {
        toast({
          title: 'Refresh Failed',
          description: err?.message || 'Unable to fetch the latest finance data.',
          variant: 'destructive',
        });
      }
    } finally {
      isFinanceRefreshingRef.current = false;
      setLoading(false);
      setRefreshing(false);
    }
  }, [toast]);

  useEffect(() => {
    loadFinanceData();
  }, [loadFinanceData]);

  // Real-time synchronization
  const handleRealtimeRefresh = useCallback(() => {
    void loadFinanceData();
  }, [loadFinanceData]);
  useRealtimeSubscription({ table: 'student_fees', onChange: handleRealtimeRefresh, onReconnect: handleRealtimeRefresh });
  useRealtimeSubscription({ table: 'finance_transactions', onChange: handleRealtimeRefresh, onReconnect: handleRealtimeRefresh });
  useRealtimeSubscription({ table: 'fee_receipts', onChange: handleRealtimeRefresh, onReconnect: handleRealtimeRefresh });
  useRealtimeSubscription({ table: 'app_settings', onChange: handleRealtimeRefresh, onReconnect: handleRealtimeRefresh });
  useRealtimeSubscription({ table: 'staff_payroll_runs', onChange: handleRealtimeRefresh, onReconnect: handleRealtimeRefresh });

  // Real financial calculations (exclude cancelled/waived fees from active outstanding dues)
  const activeFees = studentFees.filter(f => f.status !== 'cancelled' && f.status !== 'waived');
  const totalCollected = studentFees.reduce((acc, curr) => acc + Number(curr.paid_amount || 0), 0);
  const totalOutstanding = activeFees.reduce((acc, curr) => acc + Number(curr.total_due || 0), 0);
  const totalInvoiced = totalCollected + totalOutstanding;
  const collectionPercentage = totalInvoiced > 0 ? Number(((totalCollected / totalInvoiced) * 100).toFixed(1)) : 100;

  const todayStr = new Date().toISOString().slice(0, 10);
  const isFeeOverdue = (f: any) => {
    const due = Number(f.total_due || 0);
    if (due <= 0) return false;
    if (f.status === 'overdue') return true;
    if ((f.status === 'pending' || f.status === 'partially_paid') && f.due_date) {
      return String(f.due_date).slice(0, 10) < todayStr;
    }
    return false;
  };

  const getFeeStudentKey = (f: any) =>
    String(f.student_record_id || f.student_id || f.student_code || f.student_name || f.id);

  const overdueStudentSet = new Set<string>();
  const pendingStudentSet = new Set<string>();
  const allActiveStudentSet = new Set<string>();

  for (const f of activeFees) {
    const key = getFeeStudentKey(f);
    allActiveStudentSet.add(key);
    if (isFeeOverdue(f)) {
      overdueStudentSet.add(key);
    } else if (Number(f.total_due || 0) > 0) {
      pendingStudentSet.add(key);
    }
  }
  for (const key of overdueStudentSet) {
    pendingStudentSet.delete(key);
  }

  const overdueStudentsCount = overdueStudentSet.size;
  const pendingStudentsCount = pendingStudentSet.size;
  const paidStudentsCount = Array.from(allActiveStudentSet).filter(
    (k) => !overdueStudentSet.has(k) && !pendingStudentSet.has(k)
  ).length;

  const isStoreScopedTx = (t: any) => {
    const dept = String(t.department || '').toLowerCase();
    const ty = String(t.type || '').toLowerCase();
    const desc = String(t.description || '').toLowerCase();
    return (
      dept === 'store' ||
      dept === 'campus store' ||
      dept === 'store management' ||
      ty.startsWith('store_') ||
      desc.startsWith('[store]')
    );
  };

  const collegeTxs = transactions.filter(t => !isStoreScopedTx(t));
  const activeTxs = collegeTxs.filter(t => String(t.status || '').toLowerCase() !== 'rejected');
  const isIncomeTx = (t: any) => {
    const ty = String(t.type || '').toLowerCase();
    return (
      ty.includes('income') ||
      ty.includes('revenue') ||
      ty.includes('grant') ||
      ty.includes('donation') ||
      ty.includes('fee_payment') ||
      ty.includes('tuition') ||
      ty.includes('admission')
    );
  };
  const isNonFeeIncomeTx = (t: any) => {
    const ty = String(t.type || '').toLowerCase();
    return (
      ty.includes('income') ||
      ty.includes('revenue') ||
      ty.includes('grant') ||
      ty.includes('donation')
    );
  };

  const payrollTransactions = activeTxs.filter(t => t.type?.toLowerCase().includes('payroll') || t.type?.toLowerCase().includes('salary'));
  const monthlyPayrollTotal = payrollTransactions.reduce((acc, curr) => acc + Number(curr.amount || 0), 0);

  const otherLedgerIncome = activeTxs
    .filter(isNonFeeIncomeTx)
    .reduce((acc, curr) => acc + Number(curr.amount || 0), 0);

  const totalRevenue = totalCollected + otherLedgerIncome;

  const totalExpenses = activeTxs
    .filter(t => !isIncomeTx(t))
    .reduce((acc, curr) => acc + Number(curr.amount || 0), 0);

  const totalRefunds = activeTxs
    .filter(t => t.type?.toLowerCase().includes('refund'))
    .reduce((acc, curr) => acc + Number(curr.amount || 0), 0);

  const netBalance = totalRevenue - totalExpenses;

  const financialStats = [
    {
      title: 'Total Fee Realized',
      value: `₹${totalCollected.toLocaleString('en-IN')}`,
      icon: DollarSign,
      trend: `${activeFees.length} active fee accounts`,
      positive: true
    },
    {
      title: 'Outstanding Dues',
      value: `₹${totalOutstanding.toLocaleString('en-IN')}`,
      icon: AlertCircle,
      trend: `${pendingStudentsCount + overdueStudentsCount} pending • ${overdueStudentsCount} overdue`,
      positive: overdueStudentsCount === 0
    },
    {
      title: 'Operating Expenses',
      value: `₹${totalExpenses.toLocaleString('en-IN')}`,
      icon: TrendingDown,
      trend: `${activeTxs.filter(t => !isIncomeTx(t)).length} expense vouchers recorded`,
      positive: false
    },
    {
      title: 'Net Cash Reserve',
      value: `₹${netBalance.toLocaleString('en-IN')}`,
      icon: PiggyBank,
      trend: netBalance >= 0 ? 'Available cash surplus' : 'Net cash deficit',
      positive: netBalance >= 0
    }
  ];

  // Filtered Student Fees
  const filteredFees = useMemo(() => {
    return studentFees.filter((fee: any) => {
      // Search
      const q = feeSearch.trim().toLowerCase();
      const searchMatch = !q ||
        fee.student_name?.toLowerCase().includes(q) ||
        fee.class_name?.toLowerCase().includes(q) ||
        fee.student_id?.toLowerCase().includes(q) ||
        fee.student_code?.toLowerCase().includes(q) ||
        fee.description?.toLowerCase().includes(q) ||
        fee.term_label?.toLowerCase().includes(q);

      // Course / Department filter
      const linkedStu = students.find((s) => s.id === fee.student_id || (fee.student_record_id && s.id === fee.student_record_id));
      const courseMatch = feeCourseFilter === 'all' ||
        fee.class_name?.toLowerCase().includes(feeCourseFilter.toLowerCase()) ||
        linkedStu?.department?.toLowerCase() === feeCourseFilter.toLowerCase();

      // Semester filter
      const semMatch = feeSemesterFilter === 'all' ||
        fee.class_name?.toLowerCase().includes(feeSemesterFilter.toLowerCase()) ||
        fee.term_label?.toLowerCase().includes(feeSemesterFilter.toLowerCase());

      // Status filter
      const statusMatch = feeStatusFilter === 'all' || fee.status === feeStatusFilter;

      return searchMatch && courseMatch && semMatch && statusMatch;
    });
  }, [studentFees, feeSearch, feeCourseFilter, feeSemesterFilter, feeStatusFilter]);

  // Open invoices of the student chosen in the payment dialog (total_due = outstanding balance)
  const openFeesForPayment = useMemo(
    () => studentFees.filter((f: any) =>
      f.status !== 'paid' &&
      f.status !== 'cancelled' &&
      f.status !== 'waived' &&
      Number(f.total_due) > 0 &&
      ((paymentForm.student_fee_id && f.id === paymentForm.student_fee_id) ||
        (paymentForm.student_record_id && (f.student_record_id === paymentForm.student_record_id || f.student_id === paymentForm.student_record_id)) ||
        (paymentForm.student_id && f.student_id === paymentForm.student_id) ||
        (paymentForm.student_code && f.student_code && f.student_code === paymentForm.student_code))),
    [studentFees, paymentForm.student_id, paymentForm.student_record_id, paymentForm.student_code, paymentForm.student_fee_id]
  );
  const selectedPaymentFee: any = openFeesForPayment.find((f: any) => f.id === paymentForm.student_fee_id);
  const REFERENCE_REQUIRED = ['UPI', 'Card', 'Bank_Transfer', 'Cheque', 'Online_Gateway'];

  const openCollectDialog = (preset?: Partial<typeof EMPTY_PAYMENT>) => {
    paymentKeyRef.current = crypto.randomUUID();
    setPaymentForm({ ...EMPTY_PAYMENT, ...preset });
    setCollectPaymentOpen(true);
  };

  // Handle Record Payment
  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    const amountNum = Number(paymentForm.amount);
    const balance = Number(selectedPaymentFee?.total_due ?? 0);
    const fail = (description: string) =>
      toast({ title: 'Check the payment details', description, variant: 'destructive' });

    if (!paymentForm.student_id && !paymentForm.student_record_id && !paymentForm.student_fee_id) return fail('Select an enrolled student.');
    if (!selectedPaymentFee) return fail('Select the invoice this payment is for.');
    if (!Number.isFinite(amountNum) || amountNum <= 0) return fail('Enter an amount greater than zero.');
    if (amountNum > balance) return fail(`Amount cannot exceed the outstanding balance of ₹${balance.toLocaleString('en-IN')}.`);
    if (REFERENCE_REQUIRED.includes(paymentForm.payment_method) && paymentForm.reference.trim().length < 4) {
      return fail('Enter the transaction / cheque reference (at least 4 characters).');
    }

    setSubmitting(true);
    try {
      const res = await db.recordFeePayment({
        studentId: paymentForm.student_id,
        studentName: paymentForm.student_name,
        studentFeeId: paymentForm.student_fee_id,
        amount: amountNum,
        paymentMethod: paymentForm.payment_method as any,
        reference: paymentForm.reference.trim() || undefined,
        notes: paymentForm.notes.trim() || undefined,
        idempotencyKey: paymentKeyRef.current,
      });
      if (res.success) {
        toast({
          title: res.duplicate ? 'Payment already recorded' : 'Payment recorded',
          description: res.duplicate
            ? 'This payment was already saved earlier; no second charge was made.'
            : `₹${amountNum.toLocaleString('en-IN')} received from ${paymentForm.student_name}. Receipt issued.`,
        });
        setCollectPaymentOpen(false);
        setPaymentForm(EMPTY_PAYMENT);
        paymentKeyRef.current = crypto.randomUUID();
        loadFinanceData();
        if (res.receipt) {
          setSelectedReceipt(res.receipt);
          setReceiptModalOpen(true);
        }
      } else {
        // keep the dialog and the same key: the user can fix the input and retry safely
        toast({ title: 'Payment not recorded', description: res.error, variant: 'destructive' });
      }
    } catch (err: any) {
      toast({ title: 'Error', description: err.message, variant: 'destructive' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateFeeInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    const dueNum = Number(newInvoice.total_due);
    if (!newInvoice.student_name.trim() || isNaN(dueNum) || dueNum <= 0) {
      toast({ title: 'Validation Error', description: 'Please fill student name and due amount.', variant: 'destructive' });
      return;
    }
    setSubmitting(true);
    try {
      const created = await db.createStudentFee({
        student_id: newInvoice.student_id || undefined,
        student_record_id: newInvoice.student_record_id || undefined,
        student_name: newInvoice.student_name,
        class_name: newInvoice.class_name,
        original_amount: dueNum,
        total_due: dueNum,
        paid_amount: 0,
        due_date: newInvoice.due_date,
        status: 'pending'
      } as any);
      if (created) {
        toast({ title: 'Fee Invoice Created', description: `Invoice of ₹${dueNum.toLocaleString('en-IN')} created for ${created.student_name}.` });
        setAddFeeInvoiceOpen(false);
        setNewInvoice({
          student_id: '',
          student_record_id: '',
          student_name: '',
          class_name: collegeCourses[0]?.name ? `${collegeCourses[0].name} (Semester 1)` : '',
          total_due: '',
          due_date: new Date(Date.now() + 30 * 86400000).toISOString().split('T')[0]
        });
        loadFinanceData();
      }
    } catch (err: any) {
      toast({ title: 'Error', description: err.message, variant: 'destructive' });
    } finally {
      setSubmitting(false);
    }
  };

  // Handle Process Refund
  const handleProcessRefund = async (e: React.FormEvent) => {
    e.preventDefault();
    const refundNum = Number(refundForm.amount);
    if (!refundForm.student_name.trim() || isNaN(refundNum) || refundNum <= 0) {
      toast({ title: 'Validation Error', description: 'Please fill student and refund amount.', variant: 'destructive' });
      return;
    }
    setSubmitting(true);
    try {
      const res = await db.processFeeRefund({
        studentId: refundForm.student_id,
        studentName: refundForm.student_name,
        feeId: refundForm.fee_id || undefined,
        amount: refundNum,
        reason: refundForm.reason,
        paymentMethod: refundForm.payment_method
      });
      if (res.success) {
        toast({ title: 'Refund Processed', description: `₹${refundNum.toLocaleString('en-IN')} refund recorded for ${refundForm.student_name}.` });
        setRefundDialogOpen(false);
        setRefundForm({ student_id: '', student_name: '', fee_id: '', amount: '', reason: 'Fee Concession Adjustment', payment_method: 'Bank Transfer' });
        loadFinanceData();
      } else {
        toast({ title: 'Refund Failed', description: res.error, variant: 'destructive' });
      }
    } finally {
      setSubmitting(false);
    }
  };

  // Handle Send Reminder
  const handleSendReminder = async (fee: StudentFee) => {
    try {
      const ok = await db.sendFeeReminder({
        feeId: fee.id,
        studentId: fee.student_id,
        studentName: fee.student_name,
        amountDue: Number(fee.total_due),
        dueDate: fee.due_date
      });
      if (ok) {
        toast({
          title: 'Reminder Dispatched',
          description: `Fee payment alert dispatched to ${fee.student_name} and linked parent for ₹${Number(fee.total_due).toLocaleString('en-IN')}.`
        });
        loadFinanceData();
      }
    } catch (err: any) {
      toast({ title: 'Error', description: err.message, variant: 'destructive' });
    }
  };

  const openAllocateDialog = (suggestedAmount?: number, suggestedRef?: string) => {
    const submittedReq = hrRequirements.find((r) => r.status === 'Submitted');
    const approvedTotal = payrollRuns
      .filter((r) => r.status === 'Approved')
      .reduce((s, r) => s + Number(r.total_net_disbursed || 0), 0);
    const reqAmount = submittedReq?.totalRequired ?? approvedTotal;
    const autoAmount =
      suggestedAmount ??
      Math.max(0, Math.round((reqAmount - (hrFundLedger?.availableBalance ?? 0)) * 100) / 100);
    setAllocForm({
      amount: autoAmount > 0 ? String(autoAmount) : reqAmount > 0 ? String(reqAmount) : '',
      reference:
        suggestedRef ||
        `FIN-HR-${submittedReq?.monthIso || new Date().toISOString().slice(0, 7)}`,
      remarks: submittedReq
        ? `HR Submitted Payroll Requirement for ${submittedReq.monthYear} (${submittedReq.employeeCount} staff: ₹${submittedReq.totalRequired.toLocaleString('en-IN')})`
        : approvedTotal > 0
          ? `Approved HR Payroll Funding (₹${approvedTotal.toLocaleString('en-IN')})`
          : '',
    });
    setAllocateFundsOpen(true);
  };

  // Handle Disburse Payroll
  const handleAllocateHRFunds = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const updated = await hrPayrollFundService.allocateFunds({
        amount: Number(allocForm.amount || 0),
        reference: allocForm.reference,
        remarks: allocForm.remarks,
        actorId: currentUser?.id,
        actorEmail: currentUser?.email,
        actorRole: currentUser?.role,
      });
      setHrFundLedger(updated);
      const submittedReq = hrRequirements.find((r) => r.status === 'Submitted');
      if (submittedReq) {
        await hrPayrollFundService.markRequirementFunded(submittedReq.monthIso, allocForm.reference).catch(() => null);
      }
      toast({
        title: 'Funds Allocated',
        description: `Allocated ₹${Number(allocForm.amount || 0).toLocaleString('en-IN')} to HR Payroll Operations A/C`,
      });
      setAllocateFundsOpen(false);
      setAllocForm({ amount: '', reference: '', remarks: '' });
      await loadFinanceData();
    } catch (err: any) {
      toast({
        title: 'Fund Allocation Failed',
        description: err?.message || 'Failed to allocate HR payroll funds',
        variant: 'destructive',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleDisbursePayroll = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const ok = await db.processPayrollDisbursement({
        department: payrollForm.department,
        amount: Number(payrollForm.amount),
        employeesCount: Number(payrollForm.employees),
        type: payrollForm.type
      });
      if (ok) {
        toast({
          title: 'Payroll Disbursed',
          description: `Disbursed ₹${Number(payrollForm.amount).toLocaleString('en-IN')} to ${payrollForm.employees} employees in ${payrollForm.department}.`
        });
        setPayrollDialogOpen(false);
        loadFinanceData();
      }
    } catch (err: any) {
      toast({ title: 'Error', description: err.message, variant: 'destructive' });
    } finally {
      setSubmitting(false);
    }
  };

  // CSV Audit Export
  const handleExportCSV = () => {
    if (studentFees.length === 0 && transactions.length === 0) {
      toast({ title: 'No Data', description: 'No financial records available for audit export.' });
      return;
    }
    const headers = ['Student Name', 'Class / Course', 'Total Due (INR)', 'Paid Amount (INR)', 'Due Date', 'Status'];
    const rows = studentFees.map(f => [
      `"${f.student_name}"`,
      `"${f.class_name}"`,
      f.total_due,
      f.paid_amount,
      `"${f.due_date}"`,
      `"${f.status}"`
    ]);
    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `Finance_Audit_Ledger_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    toast({ title: 'Audit Exported', description: 'Financial ledger successfully downloaded.' });
  };

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4 bg-white p-5 border border-slate-200 rounded-2xl shadow-2xs">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center font-bold shrink-0">
              <DollarSign className="w-5 h-5" />
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">Institutional Finance Hub</h1>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Real-time fee collections, student accounts, verifiable receipts & institutional fiscal accounting
          </p>
        </div>
        <div className="flex flex-nowrap items-center gap-2 overflow-x-auto pb-0.5 shrink-0">
          <Button variant="outline" size="sm" onClick={handleExportCSV} className="h-8 text-xs shrink-0 whitespace-nowrap">
            <Download className="h-3.5 w-3.5 mr-1.5" />
            CSV Ledger
          </Button>
          <Button variant="outline" size="sm" onClick={() => setAllocateFundsOpen(true)} className="h-8 text-xs border-indigo-200 text-indigo-700 hover:bg-indigo-50 shrink-0 whitespace-nowrap">
            <Wallet className="h-3.5 w-3.5 mr-1.5 text-indigo-600" />
            Allocate HR Funds
          </Button>
          <Button variant="outline" size="sm" onClick={() => setPayrollDialogOpen(true)} className="h-8 text-xs shrink-0 whitespace-nowrap">
            <Users className="h-3.5 w-3.5 mr-1.5 text-blue-600" />
            Disburse Payroll
          </Button>
          <Button variant="outline" size="sm" onClick={() => setAddFeeInvoiceOpen(true)} className="h-8 text-xs font-semibold shrink-0 whitespace-nowrap">
            <Plus className="h-3.5 w-3.5 mr-1.5 text-purple-600" />
            Issue Invoice
          </Button>
          <Button size="sm" onClick={() => openCollectDialog()} className="h-8 text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs shrink-0 whitespace-nowrap">
            <CreditCard className="h-3.5 w-3.5 mr-1.5" />
            Collect Fee Payment
          </Button>
        </div>
      </div>

      {/* Finance Portal Sub-Navigation Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-border pb-3">
        <Button
          size="sm"
          variant={activeFinanceTab === 'overview' ? 'default' : 'outline'}
          onClick={() => setActiveFinanceTab('overview')}
          className="text-xs font-bold"
        >
          Overview & Telemetry
        </Button>
        <Button
          size="sm"
          variant={activeFinanceTab === 'student_fees' ? 'default' : 'outline'}
          onClick={() => setActiveFinanceTab('student_fees')}
          className="text-xs font-bold"
        >
          Student Fee Accounts ({studentFees.length})
        </Button>
        {canConfigureFees && (
          <Button
            size="sm"
            variant={activeFinanceTab === 'structures' ? 'default' : 'outline'}
            onClick={() => setActiveFinanceTab('structures')}
            className="text-xs font-bold"
          >
            Fee Setup
          </Button>
        )}
        <Button
          size="sm"
          variant={activeFinanceTab === 'expenses' ? 'default' : 'outline'}
          onClick={() => setActiveFinanceTab('expenses')}
          className="text-xs font-bold"
        >
          Expenses & Vouchers
        </Button>
        <Button
          size="sm"
          variant={activeFinanceTab === 'scholarships' ? 'default' : 'outline'}
          onClick={() => setActiveFinanceTab('scholarships')}
          className="text-xs font-bold"
        >
          Scholarships & Waivers
        </Button>
        <Button
          size="sm"
          variant={activeFinanceTab === 'receipts' ? 'default' : 'outline'}
          onClick={() => setActiveFinanceTab('receipts')}
          className="text-xs font-bold"
        >
          Official Receipts ({receipts.length})
        </Button>
        <Button
          size="sm"
          variant={activeFinanceTab === 'reports' ? 'default' : 'outline'}
          onClick={() => setActiveFinanceTab('reports')}
          className="text-xs font-bold"
        >
          Financial Reports
        </Button>
        <Button
          size="sm"
          variant={activeFinanceTab === 'hr_payroll' ? 'default' : 'outline'}
          onClick={() => setActiveFinanceTab('hr_payroll')}
          className="text-xs font-bold"
        >
          Corporate Payroll Treasury
        </Button>
      </div>

      {/* 1. OVERVIEW TAB */}
      {activeFinanceTab === 'overview' && (
        <div className="space-y-6">
          {/* Financial Statistics */}
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            {financialStats.map((stat, idx) => {
              const Icon = stat.icon;
              const hoverStyles = [
                'hover:-translate-y-1.5 hover:border-[#0B2340]/45 hover:shadow-[0_14px_28px_-10px_rgba(11, 35, 64,0.28)]',
                'hover:-translate-y-1.5 hover:scale-[1.01] hover:border-[#1E56A0]/65 hover:shadow-[0_14px_28px_-10px_rgba(30, 86, 160,0.3)]',
                'hover:-translate-y-1.5 hover:border-[#7EB5E4]/90 hover:shadow-[0_14px_28px_-10px_rgba(126, 181, 228,0.38),inset_0_2px_0_#7EB5E4]',
                'hover:-translate-y-1.5 hover:border-[#1E56A0]/60 hover:shadow-[0_14px_28px_-10px_rgba(11, 35, 64,0.24),inset_0_2px_0_#1E56A0]',
              ][idx % 4];
              return (
                <Card
                  key={stat.title}
                  className={`group bg-white rounded-2xl border border-slate-200/90 shadow-2xs transition-all duration-300 ease-out cursor-default ${hoverStyles}`}
                >
                  <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                    <CardTitle className="text-xs font-bold text-slate-600 transition-colors group-hover:text-[#0B2340]">
                      {stat.title}
                    </CardTitle>
                    <Icon className="h-4 w-4 text-muted-foreground transition-all duration-300 group-hover:scale-125 group-hover:text-[#1E56A0]" />
                  </CardHeader>
                  <CardContent>
                    <div className="text-2xl font-black text-slate-900 transition-transform duration-300 group-hover:translate-x-0.5">
                      {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : stat.value}
                    </div>
                    <p className={`text-xs flex items-center gap-1 mt-1 font-semibold ${stat.positive ? 'text-emerald-600' : 'text-amber-600'
                      }`}>
                      {stat.positive ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
                      {stat.trend}
                    </p>
                  </CardContent>
                </Card>
              );
            })}
          </div>

          <div className="grid gap-6 md:grid-cols-2">
            {/* Fee Collection Progress */}
            <Card className="group bg-white rounded-2xl border border-slate-200/90 shadow-2xs transition-all duration-300 ease-out hover:-translate-y-1 hover:border-[#1E56A0]/55 hover:shadow-[0_18px_34px_-14px_rgba(30, 86, 160,0.28)]">
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-bold flex items-center gap-2 text-slate-900 transition-colors group-hover:text-[#0B2340]">
                  <CreditCard className="h-4 w-4 text-[#1E56A0] transition-transform duration-300 group-hover:scale-110" />
                  Fee Collection Recovery
                </CardTitle>
                <CardDescription className="text-xs">
                  Realized collections vs outstanding student fee demand
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-2">
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-500">Total Invoiced: ₹{totalInvoiced.toLocaleString('en-IN')}</span>
                    <span className="font-bold text-emerald-600">Collected: ₹{totalCollected.toLocaleString('en-IN')}</span>
                  </div>
                  <Progress value={collectionPercentage} className="h-2.5" />
                  <p className="text-[11px] text-slate-500">
                    {collectionPercentage}% of target collected to date
                  </p>
                </div>

                <div className="grid grid-cols-3 gap-3 pt-2">
                  <div className="text-center p-3 bg-emerald-50 rounded-xl border border-emerald-200 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-sm hover:border-emerald-400">
                    <div className="text-lg font-black text-emerald-700">{paidStudentsCount}</div>
                    <div className="text-[10px] font-bold text-emerald-800 uppercase tracking-wider">Paid Accounts</div>
                  </div>
                  <div className="text-center p-3 bg-amber-50 rounded-xl border border-amber-200 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-sm hover:border-amber-400">
                    <div className="text-lg font-black text-amber-700">{pendingStudentsCount}</div>
                    <div className="text-[10px] font-bold text-amber-800 uppercase tracking-wider">Pending Dues</div>
                  </div>
                  <div className="text-center p-3 bg-rose-50 rounded-xl border border-rose-200 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-sm hover:border-rose-400">
                    <div className="text-lg font-black text-rose-700">{overdueStudentsCount}</div>
                    <div className="text-[10px] font-bold text-rose-800 uppercase tracking-wider">Overdue Dues</div>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Income vs Expenses Cash Flow */}
            <Card className="group bg-white rounded-2xl border border-slate-200/90 shadow-2xs transition-all duration-300 ease-out hover:-translate-y-1 hover:border-[#7EB5E4]/85 hover:shadow-[0_18px_34px_-14px_rgba(126, 181, 228,0.38),inset_0_2px_0_#7EB5E4]">
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-bold flex items-center gap-2 text-slate-900 transition-colors group-hover:text-[#0B2340]">
                  <Globe className="h-4 w-4 text-emerald-600 transition-transform duration-300 group-hover:rotate-12 group-hover:scale-110" />
                  Operating Cash Flow & Reserves
                </CardTitle>
                <CardDescription className="text-xs">
                  Direct ledger revenues vs operating expenses
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div className="p-3 bg-emerald-50 rounded-xl border border-emerald-200 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-sm hover:border-emerald-400">
                    <span className="text-[10px] uppercase font-bold text-emerald-700">Total Realized Revenue</span>
                    <div className="text-xl font-black text-emerald-800 mt-0.5">₹{totalRevenue.toLocaleString('en-IN')}</div>
                  </div>
                  <div className="p-3 bg-rose-50 rounded-xl border border-rose-200 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-sm hover:border-rose-400">
                    <span className="text-[10px] uppercase font-bold text-rose-700">Total Expenses & Vouchers</span>
                    <div className="text-xl font-black text-rose-800 mt-0.5">₹{totalExpenses.toLocaleString('en-IN')}</div>
                  </div>
                </div>

                <div className="space-y-2 text-xs">
                  <div className="flex justify-between py-1 border-b text-slate-600">
                    <span>Staff Payroll Disbursed</span>
                    <span className="font-bold text-slate-900">₹{monthlyPayrollTotal.toLocaleString('en-IN')}</span>
                  </div>
                  <div className="flex justify-between py-1 border-b text-slate-600">
                    <span>Student Concessions & Refunds</span>
                    <span className="font-bold text-slate-900">₹{totalRefunds.toLocaleString('en-IN')}</span>
                  </div>
                  <div className="flex justify-between py-1 text-slate-600">
                    <span>Net Cash Reserve</span>
                    <span className={`font-black ${netBalance >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>₹{netBalance.toLocaleString('en-IN')}</span>
                  </div>
                </div>

                <div className="pt-2 flex gap-2">
                  <Button size="sm" variant="outline" className="flex-1 text-xs" onClick={() => setActiveFinanceTab('student_fees')}>
                    View Student Fee Accounts
                  </Button>
                  <Button size="sm" className="flex-1 text-xs font-bold bg-[#1D61E7] text-white" onClick={() => setActiveFinanceTab('reports')}>
                    Detailed Reports
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Recent Financial Transactions Feed */}
          <Card className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs">
            <CardHeader className="flex flex-row items-center justify-between pb-3">
              <div>
                <CardTitle className="text-sm font-bold text-slate-900">Recent Institutional Ledger Transactions</CardTitle>
                <CardDescription className="text-xs">Live entries from student fee payments, expenses, and payroll</CardDescription>
              </div>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => void loadFinanceData({ manual: true })}
                disabled={refreshing || loading}
                className="h-7 text-xs"
              >
                <RefreshCw className={`w-3.5 h-3.5 mr-1 ${refreshing || loading ? 'animate-spin' : ''}`} />
                {refreshing ? 'Refreshing...' : 'Refresh'}
              </Button>
            </CardHeader>
            <CardContent>
              {transactions.length === 0 ? (
                <div className="text-center py-8 text-xs text-slate-500">No ledger transactions logged yet.</div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {transactions.slice(0, 6).map((tx) => (
                    <div key={tx.id} className="py-2.5 flex items-center justify-between text-xs">
                      <div className="flex items-center space-x-3">
                        <div className={`w-8 h-8 rounded-lg flex items-center justify-center font-bold ${tx.type?.toLowerCase().includes('fee') ? 'bg-emerald-50 text-emerald-600' :
                          tx.type?.toLowerCase().includes('refund') ? 'bg-amber-50 text-amber-600' :
                            'bg-blue-50 text-blue-600'
                          }`}>
                          {tx.type?.toLowerCase().includes('fee') ? <DollarSign className="w-4 h-4" /> : <Receipt className="w-4 h-4" />}
                        </div>
                        <div>
                          <div className="font-bold text-slate-900">{tx.type} — {tx.description || tx.department || 'General'}</div>
                          <div className="text-[10px] text-slate-400">
                            {tx.department} • {tx.created_at ? new Date(tx.created_at).toLocaleDateString('en-IN') : 'Today'}
                          </div>
                        </div>
                      </div>
                      <div className="text-right">
                        <span className={`font-black ${tx.type?.toLowerCase().includes('fee') ? 'text-emerald-600' : 'text-slate-900'
                          }`}>
                          {tx.type?.toLowerCase().includes('fee') ? '+' : '-'}₹{Number(tx.amount).toLocaleString('en-IN')}
                        </span>
                        <div className="text-[10px]">
                          <Badge variant="outline" className="text-[9px] font-bold capitalize">
                            {tx.status || 'Approved'}
                          </Badge>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* 2. STUDENT FEES TAB */}
      {activeFinanceTab === 'student_fees' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 bg-white p-3 rounded-2xl border border-slate-200 shadow-2xs">
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant={feeViewMode === 'dept_sem' ? 'default' : 'outline'}
                onClick={() => setFeeViewMode('dept_sem')}
                className="h-8 text-xs"
              >
                Department → Semester Flow
              </Button>
              <Button
                size="sm"
                variant={feeViewMode === 'table' ? 'default' : 'outline'}
                onClick={() => setFeeViewMode('table')}
                className="h-8 text-xs"
              >
                All Student Fees Table
              </Button>
            </div>
            <div className="flex items-center space-x-2">
              <Button size="sm" onClick={() => setAddFeeInvoiceOpen(true)} className="h-8 text-xs">
                <Plus className="w-3.5 h-3.5 mr-1" /> Single Invoice
              </Button>
              <Button size="sm" onClick={() => openCollectDialog()} className="h-8 text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white">
                <CreditCard className="w-3.5 h-3.5 mr-1" /> Collect Payment
              </Button>
            </div>
          </div>

          {feeViewMode === 'dept_sem' ? (
            <DepartmentSemesterFeeManager onFeesChanged={loadFinanceData} />
          ) : (
            <>
              {/* Controls Bar */}
              <div className="bg-white p-4 border border-slate-200 rounded-2xl shadow-2xs">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex-1 flex flex-wrap items-center gap-2">
                    <div className="relative flex-1 min-w-[200px]">
                      <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-400" />
                      <Input
                        placeholder="Search by Student ID, Name or Class..."
                        value={feeSearch}
                        onChange={(e) => setFeeSearch(e.target.value)}
                        className="pl-8 h-8 text-xs rounded-xl"
                      />
                    </div>
                    <Select value={feeCourseFilter} onValueChange={(v) => { setFeeCourseFilter(v); setFeeSemesterFilter('all'); }}>
                      <SelectTrigger className="w-[180px] h-8 text-xs rounded-xl"><SelectValue placeholder="All Courses" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All Courses</SelectItem>
                        {Array.from(new Set([
                          ...students.map((s) => s.department).filter(Boolean) as string[],
                          ...studentFees.map((f: any) => f.class_name).filter(Boolean) as string[],
                        ])).sort().map((c) => (
                          <SelectItem key={c} value={c}>{c}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Select value={feeSemesterFilter} onValueChange={setFeeSemesterFilter}>
                      <SelectTrigger className="w-[130px] h-8 text-xs rounded-xl"><SelectValue placeholder="All Semesters" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All Semesters</SelectItem>
                        {Array.from(new Set(
                          studentFees
                            .filter((f: any) => feeCourseFilter === 'all' || f.class_name?.toLowerCase().includes(feeCourseFilter.toLowerCase()))
                            .map((f: any) => f.term_label)
                            .filter(Boolean) as string[]
                        )).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).map((sem) => (
                          <SelectItem key={sem} value={sem}>{sem}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Select value={feeStatusFilter} onValueChange={setFeeStatusFilter}>
                      <SelectTrigger className="w-[130px] h-8 text-xs rounded-xl"><SelectValue placeholder="All Status" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All Status</SelectItem>
                        <SelectItem value="paid">Paid</SelectItem>
                        <SelectItem value="partially_paid">Partially Paid</SelectItem>
                        <SelectItem value="pending">Pending</SelectItem>
                        <SelectItem value="overdue">Overdue</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </div>

              {/* Student Fees Table */}
              <div className="w-full max-w-full bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-2xs">
                <div className="w-full overflow-x-auto">
                  <table className="w-full table-auto text-xs text-left">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px] font-bold">
                      <tr>
                        <th className="p-3 min-w-[140px]">Student &amp; ID</th>
                        <th className="p-3 min-w-[160px]">Program / Semester</th>
                        <th className="p-3 whitespace-nowrap text-right">Total Invoiced</th>
                        <th className="p-3 whitespace-nowrap text-right">Paid Amount</th>
                        <th className="p-3 whitespace-nowrap text-right">Balance Due</th>
                        <th className="p-3 whitespace-nowrap">Due Date</th>
                        <th className="p-3 whitespace-nowrap">Status</th>
                        <th className="p-3 text-right whitespace-nowrap">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredFees.length === 0 ? (
                        <tr>
                          <td colSpan={8} className="p-8 text-center text-slate-400">
                            No student fee records found matching your filters.
                          </td>
                        </tr>
                      ) : (
                        filteredFees.map((fee) => {
                          const matchedStudent = students.find((s: any) =>
                            (fee.student_id && s.id === fee.student_id) ||
                            (fee.student_record_id && s.student_record_id === fee.student_record_id)
                          );
                          const displayId = fee.student_code || matchedStudent?.student_id || matchedStudent?.roll_number || '—';

                          return (
                            <tr key={fee.id} className="hover:bg-slate-50/50">
                              <td className="p-3 min-w-0 max-w-[200px]">
                                <div className="font-bold text-slate-900 break-words">{fee.student_name}</div>
                                <div className="text-[10px] text-slate-400 font-mono break-all">{displayId}</div>
                              </td>
                              <td className="p-3 min-w-0 max-w-[240px] text-slate-700 font-medium break-words">
                                {fee.class_name}
                                {fee.description && <div className="text-[10px] text-slate-500 font-normal break-words">{fee.description}{fee.term_label ? ` · ${fee.term_label}` : ''}</div>}
                              </td>
                              <td className="p-3 font-semibold text-slate-800 text-right whitespace-nowrap font-mono">
                                ₹{(Number(fee.total_due) + Number(fee.paid_amount)).toLocaleString('en-IN')}
                              </td>
                              <td className="p-3 font-bold text-emerald-600 text-right whitespace-nowrap font-mono">
                                ₹{Number(fee.paid_amount).toLocaleString('en-IN')}
                              </td>
                              <td className="p-3 font-bold text-rose-600 text-right whitespace-nowrap font-mono">
                                ₹{Number(fee.total_due).toLocaleString('en-IN')}
                              </td>
                              <td className="p-3 text-slate-500 font-mono text-[11px] whitespace-nowrap">
                                {fee.due_date}
                              </td>
                              <td className="p-3 whitespace-nowrap">
                                <Badge
                                  variant={
                                    fee.status === 'paid' ? 'default' :
                                      fee.status === 'overdue' ? 'destructive' :
                                        fee.status === 'partially_paid' ? 'outline' : 'secondary'
                                  }
                                  className={`text-[10px] font-bold capitalize ${fee.status === 'paid' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' :
                                    fee.status === 'partially_paid' ? 'bg-amber-50 text-amber-700 border-amber-200' :
                                      fee.status === 'waived' || fee.status === 'cancelled' ? 'bg-zinc-100 text-zinc-600 border-zinc-200' : ''
                                    }`}
                                >
                                  {fee.status?.replace('_', ' ')}
                                </Badge>
                              </td>
                              <td className="p-3 text-right">
                                <div className="flex flex-wrap items-center justify-end gap-1.5">
                                  {fee.status !== 'paid' && fee.status !== 'cancelled' && fee.status !== 'waived' && Number(fee.total_due) > 0 && (
                                    <>
                                      <Button
                                        size="sm"
                                        className="h-7 text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-lg"
                                        onClick={() => openCollectDialog({
                                          student_id: fee.student_id || '',
                                          student_record_id: fee.student_record_id || '',
                                          student_name: fee.student_name,
                                          student_fee_id: fee.id,
                                          amount: String(fee.total_due),
                                        })}
                                      >
                                        Collect
                                      </Button>
                                      <Button
                                        size="sm"
                                        variant="outline"
                                        className="h-7 text-xs text-amber-600 border-amber-200 hover:bg-amber-50 rounded-lg"
                                        onClick={() => handleSendReminder(fee)}
                                      >
                                        <Bell className="w-3 h-3 mr-1" /> Remind
                                      </Button>
                                      {canConfigureFees && (
                                        <Button size="sm" variant="outline" className="h-7 text-xs rounded-lg" onClick={() => setAdjustFee(fee)}>
                                          Adjust
                                        </Button>
                                      )}
                                    </>
                                  )}

                                  {Number(fee.paid_amount) > 0 && (
                                    <Button
                                      size="sm"
                                      className="h-7 text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-lg"
                                      onClick={() => openCollectDialog({
                                        student_id: fee.student_id || '',
                                        student_record_id: fee.student_record_id || '',
                                        student_code: (fee as any).student_code || '',
                                        student_name: fee.student_name,
                                        student_fee_id: fee.id,
                                        amount: String(fee.total_due),
                                      })}
                                    >
                                      <RotateCcw className="w-3 h-3 mr-1" /> Refund
                                    </Button>
                                  )}

                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    className="h-7 text-xs"
                                    onClick={() => {
                                      const existingReceipt = receipts.find(r => (r as any).student_fee_id === fee.id);
                                      if (existingReceipt) {
                                        setSelectedReceipt(existingReceipt);
                                        setReceiptModalOpen(true);
                                      } else {
                                        toast({
                                          title: 'No official receipt issued yet',
                                          description: Number(fee.paid_amount) > 0
                                            ? 'Check the Receipts & Audit tab for payment receipts.'
                                            : 'Record a payment first to issue an official receipt.',
                                        });
                                      }
                                    }}
                                  >
                                    <Receipt className="w-3.5 h-3.5" />
                                  </Button>
                                </div>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* 3. FEE STRUCTURES TAB */}
      {activeFinanceTab === 'structures' && canConfigureFees && (
        <FeeSetup />
      )}

      {/* 4. EXPENSES TAB */}
      {activeFinanceTab === 'expenses' && (
        <MiscExpensesModule />
      )}

      {/* 5. SCHOLARSHIPS TAB */}
      {activeFinanceTab === 'scholarships' && (
        <ScholarshipManager />
      )}

      {/* 6. RECEIPTS & AUDIT TAB */}
      {activeFinanceTab === 'receipts' && (
        <div className="space-y-4">
          <div className="bg-white p-4 border border-slate-200 rounded-2xl shadow-2xs flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Official Institutional Receipts Ledger</h3>
              <p className="text-xs text-slate-500">Verifiable fee receipts with cryptographic QR tokens and timestamp audit records</p>
            </div>
            <Button size="sm" variant="outline" onClick={handleExportCSV} className="h-8 text-xs">
              <Download className="w-3.5 h-3.5 mr-1.5" /> Export Receipts CSV
            </Button>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-2xs">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px] font-bold">
                  <tr>
                    <th className="p-3">Receipt No</th>
                    <th className="p-3">Student Name</th>
                    <th className="p-3">Course / Dept</th>
                    <th className="p-3">Payment Mode</th>
                    <th className="p-3">Amount Paid</th>
                    <th className="p-3">Payment Date</th>
                    <th className="p-3">QR Token</th>
                    <th className="p-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {receipts.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="p-8 text-center text-slate-400">
                        No receipts issued yet. When payments are recorded, official receipts will appear here.
                      </td>
                    </tr>
                  ) : (
                    receipts.map((r) => (
                      <tr key={r.id} className="hover:bg-slate-50/50">
                        <td className="p-3 font-mono font-bold text-[#1D61E7]">
                          {r.receipt_number}
                        </td>
                        <td className="p-3">
                          <div className="font-bold text-slate-900">{r.student_name}</div>
                          <div className="text-[10px] text-slate-400 font-mono">{r.roll_number}</div>
                        </td>
                        <td className="p-3 text-slate-600">{r.department}</td>
                        <td className="p-3">
                          <Badge variant="outline" className="text-[10px] font-bold">
                            {r.payment_mode}
                          </Badge>
                        </td>
                        <td className="p-3 font-extrabold text-emerald-600">
                          ₹{Number(r.amount_paid).toLocaleString('en-IN')}
                        </td>
                        <td className="p-3 text-slate-500 font-mono text-[11px]">
                          {new Date(r.payment_date).toLocaleDateString('en-IN')}
                        </td>
                        <td className="p-3 font-mono text-[10px] text-slate-400">
                          {r.qr_verification_token?.slice(0, 14)}...
                        </td>
                        <td className="p-3 text-right">
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-xs font-semibold"
                            onClick={() => {
                              setSelectedReceipt(r);
                              setReceiptModalOpen(true);
                            }}
                          >
                            <Printer className="w-3.5 h-3.5 mr-1 text-[#1D61E7]" /> View & Print
                          </Button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* 7. FINANCIAL REPORTS TAB */}
      {activeFinanceTab === 'reports' && (
        <div className="space-y-6">
          <div className="bg-white p-5 border border-slate-200 rounded-2xl shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-slate-900">Financial Reports & Institutional Analytics</h3>
              <p className="text-xs text-slate-500">Program-wise revenue recovery, defaulters list, and budget statements</p>
            </div>
            <div className="flex items-center space-x-2">
              <Button size="sm" variant="outline" onClick={() => window.print()} className="h-8 text-xs">
                <Printer className="w-3.5 h-3.5 mr-1.5" /> Print Statement
              </Button>
              <Button size="sm" onClick={handleExportCSV} className="h-8 text-xs font-bold bg-[#1D61E7] text-white">
                <Download className="w-3.5 h-3.5 mr-1.5" /> Export Full Report
              </Button>
            </div>
          </div>

          {/* Program-wise Collection Recovery Matrix */}
          <Card className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-bold text-slate-900">Program-Wise Fee Recovery Matrix</CardTitle>
              <CardDescription className="text-xs">Breakdown of collections and outstanding dues across official paramedical programs</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px] font-bold">
                    <tr>
                      <th className="p-3">Academic Program</th>
                      <th className="p-3">Tracked Accounts</th>
                      <th className="p-3">Total Invoiced</th>
                      <th className="p-3">Amount Realized</th>
                      <th className="p-3">Outstanding Dues</th>
                      <th className="p-3">Recovery %</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {Array.from(
                      new Set([
                        ...students.map((s) => s.department).filter(Boolean) as string[],
                        ...studentFees.map((f: any) => f.class_name).filter(Boolean) as string[],
                      ])
                    )
                      .sort()
                      .map((courseName) => {
                        const courseFees = studentFees.filter(f => f.class_name?.toLowerCase().includes(courseName.toLowerCase()));
                        const cInvoiced = courseFees.reduce((sum, f) => sum + Number(f.total_due) + Number(f.paid_amount), 0);
                        const cPaid = courseFees.reduce((sum, f) => sum + Number(f.paid_amount), 0);
                        const cDue = courseFees.reduce((sum, f) => sum + Number(f.total_due), 0);
                        const cPct = cInvoiced > 0 ? Math.round((cPaid / cInvoiced) * 100) : 100;

                        return (
                          <tr key={courseName} className="hover:bg-slate-50/50">
                            <td className="p-3 font-bold text-slate-900">{courseName}</td>
                            <td className="p-3 text-slate-600 font-semibold">{courseFees.length}</td>
                            <td className="p-3 font-semibold text-slate-800">₹{cInvoiced.toLocaleString('en-IN')}</td>
                            <td className="p-3 font-bold text-emerald-600">₹{cPaid.toLocaleString('en-IN')}</td>
                            <td className="p-3 font-bold text-rose-600">₹{cDue.toLocaleString('en-IN')}</td>
                            <td className="p-3">
                              <div className="flex items-center space-x-2">
                                <Progress value={cPct} className="w-16 h-2" />
                                <span className="font-bold text-slate-700">{cPct}%</span>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {activeFinanceTab === 'hr_payroll' && (
        <CorporateTreasuryPanel
          ledger={hrFundLedger}
          payrollRuns={payrollRuns}
          transfers={corporateTransfers}
          gatewayStatus={gatewayStatus}
          onOpenAllocate={openAllocateDialog}
          onRefresh={() => void loadFinanceData()}
        />
      )}

      {/* Collect Fee Payment Dialog */}
      <Dialog open={collectPaymentOpen} onOpenChange={setCollectPaymentOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2">
              <CreditCard className="w-5 h-5 text-emerald-600" />
              Record Student Fee Payment
            </DialogTitle>
            <DialogDescription className="text-xs">
              Record fee collection via Cash, UPI, Card, Net Banking or Cheque
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleRecordPayment} className="space-y-3.5 text-xs">
            <div>
              <Label className="text-xs font-bold">Select Enrolled Student *</Label>
              <StudentRecordSearch
                key={paymentForm.student_record_id || paymentForm.student_id || 'none'}
                selectedLabel={paymentForm.student_name || undefined}
                onSelect={(st) => {
                  const matchingOpen = st
                    ? studentFees.filter((f: any) =>
                      f.status !== 'paid' &&
                      f.status !== 'cancelled' &&
                      f.status !== 'waived' &&
                      Number(f.total_due) > 0 &&
                      ((st.id && (f.student_record_id === st.id || f.student_id === st.id)) ||
                        (st.user_id && f.student_id === st.user_id) ||
                        (st.student_id && f.student_code === st.student_id)))
                    : [];
                  const autoFee: any = matchingOpen.length === 1 ? matchingOpen[0] : null;
                  setPaymentForm(prev => ({
                    ...prev,
                    student_id: st?.user_id || '',
                    student_record_id: st?.id || '',
                    student_code: st?.student_id || '',
                    student_name: st?.name || '',
                    student_fee_id: autoFee ? autoFee.id : '',
                    amount: autoFee ? String(autoFee.total_due) : '',
                  }));
                }}
                placeholder="Search by student ID or name…"
              />
            </div>
            <div>
              <Label className="text-xs font-bold">Invoice *</Label>
              <Select
                value={paymentForm.student_fee_id}
                onValueChange={(id) => {
                  const f: any = openFeesForPayment.find((x: any) => x.id === id);
                  setPaymentForm(prev => ({ ...prev, student_fee_id: id, amount: f ? String(f.total_due) : prev.amount }));
                }}
                disabled={(!paymentForm.student_id && !paymentForm.student_record_id) || openFeesForPayment.length === 0}
              >
                <SelectTrigger className="h-8 text-xs mt-1">
                  <SelectValue placeholder={
                    (!paymentForm.student_id && !paymentForm.student_record_id) ? 'Select a student first'
                      : openFeesForPayment.length === 0 ? 'No outstanding invoices' : 'Select invoice'
                  } />
                </SelectTrigger>
                <SelectContent>
                  {openFeesForPayment.map((f: any) => (
                    <SelectItem key={f.id} value={f.id}>
                      {f.class_name || 'Fee'} · due ₹{Number(f.total_due).toLocaleString('en-IN')}
                      {f.due_date ? ` · by ${f.due_date}` : ''}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {(paymentForm.student_id || paymentForm.student_record_id) && openFeesForPayment.length === 0 && (
                <p className="text-[11px] text-slate-500 mt-1">This student has nothing outstanding. Issue an invoice first.</p>
              )}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs font-bold">Amount (INR) *</Label>
                <Input
                  type="number"
                  min="1"
                  max={selectedPaymentFee ? Number(selectedPaymentFee.total_due) : undefined}
                  step="0.01"
                  placeholder="e.g. 25000"
                  value={paymentForm.amount}
                  onChange={(e) => setPaymentForm({ ...paymentForm, amount: e.target.value })}
                  className="h-8 text-xs mt-1"
                  required
                />
                {selectedPaymentFee && (
                  <p className="text-[11px] text-slate-500 mt-1">
                    Outstanding: ₹{Number(selectedPaymentFee.total_due).toLocaleString('en-IN')}
                  </p>
                )}
              </div>
              <div>
                <Label className="text-xs font-bold">Payment Method</Label>
                <Select
                  value={paymentForm.payment_method}
                  onValueChange={(val) => setPaymentForm({ ...paymentForm, payment_method: val })}
                >
                  <SelectTrigger className="h-8 text-xs mt-1"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Cash">Cash (accounts desk)</SelectItem>
                    <SelectItem value="UPI">UPI</SelectItem>
                    <SelectItem value="Card">Debit / Credit card</SelectItem>
                    <SelectItem value="Bank_Transfer">Bank transfer (NEFT / RTGS / IMPS)</SelectItem>
                    <SelectItem value="Cheque">Cheque / Demand draft</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div>
              <Label className="text-xs font-bold">
                Transaction / cheque reference{REFERENCE_REQUIRED.includes(paymentForm.payment_method) ? ' *' : ' (optional)'}
              </Label>
              <Input
                placeholder="UPI ref, card approval code, UTR or cheque no."
                value={paymentForm.reference}
                onChange={(e) => setPaymentForm({ ...paymentForm, reference: e.target.value })}
                className="h-8 text-xs mt-1"
                maxLength={64}
              />
            </div>
            <div>
              <Label className="text-xs font-bold">Remarks (optional)</Label>
              <Input
                placeholder="Shown on the ledger entry"
                value={paymentForm.notes}
                onChange={(e) => setPaymentForm({ ...paymentForm, notes: e.target.value })}
                className="h-8 text-xs mt-1"
                maxLength={200}
              />
            </div>
            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setCollectPaymentOpen(false)} className="h-8 text-xs">Cancel</Button>
              <Button type="submit" size="sm" disabled={submitting || !paymentForm.student_fee_id} className="h-8 text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white">
                {submitting ? <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" /> : null}
                Confirm Payment & Issue Receipt
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <FeeAdjustDialog fee={adjustFee} onOpenChange={(o) => { if (!o) setAdjustFee(null); }} onDone={loadFinanceData} />

      {/* Issue Fee Invoice Dialog */}
      <Dialog open={addFeeInvoiceOpen} onOpenChange={setAddFeeInvoiceOpen}>
        <DialogContent className="max-w-lg p-6">
          <DialogHeader className="pb-2 border-b">
            <DialogTitle className="text-base font-bold flex items-center gap-2 text-[#0B2340]">
              <Plus className="w-5 h-5 text-[#1E56A0]" />
              Issue Student Fee Invoice
            </DialogTitle>
            <DialogDescription className="text-xs">
              Generate academic fee demand for a specific enrolled student
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateFeeInvoice} className="space-y-4 pt-2 text-xs">
            <div className="space-y-1.5">
              <Label className="block text-xs font-semibold text-slate-800">Select Enrolled Student *</Label>
              <StudentSearchSelect
                value={newInvoice.student_id}
                onSelect={(st: any) => {
                  const existingDue = st
                    ? studentFees
                      .filter((f: any) => f.student_id === st.id || (st.student_record_id && f.student_record_id === st.student_record_id))
                      .reduce((s, f: any) => s + Number(f.total_due || 0), 0)
                    : 0;
                  setNewInvoice(prev => ({
                    ...prev,
                    student_id: st?.id || '',
                    student_record_id: st?.student_record_id || '',
                    student_name: st?.name || '',
                    class_name: st?.class_name || st?.department || prev.class_name,
                    total_due: existingDue > 0 ? String(existingDue) : prev.total_due,
                  }));
                }}
                placeholder="Search by Student ID or Name..."
              />
              {newInvoice.student_name && (
                <div className="mt-1.5 text-xs text-slate-600 bg-[#F7F4EE] px-3 py-2 rounded-lg border border-[#7EB5E4]/40">
                  <span className="font-semibold text-[#0B2340]">{newInvoice.student_name}</span>
                  {newInvoice.class_name ? ` • ${newInvoice.class_name}` : ''}
                </div>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label className="block text-xs font-semibold text-slate-800">Total Due (INR) *</Label>
                <Input
                  type="number"
                  min="1"
                  value={newInvoice.total_due}
                  onChange={(e) => setNewInvoice({ ...newInvoice, total_due: e.target.value })}
                  placeholder="Enter amount"
                  className="h-9 text-xs"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label className="block text-xs font-semibold text-slate-800">Due Date</Label>
                <Input
                  type="date"
                  value={newInvoice.due_date}
                  onChange={(e) => setNewInvoice({ ...newInvoice, due_date: e.target.value })}
                  className="h-9 text-xs"
                  required
                />
              </div>
            </div>
            <DialogFooter className="pt-3 border-t gap-2 sm:justify-end">
              <Button type="button" variant="outline" size="sm" onClick={() => setAddFeeInvoiceOpen(false)} className="h-9 text-xs px-4">Cancel</Button>
              <Button type="submit" size="sm" disabled={submitting || !newInvoice.student_name} className="h-9 text-xs font-semibold px-4 bg-[#0B2340] hover:bg-[#1E56A0] text-white">
                {submitting ? <Loader2 className="w-3.5 h-3.5 animate-spin mr-1.5" /> : null}
                Generate Invoice
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Process Refund Dialog */}
      <Dialog open={refundDialogOpen} onOpenChange={setRefundDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2">
              <RotateCcw className="w-5 h-5 text-rose-600" />
              Process Student Fee Refund
            </DialogTitle>
            <DialogDescription className="text-xs">
              Issue an authorized fee refund and record corresponding financial ledger entries
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleProcessRefund} className="space-y-3.5 text-xs">
            <div className="p-3 bg-slate-50 border rounded-xl space-y-1">
              <div className="font-bold text-slate-800">Student: {refundForm.student_name}</div>
              <div className="text-slate-500">Student ID: {refundForm.student_id}</div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs font-bold">Refund Amount (INR) *</Label>
                <Input
                  type="number"
                  min="1"
                  value={refundForm.amount}
                  onChange={(e) => setRefundForm({ ...refundForm, amount: e.target.value })}
                  className="h-8 text-xs mt-1"
                  required
                />
              </div>
              <div>
                <Label className="text-xs font-bold">Disbursement Mode</Label>
                <Select
                  value={refundForm.payment_method}
                  onValueChange={(val) => setRefundForm({ ...refundForm, payment_method: val })}
                >
                  <SelectTrigger className="h-8 text-xs mt-1"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Bank Transfer">Bank Transfer / NEFT</SelectItem>
                    <SelectItem value="UPI">UPI Return</SelectItem>
                    <SelectItem value="Cheque">Cheque Refund</SelectItem>
                    <SelectItem value="Cash">Cash Return</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div>
              <Label className="text-xs font-bold">Reason for Refund *</Label>
              <Input
                value={refundForm.reason}
                onChange={(e) => setRefundForm({ ...refundForm, reason: e.target.value })}
                placeholder="e.g. Scholarship waiver adjustment / Duplicate payment"
                className="h-8 text-xs mt-1"
                required
              />
            </div>
            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setRefundDialogOpen(false)} className="h-8 text-xs">Cancel</Button>
              <Button type="submit" size="sm" disabled={submitting || !refundForm.amount} className="h-8 text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white">
                {submitting ? <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" /> : null}
                Authorize Refund
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Disburse Payroll Dialog */}
      <Dialog open={payrollDialogOpen} onOpenChange={setPayrollDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2">
              <Users className="w-5 h-5 text-blue-600" />
              Disburse Monthly Staff Payroll
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleDisbursePayroll} className="space-y-3.5 text-xs">
            <div>
              <Label className="text-xs font-bold">Staff Department</Label>
              <Select
                value={payrollForm.department}
                onValueChange={(val) => setPayrollForm({ ...payrollForm, department: val })}
              >
                <SelectTrigger className="h-8 text-xs mt-1"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="Teaching Faculty">Teaching Faculty</SelectItem>
                  <SelectItem value="Administrative Staff">Administrative Staff</SelectItem>
                  <SelectItem value="Support Staff & Transport Drivers">Support Staff & Transport Drivers</SelectItem>
                  <SelectItem value="Guest Lecturers">Guest & Clinical Faculty</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs font-bold">Staff Count</Label>
                <Input
                  type="number"
                  min="1"
                  placeholder="Enter staff count"
                  value={payrollForm.employees}
                  onChange={(e) => setPayrollForm({ ...payrollForm, employees: e.target.value })}
                  className="h-8 text-xs mt-1"
                  required
                />
              </div>
              <div>
                <Label className="text-xs font-bold">Total Amount (INR)</Label>
                <Input
                  type="number"
                  min="1000"
                  placeholder="Enter total amount"
                  value={payrollForm.amount}
                  onChange={(e) => setPayrollForm({ ...payrollForm, amount: e.target.value })}
                  className="h-8 text-xs mt-1"
                  required
                />
              </div>
            </div>
            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setPayrollDialogOpen(false)} className="h-8 text-xs">Cancel</Button>
              <Button type="submit" size="sm" disabled={submitting} className="h-8 text-xs font-bold bg-[#1D61E7] text-white">
                {submitting ? <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" /> : null}
                Authorize & Disburse
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Allocate HR Payroll Funds Dialog */}
      <Dialog open={allocateFundsOpen} onOpenChange={setAllocateFundsOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2">
              <Wallet className="w-5 h-5 text-indigo-600" />
              Transfer Funds: Institution A/C → HR Payroll A/C
            </DialogTitle>
            <DialogDescription className="text-xs">
              Transfer exact approved payroll funds from Institution Bank Account to {hrFundLedger?.accountName || 'HR Payroll Operations A/C'} ({hrFundLedger?.accountNumber || 'HR-PAY-001'}).
            </DialogDescription>
          </DialogHeader>
          {(() => {
            const submittedReq = hrRequirements.find((r) => r.status === 'Submitted');
            const approvedRuns = payrollRuns.filter((r) => r.status === 'Approved');
            const approvedTotal = submittedReq?.totalRequired ?? approvedRuns.reduce((s, r) => s + Number(r.total_net_disbursed || 0), 0);
            const shortfall = Math.max(0, Math.round((approvedTotal - (hrFundLedger?.availableBalance ?? 0)) * 100) / 100);
            if (!submittedReq && approvedRuns.length === 0) return null;
            return (
              <div className="rounded-lg border border-indigo-200 bg-indigo-50/70 p-2.5 text-xs space-y-1">
                <div className="flex items-center justify-between font-semibold text-indigo-950">
                  <span>
                    {submittedReq
                      ? `HR Submitted Requirement (${submittedReq.monthYear} · ${submittedReq.employeeCount} staff)`
                      : `HR Approved Payroll Requirement (${approvedRuns.length} run)`}
                  </span>
                  <span className="font-mono">₹{approvedTotal.toLocaleString('en-IN')}</span>
                </div>
                <div className="flex items-center justify-between text-[11px] text-indigo-800">
                  <span>Current HR A/C Balance: ₹{(hrFundLedger?.availableBalance ?? 0).toLocaleString('en-IN')}</span>
                  {shortfall > 0 && (
                    <button
                      type="button"
                      className="underline font-semibold text-indigo-700"
                      onClick={() => setAllocForm((p) => ({ ...p, amount: String(shortfall) }))}
                    >
                      Fill Shortfall (₹{shortfall.toLocaleString('en-IN')})
                    </button>
                  )}
                </div>
              </div>
            );
          })()}
          <form onSubmit={handleAllocateHRFunds} className="space-y-3 text-xs">
            <div className="space-y-1">
              <Label>Allocation Amount (₹) *</Label>
              <Input
                type="number"
                min="1"
                step="0.01"
                required
                placeholder="e.g. 500000"
                value={allocForm.amount}
                onChange={(e) => setAllocForm({ ...allocForm, amount: e.target.value })}
                className="h-8 text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label>Bank Transfer / Sanction Reference *</Label>
              <Input
                required
                minLength={3}
                placeholder="e.g. FIN-HR-2026-12"
                value={allocForm.reference}
                onChange={(e) => setAllocForm({ ...allocForm, reference: e.target.value })}
                className="h-8 text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label>Remarks</Label>
              <Input
                placeholder="Monthly payroll allocation"
                value={allocForm.remarks}
                onChange={(e) => setAllocForm({ ...allocForm, remarks: e.target.value })}
                className="h-8 text-xs"
              />
            </div>
            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setAllocateFundsOpen(false)} className="h-8 text-xs">
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={submitting} className="h-8 text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white">
                {submitting ? <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" /> : null}
                Confirm Fund Allocation
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Official Verifiable Receipt Modal */}
      <FeeReceiptModal
        open={receiptModalOpen}
        onOpenChange={setReceiptModalOpen}
        receipt={selectedReceipt}
      />
    </div>
  );
}
