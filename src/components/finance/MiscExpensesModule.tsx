import { useState, useEffect, useCallback, useMemo } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogDescription } from '@/components/ui/dialog';
import { exportToCSV } from '@/lib/exportUtils';
import { db } from '@/services/supabase/database';
import { useRealtimeSubscription } from '@/hooks/useRealtimeSubscription';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/context/AuthContext';
import { FinanceTransaction } from '@/types/database.types';
import {
  Plus,
  Receipt,
  Coffee,
  Car,
  Zap,
  Wrench,
  PartyPopper,
  AlertCircle,
  CreditCard,
  Download,
  Filter,
  Search,
  DollarSign,
  Loader2,
  Calendar,
  ChevronRight,
  User,
  Hash,
  Wallet,
  X,
} from 'lucide-react';

interface ParsedExpense {
  rawId: string;
  id: string;
  category: string;
  description: string;
  amount: number;
  date: string;
  monthKey: string;
  createdAt: string;
  vendor: string;
  status: string;
  paymentMethod: string;
  reference: string;
  recordedBy: string;
}

const META_REGEX = /\s*\[META:([^\]]+)\]\s*$/;

function parseTransactionToExpense(t: FinanceTransaction): ParsedExpense {
  const rawDesc = String(t.description || '').trim();
  let cleanDesc = rawDesc;
  let paymentMethod = (t as any).payment_method || '';
  let reference = (t as any).reference_number || (t as any).transaction_reference || '';
  let recordedBy = (t as any).recorded_by || '';
  let expenseDate = (t as any).date || '';

  const match = rawDesc.match(META_REGEX);
  if (match) {
    cleanDesc = rawDesc.replace(META_REGEX, '').trim();
    const parts = match[1].split('|');
    for (const part of parts) {
      const idx = part.indexOf('=');
      if (idx === -1) continue;
      const k = part.slice(0, idx).trim();
      const v = part.slice(idx + 1).trim();
      if (k === 'method' && v && !paymentMethod) paymentMethod = v;
      if (k === 'ref' && v && !reference) reference = v;
      if (k === 'by' && v && !recordedBy) recordedBy = v;
      if (k === 'date' && v && !expenseDate) expenseDate = v;
    }
  }

  const createdIso = t.created_at || new Date().toISOString();
  const fallbackDate = createdIso.slice(0, 10);
  const finalDate = /^\d{4}-\d{2}-\d{2}$/.test(expenseDate) ? expenseDate : fallbackDate;

  return {
    rawId: t.id,
    id: t.id.slice(0, 8).toUpperCase(),
    category: t.type,
    description: cleanDesc || 'Miscellaneous Expense',
    amount: Number(t.amount) || 0,
    date: finalDate,
    monthKey: finalDate.slice(0, 7),
    createdAt: createdIso,
    vendor: t.department || 'Campus Facilities',
    status: (t.status || 'Approved').toLowerCase(),
    paymentMethod: paymentMethod || 'Not specified',
    reference: reference || '—',
    recordedBy: recordedBy || 'Finance Office',
  };
}

function formatMonthLabel(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number);
  if (!y || !m) return monthKey;
  return new Date(y, m - 1, 1).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
}

