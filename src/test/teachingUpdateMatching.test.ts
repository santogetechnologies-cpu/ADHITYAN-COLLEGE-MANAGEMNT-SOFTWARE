import { describe, it, expect } from 'vitest';
import {
  formatCohortLabel,
  matchesStudentTeachingUpdate,
  matchesTeacherRelevantUpdate,
  parseCohortLabel,
} from '@/lib/teachingUpdateMatching';

describe('teachingUpdateMatching', () => {
  it('parses department, year, and semester from cohort labels', () => {
    expect(parseCohortLabel('B.Sc Nursing (Semester 3)')).toEqual({
      department: 'B.Sc Nursing',
      semester: 3,
      year: 2,
    });
    expect(parseCohortLabel('BPT - Year 2 (Semester 4)')).toEqual({
      department: 'BPT',
      semester: 4,
      year: 2,
    });
  });

  it('formats cohort labels with semester when missing', () => {
    expect(formatCohortLabel('B.Sc Nursing', 'B.Sc Nursing', 2, 'Semester 3')).toBe(
      'B.Sc Nursing Year 2 (Semester 3)'
    );
    expect(formatCohortLabel('B.Sc Nursing', 'B.Sc Nursing (Semester 3)', 2, 'Semester 3')).toBe(
      'B.Sc Nursing (Semester 3)'
    );
  });

  it('matches students strictly by department, class, year, and semester', () => {
    const update = { class_name: 'B.Sc Nursing (Semester 3)', subject: 'Anatomy' };

    expect(
      matchesStudentTeachingUpdate(update, {
        department: 'B.Sc Nursing',
        class_name: 'B.Sc Nursing (Semester 3)',
        current_semester: 3,
        year: 2,
      })
    ).toBe(true);

    // Different semester should NOT match
    expect(
      matchesStudentTeachingUpdate(update, {
        department: 'B.Sc Nursing',
        class_name: 'B.Sc Nursing (Semester 1)',
        current_semester: 1,
        year: 1,
      })
    ).toBe(false);

    // Different department should NOT match
    expect(
      matchesStudentTeachingUpdate(update, {
        department: 'Physiotherapy',
        class_name: 'BPT (Semester 3)',
        current_semester: 3,
        year: 2,
      })
    ).toBe(false);
  });

  it('matches relevant updates for teachers (own updates + Admin updates for their classes/subjects)', () => {
    const adminUpdate: any = {
      id: 'u1',
      teacher_id: 'admin-1',
      teacher_name: 'Admin',
      subject: 'Anatomy',
      class_name: 'B.Sc Nursing (Semester 3)',
      date: '2026-12-01',
      topics_covered: [],
      important_topics: [],
      pyq: [],
      created_at: '2026-12-01T00:00:00Z',
    };

    expect(
      matchesTeacherRelevantUpdate(
        adminUpdate,
        'teacher-1',
        ['B.Sc Nursing (Semester 3)'],
        ['Anatomy'],
        'B.Sc Nursing'
      )
    ).toBe(true);

    expect(
      matchesTeacherRelevantUpdate(
        adminUpdate,
        'teacher-1',
        ['Physiotherapy (Semester 1)'],
        ['Biomechanics'],
        'Physiotherapy'
      )
    ).toBe(false);
  });
});

