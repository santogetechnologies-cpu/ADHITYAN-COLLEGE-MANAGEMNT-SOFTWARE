import { useState, useEffect, useCallback, useMemo } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { CreditCard, CheckCircle, Clock, AlertCircle, Plus, Loader2, Download, Search, History, Receipt } from 'lucide-react';
import { db } from '@/services/supabase/database';
import { useRealtimeSubscription } from '@/hooks/useRealtimeSubscription';
import { useToast } from '@/hooks/use-toast';

interface AdmissionPaymentItem {
  id: string;
  source: string;
  amount: number;
  paymentDate: string | null;
  paymentMode: string;
  reference: string;
  receiptNumber: string | null;
  receipt: any | null;
}

interface AdmissionFeeStudentRecord {
  key: string;
  applicationId: string | null;
  studentRecordId: string | null;
  studentUserId: string | null;
  studentFeeId: string | null;
  studentId: string;
  studentName: string;
  department: string;
  course: string;
  academicYear: string;
  applicationStatus: string;
  totalAdmissionFee: number;
  paidAmount: number;
  balance: number;
  lastPaymentDate: string | null;
  paymentStatus: 'Paid' | 'Partially Paid' | 'Pending';
  payments: AdmissionPaymentItem[];
}

export const AdmissionFees = () => {
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [paidStudents, setPaidStudents] = useState<AdmissionFeeStudentRecord[]>([]);
  const [admittedStudents, setAdmittedStudents] = useState<AdmissionFeeStudentRecord[]>([]);
  const [listSearch, setListSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'Pending' | 'Partially Paid' | 'Paid'>('all');

  // Separate payment modal state
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [studentQuery, setStudentQuery] = useState('');
  const [selectedStudentKey, setSelectedStudentKey] = useState<string>('');
  const [payAmount, setPayAmount] = useState('');
  const [paymentMode, setPaymentMode] = useState('Cash');
  const [paymentDate, setPaymentDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [reference, setReference] = useState('');
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());
  const [submitting, setSubmitting] = useState(false);

  // History & Receipt modal state
  const [historyStudent, setHistoryStudent] = useState<AdmissionFeeStudentRecord | null>(null);
  const [selectedReceipt, setSelectedReceipt] = useState<any | null>(null);

  const loadFees = useCallback(async () => {
    try {
      const res = await db.getAdmissionFeeLedger();
      setPaidStudents(res.paidStudents || []);
      setAdmittedStudents(res.admittedStudents || []);
      setLoadError(null);
    } catch (err: any) {
      setLoadError(err?.message || 'Failed to load admission fee records.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadFees();
    const onSetupUpdated = () => { void loadFees(); };
    window.addEventListener('admission_setup_updated', onSetupUpdated);
    return () => window.removeEventListener('admission_setup_updated', onSetupUpdated);
  }, [loadFees]);

  useRealtimeSubscription({ table: 'admission_fees', onChange: loadFees, onReconnect: loadFees });
  useRealtimeSubscription({ table: 'student_fees', onChange: loadFees, onReconnect: loadFees });
  useRealtimeSubscription({ table: 'fee_receipts', onChange: loadFees, onReconnect: loadFees });

  const selectedAdmitted = useMemo(
    () => admittedStudents.find((s) => s.key === selectedStudentKey) || null,
    [admittedStudents, selectedStudentKey]
  );

  const filteredAdmittedOptions = useMemo(() => {
    const q = studentQuery.trim().toLowerCase();
    const list = admittedStudents.filter((s) => {
      if (!q) return true;
      return (
        s.studentId.toLowerCase().includes(q) ||
        s.studentName.toLowerCase().includes(q) ||
        s.course.toLowerCase().includes(q)
      );
    });
    return list.slice(0, 50);
  }, [admittedStudents, studentQuery]);

  const filteredAdmittedList = useMemo(() => {
    const q = listSearch.trim().toLowerCase();
    return admittedStudents.filter((r) => {
      if (statusFilter !== 'all' && r.paymentStatus !== statusFilter) return false;
      if (!q) return true;
      return (
        r.studentId.toLowerCase().includes(q) ||
        r.studentName.toLowerCase().includes(q) ||
        r.department.toLowerCase().includes(q) ||
        r.course.toLowerCase().includes(q) ||
        r.paymentStatus.toLowerCase().includes(q)
      );
    });
  }, [admittedStudents, listSearch, statusFilter]);

  const openSeparatePayment = (student?: AdmissionFeeStudentRecord) => {
    if (student && student.balance <= 0) {
      toast({
        title: 'Already Paid',
        description: `Admission fee is already fully paid for ${student.studentName} (${student.studentId}).`,
      });
      return;
    }
    setIdempotencyKey(crypto.randomUUID());
    setPaymentDate(new Date().toISOString().slice(0, 10));
    setPaymentMode('Cash');
    setReference('');
    setStudentQuery('');
    if (student) {
      setSelectedStudentKey(student.key);
      setPayAmount(student.balance > 0 ? String(student.balance) : '');
    } else {
      setSelectedStudentKey('');
      setPayAmount('');
    }
    setIsAddOpen(true);
  };

  const handleSelectStudent = (key: string) => {
    const st = admittedStudents.find((s) => s.key === key);
    if (st && st.balance <= 0) {
      toast({
        title: 'Already Paid',
        description: `Admission fee is already fully paid for ${st.studentName} (${st.studentId}).`,
      });
      return;
    }
    setSelectedStudentKey(key);
    if (st) {
      setPayAmount(st.balance > 0 ? String(st.balance) : '');
    }
  };

  const handleRecordPayment = async () => {
    if (!selectedAdmitted) {
      toast({ title: 'Validation Error', description: 'Please select an admitted student by Student ID or Name.', variant: 'destructive' });
      return;
    }
    const parsedAmt = Number(payAmount);
    if (!Number.isFinite(parsedAmt) || parsedAmt <= 0) {
      toast({ title: 'Validation Error', description: 'Enter a valid positive payment amount.', variant: 'destructive' });
      return;
    }
    if (selectedAdmitted.balance <= 0) {
      toast({ title: 'Already Paid', description: 'Admission fee is already fully paid for this student (no pending balance).', variant: 'destructive' });
      return;
    }
    if (parsedAmt > selectedAdmitted.balance) {
      toast({
        title: 'Overpayment Blocked',
        description: `Payment amount cannot exceed pending balance of ₹${selectedAdmitted.balance.toLocaleString('en-IN')}.`,
        variant: 'destructive',
      });
      return;
    }

    setSubmitting(true);
    try {
      const res = await db.recordSeparateAdmissionPayment({
        studentRecordId: selectedAdmitted.studentRecordId,
        applicationId: selectedAdmitted.applicationId,
        studentFeeId: selectedAdmitted.studentFeeId,
        amount: parsedAmt,
        paymentMode,
        paymentDate,
        reference: reference.trim() || undefined,
        idempotencyKey,
      });

      toast({
        title: res.duplicate ? 'Already Recorded' : 'Payment Recorded',
        description: `₹${parsedAmt.toLocaleString('en-IN')} collected for ${selectedAdmitted.studentName} (${selectedAdmitted.studentId}).`,
      });
      setIsAddOpen(false);
      setIdempotencyKey(crypto.randomUUID());
      await loadFees();
      if (res.receipt) {
        setSelectedReceipt(res.receipt);
      }
    } catch (err: any) {
      toast({ title: 'Payment Failed', description: err?.message || 'Could not record payment.', variant: 'destructive' });
    } finally {
      setSubmitting(false);
    }
  };

  const totalCollected = admittedStudents.reduce((sum, f) => sum + Number(f.paidAmount || 0), 0);
  const paidCount = admittedStudents.filter((f) => f.paymentStatus === 'Paid').length;
  const partialCount = admittedStudents.filter((f) => f.paymentStatus === 'Partially Paid').length;
  const totalBalanceDue = admittedStudents.reduce((sum, f) => sum + Number(f.balance || 0), 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-2xl font-semibold">Admission Fee Management</h2>
          <p className="text-muted-foreground text-sm">
            View admission-time and separate admission fee payments synced with Finance Manager
          </p>
        </div>
        <Button onClick={() => openSeparatePayment()} className="flex items-center gap-2">
          <Plus className="w-4 h-4" />
          Record Admission Fee
        </Button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <CardContent className="p-5 text-center">
            <CreditCard className="h-7 w-7 mx-auto text-primary mb-2" />
            <p className="text-2xl font-bold font-mono">₹{totalCollected.toLocaleString('en-IN')}</p>
            <p className="text-xs text-muted-foreground">Total Admission Collected</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-5 text-center">
            <CheckCircle className="h-7 w-7 mx-auto text-green-600 mb-2" />
            <p className="text-2xl font-bold font-mono">{loading ? '…' : paidCount}</p>
            <p className="text-xs text-muted-foreground">Fully Paid Students</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-5 text-center">
            <Clock className="h-7 w-7 mx-auto text-amber-500 mb-2" />
            <p className="text-2xl font-bold font-mono">{loading ? '…' : partialCount}</p>
            <p className="text-xs text-muted-foreground">Partially Paid</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-5 text-center">
            <AlertCircle className="h-7 w-7 mx-auto text-red-600 mb-2" />
            <p className="text-2xl font-bold font-mono">₹{totalBalanceDue.toLocaleString('en-IN')}</p>
            <p className="text-xs text-muted-foreground">Pending Balance Due</p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <CardTitle>Admitted Students — Admission Fee Ledger</CardTitle>
            <CardDescription>
              Displays all admitted students, their configured admission fee, paid amount, and pending balance
            </CardDescription>
          </div>
          <div className="flex flex-col sm:flex-row gap-2 w-full sm:w-auto">
            <Select value={statusFilter} onValueChange={(v: any) => setStatusFilter(v)}>
              <SelectTrigger className="w-full sm:w-40 h-9 text-xs" aria-label="Filter by payment status">
                <SelectValue placeholder="All Statuses" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Admitted ({admittedStudents.length})</SelectItem>
                <SelectItem value="Pending">Pending</SelectItem>
                <SelectItem value="Partially Paid">Partially Paid</SelectItem>
                <SelectItem value="Paid">Paid</SelectItem>
              </SelectContent>
            </Select>
            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 absolute left-3 top-2.5 text-muted-foreground" />
              <Input
                placeholder="Search Student ID, Name, Course..."
                value={listSearch}
                onChange={(e) => setListSearch(e.target.value)}
                className="pl-9 h-9 text-xs"
              />
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {loadError ? (
            <div className="text-center py-8 space-y-2">
              <p className="text-sm text-destructive">{loadError}</p>
              <Button size="sm" variant="outline" onClick={() => { setLoading(true); void loadFees(); }}>Retry</Button>
            </div>
          ) : loading ? (
            <div className="flex justify-center py-10">
              <Loader2 className="h-6 w-6 animate-spin text-primary" />
            </div>
          ) : filteredAdmittedList.length === 0 ? (
            <p className="text-center py-8 text-muted-foreground text-sm">
              No admitted students found matching the selected filters.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Student ID</TableHead>
                    <TableHead>Name</TableHead>
                    <TableHead>Department</TableHead>
                    <TableHead>Course</TableHead>
                    <TableHead>Total Admission Fee</TableHead>
                    <TableHead>Paid Amount</TableHead>
                    <TableHead>Pending Balance</TableHead>
                    <TableHead>Payment Date</TableHead>
                    <TableHead>Payment Status</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredAdmittedList.map((row) => {
                    const isFullyPaid = row.balance <= 0;
                    return (
                      <TableRow key={row.key}>
                        <TableCell>
                          <Badge variant="outline" className="font-mono text-xs bg-primary/5 text-primary border-primary/30">
                            {row.studentId}
                          </Badge>
                        </TableCell>
                        <TableCell className="font-medium text-sm">{row.studentName}</TableCell>
                        <TableCell className="text-xs">{row.department}</TableCell>
                        <TableCell className="text-xs">{row.course}</TableCell>
                        <TableCell className="font-mono text-xs">₹{row.totalAdmissionFee.toLocaleString('en-IN')}</TableCell>
                        <TableCell className="font-mono text-xs font-semibold text-green-700">₹{row.paidAmount.toLocaleString('en-IN')}</TableCell>
                        <TableCell className={`font-mono text-xs font-semibold ${isFullyPaid ? 'text-emerald-700' : 'text-amber-700'}`}>
                          ₹{row.balance.toLocaleString('en-IN')}
                        </TableCell>
                        <TableCell className="text-xs">{row.lastPaymentDate || '—'}</TableCell>
                        <TableCell>
                          <Badge variant={row.paymentStatus === 'Paid' ? 'default' : row.paymentStatus === 'Partially Paid' ? 'secondary' : 'outline'}>
                            {row.paymentStatus}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex justify-end gap-1.5">
                            <Button variant="outline" size="sm" onClick={() => setHistoryStudent(row)} className="h-7 text-xs">
                              <History className="w-3.5 h-3.5 mr-1" />
                              History
                            </Button>
                            <Button
                              size="sm"
                              variant={isFullyPaid ? 'secondary' : 'default'}
                              disabled={isFullyPaid}
                              onClick={() => openSeparatePayment(row)}
                              className="h-7 text-xs"
                              title={isFullyPaid ? 'Admission fee is already fully paid' : 'Collect pending admission fee balance'}
                            >
                              {isFullyPaid ? 'Paid' : row.paidAmount > 0 ? 'Collect Balance' : 'Collect Fee'}
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Separate Admission Fee Payment Dialog */}
      <Dialog open={isAddOpen} onOpenChange={setIsAddOpen}>
        <DialogContent className="w-[95vw] max-w-xl max-h-[90vh] overflow-y-auto overflow-x-hidden p-4 sm:p-6">
          <DialogHeader className="text-left space-y-1">
            <DialogTitle>Record Separate Admission Fee Payment</DialogTitle>
            <DialogDescription className="text-xs sm:text-sm">
              Select an admitted student by Student ID or Name to collect full or partial admission fee balance
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2 min-w-0">
            <div className="space-y-1.5 min-w-0">
              <Label htmlFor="adm-stu-search" className="block text-sm font-medium">Search & Select Admitted Student *</Label>
              <Input
                id="adm-stu-search"
                placeholder="Type Student ID or Name to filter..."
                value={studentQuery}
                onChange={(e) => setStudentQuery(e.target.value)}
                className="w-full min-w-0"
              />
              <Select value={selectedStudentKey} onValueChange={handleSelectStudent}>
                <SelectTrigger className="w-full min-w-0" aria-label="Select Admitted Student">
                  <SelectValue placeholder="Choose admitted student..." />
                </SelectTrigger>
                <SelectContent className="max-w-[calc(95vw-2rem)]">
                  {filteredAdmittedOptions.length === 0 ? (
                    <SelectItem value="__none__" disabled>No admitted students match</SelectItem>
                  ) : filteredAdmittedOptions.map((s) => (
                    <SelectItem
                      key={s.key}
                      value={s.key}
                      disabled={s.balance <= 0}
                      className="whitespace-normal break-words"
                    >
                      {s.studentId} — {s.studentName} ({s.course}) • {s.balance > 0 ? `Due: ₹${s.balance.toLocaleString('en-IN')}` : 'Fully Paid'}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {selectedAdmitted && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 rounded-lg bg-muted/40 border text-xs">
                <div>
                  <span className="text-muted-foreground block">Configured Admission Fee</span>
                  <strong className="font-mono text-sm">₹{selectedAdmitted.totalAdmissionFee.toLocaleString('en-IN')}</strong>
                </div>
                <div>
                  <span className="text-muted-foreground block">Already Paid</span>
                  <strong className="font-mono text-sm text-green-700">₹{selectedAdmitted.paidAmount.toLocaleString('en-IN')}</strong>
                </div>
                <div>
                  <span className="text-muted-foreground block">Remaining Balance</span>
                  <strong className="font-mono text-sm text-amber-700">₹{selectedAdmitted.balance.toLocaleString('en-IN')}</strong>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 min-w-0">
              <div className="space-y-1.5 min-w-0">
                <Label htmlFor="f-amt" className="block text-sm font-medium">Payment Amount (₹) *</Label>
                <Input
                  id="f-amt"
                  type="number"
                  min="1"
                  max={selectedAdmitted && selectedAdmitted.balance > 0 ? selectedAdmitted.balance : undefined}
                  className="w-full min-w-0 font-mono"
                  placeholder="Enter payment amount"
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                />
              </div>
              <div className="space-y-1.5 min-w-0">
                <Label htmlFor="f-date" className="block text-sm font-medium">Payment Date *</Label>
                <Input
                  id="f-date"
                  type="date"
                  className="w-full min-w-0"
                  value={paymentDate}
                  onChange={(e) => setPaymentDate(e.target.value)}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 min-w-0">
              <div className="space-y-1.5 min-w-0">
                <Label htmlFor="f-method" className="block text-sm font-medium">Payment Method *</Label>
                <Select value={paymentMode} onValueChange={setPaymentMode}>
                  <SelectTrigger id="f-method" className="w-full min-w-0">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Cash">Cash</SelectItem>
                    <SelectItem value="UPI">UPI</SelectItem>
                    <SelectItem value="Card">Debit / Credit Card</SelectItem>
                    <SelectItem value="Bank_Transfer">Bank Transfer</SelectItem>
                    <SelectItem value="Cheque">Cheque</SelectItem>
                    <SelectItem value="Online_Gateway">Online Gateway</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5 min-w-0">
                <Label htmlFor="f-ref" className="block text-sm font-medium">Transaction / Reference Details</Label>
                <Input
                  id="f-ref"
                  className="w-full min-w-0"
                  placeholder="UTR, cheque no., or voucher ref"
                  value={reference}
                  onChange={(e) => setReference(e.target.value)}
                />
              </div>
            </div>
          </div>

          <DialogFooter className="flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-3 border-t">
            <Button variant="outline" onClick={() => setIsAddOpen(false)} className="w-full sm:w-auto">
              Cancel
            </Button>
            <Button
              onClick={handleRecordPayment}
              disabled={submitting || !selectedAdmitted || selectedAdmitted.balance <= 0}
              className="w-full sm:w-auto"
            >
              {submitting ? <Loader2 className="w-4 h-4 mr-1.5 animate-spin" /> : null}
              {submitting ? 'Recording...' : 'Record Payment'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Student Payment History Dialog */}
      <Dialog open={!!historyStudent} onOpenChange={(open) => !open && setHistoryStudent(null)}>
        <DialogContent className="w-[95vw] max-w-2xl max-h-[88vh] overflow-y-auto overflow-x-hidden p-4 sm:p-6">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <History className="w-5 h-5 text-primary shrink-0" />
              <span className="truncate">Payment History — {historyStudent?.studentName} ({historyStudent?.studentId})</span>
            </DialogTitle>
            <DialogDescription>
              {historyStudent?.department} • {historyStudent?.course}
            </DialogDescription>
          </DialogHeader>
          {historyStudent && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 rounded-lg bg-muted/40 border text-xs">
                <div><span className="text-muted-foreground block">Total Admission Fee</span><strong className="font-mono">₹{historyStudent.totalAdmissionFee.toLocaleString('en-IN')}</strong></div>
                <div><span className="text-muted-foreground block">Total Paid</span><strong className="font-mono text-green-700">₹{historyStudent.paidAmount.toLocaleString('en-IN')}</strong></div>
                <div><span className="text-muted-foreground block">Balance</span><strong className="font-mono text-amber-700">₹{historyStudent.balance.toLocaleString('en-IN')}</strong></div>
              </div>
              <div className="space-y-2">
                {historyStudent.payments.map((p) => (
                  <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 p-3 border rounded-lg text-xs">
                    <div className="space-y-0.5">
                      <div className="font-semibold flex items-center gap-2">
                        <span>{p.source}</span>
                        {p.receiptNumber && <Badge variant="outline" className="font-mono text-[10px]">{p.receiptNumber}</Badge>}
                      </div>
                      <div className="text-muted-foreground">
                        {p.paymentDate || '—'} • {p.paymentMode} • Ref: {p.reference}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold font-mono text-sm">₹{p.amount.toLocaleString('en-IN')}</span>
                      {p.receipt && (
                        <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => setSelectedReceipt(p.receipt)}>
                          <Receipt className="w-3.5 h-3.5 mr-1" />
                          Receipt
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Official Fee Receipt Dialog */}
      <Dialog open={!!selectedReceipt} onOpenChange={(open) => !open && setSelectedReceipt(null)}>
        <DialogContent className="w-[95vw] max-w-md max-h-[90vh] overflow-y-auto overflow-x-hidden p-4 sm:p-6">
          <DialogHeader className="print:hidden">
            <DialogTitle>Official Admission Fee Receipt</DialogTitle>
            <DialogDescription>Admissions & Finance Desk</DialogDescription>
          </DialogHeader>
          {selectedReceipt && (
            <div id="printable-admission-receipt" className="p-4 border rounded-lg bg-card space-y-2.5 font-mono text-xs print:border-slate-400 print:bg-white">
              <div className="border-b pb-2 flex justify-between">
                <span className="font-bold">{selectedReceipt.receipt_number || `REC-${String(selectedReceipt.id || '').slice(0, 8).toUpperCase()}`}</span>
                <span className="text-muted-foreground">{selectedReceipt.payment_date || new Date().toLocaleDateString('en-IN')}</span>
              </div>
              <div><span className="text-muted-foreground">Student:</span> <span className="font-bold">{selectedReceipt.student_name}</span></div>
              <div><span className="text-muted-foreground">Student ID:</span> <span className="font-bold text-primary">{selectedReceipt.roll_number || '—'}</span></div>
              <div><span className="text-muted-foreground">Course / Dept:</span> {selectedReceipt.department || '—'}</div>
              <div><span className="text-muted-foreground">Fee Type:</span> {selectedReceipt.fee_type || 'Admission Fee'}</div>
              <div><span className="text-muted-foreground">Payment Mode:</span> {selectedReceipt.payment_mode || '—'}</div>
              <div><span className="text-muted-foreground">Reference:</span> {selectedReceipt.transaction_reference || '—'}</div>
              <div className="flex justify-between py-1 border-t">
                <span>Amount Paid:</span>
                <span className="font-bold text-green-600">₹{Number(selectedReceipt.amount_paid || 0).toLocaleString('en-IN')}</span>
              </div>
              <div className="flex justify-between font-bold">
                <span>Balance Remaining:</span>
                <span>₹{Number(selectedReceipt.balance_remaining ?? 0).toLocaleString('en-IN')}</span>
              </div>
            </div>
          )}
          <DialogFooter className="print:hidden">
            <Button variant="outline" onClick={() => setSelectedReceipt(null)}>Close</Button>
            <Button onClick={() => window.print()} className="flex items-center gap-1.5">
              <Download className="w-4 h-4" /> Print Receipt
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};
