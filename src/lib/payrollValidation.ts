import type { StaffPayrollItem, StaffPayrollRun, StaffServiceRecord } from '@/types/database.types';

export interface PayrollReconciliationReport {
  isBalanced: boolean;
  hasBlockingErrors: boolean;
  errors: string[];
  warnings: string[];
  computedGross: number;
  computedDeductions: number;
  computedNet: number;
  missingSalaryStaffCount: number;
  missingBankCount: number;
}

export function validatePayrollRulesInput(rules: {
  epf: number | null;
  epfCeiling: number | null;
  esi: number | null;
  esiLimit: number | null;
  pt: number | null;
}): string | null {
  if (rules.epf === null || !Number.isFinite(rules.epf) || rules.epf < 0 || rules.epf > 100) {
    return 'EPF rate must be between 0% and 100%.';
  }
  if (rules.esi === null || !Number.isFinite(rules.esi) || rules.esi < 0 || rules.esi > 100) {
    return 'ESI rate must be between 0% and 100%.';
  }
  if (rules.pt === null || !Number.isFinite(rules.pt) || rules.pt < 0) {
    return 'Professional tax must be 0 or a positive amount.';
  }
  if (rules.epfCeiling !== null && (!Number.isFinite(rules.epfCeiling) || rules.epfCeiling <= 0)) {
    return 'EPF wage ceiling must be greater than 0 when specified.';
  }
  if (rules.esiLimit !== null && (!Number.isFinite(rules.esiLimit) || rules.esiLimit <= 0)) {
    return 'ESI gross limit must be greater than 0 when specified.';
  }
  return null;
}

export function validateServiceRecordInput(input: {
  employee_code?: string;
  basic_pay?: number | string;
  da_pct?: number | string;
  hra_pct?: number | string;
  special_allowance?: number | string;
  monthly_tds?: number | string;
  other_deductions?: number | string;
  bank_ifsc?: string;
  pan_number?: string;
}): string | null {
  if (!input.employee_code || !input.employee_code.trim()) {
    return 'Employee ID / Code is required.';
  }
  const basic = Number(input.basic_pay);
  if (!Number.isFinite(basic) || basic <= 0) {
    return 'Basic pay must be greater than ₹0.';
  }
  const da = Number(input.da_pct ?? 0);
  const hra = Number(input.hra_pct ?? 0);
  const special = Number(input.special_allowance ?? 0);
  const tds = Number(input.monthly_tds ?? 0);
  const other = Number(input.other_deductions ?? 0);

  if (!Number.isFinite(da) || da < 0 || da > 200) return 'DA % must be between 0 and 200.';
  if (!Number.isFinite(hra) || hra < 0 || hra > 100) return 'HRA % must be between 0 and 100.';
  if (!Number.isFinite(special) || special < 0) return 'Special allowance cannot be negative.';
  if (!Number.isFinite(tds) || tds < 0) return 'Monthly TDS cannot be negative.';
  if (!Number.isFinite(other) || other < 0) return 'Other deductions cannot be negative.';

  const projectedGross = basic + (basic * da) / 100 + (basic * hra) / 100 + special;
  if (tds + other > projectedGross) {
    return 'Fixed monthly deductions (TDS + Other) cannot exceed projected gross salary.';
  }

  if (input.bank_ifsc && input.bank_ifsc.trim()) {
    const ifsc = input.bank_ifsc.trim().toUpperCase();
    if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc)) {
      return 'Invalid Bank IFSC format (expected 11 characters, e.g. SBIN0001234).';
    }
  }

  if (input.pan_number && input.pan_number.trim()) {
    const pan = input.pan_number.trim().toUpperCase();
    if (!/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(pan)) {
      return 'Invalid PAN format (expected 10 characters, e.g. ABCDE1234F).';
    }
  }

  return null;
}

