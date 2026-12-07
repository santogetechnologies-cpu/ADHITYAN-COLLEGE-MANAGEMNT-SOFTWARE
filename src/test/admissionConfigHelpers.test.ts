import { describe, expect, it } from 'vitest';
import {
  buildPrefixedStudentId,
  calculateAdmissionPayable,
  checkEligibilityPercent,
  evaluateAdmissionCycleWindow,
  evaluateEntranceTestResult,
  resolveCourseFeeRule,
} from '@/lib/admissionConfigHelpers';
import { DEFAULT_ADMISSION_CONFIG, type CourseFeeRule } from '@/services/admissionConfigService';

describe('admissionConfigHelpers', () => {
  it('evaluates admission cycle window accurately', () => {
    const base = { ...DEFAULT_ADMISSION_CONFIG.general };
    expect(evaluateAdmissionCycleWindow(base, '2026-06-15')).toEqual({ isOpen: true, reason: null });

    expect(evaluateAdmissionCycleWindow({ ...base, cycleStatus: 'Closed' }, '2026-06-15').isOpen).toBe(false);
    expect(evaluateAdmissionCycleWindow({ ...base, cycleStatus: 'Upcoming' }, '2026-06-15').isOpen).toBe(false);
    expect(evaluateAdmissionCycleWindow(base, '2026-03-01').isOpen).toBe(false);
    expect(evaluateAdmissionCycleWindow(base, '2026-10-15').isOpen).toBe(false);
  });

  it('resolves course fee rule by course and academic year with course fallback', () => {
    const rules: CourseFeeRule[] = [
      {
        id: 'B.Sc Cardiac Technology::2025-26',
        courseName: 'B.Sc Cardiac Technology',
        academicYear: '2025-26',
        applicationFee: 400,
        tuitionFee: 70000,
        admissionFee: 5000,
        labFee: 3000,
        allowInstallments: true,
        scholarshipEligible: true,
      },
      {
        id: 'B.Sc Cardiac Technology::2026-27',
        courseName: 'B.Sc Cardiac Technology',
        academicYear: '2026-27',
        applicationFee: 600,
        tuitionFee: 85000,
        admissionFee: 7500,
        labFee: 4500,
        allowInstallments: true,
        scholarshipEligible: true,
      },
    ];

    const exact = resolveCourseFeeRule(rules, 'B.Sc Cardiac Technology', '2026-27');
    expect(exact?.applicationFee).toBe(600);
    expect(exact?.tuitionFee).toBe(85000);

    const fallback = resolveCourseFeeRule(rules, 'B.Sc Cardiac Technology', '2027-28');
    expect(fallback?.academicYear).toBe('2025-26');

    expect(resolveCourseFeeRule(rules, 'Unknown Course', '2026-27')).toBeNull();
  });

  it('validates qualifying aggregate percentage against Admin cutoff', () => {
    expect(checkEligibilityPercent('72', 50).valid).toBe(true);
    expect(checkEligibilityPercent('49', 50).valid).toBe(false);
    expect(checkEligibilityPercent('', 50).valid).toBe(true);
    expect(checkEligibilityPercent('abc', 50).valid).toBe(false);
  });

  it('builds Student ID using configured prefix and academic year', () => {
    expect(buildPrefixedStudentId('med', '2027-28', '0042')).toBe('MED-2027-0042');
    expect(buildPrefixedStudentId('ADH', '2026-27', '1234')).toBe('ADH-2026-1234');
  });

  it('auto-calculates exact Admin-configured fees without user-entered amounts', () => {
    const rule: CourseFeeRule = {
      id: 'B.Sc MLT::2026-27',
      courseName: 'B.Sc MLT',
      academicYear: '2026-27',
      applicationFee: 500,
      tuitionFee: 60000,
      admissionFee: 5000,
      labFee: 2500,
      allowInstallments: true,
      scholarshipEligible: false,
    };

    const appOnly = calculateAdmissionPayable(rule, 50000, 'application_only');
    expect(appOnly.hasConfiguredRule).toBe(true);
    expect(appOnly.selectedPayable).toBe(500);
    expect(appOnly.fullTotal).toBe(68000);

    const fullProg = calculateAdmissionPayable(rule, 50000, 'full_program');
    expect(fullProg.selectedPayable).toBe(68000);

    const fallback = calculateAdmissionPayable(null, 45000, 'application_only');
    expect(fallback.hasConfiguredRule).toBe(false);
    expect(fallback.selectedPayable).toBe(45000);
  });

  it('evaluates Entrance Test Pass/Fail status using configured max and pass marks', () => {
    expect(evaluateEntranceTestResult(75, 100, 100, 40)).toEqual({
      status: 'Pass',
      percentage: 75,
      passThresholdForTest: 40,
    });
    expect(evaluateEntranceTestResult(40, 100, 100, 40).status).toBe('Pass');
    expect(evaluateEntranceTestResult(39.5, 100, 100, 40).status).toBe('Fail');
    expect(evaluateEntranceTestResult(25, 50, 100, 40)).toEqual({
      status: 'Pass',
      percentage: 50,
      passThresholdForTest: 20,
    });
    expect(evaluateEntranceTestResult(null, 100, 100, 40).status).toBe('Pending');
  });
});
