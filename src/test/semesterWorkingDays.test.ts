import { describe, it, expect } from 'vitest';
import {
  calculateWorkingDayAttendance,
  calculateCohortWorkingDayAttendance,
  normalizeCourseWorkingDaysKey,
  resolveSemesterWorkingDays,
  SemesterWorkingDaysConfig,
} from '@/services/semesterWorkingDaysService';

describe('semesterWorkingDaysService', () => {
  it('computes Overall Attendance = Total Present Days / Total Semester Working Days * 100 (90 working days, 45 present days = 50%)', () => {
    const records = Array.from({ length: 45 }, (_, i) => {
      const month = i < 30 ? '01' : '02';
      const day = String((i < 30 ? i + 1 : i - 29)).padStart(2, '0');
      return { date: `2026-${month}-${day}`, status: 'present' };
    });

    const result = calculateWorkingDayAttendance(records, 90);
    expect(result.presentDays).toBe(45);
    expect(result.workingDays).toBe(90);
    expect(result.denominatorDays).toBe(90);
    expect(result.percentage).toBe(50);
  });

  it('does not double-count multiple periods on the same day', () => {
    const records = [
      { date: '2026-12-09', status: 'present', remarks: 'Period 1' },
      { date: '2026-12-09', status: 'present', remarks: 'Period 2' },
      { date: '2026-12-09', status: 'present', remarks: 'Period 3' },
      { date: '2026-12-09', status: 'present', remarks: 'Period 4' },
      { date: '2026-12-10', status: 'absent', remarks: 'Period 1' },
      { date: '2026-12-10', status: 'absent', remarks: 'Period 2' },
    ];

    const result = calculateWorkingDayAttendance(records, 10);
    expect(result.presentDays).toBe(1);
    expect(result.absentDays).toBe(1);
    expect(result.recordedDays).toBe(2);
    expect(result.percentage).toBe(10); // 1 / 10 * 100
  });

  it('resolves working days separately by course and semester', () => {
    const config: SemesterWorkingDaysConfig = {
      byCourse: {
        [normalizeCourseWorkingDaysKey('B.VOC Medical Lab Technology (MLT)')]: {
          '1': 85,
          '4': 90,
        },
        [normalizeCourseWorkingDaysKey('B.VOC Dialysis Technology')]: {
          '4': 80,
        },
      },
    };

    expect(resolveSemesterWorkingDays(config, 'B.VOC Medical Lab Technology (MLT) (Semester 4)')).toBe(90);
    expect(resolveSemesterWorkingDays(config, 'B.VOC Medical Lab Technology (MLT)', 1)).toBe(85);
    expect(resolveSemesterWorkingDays(config, 'B.VOC Dialysis Technology - Year 2 (Semester 4)')).toBe(80);
    expect(resolveSemesterWorkingDays(config, 'B.VOC Dialysis Technology', 2)).toBeNull();
  });

  it('aggregates cohort attendance using active students and their semester working days', () => {
    const config: SemesterWorkingDaysConfig = {
      byCourse: {
        [normalizeCourseWorkingDaysKey('B.VOC Medical Lab Technology (MLT)')]: {
          '4': 10,
        },
      },
    };

    const students = [
      { id: 's1', department: 'B.VOC Medical Lab Technology (MLT)', class_name: 'B.VOC Medical Lab Technology (MLT) (Semester 4)', current_semester: 4, status: 'active' },
      { id: 's2', department: 'B.VOC Medical Lab Technology (MLT)', class_name: 'B.VOC Medical Lab Technology (MLT) (Semester 4)', current_semester: 4, status: 'discontinued' },
    ];

    const records = [
      { student_id: 's1', date: '2026-12-01', status: 'present' },
      { student_id: 's1', date: '2026-12-01', status: 'present' },
      { student_id: 's1', date: '2026-12-02', status: 'present' },
      { student_id: 's1', date: '2026-12-03', status: 'present' },
      { student_id: 's1', date: '2026-12-04', status: 'present' },
      { student_id: 's1', date: '2026-12-05', status: 'present' },
      { student_id: 's2', date: '2026-12-01', status: 'present' },
    ];

    const cohort = calculateCohortWorkingDayAttendance(records, students, config);
    expect(cohort.studentCount).toBe(1);
    expect(cohort.totalPresentDays).toBe(5);
    expect(cohort.totalWorkingDays).toBe(10);
    expect(cohort.rate).toBe(50);
  });
});