export function MiscExpensesModule() {
  const { toast } = useToast();
  const { user } = useAuth();
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [addDialogOpen, setAddDialogOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [transactions, setTransactions] = useState<FinanceTransaction[]>([]);
  const [loading, setLoading] = useState(true);

  // Monthly Budget Overview History state
  const currentMonthKey = new Date().toISOString().slice(0, 7);
  const [selectedMonth, setSelectedMonth] = useState<string>(currentMonthKey);
  const [monthHistoryOpen, setMonthHistoryOpen] = useState(false);
  const [historyDateFilter, setHistoryDateFilter] = useState('');
  const [historyCategoryFilter, setHistoryCategoryFilter] = useState('all');
  const [historyKeyword, setHistoryKeyword] = useState('');
  const [selectedExpense, setSelectedExpense] = useState<ParsedExpense | null>(null);

  const [newExpense, setNewExpense] = useState({
    category: 'office_supplies',
    amount: '',
    vendor: '',
    description: '',
    paymentMethod: 'Bank Transfer',
    reference: '',
    date: new Date().toISOString().split('T')[0],
  });

  const expenseCategories = [
    { id: 'office_supplies', name: 'Office Supplies', icon: Coffee, color: 'bg-blue-100 text-blue-800' },
    { id: 'utilities', name: 'Utilities', icon: Zap, color: 'bg-green-100 text-green-800' },
    { id: 'maintenance', name: 'Maintenance', icon: Wrench, color: 'bg-orange-100 text-orange-800' },
    { id: 'travel', name: 'Travel & Transport', icon: Car, color: 'bg-purple-100 text-purple-800' },
    { id: 'events', name: 'Events & Celebrations', icon: PartyPopper, color: 'bg-pink-100 text-pink-800' },
    { id: 'emergency', name: 'Emergency Expenses', icon: AlertCircle, color: 'bg-red-100 text-red-800' },
    { id: 'petty_cash', name: 'Petty Cash', icon: CreditCard, color: 'bg-yellow-100 text-yellow-800' }
  ];

  const loadData = useCallback(async () => {
    try {
      const data = await db.getFinanceTransactions();
      setTransactions(data || []);
    } catch (err) {
      console.warn('Failed to load misc expenses:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useRealtimeSubscription({ table: 'finance_transactions', onChange: loadData, onReconnect: loadData });

  const handleAddExpense = async () => {
    const numAmount = Number(newExpense.amount);
    if (!newExpense.amount || !Number.isFinite(numAmount) || numAmount <= 0 || !newExpense.description.trim()) {
      toast({ title: 'Validation Error', description: 'Please provide a valid positive amount and description.', variant: 'destructive' });
      return;
    }
    setSubmitting(true);
    try {
      const recordedBy = user?.name || user?.email || 'Finance Office';
      const metaParts = [
        `method=${newExpense.paymentMethod || 'Cash'}`,
        ...(newExpense.reference.trim() ? [`ref=${newExpense.reference.trim()}`] : []),
        `by=${recordedBy}`,
        ...(newExpense.date ? [`date=${newExpense.date}`] : []),
      ];
      const fullDescription = `${newExpense.description.trim()} [META:${metaParts.join('|')}]`;

      const created = await db.createFinanceTransaction({
        type: newExpense.category,
        amount: numAmount,
        department: newExpense.vendor.trim() || 'Campus Facilities',
        description: fullDescription,
        urgency: 'medium',
        status: 'Approved',
      });
      if (created) {
        toast({ title: 'Expense Logged', description: `₹${numAmount.toLocaleString('en-IN')} recorded in ledger.` });
        setAddDialogOpen(false);
        setNewExpense({
          category: 'office_supplies',
          amount: '',
          vendor: '',
          description: '',
          paymentMethod: 'Bank Transfer',
          reference: '',
          date: new Date().toISOString().split('T')[0],
        });
        loadData();
      } else {
        toast({ title: 'Save Failed', description: 'Could not save expense record.', variant: 'destructive' });
      }
    } finally {
      setSubmitting(false);
    }
  };

  const recentExpenses = useMemo(() => transactions.map(parseTransactionToExpense), [transactions]);

  const availableMonths = useMemo(() => {
    const set = new Set<string>([currentMonthKey]);
    recentExpenses.forEach((e) => {
      if (e.monthKey) set.add(e.monthKey);
    });
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [recentExpenses, currentMonthKey]);

  const monthExpenses = useMemo(() => {
    return recentExpenses
      .filter((exp) => exp.monthKey === selectedMonth)
      .sort((a, b) => {
        if (a.date !== b.date) return a.date.localeCompare(b.date);
        return a.createdAt.localeCompare(b.createdAt);
      });
  }, [recentExpenses, selectedMonth]);

  const filteredExpenses = recentExpenses.filter(exp => {
    const matchesCategory = selectedCategory === 'all' || exp.category === selectedCategory;
    const matchesStatus = statusFilter === 'all' || exp.status === statusFilter;
    const matchesSearch = !searchTerm || exp.description.toLowerCase().includes(searchTerm.toLowerCase()) || exp.vendor.toLowerCase().includes(searchTerm.toLowerCase());
    return matchesCategory && matchesStatus && matchesSearch;
  });

  const monthlyStats = useMemo(() => {
    return expenseCategories.map(cat => {
      const catExpenses = monthExpenses.filter(exp => exp.category === cat.id);
      const spent = catExpenses.reduce((sum, exp) => sum + exp.amount, 0);
      const budgeted = Math.max(Math.round(spent * 1.25), 25000);
      return {
        categoryId: cat.id,
        category: cat.name,
        count: catExpenses.length,
        budgeted,
        spent,
        remaining: Math.max(0, budgeted - spent),
      };
    });
  }, [monthExpenses]);

  const selectedMonthSummary = useMemo(() => {
    const allocated = monthlyStats.reduce((sum, s) => sum + s.budgeted, 0);
    const spent = monthExpenses.reduce((sum, e) => sum + e.amount, 0);
    return {
      allocated,
      spent,
      remaining: Math.max(0, allocated - spent),
      count: monthExpenses.length,
    };
  }, [monthlyStats, monthExpenses]);

  const filteredHistoryExpenses = useMemo(() => {
    const kw = historyKeyword.trim().toLowerCase();
    return monthExpenses.filter((exp) => {
      if (historyDateFilter && exp.date !== historyDateFilter) return false;
      if (historyCategoryFilter !== 'all' && exp.category !== historyCategoryFilter) return false;
      if (kw) {
        const hay = `${exp.description} ${exp.vendor} ${exp.reference} ${exp.recordedBy} ${exp.paymentMethod} ${exp.id}`.toLowerCase();
        if (!hay.includes(kw)) return false;
      }
      return true;
    });
  }, [monthExpenses, historyDateFilter, historyCategoryFilter, historyKeyword]);

  const filteredHistoryTotal = useMemo(
    () => filteredHistoryExpenses.reduce((sum, e) => sum + e.amount, 0),
    [filteredHistoryExpenses]
  );

  const openMonthHistory = (monthKey: string, categoryId = 'all') => {
    setSelectedMonth(monthKey);
    setHistoryCategoryFilter(categoryId);
    setHistoryDateFilter('');
    setHistoryKeyword('');
    setMonthHistoryOpen(true);
  };

  const getCategoryIcon = (categoryId: string) => {
    const category = expenseCategories.find(cat => cat.id === categoryId);
    return category ? category.icon : Receipt;
  };

  const getCategoryName = (categoryId: string) => {
    const category = expenseCategories.find(cat => cat.id === categoryId);
    return category ? category.name : categoryId;
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'approved': return 'bg-green-100 text-green-800';
      case 'paid': return 'bg-blue-100 text-blue-800';
      case 'pending': return 'bg-yellow-100 text-yellow-800';
      case 'rejected': return 'bg-red-100 text-red-800';
      default: return 'bg-gray-100 text-gray-800';
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Miscellaneous Expenses</h2>
          <p className="text-muted-foreground">
            Track and manage all miscellaneous expenses
          </p>
        </div>
        <Dialog open={addDialogOpen} onOpenChange={setAddDialogOpen}>
          <DialogTrigger asChild>
            <Button className="gap-2">
              <Plus className="h-4 w-4" />
              Add Expense
            </Button>
          </DialogTrigger>
          <DialogContent className="max-w-2xl">
            <DialogHeader>
              <DialogTitle>Add New Expense</DialogTitle>
            </DialogHeader>
            <div className="space-y-4">
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="expense-category">Category</Label>
                  <Select
                    value={newExpense.category}
                    onValueChange={(val) => setNewExpense({ ...newExpense, category: val })}
                  >
                    <SelectTrigger id="expense-category">
                      <SelectValue placeholder="Select category" />
                    </SelectTrigger>
                    <SelectContent>
                      {expenseCategories.map((category) => (
                        <SelectItem key={category.id} value={category.id}>
                          {category.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="expense-amount">Amount (₹)</Label>
                  <Input 
                    id="expense-amount" 
                    type="number" 
                    placeholder="Enter amount" 
                    value={newExpense.amount}
                    onChange={(e) => setNewExpense({ ...newExpense, amount: e.target.value })}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="expense-vendor">Vendor / Payee</Label>
                  <Input 
                    id="expense-vendor" 
                    placeholder="Enter vendor name" 
                    value={newExpense.vendor}
                    onChange={(e) => setNewExpense({ ...newExpense, vendor: e.target.value })}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="expense-date">Date</Label>
                  <Input 
                    id="expense-date" 
                    type="date"
                    value={newExpense.date}
                    onChange={(e) => setNewExpense({ ...newExpense, date: e.target.value })}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="expense-payment-method">Payment Method</Label>
                  <Select
                    value={newExpense.paymentMethod}
                    onValueChange={(val) => setNewExpense({ ...newExpense, paymentMethod: val })}
                  >
                    <SelectTrigger id="expense-payment-method">
                      <SelectValue placeholder="Select payment method" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Cash">Cash</SelectItem>
                      <SelectItem value="Bank Transfer">Bank Transfer</SelectItem>
                      <SelectItem value="UPI">UPI</SelectItem>
                      <SelectItem value="Debit/Credit Card">Debit/Credit Card</SelectItem>
                      <SelectItem value="Cheque">Cheque</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="expense-reference">Reference / Transaction ID (Optional)</Label>
                  <Input
                    id="expense-reference"
                    placeholder="UTR, cheque no., or voucher ref"
                    value={newExpense.reference}
                    onChange={(e) => setNewExpense({ ...newExpense, reference: e.target.value })}
                  />
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="expense-description">Reason / Description</Label>
                <Textarea 
                  id="expense-description" 
                  placeholder="Enter expense description" 
                  value={newExpense.description}
                  onChange={(e) => setNewExpense({ ...newExpense, description: e.target.value })}
                />
              </div>
              <div className="flex gap-2 pt-2">
                <Button onClick={handleAddExpense} disabled={submitting} className="flex-1">
                  {submitting ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : null}
                  Save & Submit for Approval
                </Button>
                <Button variant="outline" onClick={() => setAddDialogOpen(false)} className="flex-1">
                  Cancel
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      </div>

      {/* Category Overview */}
      <div className="grid gap-4 md:grid-cols-4 lg:grid-cols-7">
        {expenseCategories.map((category) => {
          const Icon = category.icon;
          const categoryExpenses = recentExpenses.filter(exp => exp.category === category.id);
          const totalAmount = categoryExpenses.reduce((sum, exp) => sum + exp.amount, 0);
          
          return (
            <Card key={category.id} className="cursor-pointer hover:shadow-md transition-shadow">
              <CardContent className="p-4 text-center">
                <Icon className="h-8 w-8 mx-auto mb-2 text-muted-foreground" />
                <h3 className="font-medium text-sm">{category.name}</h3>
                <p className="text-xs text-muted-foreground mt-1">₹{totalAmount.toLocaleString('en-IN')}</p>
                <Badge className={`mt-2 text-xs ${category.color}`}>
                  {categoryExpenses.length} items
                </Badge>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Budget Overview */}
      <Card>
        <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2">
              <DollarSign className="h-5 w-5" />
              Monthly Budget Overview
            </CardTitle>
            <CardDescription className="mt-1">
              Click any month or category below to inspect its complete chronological expense history.
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Select value={selectedMonth} onValueChange={setSelectedMonth}>
              <SelectTrigger className="w-44" aria-label="Select month">
                <Calendar className="h-4 w-4 mr-1.5 text-muted-foreground" />
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {availableMonths.map((mk) => (
                  <SelectItem key={mk} value={mk}>
                    {formatMonthLabel(mk)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button size="sm" variant="outline" onClick={() => openMonthHistory(selectedMonth, 'all')}>
              View Month History
              <ChevronRight className="h-4 w-4 ml-1" />
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-5">
          {/* Clickable Month Selector Cards */}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {availableMonths.slice(0, 4).map((mk) => {
              const mItems = recentExpenses.filter((e) => e.monthKey === mk);
              const mSpent = mItems.reduce((s, e) => s + e.amount, 0);
              const isSelected = mk === selectedMonth;
              return (
                <button
                  key={mk}
                  type="button"
                  onClick={() => openMonthHistory(mk, 'all')}
                  className={`text-left p-3.5 rounded-xl border transition-all hover:shadow-sm ${
                    isSelected ? 'border-primary bg-primary/5 ring-1 ring-primary/20' : 'border-border hover:bg-muted/40'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold">{formatMonthLabel(mk)}</span>
                    <ChevronRight className="h-4 w-4 text-muted-foreground" />
                  </div>
                  <div className="mt-1.5 text-lg font-bold font-mono">
                    ₹{mSpent.toLocaleString('en-IN')}
                  </div>
                  <div className="text-xs text-muted-foreground mt-0.5">
                    {mItems.length} expense{mItems.length === 1 ? '' : 's'} recorded
                  </div>
                </button>
              );
            })}
          </div>

          {/* Selected Month Totals Banner */}
          <div
            role="button"
            tabIndex={0}
            onClick={() => openMonthHistory(selectedMonth, 'all')}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') openMonthHistory(selectedMonth, 'all'); }}
            className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-4 rounded-xl bg-muted/40 border cursor-pointer hover:bg-muted/60 transition-colors"
          >
            <div>
              <div className="text-xs text-muted-foreground">Allocated Budget ({formatMonthLabel(selectedMonth)})</div>
              <div className="text-lg font-bold font-mono">₹{selectedMonthSummary.allocated.toLocaleString('en-IN')}</div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground">Total Monthly Expenses</div>
              <div className="text-lg font-bold font-mono text-blue-700">₹{selectedMonthSummary.spent.toLocaleString('en-IN')}</div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground">Remaining Balance</div>
              <div className="text-lg font-bold font-mono text-emerald-600">₹{selectedMonthSummary.remaining.toLocaleString('en-IN')}</div>
            </div>
          </div>

          {/* Clickable Category Rows */}
          <div className="space-y-3">
            {monthlyStats.map((stat) => (
              <button
                key={stat.categoryId}
                type="button"
                onClick={() => openMonthHistory(selectedMonth, stat.categoryId)}
                className="w-full text-left flex items-center justify-between p-3 border rounded-lg hover:bg-muted/50 hover:border-primary/40 transition-colors cursor-pointer"
              >
                <div className="flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-medium">{stat.category}</span>
                    <Badge variant="secondary" className="text-[11px]">{stat.count} items</Badge>
                  </div>
                  <div className="text-sm text-muted-foreground">
                    Spent: ₹{stat.spent.toLocaleString('en-IN')} / ₹{stat.budgeted.toLocaleString('en-IN')}
                  </div>
                  <div className="w-full bg-gray-200 rounded-full h-2 mt-2">
                    <div
                      className="bg-blue-600 h-2 rounded-full"
                      style={{ width: `${Math.min(100, (stat.spent / (stat.budgeted || 1)) * 100)}%` }}
                    ></div>
                  </div>
                </div>
                <div className="text-right ml-4 flex items-center gap-2">
                  <div>
                    <div className="font-medium text-green-600">
                      ₹{stat.remaining.toLocaleString('en-IN')}
                    </div>
                    <div className="text-xs text-muted-foreground">remaining</div>
                  </div>
                  <ChevronRight className="h-4 w-4 text-muted-foreground" />
                </div>
              </button>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Filters */}
      <div className="flex items-center gap-4">
        <div className="relative flex-1">
          <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input 
            placeholder="Search expenses..." 
            className="pl-8"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>
        <Select value={selectedCategory} onValueChange={setSelectedCategory}>
          <SelectTrigger className="w-48">
            <SelectValue placeholder="Category" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Categories</SelectItem>
            {expenseCategories.map(cat => (
              <SelectItem key={cat.id} value={cat.id}>{cat.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="w-40" aria-label="Filter by status"><Filter className="h-4 w-4 mr-1" /><SelectValue placeholder="Status" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Any status</SelectItem>
            {[...new Set(recentExpenses.map(e => e.status))].map(st => <SelectItem key={st} value={st} className="capitalize">{st}</SelectItem>)}
          </SelectContent>
        </Select>
        <Button variant="outline" className="gap-2" disabled={filteredExpenses.length === 0} onClick={() => exportToCSV(`expenses-${new Date().toISOString().slice(0, 10)}.csv`, ['Date', 'Category', 'Description', 'Vendor', 'Amount', 'Status'], filteredExpenses.map(e => [e.date, e.category, e.description, e.vendor, e.amount, e.status]))}>
          <Download className="h-4 w-4" />
          Export
        </Button>
      </div>

      {/* Expenses List */}
      <Card>
        <CardHeader>
          <CardTitle>Recent Expenses</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {filteredExpenses.length === 0 ? (
            <p className="text-sm text-muted-foreground py-6 text-center">No expense records found. Add an expense above to record in ledger.</p>
          ) : filteredExpenses.map((expense) => {
            const Icon = getCategoryIcon(expense.category);
            return (
              <div
                key={expense.rawId}
                role="button"
                tabIndex={0}
                onClick={() => setSelectedExpense(expense)}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') setSelectedExpense(expense); }}
                className="flex items-center justify-between p-4 border rounded-lg cursor-pointer hover:bg-muted/40 transition-colors"
              >
                <div className="flex items-center gap-4">
                  <Icon className="h-8 w-8 text-muted-foreground" />
                  <div className="flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-medium">{expense.description}</span>
                      <Badge variant="outline">{expense.id}</Badge>
                    </div>
                    <div className="text-sm text-muted-foreground">
                      {getCategoryName(expense.category)} • {expense.vendor} • {expense.date}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {expense.paymentMethod} • Recorded by: {expense.recordedBy}
                    </div>
                  </div>
                </div>
                <div className="text-right">
                  <div className="font-bold text-lg">₹{expense.amount.toLocaleString('en-IN')}</div>
                  <Badge className={getStatusColor(expense.status)}>
                    {expense.status}
                  </Badge>
                  <div className="text-xs text-muted-foreground mt-1">
                    <span>{expense.reference !== '—' ? expense.reference : expense.id}</span>
                  </div>
                </div>
              </div>
            );
          })}
        </CardContent>
      </Card>

      {/* Monthly Expense History Dialog */}
      <Dialog open={monthHistoryOpen} onOpenChange={setMonthHistoryOpen}>
        <DialogContent className="max-w-5xl max-h-[88vh] flex flex-col">
          <DialogHeader>
            <DialogTitle className="flex items-center justify-between gap-2 pr-6">
              <span className="flex items-center gap-2">
                <Calendar className="h-5 w-5 text-primary" />
                Expense History — {formatMonthLabel(selectedMonth)}
              </span>
              <Select value={selectedMonth} onValueChange={setSelectedMonth}>
                <SelectTrigger className="w-44 h-8 text-xs" aria-label="Switch month">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {availableMonths.map((mk) => (
                    <SelectItem key={mk} value={mk}>
                      {formatMonthLabel(mk)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </DialogTitle>
            <DialogDescription>
              Chronological record of actual Supabase expenses for {formatMonthLabel(selectedMonth)}. Click any expense to view complete details.
            </DialogDescription>
          </DialogHeader>

          {/* Monthly Budget Summary */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 rounded-xl bg-muted/40 border">
            <div>
              <div className="text-xs text-muted-foreground">Monthly Allocated Budget</div>
              <div className="text-lg font-bold font-mono">₹{selectedMonthSummary.allocated.toLocaleString('en-IN')}</div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground">Total Monthly Expenses ({selectedMonthSummary.count})</div>
              <div className="text-lg font-bold font-mono text-blue-700">₹{selectedMonthSummary.spent.toLocaleString('en-IN')}</div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground">Remaining Balance</div>
              <div className="text-lg font-bold font-mono text-emerald-600">₹{selectedMonthSummary.remaining.toLocaleString('en-IN')}</div>
            </div>
          </div>

          {/* History Filters */}
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 items-center">
            <div className="relative sm:col-span-2">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search reason, vendor, reference, or staff..."
                className="pl-8"
                value={historyKeyword}
                onChange={(e) => setHistoryKeyword(e.target.value)}
              />
            </div>
            <Input
              type="date"
              aria-label="Filter by expense date"
              value={historyDateFilter}
              onChange={(e) => setHistoryDateFilter(e.target.value)}
            />
            <div className="flex items-center gap-1.5">
              <Select value={historyCategoryFilter} onValueChange={setHistoryCategoryFilter}>
                <SelectTrigger aria-label="Filter by category">
                  <SelectValue placeholder="All Categories" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Categories</SelectItem>
                  {expenseCategories.map((cat) => (
                    <SelectItem key={cat.id} value={cat.id}>{cat.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {(historyDateFilter || historyCategoryFilter !== 'all' || historyKeyword) && (
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label="Clear filters"
                  onClick={() => {
                    setHistoryDateFilter('');
                    setHistoryCategoryFilter('all');
                    setHistoryKeyword('');
                  }}
                >
                  <X className="h-4 w-4" />
                </Button>
              )}
            </div>
          </div>

          {/* Chronological Expense List */}
          <div className="flex-1 overflow-y-auto space-y-2 pr-1">
            {loading ? (
              <div className="flex justify-center py-10">
                <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
              </div>
            ) : filteredHistoryExpenses.length === 0 ? (
              <div className="text-center py-10 text-sm text-muted-foreground border rounded-lg">
                No expenses recorded for {formatMonthLabel(selectedMonth)} matching the selected filters.
              </div>
            ) : (
              filteredHistoryExpenses.map((exp) => (
                <button
                  key={exp.rawId}
                  type="button"
                  onClick={() => setSelectedExpense(exp)}
                  className="w-full text-left p-3.5 border rounded-lg hover:bg-muted/40 transition-colors space-y-2"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-sm">{exp.description}</span>
                        <Badge variant="outline" className="text-[11px]">{getCategoryName(exp.category)}</Badge>
                        <Badge className={`text-[11px] ${getStatusColor(exp.status)}`}>{exp.status}</Badge>
                      </div>
                      <div className="text-xs text-muted-foreground">
                        Vendor / Dept: {exp.vendor}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="font-bold font-mono text-base">₹{exp.amount.toLocaleString('en-IN')}</div>
                      <div className="text-[11px] text-muted-foreground">{exp.date}</div>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1.5 border-t text-xs text-muted-foreground">
                    <span className="flex items-center gap-1">
                      <Wallet className="h-3.5 w-3.5" />
                      Method: <strong className="text-foreground font-medium">{exp.paymentMethod}</strong>
                    </span>
                    <span className="flex items-center gap-1">
                      <Hash className="h-3.5 w-3.5" />
                      Ref: <strong className="text-foreground font-mono font-medium">{exp.reference}</strong>
                    </span>
                    <span className="flex items-center gap-1">
                      <User className="h-3.5 w-3.5" />
                      Recorded by: <strong className="text-foreground font-medium">{exp.recordedBy}</strong>
                    </span>
                  </div>
                </button>
              ))
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t text-xs">
            <span className="text-muted-foreground">
              Showing {filteredHistoryExpenses.length} expense{filteredHistoryExpenses.length === 1 ? '' : 's'} · Filtered Total:{' '}
              <strong className="text-foreground font-mono">₹{filteredHistoryTotal.toLocaleString('en-IN')}</strong>
            </span>
            <Button
              size="sm"
              variant="outline"
              disabled={filteredHistoryExpenses.length === 0}
              onClick={() =>
                exportToCSV(
                  `expenses-${selectedMonth}.csv`,
                  ['Expense Date', 'Category', 'Reason / Description', 'Vendor', 'Amount', 'Payment Method', 'Reference', 'Recorded By', 'Status'],
                  filteredHistoryExpenses.map((e) => [
                    e.date,
                    getCategoryName(e.category),
                    e.description,
                    e.vendor,
                    e.amount,
                    e.paymentMethod,
                    e.reference,
                    e.recordedBy,
                    e.status,
                  ])
                )
              }
            >
              <Download className="h-3.5 w-3.5 mr-1.5" />
              Export Month CSV
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Complete Expense Details Dialog */}
      <Dialog open={!!selectedExpense} onOpenChange={(open) => { if (!open) setSelectedExpense(null); }}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Receipt className="h-5 w-5 text-primary" />
              Expense Details
            </DialogTitle>
            <DialogDescription>
              Transaction ID: <span className="font-mono">{selectedExpense?.rawId}</span>
            </DialogDescription>
          </DialogHeader>
          {selectedExpense && (
            <div className="space-y-3 text-sm">
              <div className="p-3.5 rounded-lg bg-muted/40 border flex items-center justify-between">
                <div>
                  <div className="text-xs text-muted-foreground">Amount Spent</div>
                  <div className="text-2xl font-bold font-mono">₹{selectedExpense.amount.toLocaleString('en-IN')}</div>
                </div>
                <Badge className={getStatusColor(selectedExpense.status)}>{selectedExpense.status}</Badge>
              </div>
              <div className="grid grid-cols-2 gap-3 pt-1">
                <div>
                  <div className="text-xs text-muted-foreground">Expense Date</div>
                  <div className="font-medium">{selectedExpense.date}</div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground">Category</div>
                  <div className="font-medium">{getCategoryName(selectedExpense.category)}</div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground">Payment Method</div>
                  <div className="font-medium">{selectedExpense.paymentMethod}</div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground">Reference / Txn Details</div>
                  <div className="font-mono font-medium">{selectedExpense.reference}</div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground">Vendor / Department</div>
                  <div className="font-medium">{selectedExpense.vendor}</div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground">Recorded By</div>
                  <div className="font-medium">{selectedExpense.recordedBy}</div>
                </div>
              </div>
              <div className="pt-1 border-t">
                <div className="text-xs text-muted-foreground">Expense Reason / Description</div>
                <div className="mt-1 font-medium text-foreground">{selectedExpense.description}</div>
              </div>
              <div className="text-[11px] text-muted-foreground pt-1">
                Logged at: {new Date(selectedExpense.createdAt).toLocaleString('en-IN')}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}