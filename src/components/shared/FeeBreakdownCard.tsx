import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { CreditCard } from 'lucide-react';
import type { StudentFee } from '@/types/database.types';

const inr = (n: number) => `₹${Number(n || 0).toLocaleString('en-IN')}`;

export function FeeBreakdownCard({
  fees,
  onPayOnline,
}: {
  fees: StudentFee[];
  onPayOnline: () => void;
}) {
  const originalTotal = fees.reduce(
    (s, f: any) =>
      s + Number(f.original_amount ?? (Number(f.total_due ?? 0) + Number(f.paid_amount ?? 0) + Number(f.waived_amount ?? 0))),
    0
  );
  const discountTotal = fees.reduce((s, f: any) => s + Number(f.waived_amount ?? 0), 0);
  const paidTotal = fees.reduce((s, f: any) => s + Number(f.paid_amount ?? 0), 0);
  const balanceTotal = fees.reduce((s, f: any) => s + Number(f.total_due ?? 0), 0);
  const finalPayable = Math.max(0, originalTotal - discountTotal);

  return (
    <Card className="rounded-2xl border-border shadow-xs">
      <CardHeader className="pb-3 border-b border-border/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <CardTitle className="text-base font-bold">Fee Breakdown &amp; Payable Summary</CardTitle>
          <CardDescription className="text-xs">
            Semester, Exam, Lab, Admission &amp; Other Fees with Discounts &amp; Scholarships
          </CardDescription>
        </div>
        <Button
          onClick={onPayOnline}
          disabled={balanceTotal <= 0}
          className="bg-[#1D61E7] hover:bg-blue-700 text-white font-semibold flex items-center gap-2 h-9 text-xs"
        >
          <CreditCard className="w-4 h-4" /> Pay Fees Online
        </Button>
      </CardHeader>
      <CardContent className="p-4 space-y-4">
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
          <div className="p-3 rounded-xl bg-slate-50 border">
            <div className="text-slate-500">Original Fee</div>
            <div className="text-base font-bold text-slate-900 font-mono">{inr(originalTotal)}</div>
          </div>
          <div className="p-3 rounded-xl bg-purple-50 border border-purple-200">
            <div className="text-purple-700">Discount / Scholarship</div>
            <div className="text-base font-bold text-purple-700 font-mono">-{inr(discountTotal)}</div>
          </div>
          <div className="p-3 rounded-xl bg-blue-50 border border-blue-200">
            <div className="text-blue-700">Final Payable</div>
            <div className="text-base font-bold text-blue-900 font-mono">{inr(finalPayable)}</div>
          </div>
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200">
            <div className="text-emerald-700">Paid Amount</div>
            <div className="text-base font-bold text-emerald-700 font-mono">{inr(paidTotal)}</div>
          </div>
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-200">
            <div className="text-amber-700">Pending Balance</div>
            <div className="text-base font-bold text-amber-700 font-mono">{inr(balanceTotal)}</div>
          </div>
        </div>

        <div className="overflow-x-auto border rounded-xl">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b text-slate-500 uppercase text-[10px] font-bold">
              <tr>
                <th className="p-2.5">Fee Category</th>
                <th className="p-2.5">Semester / Term</th>
                <th className="p-2.5 text-right">Original</th>
                <th className="p-2.5 text-right">Discount / Scholarship</th>
                <th className="p-2.5 text-right">Final Payable</th>
                <th className="p-2.5 text-right">Paid</th>
                <th className="p-2.5 text-right">Balance</th>
                <th className="p-2.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {fees.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-6 text-center text-muted-foreground">
                    No fee items allocated yet.
                  </td>
                </tr>
              ) : (
                fees.map((f: any) => {
                  const orig = Number(
                    f.original_amount ?? (Number(f.total_due ?? 0) + Number(f.paid_amount ?? 0) + Number(f.waived_amount ?? 0))
                  );
                  const disc = Number(f.waived_amount ?? 0);
                  const payable = Math.max(0, orig - disc);
                  const paid = Number(f.paid_amount ?? 0);
                  const bal = Number(f.total_due ?? 0);
                  return (
                    <tr key={f.id} className="hover:bg-slate-50/50">
                      <td className="p-2.5 font-semibold text-slate-900">{f.description || 'Semester Fee'}</td>
                      <td className="p-2.5 text-slate-600">{f.term_label || f.class_name || '—'}</td>
                      <td className="p-2.5 text-right font-mono">{inr(orig)}</td>
                      <td className="p-2.5 text-right font-mono text-purple-700">{disc > 0 ? `-${inr(disc)}` : '—'}</td>
                      <td className="p-2.5 text-right font-mono font-semibold">{inr(payable)}</td>
                      <td className="p-2.5 text-right font-mono text-emerald-600">{inr(paid)}</td>
                      <td className="p-2.5 text-right font-mono font-bold text-amber-600">{inr(bal)}</td>
                      <td className="p-2.5">
                        <Badge variant="outline" className="text-[10px] capitalize">
                          {String(f.status || 'pending').replace('_', ' ')}
                        </Badge>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}
