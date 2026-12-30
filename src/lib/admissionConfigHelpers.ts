import type { AdmissionGeneralConfig, CourseFeeRule } from '@/services/admissionConfigService';

export interface CycleWindowStatus {
  isOpen: boolean;
  reason: string | null;
}

/**
 * Evaluates whether admissions are currently open based on Admin's
 * cycleStatus and [applicationStartDate, applicationEndDate] window.
 */
export function evaluateAdmissionCycleWindow(
  general: AdmissionGeneralConfig,
  todayIso: string = new Date().toISOString().slice(0, 10)
): CycleWindowStatus {
  if (general.cycleStatus === 'Closed') {
    return { isOpen: false, reason: 'Admissions are currently Closed by Admin.' };
  }
  if (general.cycleStatus === 'Upcoming') {
    return {
      isOpen: false,
      reason: general.applicationStartDate
        ? `Admissions are Upcoming and scheduled to open on ${general.applicationStartDate}.`
        : 'Admissions are marked as Upcoming by Admin.',
    };
  }
  if (general.applicationStartDate && todayIso < general.applicationStartDate) {
    return {
      isOpen: false,
      reason: `Application window opens on ${general.applicationStartDate}.`,
    };
  }
  if (general.applicationEndDate && todayIso > general.applicationEndDate) {
    return {
      isOpen: false,
      reason: `Application window closed on ${general.applicationEndDate}.`,
    };
  }
  return { isOpen: true, reason: null };
}

/**
 * Finds the matching CourseFeeRule for a course and active academic year,
 * falling back to any rule for that course if year-specific rule is absent.
 */
export function resolveCourseFeeRule(
  feeRules: CourseFeeRule[],
  courseName: string,
  academicYear: string
): CourseFeeRule | null {
  if (!courseName || feeRules.length === 0) return null;
  const normCourse = courseName.trim().toLowerCase();
  const normYear = academicYear.trim().toLowerCase();

  return (
    feeRules.find(
      (r) =>
        r.courseName.trim().toLowerCase() === normCourse &&
        r.academicYear.trim().toLowerCase() === normYear
    ) ||
    feeRules.find((r) => r.courseName.trim().toLowerCase() === normCourse) ||
    null
  );
}

/**
 * Validates candidate qualifying aggregate percentage against Admin's
 * configured minEligibilityPercent.
 */
export function checkEligibilityPercent(
  qualifyingScoreRaw: string | number | undefined,
  minEligibilityPercent: number
): { valid: boolean; message: string | null } {
  const cutoff = Number(minEligibilityPercent) || 0;
  if (cutoff <= 0) return { valid: true, message: null };
  if (qualifyingScoreRaw === undefined || String(qualifyingScoreRaw).trim() === '') {
    return { valid: true, message: null };
  }
  const score = Number(qualifyingScoreRaw);
  if (!Number.isFinite(score)) {
    return { valid: false, message: 'Enter a valid numeric qualifying percentage.' };
  }
  if (score < cutoff) {
    return {
      valid: false,
      message: `Aggregate ${score}% is below the configured minimum eligibility cutoff of ${cutoff}%.`,
    };
  }
  return { valid: true, message: null };
}

/**
 * Builds a Student ID using Admin's configured prefix and active academic year.
 */
export function buildPrefixedStudentId(
  prefix: string,
  academicYear: string,
  sequenceHint?: string
): string {
  const cleanPrefix = (prefix || 'ADH').trim().toUpperCase().replace(/[^A-Z0-9]/g, '') || 'ADH';
  const yearMatch = (academicYear || '').match(/\d{4}/);
  const yearPart = yearMatch ? yearMatch[0] : String(new Date().getFullYear());
  const suffix = sequenceHint || String(Math.floor(1000 + Math.random() * 9000));
  return `${cleanPrefix}-${yearPart}-${suffix}`;
}

export type AdmissionFeePlan = 'application_only' | 'application_and_admission' | 'full_program';

export interface AdmissionPayableBreakdown {
  applicationFee: number;
  admissionFee: number;
  tuitionFee: number;
  labFee: number;
  fullTotal: number;
  admissionCounterTotal: number;
  selectedPayable: number;
  hasConfiguredRule: boolean;
}

/**
 * Automatically calculates exact Admin-configured fees strictly from
 * Admin → Admission Setup → Fee Configuration (admission_config.feeRules).
 * Never uses fallback/hardcoded amounts. Semester Fee and Lab Fee are NOT
 * collected during admission counter deposit.
 */
export function calculateAdmissionPayable(
  feeRule: CourseFeeRule | null,
  _fallbackTuition: number,
  plan: AdmissionFeePlan,
  includeAdmissionFee?: boolean
): AdmissionPayableBreakdown {
  if (!feeRule) {
    return {
      applicationFee: 0,
      admissionFee: 0,
      tuitionFee: 0,
      labFee: 0,
      fullTotal: 0,
      admissionCounterTotal: 0,
      selectedPayable: 0,
      hasConfiguredRule: false,
    };
  }
  const applicationFee = Math.max(0, Number(feeRule.applicationFee) || 0);
  const admissionFee = Math.max(0, Number(feeRule.admissionFee) || 0);
  const tuitionFee = Math.max(0, Number(feeRule.tuitionFee) || 0);
  const labFee = Math.max(0, Number(feeRule.labFee) || 0);
  const fullTotal = applicationFee + admissionFee + tuitionFee + labFee;
  const admissionCounterTotal = applicationFee + admissionFee;
  const payAdmissionNow =
    typeof includeAdmissionFee === 'boolean'
      ? includeAdmissionFee
      : plan === 'application_and_admission';
  const selectedPayable = applicationFee + (payAdmissionNow ? admissionFee : 0);

  return {
    applicationFee,
    admissionFee,
    tuitionFee,
    labFee,
    fullTotal,
    admissionCounterTotal,
    selectedPayable,
    hasConfiguredRule: true,
  };
}

export interface EntranceTestEvaluation {
  status: 'Pass' | 'Fail' | 'Pending';
  percentage: number | null;
  passThresholdForTest: number;
}

/**
 * Automatically evaluates Entrance Test Pass/Fail status using Admin-configured
 * maximum and pass marks.
 */
export function evaluateEntranceTestResult(
  score: number | null | undefined,
  maxScore: number | null | undefined,
  configuredMaxMarks: number,
  configuredPassMarks: number
): EntranceTestEvaluation {
  const safeCfgMax = Number(configuredMaxMarks) > 0 ? Number(configuredMaxMarks) : 100;
  const safeCfgPass = Math.max(0, Number(configuredPassMarks) || 0);
  if (score === null || score === undefined || !Number.isFinite(Number(score)) || !maxScore || Number(maxScore) <= 0) {
    return { status: 'Pending', percentage: null, passThresholdForTest: safeCfgPass };
  }
  const numScore = Number(score);
  const numMax = Number(maxScore);
  const passThresholdForTest = Number(((safeCfgPass / safeCfgMax) * numMax).toFixed(2));
  const percentage = Number(((numScore / numMax) * 100).toFixed(2));
  return {
    status: numScore >= passThresholdForTest ? 'Pass' : 'Fail',
    percentage,
    passThresholdForTest,
  };
}