export function validateDisbursementReference(
  reference: string,
  existingRuns: StaffPayrollRun[],
  currentRunId: string
): string | null {
  const clean = (reference || '').trim();
  if (clean.length < 4) {
    return 'Bank batch or transaction reference must be at least 4 characters.';
  }
  const duplicate = existingRuns.find(
    (r) =>
      r.id !== currentRunId &&
      r.status === 'Disbursed' &&
      (r as any).payment_reference &&
      String((r as any).payment_reference).trim().toLowerCase() === clean.toLowerCase()
  );
  if (duplicate) {
    return `Reference "${clean}" was already used for ${duplicate.month_year}. Enter a unique bank reference.`;
  }
  return null;
}

export function reconcilePayrollRun(
  run: StaffPayrollRun | null,
  items: StaffPayrollItem[],
  bankMap: Record<string, { bank_account_no?: string | null; bank_ifsc?: string | null }>,
  staffRecords: StaffServiceRecord[]
): PayrollReconciliationReport {
  if (!run) {
    return {
      isBalanced: true,
      hasBlockingErrors: false,
      errors: [],
      warnings: [],
      computedGross: 0,
      computedDeductions: 0,
      computedNet: 0,
      missingSalaryStaffCount: 0,
      missingBankCount: 0,
    };
  }

  const errors: string[] = [];
  const warnings: string[] = [];

  const computedGross = items.reduce((s, i) => s + Number(i.gross_salary || 0), 0);
  const computedDeductions = items.reduce((s, i) => s + Number(i.total_deductions || 0), 0);
  const computedNet = items.reduce((s, i) => s + Number(i.net_salary || 0), 0);

  const isBalanced =
    Math.abs(computedGross - Number(run.total_gross_disbursed || 0)) < 1 &&
    Math.abs(computedDeductions - Number(run.total_deductions || 0)) < 1 &&
    Math.abs(computedNet - Number(run.total_net_disbursed || 0)) < 1 &&
    items.length === Number(run.total_employees || 0);

  if (!isBalanced && items.length > 0) {
    errors.push('Payroll run totals do not match the sum of individual employee payslip lines.');
  }

  // Check duplicate employees inside the same run
  const seenEmployees = new Set<string>();
  for (const item of items) {
    const key = item.user_id || item.employee_code;
    if (seenEmployees.has(key)) {
      errors.push(`Duplicate payroll entry detected for ${item.employee_name} (${item.employee_code}).`);
    }
    seenEmployees.add(key);

    if (Number(item.net_salary || 0) < 0) {
      errors.push(`Negative net salary (₹${item.net_salary}) for ${item.employee_name}.`);
    } else if (Number(item.net_salary || 0) === 0 && Number(item.days_worked || 0) > 0) {
      warnings.push(`Zero net salary for ${item.employee_name} despite ${item.days_worked} worked days.`);
    }

    if (Number(item.gross_salary || 0) - Number(item.total_deductions || 0) !== Number(item.net_salary || 0)) {
      errors.push(`Gross minus deductions does not equal net salary for ${item.employee_name}.`);
    }
  }

  const missingSalaryStaffCount = staffRecords.filter(
    (r) => r.status === 'Active' && Number(r.basic_pay || 0) <= 0
  ).length;
  if (missingSalaryStaffCount > 0) {
    warnings.push(`${missingSalaryStaffCount} active staff service record(s) have Basic Pay ≤ ₹0 and were excluded.`);
  }

  const missingBankCount = items.filter((i) => {
    const b = i.user_id ? bankMap[i.user_id] : undefined;
    return !b?.bank_account_no || !b?.bank_ifsc;
  }).length;
  if (missingBankCount > 0) {
    warnings.push(`${missingBankCount} employee(s) are missing bank account number or IFSC for bank advice.`);
  }

  return {
    isBalanced,
    hasBlockingErrors: errors.length > 0,
    errors,
    warnings,
    computedGross,
    computedDeductions,
    computedNet,
    missingSalaryStaffCount,
    missingBankCount,
  };
}
