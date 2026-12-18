import { describe, it, expect, vi, beforeEach } from 'vitest';
import { calculateStoreFinanceSummary, storeFinanceService } from '@/services/storeFinanceService';
import { supabase } from '@/lib/supabase';

describe('Store Financial Management Separation', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('calculates total purchases, expenses, payments, pending supplier dues, stock value, and store income independently', () => {
    const summary = calculateStoreFinanceSummary(
      {
        bills: [
          {
            id: 'b1',
            bill_number: 'INV-101',
            supplier: 'MedSupply Co',
            bill_date: '2026-12-01',
            description: 'Lab Coats',
            category: 'Uniforms',
            total_amount: 20000,
            paid_amount: 12000,
            balance_due: 8000,
            status: 'Partial',
            created_at: '2026-12-01T00:00:00Z',
            updated_at: '2026-12-01T00:00:00Z',
          },
        ],
        transactions: [
          {
            id: 't1',
            date: '2026-12-02',
            type: 'Expense',
            category: 'Freight',
            party: 'BlueDart',
            reference: 'EXP-1',
            description: 'Delivery charges',
            payment_mode: 'Cash',
            amount: 1500,
            created_at: '2026-12-02T00:00:00Z',
          },
          {
            id: 't2',
            date: '2026-12-03',
            type: 'Income',
            category: 'Counter Sales',
            party: 'Walk-in',
            reference: 'INC-1',
            description: 'Manual counter sale',
            payment_mode: 'UPI',
            amount: 5000,
            created_at: '2026-12-03T00:00:00Z',
          },
        ],
      },
      [
        { id: 'p1', name: 'Apron', price: 500, stock: 10, category: 'Uniform' } as any,
        { id: 'p2', name: 'Pen', price: 50, stock: 20, category: 'Stationery' } as any,
      ],
      [
        { id: 'o1', total_amount: 3000, status: 'Delivered', payment_status: 'Paid' } as any,
        { id: 'o2', total_amount: 650, status: 'Delivered', payment_status: 'Unpaid' } as any,
      ]
    );

    expect(summary.totalPurchases).toBe(20000);
    expect(summary.totalPayments).toBe(12000);
    expect(summary.pendingSupplierDues).toBe(8000);
    expect(summary.totalExpenses).toBe(1500);
    expect(summary.stockValue).toBe(6000); // 500*10 + 50*20
    expect(summary.storeIncome).toBe(8000); // 5000 manual + 3000 paid order
    expect(summary.netStoreBalance).toBe(-5500); // 8000 - (12000 + 1500)
    expect(summary.openBillsCount).toBe(1);
  });

  it('prevents supplier overpayment and saves via save_store_finance_setting without touching finance_transactions', async () => {
    vi.spyOn(supabase.auth, 'getSession').mockResolvedValue({
      data: {
        session: {
          access_token: 'store-token-123',
          expires_at: Math.floor(Date.now() / 1000) + 3600,
        },
      },
      error: null,
    } as any);

    const existingLedger = {
      bills: [
        {
          id: 'bill-1',
          bill_number: 'BILL-001',
          supplier: 'Campus Books',
          bill_date: '2026-12-10',
          description: 'Registers',
          category: 'Stationery',
          total_amount: 10000,
          paid_amount: 4000,
          balance_due: 6000,
          status: 'Partial',
          created_at: '2026-12-10T00:00:00Z',
          updated_at: '2026-12-10T00:00:00Z',
        },
      ],
      transactions: [],
    };

    vi.spyOn(supabase, 'from').mockReturnValue({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: { value: existingLedger }, error: null }),
        }),
      }),
    } as any);

    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ success: true }),
    });
    vi.stubGlobal('fetch', mockFetch);

    // Overpayment must be rejected
    const over = await storeFinanceService.recordBillPayment({
      bill_id: 'bill-1',
      amount: 7000,
      payment_date: '2026-12-18',
      payment_mode: 'UPI',
      reference: 'UTR-1',
    });
    expect(over.success).toBe(false);
    expect(over.error).toContain('exceeds remaining supplier due');
    expect(mockFetch).not.toHaveBeenCalled();

    // Valid payment must save via save_store_finance_setting
    const valid = await storeFinanceService.recordBillPayment({
      bill_id: 'bill-1',
      amount: 6000,
      payment_date: '2026-12-18',
      payment_mode: 'UPI',
      reference: 'UTR-2',
    });
    expect(valid.success).toBe(true);
    expect(valid.ledger?.bills[0].balance_due).toBe(0);
    expect(valid.ledger?.bills[0].status).toBe('Paid');
    expect(mockFetch).toHaveBeenCalledTimes(1);
    const body = JSON.parse(mockFetch.mock.calls[0][1].body);
    expect(body.action).toBe('save_store_finance_setting');
    expect(body.key).toBe('store_finance_ledger');

    vi.unstubAllGlobals();
  });
});
