import { supabase } from '@/lib/supabase';
import { apiUrl } from '@/lib/apiBase';
import { getFreshAccessToken, forceRefreshAccessToken } from '@/lib/sessionToken';
import type { StoreOrder, StoreProduct } from '@/types/database.types';

export interface StorePurchaseBill {
  id: string;
  bill_number: string;
  supplier: string;
  bill_date: string;
  description: string;
  category: string;
  total_amount: number;
  paid_amount: number;
  balance_due: number;
  status: 'Paid' | 'Partial' | 'Unpaid';
  payment_mode?: string;
  created_at: string;
  updated_at: string;
}

export interface StoreFinanceTransaction {
  id: string;
  date: string;
  type: 'Income' | 'Expense' | 'Purchase' | 'Supplier Payment';
  category: string;
  party: string;
  reference: string;
  description: string;
  payment_mode: string;
  amount: number;
  bill_id?: string;
  created_at: string;
}

export interface StoreFinanceLedger {
  bills: StorePurchaseBill[];
  transactions: StoreFinanceTransaction[];
}

export interface StoreFinanceSummary {
  totalPurchases: number;
  totalExpenses: number;
  totalPayments: number;
  pendingSupplierDues: number;
  stockValue: number;
  storeIncome: number;
  netStoreBalance: number;
  openBillsCount: number;
}

const STORE_FINANCE_KEY = 'store_finance_ledger';

const EMPTY_LEDGER: StoreFinanceLedger = {
  bills: [],
  transactions: [],
};

