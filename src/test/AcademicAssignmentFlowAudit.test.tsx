import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  areClassNamesEquivalent,
  normalizeAcademicClassKey,
} from '@/lib/promotionHelpers';
import { buildCourseClassesFromList, matchesStudentClass } from '@/config/academicClassRegistry';
import { matchesCourseAndSemester } from '@/constants/courses';
import { db } from '@/services/supabase/database';
import { supabase } from '@/lib/supabase';

describe('Admin Academic Assignment Flow End-to-End Verification', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('normalizes and matches equivalent class formats while distinguishing Semester 1 vs Semester 10', () => {
    expect(
      areClassNamesEquivalent(
        'B.VOC Medical Lab Technology (MLT) (Semester 2)',
        'B.VOC Medical Lab Technology (MLT) - Year 1 (Semester 2)'
      )
    ).toBe(true);

    expect(
      areClassNamesEquivalent(
        'Biomedical Science (Semester 1)',
        'Biomedical Science (Semester 10)'
      )
    ).toBe(false);

    expect(normalizeAcademicClassKey('Biomedical Science - Year 2 (Semester 3)')).toBe(
      'biomedicalscience::sem-3'
    );
  });

  it('builds dynamic Year and Semester hierarchy from Admin-created departments', () => {
    const groups = buildCourseClassesFromList([
      {
        id: 'dept-bio',
        name: 'Biomedical Science',
        shortName: 'BMS',
        code: 'BMS',
        durationYears: 2,
        type: 'Degree',
        department: 'Biomedical Science',
        tuitionFee: 50000,
        description: '',
      },
    ]);

    expect(groups).toHaveLength(1);
    expect(groups[0].years).toHaveLength(2);
    expect(groups[0].classes.map((c) => c.displayName)).toEqual([
      'Biomedical Science - Year 1 (Semester 1)',
      'Biomedical Science - Year 1 (Semester 2)',
      'Biomedical Science - Year 2 (Semester 3)',
      'Biomedical Science - Year 2 (Semester 4)',
    ]);
  });

  it('filters db.getTimetables accurately across class_name formats without Semester 1/10 collision', async () => {
    const slots = [
      {
        id: 's1',
        class_name: 'Biomedical Science (Semester 1)',
        course_name: 'Biomedical Science',
        year_semester: 'Semester 1',
        subject: 'Anatomy',
        start_time: '08:30:00',
      },
      {
        id: 's10',
        class_name: 'Biomedical Science (Semester 10)',
        course_name: 'Biomedical Science',
        year_semester: 'Semester 10',
        subject: 'Internship',
        start_time: '09:30:00',
      },
    ];

    vi.spyOn(supabase, 'from').mockImplementation((table: string) => {
      if (table === 'timetables') {
        return {
          select: () => ({
            order: () => Promise.resolve({ data: slots, error: null }),
          }),
        } as any;
      }
      return { select: () => Promise.resolve({ data: [], error: null }) } as any;
    });

    const sem1Slots = await db.getTimetables({
      courseName: 'Biomedical Science',
      yearSemester: 'Biomedical Science - Year 1 (Semester 1)',
    });
    expect(sem1Slots.map((s) => s.id)).toEqual(['s1']);
  });

  it('deduplicates equivalent class names and ignores bare Section A in getTeacherAssignedClassesAndSubjects', async () => {
    vi.spyOn(db, 'getTeacherTimetables').mockResolvedValue([
      {
        id: 'slot-1',
        class_name: 'Biomedical Science (Semester 2)',
        subject: 'Pathology',
        teacher_id: 't-1',
      } as any,
    ]);

    vi.spyOn(supabase, 'from').mockImplementation((table: string) => {
      if (table === 'profiles') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: () =>
                Promise.resolve({
                  data: {
                    preferences: {
                      assigned_classes: ['Biomedical Science - Year 1 (Semester 2)'],
                    },
                  },
                  error: null,
                }),
            }),
          }),
        } as any;
      }
      if (table === 'sections') {
        return {
          select: () => ({
            eq: () =>
              Promise.resolve({
                data: [
                  { name: 'Section A', departments: { name: 'Biomedical Science', code: 'BMS' } },
                ],
                error: null,
              }),
          }),
        } as any;
      }
      return { select: () => Promise.resolve({ data: [], error: null }) } as any;
    });

    const res = await db.getTeacherAssignedClassesAndSubjects('t-1');
    expect(res.assignedClasses).toEqual(['Biomedical Science (Semester 2)']);
    expect(res.assignedSubjects).toEqual(['Pathology']);
  });

  it('prevents loose substring collisions between similar course names in matchesStudentClass & matchesCourseAndSemester', () => {
    expect(
      matchesStudentClass('Biomedical Science (Semester 2)', {
        department: 'Biomedical Science',
        class_name: 'Biomedical Science - Year 1 (Semester 2)',
        current_semester: 2,
      })
    ).toBe(true);

    expect(
      matchesStudentClass('Biomedical Science (Semester 2)', {
        department: 'Biomedical Science',
        class_name: 'Biomedical Science - Year 1 (Semester 1)',
      })
    ).toBe(false);

    expect(
      matchesStudentClass('B.Sc Nursing - Year 1 (Semester 1)', {
        department: 'Post Basic B.Sc Nursing',
        class_name: 'Post Basic B.Sc Nursing - Year 1 (Semester 1)',
        current_semester: 1,
      })
    ).toBe(false);

    expect(
      matchesCourseAndSemester(
        'B.Sc Nursing (Semester 1)',
        'Post Basic B.Sc Nursing',
        'Post Basic B.Sc Nursing - Year 1 (Semester 1)'
      )
    ).toBe(false);
  });

  it('isolates current semester attendance percentage without mixing previous semester records', async () => {
    vi.spyOn(db, 'getStudentAttendance').mockResolvedValue([
      {
        id: 'rec-sem1',
        student_id: 'stu-1',
        date: '2026-06-10',
        status: 'absent',
        subject: 'Anatomy',
        class_name: 'Biomedical Science (Semester 1)',
      } as any,
      {
        id: 'rec-sem2',
        student_id: 'stu-1',
        date: '2026-12-08',
        status: 'present',
        subject: 'Pathology',
        class_name: 'Biomedical Science (Semester 2)',
      } as any,
    ]);
    vi.spyOn(db, 'getClassAttendanceSessions').mockResolvedValue([
      {
        id: 'sess-sem2',
        class_name: 'Biomedical Science - Year 1 (Semester 2)',
        subject_title: 'Pathology',
      } as any,
    ]);

    const summary = await db.getStudentAttendanceSummary(
      'stu-1',
      'Biomedical Science - Year 1 (Semester 2)'
    );
    expect(summary.totalConducted).toBe(1);
    expect(summary.totalPresent).toBe(1);
    expect(summary.totalAbsent).toBe(0);
    expect(summary.percentage).toBe(100);
  });
});
