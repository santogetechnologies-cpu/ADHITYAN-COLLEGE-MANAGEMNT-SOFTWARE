import { describe, it, expect, vi } from 'vitest';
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
import {
  computeMonthlyStaffPayrollPreview,
  DEFAULT_LEAVE_DEDUCTION_RULES,
  parseLeaveDeductionRules,
  serializeLeaveDeductionRules,
} from '@/services/hrAttendanceLeaveService';
import {
  countMonthWorkingDays,
  DEFAULT_PAYROLL_RULE_VERSION,
  resolveEffectivePayrollRule,
  type PayrollRuleVersion,
} from '@/services/hrPayrollRulesService';
import { hrPayrollNotificationService } from '@/services/hrPayrollNotificationService';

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

  it('serializes and parses leave deduction rules without breaking LOP leave types', () => {
    const serialized = serializeLeaveDeductionRules({
      fullDayDeductionPct: 100,
      halfDayDeductionPct: 50,
      permissionFreeHours: 3,
      permissionHourlyDeductionPct: 15,
      lopLeaveTypes: ['LOP', 'Unpaid Leave'],
    });
    expect(serialized).toContain('LOP');
    expect(serialized).toContain('Unpaid Leave');
    const parsed = parseLeaveDeductionRules(serialized);
    expect(parsed.permissionFreeHours).toBe(3);
    expect(parsed.permissionHourlyDeductionPct).toBe(15);
    expect(parsed.lopLeaveTypes).toEqual(['LOP', 'Unpaid Leave']);
  });

  it('calculates monthly attendance, approved LOP without double-counting, half-days, and excess permission deductions', () => {
    const preview = computeMonthlyStaffPayrollPreview({
      record: {
        id: 'sr-1',
        user_id: 'u-1',
        employee_code: 'EMP-10',
        designation: 'Lecturer',
        department: 'MLT',
        qualification: 'M.Sc',
        date_of_joining: '2025-01-01',
        employment_type: 'Permanent',
        basic_pay: 30000,
        da_pct: 0,
        hra_pct: 0,
        special_allowance: 0,
        epf_opt_out: true,
        monthly_tds: 0,
        other_deductions: 0,
        status: 'Active',
        created_at: '',
        updated_at: '',
      },
      employeeName: 'Dr. Test',
      monthIso: '2026-04', // 30 days -> dailyGross = 1000
      settings: {
        configured: true,
        epf_rate_pct: 12,
        epf_wage_ceiling: 15000,
        esi_rate_pct: 0.75,
        esi_gross_limit: 21000,
        professional_tax_monthly: 200,
        lop_leave_types: ['LOP'],
      },
      rules: DEFAULT_LEAVE_DEDUCTION_RULES,
      attendanceRecords: [
        { id: 'a1', date: '2026-04-02', monthIso: '2026-04', userId: 'u-1', employeeCode: 'EMP-10', employeeName: 'Dr. Test', department: 'MLT', status: 'Absent', permissionHours: 0, updatedAt: '' },
        { id: 'a2', date: '2026-04-03', monthIso: '2026-04', userId: 'u-1', employeeCode: 'EMP-10', employeeName: 'Dr. Test', department: 'MLT', status: 'Half-day', permissionHours: 0, updatedAt: '' },
        { id: 'a3', date: '2026-04-04', monthIso: '2026-04', userId: 'u-1', employeeCode: 'EMP-10', employeeName: 'Dr. Test', department: 'MLT', status: 'Permission', permissionHours: 4, updatedAt: '' },
      ],
      approvedLeaves: [
        // 2026-04-02 overlaps with Absent above (must not double-count), 2026-04-06 (Monday) is additional LOP
        { id: 'l1', user_id: 'u-1', staff_name: 'Dr. Test', department: 'MLT', leave_type: 'LOP', start_date: '2026-04-02', end_date: '2026-04-02', total_days: 1, reason: 'Personal', status: 'Approved', created_at: '', updated_at: '' },
        { id: 'l2', user_id: 'u-1', staff_name: 'Dr. Test', department: 'MLT', leave_type: 'LOP', start_date: '2026-04-06', end_date: '2026-04-06', total_days: 1, reason: 'Personal', status: 'Approved', created_at: '', updated_at: '' },
      ],
    });

    // 2 unique full LOP/Absent days = 2000; 1 half-day = 500; 2 excess perm hrs * 12.5% * 1000 = 250 -> 2750
    expect(preview.effectiveLopDays).toBe(2);
    expect(preview.leaveAndPermissionDeduction).toBe(2750);
    expect(preview.ptDeduction).toBe(200);
    expect(preview.totalDeductions).toBe(2950);
    expect(preview.finalNetPayable).toBe(27050);
  });

  it('applies payroll rules strictly by effective date and handles holidays, late arrivals, and overtime', () => {
    const versions: PayrollRuleVersion[] = [
      {
        ...DEFAULT_PAYROLL_RULE_VERSION,
        id: 'v1',
        name: '2026 Base Rule',
        effectiveFrom: '2026-01-01',
        lateGraceCount: 1,
        lateDeductionPctPerOccurrence: 20,
        overtimeHourlyMultiplier: 2,
        holidays: [{ date: '2026-04-14', name: 'Ambedkar Jayanti' }],
        globalAllowanceMonthly: 1000,
        globalDeductionMonthly: 500,
      },
      {
        ...DEFAULT_PAYROLL_RULE_VERSION,
        id: 'v2',
        name: '2027 Future Rule',
        effectiveFrom: '2027-01-01',
        professionalTaxMonthly: 500,
        globalAllowanceMonthly: 9999,
      },
    ];

    // 2026-04 must resolve v1, NOT future v2
    const activeForApril = resolveEffectivePayrollRule(versions, '2026-04-30');
    expect(activeForApril.id).toBe('v1');
    expect(resolveEffectivePayrollRule(versions, '2027-01-15').id).toBe('v2');

    const preview = computeMonthlyStaffPayrollPreview({
      record: {
        id: 'sr-2',
        user_id: 'u-2',
        employee_code: 'EMP-20',
        designation: 'Professor',
        department: 'CSE',
        qualification: 'Ph.D',
        date_of_joining: '2025-01-01',
        employment_type: 'Permanent',
        basic_pay: 29000, // + 1000 globalAllowance = 30000 baseGross -> 1000/day, 125/hr
        da_pct: 0,
        hra_pct: 0,
        special_allowance: 0,
        epf_opt_out: true,
        monthly_tds: 0,
        other_deductions: 0,
        status: 'Active',
        created_at: '',
        updated_at: '',
      },
      employeeName: 'Prof. Rules',
      monthIso: '2026-04',
      settings: null,
      rules: DEFAULT_LEAVE_DEDUCTION_RULES,
      ruleVersion: activeForApril,
      attendanceRecords: [
        // Holiday absent should NOT be deducted
        { id: 'h1', date: '2026-04-14', monthIso: '2026-04', userId: 'u-2', employeeCode: 'EMP-20', employeeName: 'Prof. Rules', department: 'CSE', status: 'Absent', permissionHours: 0, updatedAt: '' },
        // 2 lates (1 grace -> 1 excess late * 20% * 1000 = 200) + 4 OT hrs (4 * 125 * 2 = 1000)
        { id: 'l1', date: '2026-04-15', monthIso: '2026-04', userId: 'u-2', employeeCode: 'EMP-20', employeeName: 'Prof. Rules', department: 'CSE', status: 'Present', permissionHours: 0, isLate: true, overtimeHours: 4, updatedAt: '' },
        { id: 'l2', date: '2026-04-16', monthIso: '2026-04', userId: 'u-2', employeeCode: 'EMP-20', employeeName: 'Prof. Rules', department: 'CSE', status: 'Present', permissionHours: 0, isLate: true, overtimeHours: 0, updatedAt: '' },
      ],
      approvedLeaves: [],
    });

    expect(preview.effectiveLopDays).toBe(0);
    expect(preview.overtimePay).toBe(1000);
    expect(preview.monthlyGross).toBe(31000);
    expect(preview.lateDeduction).toBe(200);
    expect(preview.ruleDeduction).toBe(500);
    expect(preview.ptDeduction).toBe(200);
    expect(preview.totalDeductions).toBe(900);
    expect(preview.finalNetPayable).toBe(30100);
  });

  it('excludes weekly off days from working days & LOP and sends salary notifications only for Verified payouts', async () => {
    // April 2026 has 30 days, 4 Sundays (Apr 5, 12, 19, 26) + 1 holiday -> 25 working days
    expect(
      countMonthWorkingDays('2026-04', [0], [{ date: '2026-04-14', name: 'Holiday' }])
    ).toBe(25);

    const notifStore: Record<string, any> = {};
    const { supabase } = await import('@/lib/supabase');
    const appSettingsClient = await import('@/lib/appSettingsClient');
    const fromSpy = vi.spyOn(supabase as any, 'from').mockImplementation(() => ({
      select: () => ({
        eq: (_col: string, key: string) => ({
          maybeSingle: async () => ({ data: notifStore[key] ? { value: notifStore[key] } : null, error: null }),
        }),
      }),
    }));
    const saveSpy = vi.spyOn(appSettingsClient, 'saveHrAppSetting').mockImplementation(async (key, val) => {
      notifStore[key] = val;
    });

    try {
      await hrPayrollNotificationService.sendSalaryCreditedNotification({
        userId: 'staff-u1',
        employeeCode: 'EMP-1',
        amount: 30000,
        monthYear: 'April 2026',
        reference: 'FAIL-1',
        bankStatus: 'Failed',
      });
      await hrPayrollNotificationService.sendSalaryCreditedNotification({
        userId: 'staff-u1',
        employeeCode: 'EMP-1',
        amount: 30000,
        monthYear: 'April 2026',
        reference: 'PEND-1',
        bankStatus: 'Processing',
      });
      expect(await hrPayrollNotificationService.getNotificationsForUser('staff-u1')).toHaveLength(0);

      await hrPayrollNotificationService.sendSalaryCreditedNotification({
        userId: 'staff-u1',
        employeeCode: 'EMP-1',
        amount: 30000,
        monthYear: 'April 2026',
        reference: 'UTR-123',
        bankStatus: 'Verified',
      });
      const list = await hrPayrollNotificationService.getNotificationsForUser('staff-u1');
      expect(list).toHaveLength(1);
      expect(list[0].type).toBe('salary_credited');
      expect(list[0].reference).toBe('UTR-123');
    } finally {
      fromSpy.mockRestore();
      saveSpy.mockRestore();
    }
  });

  it('handles On Duty, Half Day, approved paid leaves, duplicate date prevention, and unverified drafts in payroll', () => {
    const preview = computeMonthlyStaffPayrollPreview({
      record: {
        id: 'sr-3',
        user_id: 'u-3',
        employee_code: 'RCP-01',
        designation: 'Receptionist',
        department: 'Front Office & Reception',
        qualification: 'B.Com',
        date_of_joining: '2025-01-01',
        employment_type: 'Permanent',
        basic_pay: 30000,
        da_pct: 0,
        hra_pct: 0,
        special_allowance: 0,
        epf_opt_out: true,
        monthly_tds: 0,
        other_deductions: 0,
        status: 'Active',
        created_at: '',
        updated_at: '',
      },
      employeeName: 'Reception Staff',
      monthIso: '2026-04', // 30 days -> 1000/day
      settings: {
        configured: true,
        epf_rate_pct: 12,
        epf_wage_ceiling: 15000,
        esi_rate_pct: 0.75,
        esi_gross_limit: 21000,
        professional_tax_monthly: 200,
        lop_leave_types: ['LOP', 'Unpaid'],
      },
      rules: DEFAULT_LEAVE_DEDUCTION_RULES,
      attendanceRecords: [
        // On Duty -> paid, presentDays +1
        { id: 'od1', date: '2026-04-01', monthIso: '2026-04', userId: 'u-3', employeeCode: 'RCP-01', employeeName: 'Reception Staff', department: 'Front Office & Reception', status: 'On Duty', permissionHours: 0, verified: true, updatedAt: '2026-04-01T10:00:00Z' },
        // Duplicate entries for 2026-04-02 -> newer Present replaces older Absent
        { id: 'dup-old', date: '2026-04-02', monthIso: '2026-04', userId: 'u-3', employeeCode: 'RCP-01', employeeName: 'Reception Staff', department: 'Front Office & Reception', status: 'Absent', permissionHours: 0, verified: true, updatedAt: '2026-04-02T09:00:00Z' },
        { id: 'dup-new', date: '2026-04-02', monthIso: '2026-04', userId: 'u-3', employeeCode: 'RCP-01', employeeName: 'Reception Staff', department: 'Front Office & Reception', status: 'Present', permissionHours: 0, verified: true, updatedAt: '2026-04-02T12:00:00Z' },
        // Leave covered by Approved Casual Leave -> 0 deduction
        { id: 'cl1', date: '2026-04-03', monthIso: '2026-04', userId: 'u-3', employeeCode: 'RCP-01', employeeName: 'Reception Staff', department: 'Front Office & Reception', status: 'Leave', permissionHours: 0, verified: true, updatedAt: '2026-04-03T10:00:00Z' },
        // Verified Half Day -> 500 deduction
        { id: 'hd1', date: '2026-04-04', monthIso: '2026-04', userId: 'u-3', employeeCode: 'RCP-01', employeeName: 'Reception Staff', department: 'Front Office & Reception', status: 'Half Day', permissionHours: 0, verified: true, updatedAt: '2026-04-04T10:00:00Z' },
        // Unverified Draft Absent -> ignored until verified
        { id: 'draft1', date: '2026-04-07', monthIso: '2026-04', userId: 'u-3', employeeCode: 'RCP-01', employeeName: 'Reception Staff', department: 'Front Office & Reception', status: 'Absent', permissionHours: 0, verified: false, updatedAt: '2026-04-07T10:00:00Z' },
      ],
      approvedLeaves: [
        { id: 'lv-cl', user_id: 'u-3', staff_name: 'Reception Staff', department: 'Front Office & Reception', leave_type: 'Casual Leave (CL)', start_date: '2026-04-03', end_date: '2026-04-03', total_days: 1, reason: 'Family', status: 'Approved', created_at: '', updated_at: '' },
      ],
    });

    expect(preview.onDutyDays).toBe(1);
    expect(preview.presentDays).toBe(2); // On Duty + deduplicated Present
    expect(preview.approvedPaidLeaveDays).toBe(1);
    expect(preview.halfDays).toBe(1);
    expect(preview.effectiveLopDays).toBe(0);
    expect(preview.verifiedAttendanceDays).toBe(4);
    expect(preview.leaveAndPermissionDeduction).toBe(500);
    expect(preview.finalNetPayable).toBe(29300); // 30000 - 500 half day - 200 PT
  });
});