function normalizeBill(b: Partial<StorePurchaseBill>): StorePurchaseBill {
  const total = Math.max(0, Number(b.total_amount) || 0);
  const paid = Math.min(total, Math.max(0, Number(b.paid_amount) || 0));
  const balance = Math.max(0, Number((total - paid).toFixed(2)));
  const status: 'Paid' | 'Partial' | 'Unpaid' =
    balance <= 0 ? 'Paid' : paid > 0 ? 'Partial' : 'Unpaid';
  return {
    id: b.id || crypto.randomUUID(),
    bill_number: String(b.bill_number || '').trim(),
    supplier: String(b.supplier || '').trim(),
    bill_date: b.bill_date || new Date().toISOString().slice(0, 10),
    description: String(b.description || '').trim(),
    category: String(b.category || 'Inventory Purchase').trim(),
    total_amount: total,
    paid_amount: paid,
    balance_due: balance,
    status,
    payment_mode: b.payment_mode || 'Bank Transfer',
    created_at: b.created_at || new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
}

export function calculateStoreFinanceSummary(
  ledger: StoreFinanceLedger,
  products: StoreProduct[],
  orders: StoreOrder[]
): StoreFinanceSummary {
  const totalPurchases = ledger.bills.reduce((acc, b) => acc + Number(b.total_amount || 0), 0);
  const pendingSupplierDues = ledger.bills.reduce((acc, b) => acc + Number(b.balance_due || 0), 0);
  const openBillsCount = ledger.bills.filter((b) => Number(b.balance_due || 0) > 0).length;

  const totalPaymentsFromBills = ledger.bills.reduce((acc, b) => acc + Number(b.paid_amount || 0), 0);
  const standaloneSupplierPayments = ledger.transactions
    .filter((t) => t.type === 'Supplier Payment' && !t.bill_id)
    .reduce((acc, t) => acc + Number(t.amount || 0), 0);
  const totalPayments = totalPaymentsFromBills + standaloneSupplierPayments;

  const totalExpenses = ledger.transactions
    .filter((t) => t.type === 'Expense')
    .reduce((acc, t) => acc + Number(t.amount || 0), 0);

  const manualStoreIncome = ledger.transactions
    .filter((t) => t.type === 'Income')
    .reduce((acc, t) => acc + Number(t.amount || 0), 0);

  const paidOrderIncome = (orders || [])
    .filter((o) => String(o.payment_status || '').toLowerCase() === 'paid' && String(o.status || '').toLowerCase() !== 'cancelled')
    .reduce((acc, o) => acc + Number(o.total_amount || 0), 0);

  const storeIncome = manualStoreIncome + paidOrderIncome;

  const stockValue = (products || []).reduce(
    (acc, p) => acc + Math.max(0, Number(p.price || 0)) * Math.max(0, Number(p.stock || 0)),
    0
  );

  const netStoreBalance = storeIncome - (totalPayments + totalExpenses);

  return {
    totalPurchases,
    totalExpenses,
    totalPayments,
    pendingSupplierDues,
    stockValue,
    storeIncome,
    netStoreBalance,
    openBillsCount,
  };
}

export const storeFinanceService = {
  async getLedger(): Promise<StoreFinanceLedger> {
    try {
      const { data, error } = await (supabase as any)
        .from('app_settings')
        .select('value')
        .eq('key', STORE_FINANCE_KEY)
        .maybeSingle();

      if (error || !data?.value) return { ...EMPTY_LEDGER };
      const raw = typeof data.value === 'string' ? JSON.parse(data.value) : data.value;
      const bills = Array.isArray(raw?.bills) ? raw.bills.map(normalizeBill) : [];
      const transactions = Array.isArray(raw?.transactions) ? raw.transactions : [];
      return { bills, transactions };
    } catch (err) {
      console.warn('storeFinanceService.getLedger warning:', err);
      return { ...EMPTY_LEDGER };
    }
  },

  async saveLedger(ledger: StoreFinanceLedger): Promise<{ success: boolean; error?: string }> {
    try {
      let token = (await getFreshAccessToken()) || (await forceRefreshAccessToken());
      if (!token) {
        return { success: false, error: 'Your session has expired. Please sign in again.' };
      }

      const send = (bearer: string) =>
        fetch(apiUrl('/api/admin/users'), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${bearer}`,
          },
          body: JSON.stringify({
            action: 'save_store_finance_setting',
            key: STORE_FINANCE_KEY,
            value: ledger,
          }),
        });

      let res = await send(token);
      if (res.status === 401) {
        const refreshed = await forceRefreshAccessToken();
        if (refreshed && refreshed !== token) {
          token = refreshed;
          res = await send(token);
        }
      }

      const json = await res.json().catch(() => ({} as any));
      if (!res.ok || !json.success) {
        return { success: false, error: json.error || 'Failed to save store financial ledger.' };
      }
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Failed to save store financial ledger.' };
    }
  },

  async addPurchaseBill(input: {
    bill_number: string;
    supplier: string;
    bill_date: string;
    description: string;
    category: string;
    total_amount: number;
    paid_amount: number;
    payment_mode: string;
  }): Promise<{ success: boolean; ledger?: StoreFinanceLedger; error?: string }> {
    const current = await this.getLedger();
    const bill = normalizeBill(input);

    const newTxs: StoreFinanceTransaction[] = [
      {
        id: crypto.randomUUID(),
        date: bill.bill_date,
        type: 'Purchase',
        category: bill.category,
        party: bill.supplier,
        reference: bill.bill_number,
        description: bill.description || `Purchase Bill ${bill.bill_number}`,
        payment_mode: bill.payment_mode || 'Credit',
        amount: bill.total_amount,
        bill_id: bill.id,
        created_at: new Date().toISOString(),
      },
    ];

    if (bill.paid_amount > 0) {
      newTxs.unshift({
        id: crypto.randomUUID(),
        date: bill.bill_date,
        type: 'Supplier Payment',
        category: 'Supplier Settlement',
        party: bill.supplier,
        reference: bill.bill_number,
        description: `Initial payment for Bill ${bill.bill_number}`,
        payment_mode: bill.payment_mode || 'Bank Transfer',
        amount: bill.paid_amount,
        bill_id: bill.id,
        created_at: new Date().toISOString(),
      });
    }

    const updated: StoreFinanceLedger = {
      bills: [bill, ...current.bills],
      transactions: [...newTxs, ...current.transactions],
    };

    const saved = await this.saveLedger(updated);
    if (!saved.success) return { success: false, error: saved.error };
    return { success: true, ledger: updated };
  },

  async recordBillPayment(input: {
    bill_id: string;
    amount: number;
    payment_date: string;
    payment_mode: string;
    reference: string;
    notes?: string;
  }): Promise<{ success: boolean; ledger?: StoreFinanceLedger; error?: string }> {
    const current = await this.getLedger();
    const target = current.bills.find((b) => b.id === input.bill_id);
    if (!target) return { success: false, error: 'Purchase bill not found.' };

    const amt = Number(input.amount);
    if (!Number.isFinite(amt) || amt <= 0) {
      return { success: false, error: 'Payment amount must be greater than zero.' };
    }
    if (amt > target.balance_due) {
      return {
        success: false,
        error: `Payment exceeds remaining supplier due of ₹${target.balance_due.toLocaleString('en-IN')}.`,
      };
    }

    const updatedBill = normalizeBill({
      ...target,
      paid_amount: Number((target.paid_amount + amt).toFixed(2)),
      payment_mode: input.payment_mode,
    });

    const tx: StoreFinanceTransaction = {
      id: crypto.randomUUID(),
      date: input.payment_date || new Date().toISOString().slice(0, 10),
      type: 'Supplier Payment',
      category: 'Supplier Settlement',
      party: target.supplier,
      reference: input.reference.trim() || target.bill_number,
      description: input.notes?.trim() || `Payment against Bill ${target.bill_number}`,
      payment_mode: input.payment_mode,
      amount: amt,
      bill_id: target.id,
      created_at: new Date().toISOString(),
    };

    const updated: StoreFinanceLedger = {
      bills: current.bills.map((b) => (b.id === target.id ? updatedBill : b)),
      transactions: [tx, ...current.transactions],
    };

    const saved = await this.saveLedger(updated);
    if (!saved.success) return { success: false, error: saved.error };
    return { success: true, ledger: updated };
  },

  async addTransaction(input: {
    date: string;
    type: 'Income' | 'Expense';
    category: string;
    party: string;
    reference: string;
    description: string;
    payment_mode: string;
    amount: number;
  }): Promise<{ success: boolean; ledger?: StoreFinanceLedger; error?: string }> {
    const amt = Number(input.amount);
    if (!Number.isFinite(amt) || amt <= 0) {
      return { success: false, error: 'Amount must be greater than zero.' };
    }
    const current = await this.getLedger();
    const tx: StoreFinanceTransaction = {
      id: crypto.randomUUID(),
      date: input.date || new Date().toISOString().slice(0, 10),
      type: input.type,
      category: input.category.trim() || (input.type === 'Income' ? 'Counter Sales' : 'Store Operations'),
      party: input.party.trim() || 'Campus Store',
      reference: input.reference.trim() || `STR-${Date.now().toString().slice(-6)}`,
      description: input.description.trim(),
      payment_mode: input.payment_mode || 'Cash',
      amount: amt,
      created_at: new Date().toISOString(),
    };

    const updated: StoreFinanceLedger = {
      bills: current.bills,
      transactions: [tx, ...current.transactions],
    };

    const saved = await this.saveLedger(updated);
    if (!saved.success) return { success: false, error: saved.error };
    return { success: true, ledger: updated };
  },
};
