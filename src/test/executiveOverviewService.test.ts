import { describe, it, expect } from 'vitest';
import { computeExecutiveOverview, type ExecutiveOverviewRawData } from '@/services/executiveOverviewService';

function makeRaw(overrides: Partial<ExecutiveOverviewRawData> = {}): ExecutiveOverviewRawData {
  return {
    profiles: [
      { id: '1', role: 'student', status: 'active', department: 'B.Sc MLT' },
      { id: '2', role: 'student', status: 'active', department: 'B.Sc MLT' },
      { id: '3', role: 'parent', status: 'active' },
      { id: '4', role: 'teacher', status: 'active', department: 'B.Sc MLT' },
      { id: '5', role: 'admin', status: 'active' },
    ],
    departments: [{ id: 'd1', name: 'B.Sc MLT', code: 'MLT' }],
    admissions: [
      { id: 'a1', applicant_name: 'Kavin', status: 'Submitted', class_name: 'B.Sc MLT', created_at: new Date().toISOString() },
      { id: 'a2', applicant_name: 'Anu', status: 'Approved', class_name: 'B.Sc MLT', created_at: new Date().toISOString() },
    ],
    fees: [
      { id: 'f1', paid_amount: 175000, total_due: 0, original_amount: 175000, status: 'paid', description: 'Tuition Fee', created_at: new Date().toISOString() },
      { id: 'f2', paid_amount: 6500, total_due: 58500, original_amount: 65000, status: 'partially_paid', description: 'Tuition Fee', created_at: new Date().toISOString() },
      { id: 'f3', paid_amount: 0, total_due: 10000, original_amount: 10000, status: 'pending', description: 'Hostel Fee', created_at: new Date().toISOString() },
    ],
    transactions: [
      { id: 't1', type: 'Fee Payment', status: 'Approved', amount: 181500, description: 'Fee Receipt', created_at: new Date().toISOString() },
      { id: 't2', type: 'Admission Deposit', status: 'Approved', amount: 122500, description: 'Admission Deposit', created_at: new Date().toISOString() },
      { id: 't3', type: 'Payroll', status: 'Approved', amount: 2111000, description: 'Monthly Payroll', created_at: new Date().toISOString() },
      { id: 't4', type: 'maintenance', status: 'Approved', amount: 5000, description: 'Lab AC', created_at: new Date().toISOString() },
    ],
    payrollRuns: [
      { id: 'r1', status: 'Draft', total_net_disbursed: 63069, created_at: new Date().toISOString() },
      { id: 'r2', status: 'Cancelled', total_net_disbursed: 174115, created_at: new Date().toISOString() },
    ],
    staffLeaves: [{ id: 'l1', status: 'Pending' }],
    naac: [{ id: 'n1', completion_percentage: 70 }, { id: 'n2', completion_percentage: 90 }],
    attendanceMetrics: { rate: 0, totalRecords: 0, presentRecords: 0 },
    examResults: [],
    vehicles: [],
    hostelRooms: [{ id: 'h1', capacity: 10, current_occupancy: 4 }],
    libraryBooks: [{ id: 'b1', total_copies: 10, available_copies: 8 }],
    libraryCirculation: [],
    inventoryItems: [{ id: 'i1', current_stock: 5 }, { id: 'i2', current_stock: 0 }],
    inventoryTx: [{ id: 'it1', status: 'pending' }],
    concerns: [{ id: 'c1', status: 'Pending' }],
    enquiries: [{ id: 'e1', status: 'new' } as any],
    auditLogs: [{ id: 'al1', action: 'login', entity_type: 'auth', user_email: 'admin@college.edu', created_at: new Date().toISOString() }],
    ...overrides,
  };
}

describe('computeExecutiveOverview', () => {
  it('reconciles fee collections, admission deposits, dues, and expenses without double-counting', () => {
    const m = computeExecutiveOverview(makeRaw(), 'all');
    expect(m.financials.feeCollected).toBe(181500);
    expect(m.financials.admissionDeposits).toBe(122500);
    expect(m.financials.totalRevenue).toBe(304000); // 181500 + 122500 (no double-count of Fee Payment!)
    expect(m.financials.pendingDues).toBe(68500); // 58500 + 10000
    expect(m.financials.totalExpectedFees).toBe(250000);
    expect(m.financials.collectionHealth).toBe(73);
    expect(m.financials.payrollExpenses).toBe(2111000);
    expect(m.financials.operationalExpenses).toBe(5000);
    expect(m.financials.totalExpenses).toBe(2116000);
  });

  it('excludes cancelled payroll runs and reports null for empty attendance/exam/transport', () => {
    const m = computeExecutiveOverview(makeRaw(), 'all');
    expect(m.payroll.draftRunsCount).toBe(1);
    expect(m.payroll.draftNetTotal).toBe(63069);
    expect(m.academics.attendanceRate).toBeNull();
    expect(m.academics.examAveragePct).toBeNull();
    const transport = m.moduleStatus.find((x) => x.module === 'Transport Fleet');
    expect(transport?.completion).toBeNull();
  });

  it('filters records accurately by date range including Today', () => {
    const oldDate = '2020-01-01T00:00:00.000Z';
    const yesterday = new Date(Date.now() - 86_400_000).toISOString();
    const m7d = computeExecutiveOverview(
      makeRaw({
        fees: [{ id: 'f-old', paid_amount: 5000, total_due: 1000, status: 'partially_paid', created_at: oldDate }],
        transactions: [{ id: 't-old', type: 'Admission Deposit', status: 'Approved', amount: 9000, created_at: oldDate }],
      }),
      '7d'
    );
    expect(m7d.financials.totalRevenue).toBe(0);
    expect(m7d.financials.pendingDues).toBe(0);
    expect(m7d.financials.collectionHealth).toBeNull();

    const mToday = computeExecutiveOverview(
      makeRaw({
        fees: [
          { id: 'f-yest', paid_amount: 5000, total_due: 1000, status: 'partially_paid', created_at: yesterday },
          { id: 'f-today', paid_amount: 2500, total_due: 500, status: 'partially_paid', created_at: new Date().toISOString() },
        ],
        transactions: [{ id: 't-yest', type: 'Admission Deposit', status: 'Approved', amount: 9000, created_at: yesterday }],
      }),
      'today'
    );
    expect(mToday.financials.feeCollected).toBe(2500);
    expect(mToday.financials.pendingDues).toBe(500);
    expect(mToday.financials.admissionDeposits).toBe(0);
  });
});
