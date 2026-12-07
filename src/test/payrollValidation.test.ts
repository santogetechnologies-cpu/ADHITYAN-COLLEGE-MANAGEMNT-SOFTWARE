import { describe, it, expect } from 'vitest';
import {
  reconcilePayrollRun,
  validateDisbursementReference,
  validatePayrollRulesInput,
  validateServiceRecordInput,
} from '@/lib/payrollValidation';
import {
  buildMonthlyBreakdown,
  computeLedgerTotals,
  groupPayrollItemsByStructure,
  hasSufficientHRFunds,
} from '@/services/hrPayrollFundService';
import {
  canInitiateTransfer,
  mapBankStatus,
  maskAccountNumber,
  type CorporateTransferRecord,
} from '@/services/corporatePayoutService';

describe('payrollValidation', () => {
  it('validates statutory payroll rules strictly', () => {
    expect(validatePayrollRulesInput({ epf: 12, epfCeiling: 15000, esi: 0.75, esiLimit: 21000, pt: 200 })).toBeNull();
    expect(validatePayrollRulesInput({ epf: -1, epfCeiling: null, esi: 0.75, esiLimit: null, pt: 200 })).not.toBeNull();
    expect(validatePayrollRulesInput({ epf: 12, epfCeiling: 0, esi: 0.75, esiLimit: null, pt: 200 })).not.toBeNull();
  });

  it('validates staff service record salary, deductions, PAN, and IFSC', () => {
    expect(
      validateServiceRecordInput({
        employee_code: 'EMP-101',
        basic_pay: 35000,
        da_pct: 10,
        hra_pct: 20,
        special_allowance: 2000,
        monthly_tds: 1500,
        other_deductions: 500,
        bank_ifsc: 'SBIN0001234',
        pan_number: 'ABCDE1234F',
      })
    ).toBeNull();

    expect(validateServiceRecordInput({ employee_code: 'EMP-101', basic_pay: 0 })).not.toBeNull();
    expect(validateServiceRecordInput({ employee_code: 'EMP-101', basic_pay: 10000, monthly_tds: 15000 })).not.toBeNull();
    expect(validateServiceRecordInput({ employee_code: 'EMP-101', basic_pay: 20000, bank_ifsc: 'INVALID' })).not.toBeNull();
    expect(validateServiceRecordInput({ employee_code: 'EMP-101', basic_pay: 20000, pan_number: '12345' })).not.toBeNull();
  });

  it('prevents duplicate or short bank disbursement references', () => {
    const runs: any[] = [
      { id: 'r1', month_year: 'November 2026', status: 'Disbursed', payment_reference: 'UTR-2026-11' },
      { id: 'r2', month_year: 'December 2026', status: 'Approved' },
    ];
    expect(validateDisbursementReference('UTR', runs, 'r2')).not.toBeNull();
    expect(validateDisbursementReference('UTR-2026-11', runs, 'r2')).not.toBeNull();
    expect(validateDisbursementReference('UTR-2026-12', runs, 'r2')).toBeNull();
  });

  it('detects unbalanced totals, duplicate employees, and negative net pay during reconciliation', () => {
    const run: any = {
      id: 'r1',
      month_year: 'December 2026',
      total_employees: 2,
      total_gross_disbursed: 50000,
      total_deductions: 5000,
      total_net_disbursed: 45000,
    };
    const items: any[] = [
      { id: 'i1', user_id: 'u1', employee_code: 'E1', employee_name: 'Alice', gross_salary: 30000, total_deductions: 3000, net_salary: 27000, days_worked: 30 },
      { id: 'i2', user_id: 'u2', employee_code: 'E2', employee_name: 'Bob', gross_salary: 20000, total_deductions: 2000, net_salary: 18000, days_worked: 30 },
    ];
    const ok = reconcilePayrollRun(run, items, { u1: { bank_account_no: '123', bank_ifsc: 'SBIN0001234' } }, []);
    expect(ok.isBalanced).toBe(true);
    expect(ok.hasBlockingErrors).toBe(false);
    expect(ok.missingBankCount).toBe(1);

    const dupItems = [...items, { ...items[0], id: 'i3' }];
    const bad = reconcilePayrollRun(run, dupItems, {}, []);
    expect(bad.hasBlockingErrors).toBe(true);
    expect(bad.errors.some((e) => e.includes('Duplicate payroll entry'))).toBe(true);
  });

  it('computes HR fund balances and enforces insufficient-funds guard', () => {
    const ledger = computeLedgerTotals([
      { id: 'a1', kind: 'allocation', amount: 500000, reference: 'ALLOC-1', createdAt: '2026-12-01T00:00:00Z' },
      { id: 'd1', kind: 'disbursement', amount: 320000, reference: 'UTR-1', monthYear: '2026-12', createdAt: '2026-12-02T00:00:00Z' },
      { id: 'f1', kind: 'failed', amount: 250000, reference: 'BLOCKED', monthYear: '2026-12', createdAt: '2026-12-03T00:00:00Z' },
    ]);
    expect(ledger.allocatedTotal).toBe(500000);
    expect(ledger.spentTotal).toBe(320000);
    expect(ledger.availableBalance).toBe(180000);

    expect(hasSufficientHRFunds(ledger.availableBalance, 180000)).toBe(true);
    expect(hasSufficientHRFunds(ledger.availableBalance, 180001)).toBe(false);
    expect(hasSufficientHRFunds(ledger.availableBalance, 0)).toBe(false);
  });

  it('groups payroll items by identical salary structures and builds monthly breakdown', () => {
    const items: any[] = [
      { id: '1', user_id: 'u1', employee_code: 'E1', employee_name: 'A', basic_pay: 30000, da_amount: 3000, hra_amount: 6000, special_allowance: 1000, epf_employee: 1800, gross_salary: 40000, total_deductions: 2000, net_salary: 38000 },
      { id: '2', user_id: 'u2', employee_code: 'E2', employee_name: 'B', basic_pay: 30000, da_amount: 3000, hra_amount: 6000, special_allowance: 1000, epf_employee: 1800, gross_salary: 40000, total_deductions: 2000, net_salary: 38000 },
      { id: '3', user_id: 'u3', employee_code: 'E3', employee_name: 'C', basic_pay: 50000, da_amount: 5000, hra_amount: 10000, special_allowance: 2000, epf_employee: 1800, gross_salary: 67000, total_deductions: 4000, net_salary: 63000 },
    ];
    const groups = groupPayrollItemsByStructure(items, { u1: { department: 'CSE' }, u3: { department: 'ECE' } });
    expect(groups).toHaveLength(2);
    expect(groups[0].employeeCount).toBe(2);
    expect(groups[0].totalNet).toBe(76000);
    expect(groups[1].employeeCount).toBe(1);

    const monthly = buildMonthlyBreakdown([
      {
        id: 'd1',
        kind: 'disbursement',
        amount: 76000,
        reference: 'UTR-1',
        monthYear: '2026-12',
        createdAt: '2026-12-01T00:00:00Z',
        employeeBreakdown: [{ employee_code: 'E1', employee_name: 'A', gross: 40000, deductions: 2000, net: 38000 }],
      },
      { id: 'f1', kind: 'failed', amount: 63000, reference: 'BLK', monthYear: '2026-12', createdAt: '2026-12-01T00:00:00Z' },
    ]);
    expect(monthly).toHaveLength(1);
    expect(monthly[0].disbursedTotal).toBe(76000);
    expect(monthly[0].failedCount).toBe(1);
  });

  it('prevents duplicate corporate payouts and allows retry only on failed transfers', () => {
    expect(maskAccountNumber('123456789012')).toBe('********9012');
    expect(mapBankStatus('processed')).toBe('Verified');
    expect(mapBankStatus('queued')).toBe('Queued');
    expect(mapBankStatus('processing')).toBe('Processing');
    expect(mapBankStatus('reversed')).toBe('Failed');

    const records: CorporateTransferRecord[] = [
      {
        id: 't1',
        runId: 'run-1',
        monthYear: 'December 2026',
        itemId: 'item-verified',
        employeeCode: 'E1',
        employeeName: 'Alice',
        bankAccountMasked: '****1234',
        bankIfsc: 'SBIN0001234',
        amount: 35000,
        payoutId: 'pout_1',
        utr: 'UTR999',
        bankStatus: 'Verified',
        attempt: 1,
        createdAt: '2026-12-01T00:00:00Z',
        updatedAt: '2026-12-01T00:00:00Z',
      },
      {
        id: 't2',
        runId: 'run-1',
        monthYear: 'December 2026',
        itemId: 'item-queued',
        employeeCode: 'E2',
        employeeName: 'Bob',
        bankAccountMasked: '****5678',
        bankIfsc: 'SBIN0001234',
        amount: 28000,
        payoutId: 'pout_2',
        bankStatus: 'Queued',
        attempt: 1,
        createdAt: '2026-12-01T00:00:00Z',
        updatedAt: '2026-12-01T00:00:00Z',
      },
      {
        id: 't3',
        runId: 'run-1',
        monthYear: 'December 2026',
        itemId: 'item-failed',
        employeeCode: 'E3',
        employeeName: 'Carol',
        bankAccountMasked: '****9012',
        bankIfsc: 'SBIN0001234',
        amount: 25000,
        bankStatus: 'Failed',
        attempt: 1,
        createdAt: '2026-12-01T00:00:00Z',
        updatedAt: '2026-12-01T00:00:00Z',
      },
    ];

    expect(canInitiateTransfer(records, 'run-1', 'item-new')).toEqual({ allowed: true, nextAttempt: 1 });
    expect(canInitiateTransfer(records, 'run-1', 'item-verified').allowed).toBe(false);
    expect(canInitiateTransfer(records, 'run-1', 'item-queued').allowed).toBe(false);
    expect(canInitiateTransfer(records, 'run-1', 'item-failed')).toEqual({ allowed: true, nextAttempt: 2 });
  });
});
