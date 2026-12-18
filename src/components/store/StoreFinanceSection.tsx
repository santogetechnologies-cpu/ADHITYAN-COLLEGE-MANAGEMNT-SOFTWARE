import { useMemo, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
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
  DollarSign,
  Receipt,
  TrendingDown,
  TrendingUp,
  AlertCircle,
  Package,
  Plus,
  Download,
  Loader2,
  Search,
  CreditCard,
  Building,
} from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import {
  calculateStoreFinanceSummary,
  storeFinanceService,
  type StoreFinanceLedger,
  type StorePurchaseBill,
} from '@/services/storeFinanceService';
import type { StoreOrder, StoreProduct } from '@/types/database.types';

interface StoreFinanceSectionProps {
  ledger: StoreFinanceLedger;
  products: StoreProduct[];
  orders: StoreOrder[];
  vendors: Array<{ id: string; name: string }>;
  onLedgerChange: (next: StoreFinanceLedger) => void;
}

export function StoreFinanceSection({
  ledger,
  products,
  orders,
  vendors,
  onLedgerChange,
}: StoreFinanceSectionProps) {
  const { toast } = useToast();
  const [saving, setSaving] = useState(false);

  // Filters
  const [txTypeFilter, setTxTypeFilter] = useState<string>('all');
  const [txSearch, setTxSearch] = useState('');
  const [billSearch, setBillSearch] = useState('');

  // Dialogs
  const [billDialogOpen, setBillDialogOpen] = useState(false);
  const [txDialogOpen, setTxDialogOpen] = useState(false);
  const [payBillTarget, setPayBillTarget] = useState<StorePurchaseBill | null>(null);

  const [billForm, setBillForm] = useState({
    bill_number: '',
    supplier: '',
    bill_date: new Date().toISOString().slice(0, 10),
    category: 'Inventory Purchase',
    description: '',
    total_amount: '',
    paid_amount: '',
    payment_mode: 'Bank Transfer',
  });

  const [txForm, setTxForm] = useState({
    type: 'Expense' as 'Income' | 'Expense',
    date: new Date().toISOString().slice(0, 10),
    category: 'Store Operations',
    party: '',
    reference: '',
    description: '',
    payment_mode: 'Cash',
    amount: '',
  });

  const [payForm, setPayForm] = useState({
    amount: '',
    payment_date: new Date().toISOString().slice(0, 10),
    payment_mode: 'Bank Transfer',
    reference: '',
    notes: '',
  });

  const summary = useMemo(
    () => calculateStoreFinanceSummary(ledger, products, orders),
    [ledger, products, orders]
  );

  const supplierDues = useMemo(() => {
    const map = new Map<string, { supplier: string; billed: number; paid: number; due: number; openBills: number }>();
    for (const b of ledger.bills) {
      const key = b.supplier || 'Unspecified Supplier';
      const cur = map.get(key) || { supplier: key, billed: 0, paid: 0, due: 0, openBills: 0 };
      cur.billed += Number(b.total_amount || 0);
      cur.paid += Number(b.paid_amount || 0);
      cur.due += Number(b.balance_due || 0);
      if (b.balance_due > 0) cur.openBills += 1;
      map.set(key, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.due - a.due);
  }, [ledger.bills]);

  const filteredBills = useMemo(() => {
    const q = billSearch.trim().toLowerCase();
    return ledger.bills.filter(
      (b) =>
        !q ||
        b.bill_number.toLowerCase().includes(q) ||
        b.supplier.toLowerCase().includes(q) ||
        b.description.toLowerCase().includes(q)
    );
  }, [ledger.bills, billSearch]);

  const filteredTransactions = useMemo(() => {
    const q = txSearch.trim().toLowerCase();
    return ledger.transactions.filter((t) => {
      const typeOk = txTypeFilter === 'all' || t.type === txTypeFilter;
      const searchOk =
        !q ||
        t.party.toLowerCase().includes(q) ||
        t.reference.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q);
      return typeOk && searchOk;
    });
  }, [ledger.transactions, txTypeFilter, txSearch]);

  const handleCreateBill = async (e: React.FormEvent) => {
    e.preventDefault();
    const total = Number(billForm.total_amount);
    const paid = billForm.paid_amount === '' ? 0 : Number(billForm.paid_amount);
    if (!billForm.bill_number.trim() || !billForm.supplier.trim()) {
      toast({ title: 'Validation Error', description: 'Bill number and supplier are required.', variant: 'destructive' });
      return;
    }
    if (!Number.isFinite(total) || total <= 0) {
      toast({ title: 'Validation Error', description: 'Total bill amount must be greater than zero.', variant: 'destructive' });
      return;
    }
    if (!Number.isFinite(paid) || paid < 0 || paid > total) {
      toast({ title: 'Validation Error', description: 'Paid amount must be between ₹0 and total bill amount.', variant: 'destructive' });
      return;
    }
    setSaving(true);
    try {
      const res = await storeFinanceService.addPurchaseBill({
        bill_number: billForm.bill_number,
        supplier: billForm.supplier,
        bill_date: billForm.bill_date,
        category: billForm.category,
        description: billForm.description,
        total_amount: total,
        paid_amount: paid,
        payment_mode: billForm.payment_mode,
      });
      if (!res.success || !res.ledger) {
        toast({ title: 'Could not save bill', description: res.error, variant: 'destructive' });
        return;
      }
      onLedgerChange(res.ledger);
      toast({ title: 'Purchase Bill Recorded', description: `Bill ${billForm.bill_number} saved to Store Finance.` });
      setBillDialogOpen(false);
      setBillForm({
        bill_number: '',
        supplier: '',
        bill_date: new Date().toISOString().slice(0, 10),
        category: 'Inventory Purchase',
        description: '',
        total_amount: '',
        paid_amount: '',
        payment_mode: 'Bank Transfer',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleRecordBillPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payBillTarget) return;
    const amt = Number(payForm.amount);
    if (!Number.isFinite(amt) || amt <= 0) {
      toast({ title: 'Validation Error', description: 'Enter a positive payment amount.', variant: 'destructive' });
      return;
    }
    if (amt > payBillTarget.balance_due) {
      toast({
        title: 'Overpayment Blocked',
        description: `Amount cannot exceed remaining due of ₹${payBillTarget.balance_due.toLocaleString('en-IN')}.`,
        variant: 'destructive',
      });
      return;
    }
    setSaving(true);
    try {
      const res = await storeFinanceService.recordBillPayment({
        bill_id: payBillTarget.id,
        amount: amt,
        payment_date: payForm.payment_date,
        payment_mode: payForm.payment_mode,
        reference: payForm.reference,
        notes: payForm.notes,
      });
      if (!res.success || !res.ledger) {
        toast({ title: 'Payment Failed', description: res.error, variant: 'destructive' });
        return;
      }
      onLedgerChange(res.ledger);
      toast({
        title: 'Supplier Payment Recorded',
        description: `₹${amt.toLocaleString('en-IN')} paid against Bill ${payBillTarget.bill_number}.`,
      });
      setPayBillTarget(null);
    } finally {
      setSaving(false);
    }
  };

  const handleCreateTransaction = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(txForm.amount);
    if (!Number.isFinite(amt) || amt <= 0 || !txForm.description.trim()) {
      toast({ title: 'Validation Error', description: 'Enter description and positive amount.', variant: 'destructive' });
      return;
    }
    setSaving(true);
    try {
      const res = await storeFinanceService.addTransaction({
        date: txForm.date,
        type: txForm.type,
        category: txForm.category,
        party: txForm.party,
        reference: txForm.reference,
        description: txForm.description,
        payment_mode: txForm.payment_mode,
        amount: amt,
      });
      if (!res.success || !res.ledger) {
        toast({ title: 'Failed to Record Entry', description: res.error, variant: 'destructive' });
        return;
      }
      onLedgerChange(res.ledger);
      toast({
        title: `Store ${txForm.type} Recorded`,
        description: `₹${amt.toLocaleString('en-IN')} recorded in Store Financial Ledger.`,
      });
      setTxDialogOpen(false);
      setTxForm({
        type: 'Expense',
        date: new Date().toISOString().slice(0, 10),
        category: 'Store Operations',
        party: '',
        reference: '',
        description: '',
        payment_mode: 'Cash',
        amount: '',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleExportReport = () => {
    const headers = ['Date', 'Type', 'Category', 'Party / Supplier', 'Reference', 'Description', 'Payment Mode', 'Amount (INR)'];
    const rows = ledger.transactions.map((t) => [
      `"${t.date}"`,
      `"${t.type}"`,
      `"${t.category}"`,
      `"${t.party}"`,
      `"${t.reference}"`,
      `"${t.description.replace(/"/g, '""')}"`,
      `"${t.payment_mode}"`,
      t.amount,
    ]);
    const csv = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const a = document.createElement('a');
    a.href = encodeURI(csv);
    a.download = `Store_Financial_Report_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    toast({ title: 'Report Exported', description: 'Store financial ledger CSV downloaded.' });
  };

  return (
    <div className="space-y-6">
      {/* Header Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold tracking-tight">Store Financial Management</h2>
          <p className="text-xs text-muted-foreground">
            Independent store ledger for purchase bills, supplier dues, store expenses, payments &amp; stock valuation
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={handleExportReport} disabled={ledger.transactions.length === 0}>
            <Download className="h-3.5 w-3.5 mr-1.5" /> Export Store Report
          </Button>
          <Button variant="outline" size="sm" onClick={() => setTxDialogOpen(true)}>
            <Plus className="h-3.5 w-3.5 mr-1.5" /> Record Income / Expense
          </Button>
          <Button size="sm" onClick={() => setBillDialogOpen(true)}>
            <Receipt className="h-3.5 w-3.5 mr-1.5" /> Add Purchase Bill
          </Button>
        </div>
      </div>

      {/* Store Financial Overview KPIs */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-1">
            <CardTitle className="text-xs font-medium text-muted-foreground">Total Purchases</CardTitle>
            <Receipt className="h-4 w-4 text-blue-600" />
          </CardHeader>
          <CardContent>
            <div className="text-xl font-bold">₹{summary.totalPurchases.toLocaleString('en-IN')}</div>
            <p className="text-[11px] text-muted-foreground">{ledger.bills.length} purchase bills</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-1">
            <CardTitle className="text-xs font-medium text-muted-foreground">Store Expenses</CardTitle>
            <TrendingDown className="h-4 w-4 text-rose-600" />
          </CardHeader>
          <CardContent>
            <div className="text-xl font-bold text-rose-600">₹{summary.totalExpenses.toLocaleString('en-IN')}</div>
            <p className="text-[11px] text-muted-foreground">
              {ledger.transactions.filter((t) => t.type === 'Expense').length} expense entries
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-1">
            <CardTitle className="text-xs font-medium text-muted-foreground">Payments Made</CardTitle>
            <CreditCard className="h-4 w-4 text-emerald-600" />
          </CardHeader>
          <CardContent>
            <div className="text-xl font-bold text-emerald-600">₹{summary.totalPayments.toLocaleString('en-IN')}</div>
            <p className="text-[11px] text-muted-foreground">Settled with suppliers</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-1">
            <CardTitle className="text-xs font-medium text-muted-foreground">Pending Supplier Dues</CardTitle>
            <AlertCircle className="h-4 w-4 text-amber-600" />
          </CardHeader>
          <CardContent>
            <div className="text-xl font-bold text-amber-600">₹{summary.pendingSupplierDues.toLocaleString('en-IN')}</div>
            <p className="text-[11px] text-muted-foreground">{summary.openBillsCount} open bill(s)</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-1">
            <CardTitle className="text-xs font-medium text-muted-foreground">Stock Value</CardTitle>
            <Package className="h-4 w-4 text-indigo-600" />
          </CardHeader>
          <CardContent>
            <div className="text-xl font-bold text-indigo-600">₹{summary.stockValue.toLocaleString('en-IN')}</div>
            <p className="text-[11px] text-muted-foreground">{products.length} catalog SKUs</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-1">
            <CardTitle className="text-xs font-medium text-muted-foreground">Store Income &amp; Net</CardTitle>
            {summary.netStoreBalance >= 0 ? (
              <TrendingUp className="h-4 w-4 text-emerald-600" />
            ) : (
              <DollarSign className="h-4 w-4 text-slate-600" />
            )}
          </CardHeader>
          <CardContent>
            <div className="text-xl font-bold">₹{summary.storeIncome.toLocaleString('en-IN')}</div>
            <p className="text-[11px] text-muted-foreground">
              Net: ₹{summary.netStoreBalance.toLocaleString('en-IN')}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Purchase Bills & Supplier Dues */}
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <CardTitle className="text-base">Purchase Bills &amp; Payables</CardTitle>
              <CardDescription className="text-xs">Track vendor invoices, partial settlements, and outstanding balances</CardDescription>
            </div>
            <div className="relative w-full sm:w-56">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-muted-foreground" />
              <Input
                placeholder="Search bill # or supplier…"
                value={billSearch}
                onChange={(e) => setBillSearch(e.target.value)}
                className="pl-8 h-8 text-xs"
              />
            </div>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="border-b text-muted-foreground">
                  <th className="py-2 pr-3">Bill #</th>
                  <th className="py-2 pr-3">Supplier</th>
                  <th className="py-2 pr-3">Date</th>
                  <th className="py-2 pr-3 text-right">Total</th>
                  <th className="py-2 pr-3 text-right">Paid</th>
                  <th className="py-2 pr-3 text-right">Due</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {filteredBills.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-muted-foreground">
                      No purchase bills recorded yet. Click "Add Purchase Bill" to log a supplier invoice.
                    </td>
                  </tr>
                ) : (
                  filteredBills.map((b) => (
                    <tr key={b.id}>
                      <td className="py-2.5 pr-3 font-mono font-semibold">{b.bill_number}</td>
                      <td className="py-2.5 pr-3">
                        <div className="font-medium">{b.supplier}</div>
                        {b.description && <div className="text-[11px] text-muted-foreground truncate max-w-[180px]">{b.description}</div>}
                      </td>
                      <td className="py-2.5 pr-3 whitespace-nowrap">{b.bill_date}</td>
                      <td className="py-2.5 pr-3 text-right font-medium">₹{b.total_amount.toLocaleString('en-IN')}</td>
                      <td className="py-2.5 pr-3 text-right text-emerald-600">₹{b.paid_amount.toLocaleString('en-IN')}</td>
                      <td className="py-2.5 pr-3 text-right font-semibold text-amber-600">₹{b.balance_due.toLocaleString('en-IN')}</td>
                      <td className="py-2.5 pr-3">
                        <Badge
                          variant={b.status === 'Paid' ? 'default' : b.status === 'Partial' ? 'secondary' : 'destructive'}
                          className="text-[10px]"
                        >
                          {b.status}
                        </Badge>
                      </td>
                      <td className="py-2.5 text-right">
                        {b.balance_due > 0 ? (
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-[11px]"
                            onClick={() => {
                              setPayBillTarget(b);
                              setPayForm({
                                amount: String(b.balance_due),
                                payment_date: new Date().toISOString().slice(0, 10),
                                payment_mode: 'Bank Transfer',
                                reference: '',
                                notes: '',
                              });
                            }}
                          >
                            Pay Due
                          </Button>
                        ) : (
                          <span className="text-[11px] text-muted-foreground">Settled</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </CardContent>
        </Card>

        {/* Supplier Dues Summary */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <Building className="h-4 w-4 text-muted-foreground" />
              Supplier Outstanding Dues
            </CardTitle>
            <CardDescription className="text-xs">Supplier-wise payable summary</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {supplierDues.length === 0 ? (
              <p className="text-xs text-muted-foreground text-center py-6">No supplier dues tracked yet.</p>
            ) : (
              supplierDues.map((s) => (
                <div key={s.supplier} className="p-3 rounded-lg border space-y-1 text-xs">
                  <div className="flex items-center justify-between font-semibold">
                    <span>{s.supplier}</span>
                    <span className={s.due > 0 ? 'text-amber-600' : 'text-emerald-600'}>
                      Due: ₹{s.due.toLocaleString('en-IN')}
                    </span>
                  </div>
                  <div className="flex justify-between text-[11px] text-muted-foreground">
                    <span>Billed: ₹{s.billed.toLocaleString('en-IN')}</span>
                    <span>Paid: ₹{s.paid.toLocaleString('en-IN')}</span>
                    <span>{s.openBills} open</span>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      {/* Store Transaction History */}
      <Card>
        <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <CardTitle className="text-base">Store Income, Expense &amp; Payment History</CardTitle>
            <CardDescription className="text-xs">
              Isolated store financial ledger — separate from college Finance Manager accounts
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-48">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-muted-foreground" />
              <Input
                placeholder="Search transactions…"
                value={txSearch}
                onChange={(e) => setTxSearch(e.target.value)}
                className="pl-8 h-8 text-xs"
              />
            </div>
            <Select value={txTypeFilter} onValueChange={setTxTypeFilter}>
              <SelectTrigger className="w-40 h-8 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Types</SelectItem>
                <SelectItem value="Purchase">Purchases</SelectItem>
                <SelectItem value="Supplier Payment">Supplier Payments</SelectItem>
                <SelectItem value="Income">Store Income</SelectItem>
                <SelectItem value="Expense">Store Expenses</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="border-b text-muted-foreground">
                <th className="py-2 pr-3">Date</th>
                <th className="py-2 pr-3">Type</th>
                <th className="py-2 pr-3">Category</th>
                <th className="py-2 pr-3">Party / Supplier</th>
                <th className="py-2 pr-3">Reference</th>
                <th className="py-2 pr-3">Description</th>
                <th className="py-2 pr-3">Mode</th>
                <th className="py-2 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {filteredTransactions.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-muted-foreground">
                    No store financial transactions recorded yet.
                  </td>
                </tr>
              ) : (
                filteredTransactions.map((t) => (
                  <tr key={t.id}>
                    <td className="py-2 pr-3 whitespace-nowrap">{t.date}</td>
                    <td className="py-2 pr-3">
                      <Badge
                        variant={t.type === 'Income' ? 'default' : t.type === 'Expense' ? 'destructive' : 'secondary'}
                        className="text-[10px]"
                      >
                        {t.type}
                      </Badge>
                    </td>
                    <td className="py-2 pr-3">{t.category}</td>
                    <td className="py-2 pr-3 font-medium">{t.party}</td>
                    <td className="py-2 pr-3 font-mono text-[11px]">{t.reference}</td>
                    <td className="py-2 pr-3 max-w-[240px] truncate">{t.description}</td>
                    <td className="py-2 pr-3">{t.payment_mode}</td>
                    <td className={`py-2 text-right font-semibold ${t.type === 'Income' ? 'text-emerald-600' : 'text-slate-800 dark:text-slate-200'}`}>
                      {t.type === 'Income' ? '+' : ''}₹{t.amount.toLocaleString('en-IN')}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </CardContent>
      </Card>

      {/* Add Purchase Bill Dialog */}
      <Dialog open={billDialogOpen} onOpenChange={setBillDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base">Add Store Purchase Bill</DialogTitle>
            <DialogDescription className="text-xs">Record a supplier invoice and optional initial payment</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateBill} className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs">Bill Number *</Label>
                <Input
                  required
                  placeholder="e.g. INV-2026-014"
                  value={billForm.bill_number}
                  onChange={(e) => setBillForm({ ...billForm, bill_number: e.target.value })}
                  className="h-8 text-xs mt-1"
                />
              </div>
              <div>
                <Label className="text-xs">Bill Date *</Label>
                <Input
                  type="date"
                  required
                  value={billForm.bill_date}
                  onChange={(e) => setBillForm({ ...billForm, bill_date: e.target.value })}
                  className="h-8 text-xs mt-1"
                />
              </div>
            </div>
            <div>
              <Label className="text-xs">Supplier / Vendor *</Label>
              {vendors.length > 0 ? (
                <Select value={billForm.supplier} onValueChange={(v) => setBillForm({ ...billForm, supplier: v })}>
                  <SelectTrigger className="h-8 text-xs mt-1">
                    <SelectValue placeholder="Select store vendor" />
                  </SelectTrigger>
                  <SelectContent>
                    {vendors.map((v) => (
                      <SelectItem key={v.id} value={v.name}>
                        {v.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <Input
                  required
                  placeholder="Enter supplier name"
                  value={billForm.supplier}
                  onChange={(e) => setBillForm({ ...billForm, supplier: e.target.value })}
                  className="h-8 text-xs mt-1"
                />
              )}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs">Total Bill Amount (₹) *</Label>
                <Input
                  type="number"
                  min="1"
                  step="0.01"
                  required
                  value={billForm.total_amount}
                  onChange={(e) => setBillForm({ ...billForm, total_amount: e.target.value })}
                  className="h-8 text-xs mt-1"
                />
              </div>
              <div>
                <Label className="text-xs">Paid Now (₹)</Label>
                <Input
                  type="number"
                  min="0"
                  step="0.01"
                  placeholder="0"
                  value={billForm.paid_amount}
                  onChange={(e) => setBillForm({ ...billForm, paid_amount: e.target.value })}
                  className="h-8 text-xs mt-1"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs">Category</Label>
                <Input
                  value={billForm.category}
                  onChange={(e) => setBillForm({ ...billForm, category: e.target.value })}
                  className="h-8 text-xs mt-1"
                />
              </div>
              <div>
                <Label className="text-xs">Payment Mode</Label>
                <Select value={billForm.payment_mode} onValueChange={(v) => setBillForm({ ...billForm, payment_mode: v })}>
                  <SelectTrigger className="h-8 text-xs mt-1"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Bank Transfer">Bank Transfer</SelectItem>
                    <SelectItem value="UPI">UPI</SelectItem>
                    <SelectItem value="Cash">Cash</SelectItem>
                    <SelectItem value="Cheque">Cheque</SelectItem>
                    <SelectItem value="Credit">Credit (Pay Later)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div>
              <Label className="text-xs">Items / Description</Label>
              <Input
                placeholder="e.g. Lab coats, registers & stationery batch"
                value={billForm.description}
                onChange={(e) => setBillForm({ ...billForm, description: e.target.value })}
                className="h-8 text-xs mt-1"
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" size="sm" onClick={() => setBillDialogOpen(false)}>Cancel</Button>
              <Button type="submit" size="sm" disabled={saving}>
                {saving && <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" />} Save Purchase Bill
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Pay Supplier Due Dialog */}
      <Dialog open={!!payBillTarget} onOpenChange={(o) => !o && setPayBillTarget(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base">Pay Supplier Due</DialogTitle>
            <DialogDescription className="text-xs">
              {payBillTarget ? `Bill ${payBillTarget.bill_number} · ${payBillTarget.supplier} · Due ₹${payBillTarget.balance_due.toLocaleString('en-IN')}` : ''}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleRecordBillPayment} className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs">Payment Amount (₹) *</Label>
                <Input
                  type="number"
                  min="1"
                  max={payBillTarget?.balance_due}
                  step="0.01"
                  required
                  value={payForm.amount}
                  onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })}
                  className="h-8 text-xs mt-1"
                />
              </div>
              <div>
                <Label className="text-xs">Payment Date *</Label>
                <Input
                  type="date"
                  required
                  value={payForm.payment_date}
                  onChange={(e) => setPayForm({ ...payForm, payment_date: e.target.value })}
                  className="h-8 text-xs mt-1"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs">Payment Mode</Label>
                <Select value={payForm.payment_mode} onValueChange={(v) => setPayForm({ ...payForm, payment_mode: v })}>
                  <SelectTrigger className="h-8 text-xs mt-1"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Bank Transfer">Bank Transfer</SelectItem>
                    <SelectItem value="UPI">UPI</SelectItem>
                    <SelectItem value="Cash">Cash</SelectItem>
                    <SelectItem value="Cheque">Cheque</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-xs">Reference / UTR</Label>
                <Input
                  placeholder="UTR / Cheque #"
                  value={payForm.reference}
                  onChange={(e) => setPayForm({ ...payForm, reference: e.target.value })}
                  className="h-8 text-xs mt-1"
                />
              </div>
            </div>
            <div>
              <Label className="text-xs">Notes</Label>
              <Input
                placeholder="Optional remarks"
                value={payForm.notes}
                onChange={(e) => setPayForm({ ...payForm, notes: e.target.value })}
                className="h-8 text-xs mt-1"
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" size="sm" onClick={() => setPayBillTarget(null)}>Cancel</Button>
              <Button type="submit" size="sm" disabled={saving}>
                {saving && <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" />} Record Payment
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Record Store Income / Expense Dialog */}
      <Dialog open={txDialogOpen} onOpenChange={setTxDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base">Record Store Income / Expense</DialogTitle>
            <DialogDescription className="text-xs">Saved strictly to the independent Store Financial Ledger</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateTransaction} className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs">Entry Type *</Label>
                <Select
                  value={txForm.type}
                  onValueChange={(v) =>
                    setTxForm({
                      ...txForm,
                      type: v as 'Income' | 'Expense',
                      category: v === 'Income' ? 'Counter Sales' : 'Store Operations',
                    })
                  }
                >
                  <SelectTrigger className="h-8 text-xs mt-1"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Expense">Store Expense</SelectItem>
                    <SelectItem value="Income">Store Income</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-xs">Date *</Label>
                <Input
                  type="date"
                  required
                  value={txForm.date}
                  onChange={(e) => setTxForm({ ...txForm, date: e.target.value })}
                  className="h-8 text-xs mt-1"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs">Amount (₹) *</Label>
                <Input
                  type="number"
                  min="1"
                  step="0.01"
                  required
                  value={txForm.amount}
                  onChange={(e) => setTxForm({ ...txForm, amount: e.target.value })}
                  className="h-8 text-xs mt-1"
                />
              </div>
              <div>
                <Label className="text-xs">Payment Mode</Label>
                <Select value={txForm.payment_mode} onValueChange={(v) => setTxForm({ ...txForm, payment_mode: v })}>
                  <SelectTrigger className="h-8 text-xs mt-1"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Cash">Cash</SelectItem>
                    <SelectItem value="UPI">UPI</SelectItem>
                    <SelectItem value="Bank Transfer">Bank Transfer</SelectItem>
                    <SelectItem value="Card">Card</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs">Category</Label>
                <Input
                  value={txForm.category}
                  onChange={(e) => setTxForm({ ...txForm, category: e.target.value })}
                  className="h-8 text-xs mt-1"
                />
              </div>
              <div>
                <Label className="text-xs">Party / Vendor</Label>
                <Input
                  placeholder="e.g. Campus Counter / Courier"
                  value={txForm.party}
                  onChange={(e) => setTxForm({ ...txForm, party: e.target.value })}
                  className="h-8 text-xs mt-1"
                />
              </div>
            </div>
            <div>
              <Label className="text-xs">Description *</Label>
              <Input
                required
                placeholder="Enter details"
                value={txForm.description}
                onChange={(e) => setTxForm({ ...txForm, description: e.target.value })}
                className="h-8 text-xs mt-1"
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" size="sm" onClick={() => setTxDialogOpen(false)}>Cancel</Button>
              <Button type="submit" size="sm" disabled={saving}>
                {saving && <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" />} Save Entry
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
