import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  Award,
  CheckCircle2,
  Clock,
  CreditCard,
  Download,
  GraduationCap,
  Loader2,
  Printer,
  Receipt,
  RefreshCw,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { db } from '@/services/supabase/database';
import { useRealtimeSubscription } from '@/hooks/useRealtimeSubscription';
import { StudentFee, FeeReceipt, Scholarship, ScholarshipApplication } from '@/types/database.types';
import { FeeReceiptModal } from '@/components/shared/FeeReceiptModal';
import { OnlinePayDialog, type PaymentSuccessDetails } from '@/components/shared/OnlinePayDialog';
import { useToast } from '@/hooks/use-toast';

const inr = (n: number) => `₹${Number(n || 0).toLocaleString('en-IN')}`;

export function StudentFeesTab() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [fees, setFees] = useState<StudentFee[]>([]);
  const [receipts, setReceipts] = useState<FeeReceipt[]>([]);
  const [scholarships, setScholarships] = useState<Scholarship[]>([]);
  const [myApplications, setMyApplications] = useState<ScholarshipApplication[]>([]);
  const [loading, setLoading] = useState(true);

  // Payment & Receipt Modals
  const [payModalOpen, setPayModalOpen] = useState(false);
  const [payFeesSubset, setPayFeesSubset] = useState<StudentFee[] | null>(null);
  const [paymentSuccess, setPaymentSuccess] = useState<PaymentSuccessDetails | null>(null);
  const [selectedReceipt, setSelectedReceipt] = useState<FeeReceipt | null>(null);
  const [receiptModalOpen, setReceiptModalOpen] = useState(false);

  // Scholarship Modal
  const [scholarshipModalOpen, setScholarshipModalOpen] = useState(false);
  const [selectedScholarshipId, setSelectedScholarshipId] = useState('');
  const [requestedAmount, setRequestedAmount] = useState<number | string>('');
  const [remarks, setRemarks] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    if (!user?.id) return;
    setLoading(true);
    try {
      const [fData, rData, sData, appData] = await Promise.all([
        db.getStudentFees(user.id),
        db.getFeeReceipts(user.id),
        db.getScholarships(),
        db.getScholarshipApplications(user.id),
      ]);
      setFees(fData || []);
      setReceipts(rData || []);
      setScholarships(sData || []);
      setMyApplications(appData || []);
    } catch (err) {
      console.error('Failed to load student fees data:', err);
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useRealtimeSubscription({ table: 'student_fees', onChange: loadData, onReconnect: loadData });
  useRealtimeSubscription({ table: 'fee_receipts', onChange: loadData, onReconnect: loadData });
  useRealtimeSubscription({ table: 'scholarship_applications', onChange: loadData, onReconnect: loadData });

  // Overall Summary
  const summary = useMemo(() => {
    const originalTotal = fees.reduce(
      (acc, f: any) =>
        acc + Number(f.original_amount ?? (Number(f.total_due ?? 0) + Number(f.paid_amount ?? 0) + Number(f.waived_amount ?? 0))),
      0
    );
    const totalDiscount = fees.reduce((acc, f: any) => acc + Number(f.waived_amount ?? 0), 0);
    const totalPaid = fees.reduce((acc, f: any) => acc + Number(f.paid_amount ?? 0), 0);
    const totalBalance = fees.reduce((acc, f: any) => acc + Number(f.total_due ?? 0), 0);
    const finalPayable = Math.max(0, originalTotal - totalDiscount);
    return { originalTotal, totalDiscount, finalPayable, totalPaid, totalBalance };
  }, [fees]);

  // Group fees by Semester (term_label)
  const semesterGroups = useMemo(() => {
    const map = new Map<string, StudentFee[]>();
    fees.forEach((f: any) => {
      const label = f.term_label || `Semester ${user?.current_semester || 1}`;
      if (!map.has(label)) map.set(label, []);
      map.get(label)!.push(f);
    });
    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }))
      .map(([semesterLabel, items]) => {
        const original = items.reduce(
          (s, f: any) =>
            s + Number(f.original_amount ?? (Number(f.total_due ?? 0) + Number(f.paid_amount ?? 0) + Number(f.waived_amount ?? 0))),
          0
        );
        const discount = items.reduce((s, f: any) => s + Number(f.waived_amount ?? 0), 0);
        const paid = items.reduce((s, f: any) => s + Number(f.paid_amount ?? 0), 0);
        const balance = items.reduce((s, f: any) => s + Number(f.total_due ?? 0), 0);
        const finalPayable = Math.max(0, original - discount);
        const status: 'Paid' | 'Partially Paid' | 'Pending' =
          balance <= 0 ? 'Paid' : paid > 0 ? 'Partially Paid' : 'Pending';
        return { semesterLabel, items, original, discount, finalPayable, paid, balance, status };
      });
  }, [fees, user?.current_semester]);

  const handleSelectScholarship = (id: string) => {
    setSelectedScholarshipId(id);
    const chosen = scholarships.find((s) => s.id === id);
    if (!chosen) return;
    if (chosen.discount_type === 'Percentage') {
      const base = summary.totalBalance > 0 ? summary.totalBalance : summary.originalTotal;
      setRequestedAmount(base > 0 ? Math.round((base * Number(chosen.discount_value)) / 100) : 0);
    } else {
      setRequestedAmount(Number(chosen.discount_value) || 0);
    }
  };

  const handleApplyScholarship = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.id || !selectedScholarshipId) {
      toast({ title: 'Select a scholarship', variant: 'destructive' });
      return;
    }
    const chosen = scholarships.find((s) => s.id === selectedScholarshipId);
    if (!chosen) return;
    const parsedAmount = Number(requestedAmount);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      toast({ title: 'Invalid Amount', description: 'Enter a valid concession amount greater than 0.', variant: 'destructive' });
      return;
    }
    const dup = myApplications.find((a) => a.scholarship_id === chosen.id && !['Rejected', 'Cancelled'].includes(a.status));
    if (dup) {
      toast({ title: 'Already applied', description: `You already have a ${dup.status} application for ${chosen.scholarship_name}.`, variant: 'destructive' });
      return;
    }

    setIsSubmitting(true);
    try {
      const app = await db.submitScholarshipApplication({
        student_id: user.id,
        student_name: user.name || 'Student',
        roll_number: user.roll_number || user.student_id || '—',
        department: user.department || 'Department',
        scholarship_id: chosen.id,
        scholarship_name: chosen.scholarship_name,
        academic_year: `${new Date().getFullYear()}-${new Date().getFullYear() + 1}`,
        requested_amount: parsedAmount,
        sanctioned_amount: 0,
        remarks: remarks || 'Academic merit & eligibility criteria met.',
        status: 'Submitted',
      });
      if (app) {
        toast({ title: 'Application Submitted', description: 'Your scholarship request has been routed to Accounts & Principal.' });
        setScholarshipModalOpen(false);
        setSelectedScholarshipId('');
        setRequestedAmount('');
        setRemarks('');
        loadData();
      }
    } catch (err: any) {
      toast({ title: 'Submission Failed', description: err?.message || 'Could not submit scholarship application.', variant: 'destructive' });
    } finally {
      setIsSubmitting(false);
    }
  };

  if (loading) {
    if (paymentSuccess) {
    return (
      <div className="max-w-2xl mx-auto py-6 space-y-6">
        <Card className="rounded-2xl border-emerald-200 shadow-sm overflow-hidden">
          <div className="bg-emerald-50 border-b border-emerald-200 p-6 text-center space-y-2">
            <CheckCircle2 className="w-12 h-12 text-emerald-600 mx-auto" />
            <h2 className="text-xl font-bold text-emerald-900">Payment Successful</h2>
            <div className="text-3xl font-extrabold text-emerald-700 font-mono">{inr(paymentSuccess.amount)}</div>
            <p className="text-xs text-emerald-700">{paymentSuccess.date}</p>
          </div>
          <CardContent className="p-6 space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3 bg-slate-50 p-4 rounded-xl border">
              <div>
                <div className="text-slate-400">Student Name</div>
                <div className="font-bold text-slate-900">{user?.name || 'Student'}</div>
              </div>
              <div>
                <div className="text-slate-400">Student ID</div>
                <div className="font-mono font-semibold text-slate-900">{user?.student_id || user?.roll_number || '—'}</div>
              </div>
              <div>
                <div className="text-slate-400">Transaction ID</div>
                <div className="font-mono font-semibold text-slate-900">{paymentSuccess.paymentId || '—'}</div>
              </div>
              <div>
                <div className="text-slate-400">Receipt No</div>
                <div className="font-mono font-bold text-[#1D61E7]">{paymentSuccess.receiptNumber || '—'}</div>
              </div>
            </div>

            <div className="space-y-2">
              <div className="font-semibold text-slate-700">Paid Items</div>
              <div className="border rounded-xl divide-y">
                {paymentSuccess.items.map((it, idx) => (
                  <div key={idx} className="flex items-center justify-between p-3">
                    <div>
                      <div className="font-semibold text-slate-900">{it.label}</div>
                      {it.semester && <div className="text-[11px] text-slate-400">{it.semester}</div>}
                    </div>
                    <div className="font-mono font-bold text-slate-900">{inr(it.amount)}</div>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              <Button variant="outline" size="sm" onClick={() => setPaymentSuccess(null)}>
                Back to Fees &amp; Payments
              </Button>
              {paymentSuccess.receipt && (
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setSelectedReceipt(paymentSuccess.receipt!);
                      setReceiptModalOpen(true);
                    }}
                  >
                    <Printer className="w-3.5 h-3.5 mr-1.5" /> View Receipt
                  </Button>
                  <Button
                    size="sm"
                    className="bg-emerald-600 hover:bg-emerald-700 text-white"
                    onClick={() => {
                      setSelectedReceipt(paymentSuccess.receipt!);
                      setReceiptModalOpen(true);
                    }}
                  >
                    <Download className="w-3.5 h-3.5 mr-1.5" /> Download Receipt
                  </Button>
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        {selectedReceipt && (
          <FeeReceiptModal
            receipt={selectedReceipt}
            open={receiptModalOpen}
            onOpenChange={(o) => {
              if (!o) {
                setReceiptModalOpen(false);
                setSelectedReceipt(null);
                setPaymentSuccess(null);
              }
            }}
          />
        )}
      </div>
    );
  }

  return (
      <div className="flex items-center justify-center py-16 text-muted-foreground">
        <Loader2 className="w-6 h-6 animate-spin mr-2" /> Loading your fee ledger...
      </div>
    );
  }

  if (paymentSuccess) {
    return (
      <div className="max-w-2xl mx-auto py-6 space-y-6">
        <Card className="rounded-2xl border-emerald-200 shadow-sm overflow-hidden">
          <div className="bg-emerald-50 border-b border-emerald-200 p-6 text-center space-y-2">
            <CheckCircle2 className="w-12 h-12 text-emerald-600 mx-auto" />
            <h2 className="text-xl font-bold text-emerald-900">Payment Successful</h2>
            <div className="text-3xl font-extrabold text-emerald-700 font-mono">{inr(paymentSuccess.amount)}</div>
            <p className="text-xs text-emerald-700">{paymentSuccess.date}</p>
          </div>
          <CardContent className="p-6 space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3 bg-slate-50 p-4 rounded-xl border">
              <div>
                <div className="text-slate-400">Student Name</div>
                <div className="font-bold text-slate-900">{user?.name || 'Student'}</div>
              </div>
              <div>
                <div className="text-slate-400">Student ID</div>
                <div className="font-mono font-semibold text-slate-900">{user?.student_id || user?.roll_number || '—'}</div>
              </div>
              <div>
                <div className="text-slate-400">Transaction ID</div>
                <div className="font-mono font-semibold text-slate-900">{paymentSuccess.paymentId || '—'}</div>
              </div>
              <div>
                <div className="text-slate-400">Receipt No</div>
                <div className="font-mono font-bold text-[#1D61E7]">{paymentSuccess.receiptNumber || '—'}</div>
              </div>
            </div>

            <div className="space-y-2">
              <div className="font-semibold text-slate-700">Paid Items</div>
              <div className="border rounded-xl divide-y">
                {paymentSuccess.items.map((it, idx) => (
                  <div key={idx} className="flex items-center justify-between p-3">
                    <div>
                      <div className="font-semibold text-slate-900">{it.label}</div>
                      {it.semester && <div className="text-[11px] text-slate-400">{it.semester}</div>}
                    </div>
                    <div className="font-mono font-bold text-slate-900">{inr(it.amount)}</div>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              <Button variant="outline" size="sm" onClick={() => setPaymentSuccess(null)}>
                Back to Fees &amp; Payments
              </Button>
              {paymentSuccess.receipt && (
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setSelectedReceipt(paymentSuccess.receipt!);
                      setReceiptModalOpen(true);
                    }}
                  >
                    <Printer className="w-3.5 h-3.5 mr-1.5" /> View Receipt
                  </Button>
                  <Button
                    size="sm"
                    className="bg-emerald-600 hover:bg-emerald-700 text-white"
                    onClick={() => {
                      setSelectedReceipt(paymentSuccess.receipt!);
                      setReceiptModalOpen(true);
                    }}
                  >
                    <Download className="w-3.5 h-3.5 mr-1.5" /> Download Receipt
                  </Button>
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        {selectedReceipt && (
          <FeeReceiptModal
            receipt={selectedReceipt}
            open={receiptModalOpen}
            onOpenChange={(o) => {
              if (!o) {
                setReceiptModalOpen(false);
                setSelectedReceipt(null);
                setPaymentSuccess(null);
              }
            }}
          />
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-5 border border-slate-200 rounded-2xl shadow-2xs">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-blue-50 text-[#1D61E7] flex items-center justify-center">
            <GraduationCap className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900">Fees &amp; Online Payments</h3>
            <p className="text-xs text-slate-500">
              {user?.department || 'Department'} • Semester {user?.current_semester || 1}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="outline" onClick={() => setScholarshipModalOpen(true)} className="h-9 text-xs">
            <Award className="w-3.5 h-3.5 mr-1.5 text-purple-600" /> Apply for Scholarship
          </Button>
          <Button size="sm" variant="outline" onClick={loadData} className="h-9 text-xs">
            <RefreshCw className="w-3.5 h-3.5 mr-1.5" /> Refresh
          </Button>
        </div>
      </div>

      {/* Overall Fee Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <Card className="rounded-2xl border-slate-200">
          <CardContent className="p-4">
            <div className="text-xs text-slate-500">Total Fees</div>
            <div className="text-xl font-bold text-slate-900 font-mono mt-1">{inr(summary.originalTotal)}</div>
          </CardContent>
        </Card>
        <Card className="rounded-2xl border-purple-200 bg-purple-50/40">
          <CardContent className="p-4">
            <div className="text-xs text-purple-700">Discount / Scholarship</div>
            <div className="text-xl font-bold text-purple-700 font-mono mt-1">-{inr(summary.totalDiscount)}</div>
          </CardContent>
        </Card>
        <Card className="rounded-2xl border-blue-200 bg-blue-50/40">
          <CardContent className="p-4">
            <div className="text-xs text-blue-700">Final Payable</div>
            <div className="text-xl font-bold text-blue-900 font-mono mt-1">{inr(summary.finalPayable)}</div>
          </CardContent>
        </Card>
        <Card className="rounded-2xl border-emerald-200 bg-emerald-50/40">
          <CardContent className="p-4">
            <div className="text-xs text-emerald-700">Amount Paid</div>
            <div className="text-xl font-bold text-emerald-700 font-mono mt-1">{inr(summary.totalPaid)}</div>
          </CardContent>
        </Card>
        <Card className="rounded-2xl border-amber-200 bg-amber-50/40">
          <CardContent className="p-4">
            <div className="text-xs text-amber-700">Outstanding Balance</div>
            <div className="text-xl font-bold text-amber-700 font-mono mt-1">{inr(summary.totalBalance)}</div>
          </CardContent>
        </Card>
      </div>

      {/* Semester-wise Fee Cards */}
      <div className="space-y-4">
        <h4 className="text-sm font-bold text-slate-900">Semester-wise Fee Breakdown</h4>
        {semesterGroups.length === 0 ? (
          <Card className="rounded-2xl">
            <CardContent className="p-8 text-center text-sm text-muted-foreground">
              No semester fees have been allocated to your account yet.
            </CardContent>
          </Card>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {semesterGroups.map((grp) => (
              <Card key={grp.semesterLabel} className="rounded-2xl border-slate-200 shadow-2xs flex flex-col">
                <CardHeader className="pb-3 border-b bg-slate-50/60 rounded-t-2xl flex flex-row items-center justify-between">
                  <div>
                    <CardTitle className="text-base font-bold">{grp.semesterLabel}</CardTitle>
                    <CardDescription className="text-xs">{grp.items.length} fee item(s)</CardDescription>
                  </div>
                  {grp.status === 'Paid' ? (
                    <Badge className="bg-emerald-100 text-emerald-700 hover:bg-emerald-100">
                      <CheckCircle2 className="w-3 h-3 mr-1" /> Paid
                    </Badge>
                  ) : grp.status === 'Partially Paid' ? (
                    <Badge className="bg-blue-100 text-blue-700 hover:bg-blue-100">Partially Paid</Badge>
                  ) : (
                    <Badge className="bg-amber-100 text-amber-700 hover:bg-amber-100">
                      <Clock className="w-3 h-3 mr-1" /> Pending
                    </Badge>
                  )}
                </CardHeader>
                <CardContent className="p-4 space-y-4 flex-1 flex flex-col justify-between">
                  <div className="space-y-2 text-xs">
                    {grp.items.map((f: any) => (
                      <div key={f.id} className="flex items-center justify-between py-1.5 border-b border-dashed last:border-0">
                        <div>
                          <div className="font-semibold text-slate-800">{f.description || 'Semester Fee'}</div>
                          <div className="text-[11px] text-slate-400">Due {f.due_date}</div>
                        </div>
                        <div className="text-right font-mono">
                          <div className="font-semibold text-slate-900">
                            {inr(f.original_amount ?? Number(f.total_due ?? 0) + Number(f.paid_amount ?? 0) + Number(f.waived_amount ?? 0))}
                          </div>
                          {Number(f.waived_amount ?? 0) > 0 && (
                            <div className="text-[10px] text-purple-600">-{inr(f.waived_amount)} disc.</div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="space-y-3 pt-2 border-t">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs text-center bg-slate-50 p-2.5 rounded-xl">
                      <div>
                        <div className="text-slate-400 text-[10px]">Original</div>
                        <div className="font-bold font-mono">{inr(grp.original)}</div>
                      </div>
                      <div>
                        <div className="text-purple-600 text-[10px]">Discount</div>
                        <div className="font-bold font-mono text-purple-700">-{inr(grp.discount)}</div>
                      </div>
                      <div>
                        <div className="text-emerald-600 text-[10px]">Paid</div>
                        <div className="font-bold font-mono text-emerald-700">{inr(grp.paid)}</div>
                      </div>
                      <div>
                        <div className="text-amber-600 text-[10px]">Balance</div>
                        <div className="font-bold font-mono text-amber-700">{inr(grp.balance)}</div>
                      </div>
                    </div>

                    <Button
                      onClick={() => {
                        setPayFeesSubset(grp.items);
                        setPayModalOpen(true);
                      }}
                      disabled={grp.balance <= 0}
                      className="w-full h-9 text-xs font-bold bg-[#1D61E7] hover:bg-blue-700 text-white"
                    >
                      <CreditCard className="w-3.5 h-3.5 mr-1.5" />
                      {grp.balance > 0 ? `Pay Now (${inr(grp.balance)})` : 'Fully Paid'}
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>

      {/* Approved Scholarships & Applications */}
      {myApplications.length > 0 && (
        <Card className="rounded-2xl border-slate-200">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-bold flex items-center gap-2">
              <Award className="w-4 h-4 text-purple-600" /> My Scholarship Applications
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {myApplications.map((app) => (
              <div key={app.id} className="flex items-center justify-between p-2.5 rounded-xl border bg-slate-50/50">
                <div>
                  <div className="font-semibold text-slate-900">{app.scholarship_name}</div>
                  <div className="text-[11px] text-slate-500">
                    Requested: {inr(app.requested_amount)}
                    {app.sanctioned_amount ? ` • Sanctioned: ${inr(app.sanctioned_amount)}` : ''}
                  </div>
                </div>
                <Badge variant="outline">{app.status}</Badge>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Payment History & Receipts */}
      <Card className="rounded-2xl border-slate-200">
        <CardHeader className="pb-3 border-b">
          <CardTitle className="text-base font-bold flex items-center gap-2">
            <Receipt className="w-4 h-4 text-[#1D61E7]" /> Payment History &amp; Official Receipts
          </CardTitle>
          <CardDescription className="text-xs">
            All verified online and desk payments with downloadable QR receipts
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          {receipts.length === 0 ? (
            <div className="p-8 text-center text-sm text-muted-foreground">No payments recorded yet.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 border-b text-slate-500 uppercase text-[10px] font-bold">
                  <tr>
                    <th className="p-3">Receipt / Txn ID</th>
                    <th className="p-3">Date</th>
                    <th className="p-3">Mode</th>
                    <th className="p-3 text-right">Amount Paid</th>
                    <th className="p-3">Status</th>
                    <th className="p-3 text-right">Receipt</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {receipts.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50/50">
                      <td className="p-3 font-mono font-bold text-[#1D61E7]">{r.receipt_number}</td>
                      <td className="p-3 text-slate-600">{new Date(r.payment_date).toLocaleDateString('en-IN')}</td>
                      <td className="p-3">
                        <Badge variant="outline" className="text-[10px]">{r.payment_mode}</Badge>
                      </td>
                      <td className="p-3 text-right font-mono font-bold text-emerald-600">{inr(r.amount_paid)}</td>
                      <td className="p-3">
                        <Badge className="bg-emerald-100 text-emerald-700 hover:bg-emerald-100 text-[10px]">Paid</Badge>
                      </td>
                      <td className="p-3 text-right">
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 text-xs"
                          onClick={() => {
                            setSelectedReceipt(r);
                            setReceiptModalOpen(true);
                          }}
                        >
                          <Printer className="w-3 h-3 mr-1" /> <Download className="w-3 h-3 mr-1" /> Receipt
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Online Pay Dialog */}
      <OnlinePayDialog
        open={payModalOpen}
        onOpenChange={(o) => {
          setPayModalOpen(o);
          if (!o) setPayFeesSubset(null);
        }}
        fees={payFeesSubset || fees}
        studentName={user?.name}
        onPaid={loadData}
        onPaymentSuccess={(details) => setPaymentSuccess(details)}
      />

      {/* Receipt Viewer Modal */}
      {selectedReceipt && (
        <FeeReceiptModal
          receipt={selectedReceipt}
          open={receiptModalOpen}
          onOpenChange={(o) => {
            if (!o) {
              setReceiptModalOpen(false);
              setSelectedReceipt(null);
            }
          }}
        />
      )}

      {/* Apply for Scholarship Modal */}
      <Dialog open={scholarshipModalOpen} onOpenChange={setScholarshipModalOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Apply for Scholarship</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleApplyScholarship} className="space-y-3 text-xs">
            <div>
              <Label className="text-xs">Scholarship Scheme</Label>
              <Select value={selectedScholarshipId} onValueChange={handleSelectScholarship}>
                <SelectTrigger className="h-9 text-xs mt-1">
                  <SelectValue placeholder="Select a scholarship" />
                </SelectTrigger>
                <SelectContent>
                  {scholarships.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.scholarship_name} ({s.discount_type === 'Percentage' ? `${s.discount_value}%` : inr(s.discount_value)})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs">Requested Amount (₹)</Label>
              <Input
                type="number"
                min="1"
                value={requestedAmount}
                onChange={(e) => setRequestedAmount(e.target.value)}
                className="h-9 text-xs mt-1"
              />
            </div>
            <div>
              <Label className="text-xs">Remarks</Label>
              <Input
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="Reason / eligibility details"
                className="h-9 text-xs mt-1"
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" size="sm" onClick={() => setScholarshipModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={isSubmitting}>
                {isSubmitting ? 'Submitting...' : 'Submit Application'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
