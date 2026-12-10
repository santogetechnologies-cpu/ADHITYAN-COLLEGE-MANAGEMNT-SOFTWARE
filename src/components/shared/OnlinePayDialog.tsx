import { useEffect, useMemo, useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { CheckCircle2, CreditCard, Download, Landmark, Loader2, Printer, Smartphone, Wallet } from 'lucide-react';
import { payOnline } from '@/lib/onlinePay';
import { db } from '@/services/supabase/database';
import { useToast } from '@/hooks/use-toast';
import type { FeeReceipt, StudentFee } from '@/types/database.types';
import { FeeReceiptModal } from '@/components/shared/FeeReceiptModal';

const inr = (n: number) => `₹${n.toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;

type PaymentMethod = 'UPI' | 'Card' | 'NetBanking' | 'Wallet';

export interface PaymentSuccessDetails {
  amount: number;
  paymentId?: string;
  orderId?: string;
  receiptNumber?: string;
  method: string;
  date: string;
  items: { label: string; semester?: string; amount: number }[];
  receipt?: FeeReceipt;
}

/** Pay outstanding fees online or via verified test/demo flow. */
export function OnlinePayDialog({
  open,
  onOpenChange,
  fees,
  studentName,
  onPaid,
  onPaymentSuccess,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  fees: StudentFee[];
  studentName?: string;
  onPaid: () => void;
  onPaymentSuccess?: (details: PaymentSuccessDetails) => void;
}) {
  const { toast } = useToast();
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [sel, setSel] = useState<Record<string, string>>({});
  const [method, setMethod] = useState<PaymentMethod>('UPI');
  const [busy, setBusy] = useState(false);
  const [receiptModalOpen, setReceiptModalOpen] = useState(false);
  const [generatedReceipt, setGeneratedReceipt] = useState<FeeReceipt | null>(null);
  const [paidConfirmation, setPaidConfirmation] = useState<{
    amount: number;
    paymentId?: string;
    orderId?: string;
    receiptNumber?: string;
    method: string;
    date: string;
    items: { label: string; semester?: string; amount: number }[];
  } | null>(null);

  const due = useMemo(
    () => fees.filter((f) => Number(f.total_due) > 0 && !['cancelled', 'waived', 'paid'].includes(f.status)),
    [fees]
  );

  useEffect(() => {
    if (!open) {
      setPaidConfirmation(null);
      return;
    }
    db.getInstitutionalSettings()
      .then((s: any) => setEnabled(s?.online_payments_enabled === true))
      .catch(() => setEnabled(false));
    setSel(Object.fromEntries(due.map((f) => [f.id, String(f.total_due)])));
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const picked = due.filter((f) => sel[f.id] !== undefined && sel[f.id] !== '');
  const total = picked.reduce((s, f) => s + (Number(sel[f.id]) || 0), 0);
  const toggle = (f: StudentFee, on: boolean) =>
    setSel((s) => {
      const n = { ...s };
      if (on) n[f.id] = String(f.total_due);
      else delete n[f.id];
      return n;
    });

  const pay = async () => {
    const items = picked.map((f) => ({ student_fee_id: f.id, amount: Number(sel[f.id]) }));
    if (items.some((i) => !(i.amount > 0))) {
      return toast({ title: 'Enter an amount above zero for each selected fee', variant: 'destructive' });
    }
    if (picked.some((f) => Number(sel[f.id]) > Number(f.total_due))) {
      return toast({ title: "An amount is more than that fee's balance", variant: 'destructive' });
    }

    setBusy(true);
    try {
      if (enabled) {
        const r = await payOnline({ items }, studentName ? `Fees for ${studentName}` : 'Fees');
        if (r.status === 'paid') {
          toast({ title: 'Payment received', description: 'Your receipt is in the receipt list.' });
          setPaidConfirmation({
            amount: total,
            paymentId: (r as any).paymentId,
            orderId: (r as any).orderId,
            receiptNumber: (r as any).receiptNumber,
            method,
            date: new Date().toLocaleString('en-IN'),
            items: picked.map((f) => ({
              label: (f as any).description || 'Semester Fee',
              semester: (f as any).term_label || undefined,
              amount: Number(sel[f.id]),
            })),
          });
          onPaid();
        } else if (r.status === 'pending') {
          toast({ title: 'Payment is being confirmed', description: r.message });
          onPaid();
          onOpenChange(false);
        } else if (r.status === 'failed') {
          toast({ title: 'Payment failed', description: r.message, variant: 'destructive' });
        }
      } else {
        // Demo / Test Payment Flow backed by real Supabase recordFeePayment
        let lastReceiptNo = `RCPT-${Date.now().toString().slice(-6)}`;
        const txnId = `TXN-${method.toUpperCase()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
        const mappedMethod: 'Cash' | 'UPI' | 'Card' | 'Bank_Transfer' | 'Cheque' | 'Online_Gateway' =
          method === 'NetBanking' ? 'Bank_Transfer' : method === 'Wallet' ? 'Online_Gateway' : method;

        for (const f of picked) {
          const amt = Number(sel[f.id]);
          const res = await db.recordFeePayment({
            studentId: (f as any).student_id || (f as any).student_record_id || '',
            studentName: studentName || (f as any).student_name || 'Student',
            amount: amt,
            paymentMethod: mappedMethod,
            studentFeeId: f.id,
            reference: txnId,
            idempotencyKey: `${f.id}-${txnId}`,
          });
          if (!res.success) {
            throw new Error(res.error || 'Payment could not be saved to the database.');
          }
          if (res.receipt?.receipt_number) lastReceiptNo = res.receipt.receipt_number;
        }
        toast({ title: 'Payment Successful', description: `Receipt ${lastReceiptNo} generated.` });
        const receiptObj: FeeReceipt = {
          id: txnId,
          receipt_number: lastReceiptNo,
          student_id: (picked[0] as any)?.student_id || '',
          student_name: studentName || (picked[0] as any)?.student_name || 'Student',
          roll_number: (picked[0] as any)?.student_code || '',
          department: (picked[0] as any)?.class_name || '',
          payment_mode: method,
          amount_paid: total,
          payment_date: new Date().toISOString(),
          qr_verification_token: txnId,
        } as FeeReceipt;
        const details: PaymentSuccessDetails = {
          amount: total,
          paymentId: txnId,
          receiptNumber: lastReceiptNo,
          method,
          date: new Date().toLocaleString('en-IN'),
          items: picked.map((f) => ({
            label: (f as any).description || 'Semester Fee',
            semester: (f as any).term_label || undefined,
            amount: Number(sel[f.id]),
          })),
          receipt: receiptObj,
        };
        onPaid();
        if (onPaymentSuccess) {
          onOpenChange(false);
          onPaymentSuccess(details);
        } else {
          setPaidConfirmation(details);
          setGeneratedReceipt(receiptObj);
        }
      }
    } catch (e: any) {
      toast({ title: 'Payment failed', description: e?.message || 'Could not process payment', variant: 'destructive' });
    } finally {
      setBusy(false);
    }
  };

  const methods: { id: PaymentMethod; label: string; icon: any }[] = [
    { id: 'UPI', label: 'UPI (GPay / PhonePe)', icon: Smartphone },
    { id: 'Card', label: 'Debit / Credit Card', icon: CreditCard },
    { id: 'NetBanking', label: 'Net Banking', icon: Landmark },
    { id: 'Wallet', label: 'Wallet / Other', icon: Wallet },
  ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{paidConfirmation ? 'Payment Receipt' : 'Pay Fees Online'}</DialogTitle>
          <DialogDescription>{studentName ? `For ${studentName}` : 'Outstanding fees'}</DialogDescription>
        </DialogHeader>

        {paidConfirmation ? (
          <div className="space-y-4 py-2">
            <div className="flex flex-col items-center text-center gap-2 p-4 rounded-xl bg-emerald-50 border border-emerald-200">
              <CheckCircle2 className="w-10 h-10 text-emerald-600" />
              <div className="text-lg font-bold text-emerald-900">Payment Successful</div>
              <div className="text-2xl font-extrabold text-emerald-700">{inr(paidConfirmation.amount)}</div>
              <div className="text-xs text-emerald-700">{paidConfirmation.date}</div>
            </div>
            <div className="space-y-1.5 text-xs bg-slate-50 p-3 rounded-xl border">
              {paidConfirmation.paymentId && (
                <div className="flex justify-between">
                  <span className="text-slate-500">Transaction ID</span>
                  <span className="font-mono font-semibold">{paidConfirmation.paymentId}</span>
                </div>
              )}
              {paidConfirmation.orderId && (
                <div className="flex justify-between">
                  <span className="text-slate-500">Order ID</span>
                  <span className="font-mono">{paidConfirmation.orderId}</span>
                </div>
              )}
              {paidConfirmation.receiptNumber && (
                <div className="flex justify-between">
                  <span className="text-slate-500">Receipt No</span>
                  <span className="font-mono font-semibold text-[#1D61E7]">{paidConfirmation.receiptNumber}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-slate-500">Payment Method</span>
                <span className="font-semibold">{paidConfirmation.method}</span>
              </div>
              <div className="pt-2 border-t space-y-1">
                {paidConfirmation.items.map((it, idx) => (
                  <div key={idx} className="flex justify-between">
                    <span>
                      {it.label}
                      {it.semester ? ` (${it.semester})` : ''}
                    </span>
                    <span className="font-semibold">{inr(it.amount)}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : enabled === null ? (
          <div className="flex justify-center py-6">
            <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
          </div>
        ) : due.length === 0 ? (
          <p className="text-sm text-muted-foreground py-4">Nothing is due.</p>
        ) : (
          <div className="space-y-4">
            <div className="space-y-2 max-h-56 overflow-y-auto">
              {due.map((f) => (
                <div key={f.id} className="flex items-center gap-3 p-2.5 border rounded-xl">
                  <Checkbox checked={sel[f.id] !== undefined} onCheckedChange={(c) => toggle(f, c === true)} />
                  <div className="flex-1 text-sm">
                    <div className="font-medium">{(f as any).description || 'Semester Fee'}</div>
                    <div className="text-xs text-muted-foreground">
                      {(f as any).term_label ? `${(f as any).term_label} • ` : ''}Due {f.due_date} • Balance {inr(Number(f.total_due))}
                    </div>
                  </div>
                  <Input
                    className="w-28 text-right font-mono h-8 text-xs"
                    type="number"
                    min="1"
                    max={f.total_due}
                    disabled={sel[f.id] === undefined}
                    value={sel[f.id] ?? ''}
                    onChange={(e) => setSel((s) => ({ ...s, [f.id]: e.target.value }))}
                  />
                </div>
              ))}
            </div>

            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-600">Select Payment Method</div>
              <div className="grid grid-cols-2 gap-2">
                {methods.map((m) => {
                  const Icon = m.icon;
                  const active = method === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setMethod(m.id)}
                      className={`flex items-center gap-2 p-2.5 rounded-xl border text-xs font-semibold transition-all ${
                        active
                          ? 'border-[#1D61E7] bg-blue-50 text-[#1D61E7]'
                          : 'border-slate-200 hover:bg-slate-50 text-slate-700'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{m.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        <DialogFooter className="items-center">
          {!paidConfirmation && due.length > 0 && (
            <span className="mr-auto text-sm">
              Total <b>{inr(total)}</b>
            </span>
          )}
          {paidConfirmation && generatedReceipt && (
            <div className="mr-auto flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setReceiptModalOpen(true)}
                className="text-xs"
              >
                <Printer className="w-3.5 h-3.5 mr-1.5" /> View Receipt
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={() => setReceiptModalOpen(true)}
                className="text-xs bg-emerald-600 hover:bg-emerald-700 text-white"
              >
                <Download className="w-3.5 h-3.5 mr-1.5" /> Download Receipt
              </Button>
            </div>
          )}
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Close
          </Button>
          {!paidConfirmation && due.length > 0 && (
            <Button onClick={pay} disabled={busy || total <= 0} className="bg-[#1D61E7] hover:bg-blue-700 text-white">
              {busy ? 'Processing…' : 'Submit Payment'}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
      {generatedReceipt && (
        <FeeReceiptModal
          receipt={generatedReceipt}
          open={receiptModalOpen}
          onOpenChange={setReceiptModalOpen}
        />
      )}
    </Dialog>
  );
}
