import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { PeriodAttendanceDesk } from '@/components/teachers/PeriodAttendanceDesk';
import { db } from '@/services/supabase/database';
import { supabase } from '@/services/supabase/client';
import {
  resolveTeacherSubjectsForClass,
  resolveTeacherPeriodsForClassSubject,
} from '@/lib/teacherTimetablePeriod';

if (typeof globalThis.ResizeObserver === 'undefined') {
  globalThis.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}

let mockActiveUser: any = {
  id: 'teacher-a',
  name: 'Teacher A',
  role: 'teacher',
  department: 'Computer Science',
};

vi.mock('@/context/AuthContext', () => ({
  useAuth: () => ({ user: mockActiveUser }),
}));

const mockToast = vi.fn();
vi.mock('@/hooks/use-toast', () => ({
  useToast: () => ({ toast: mockToast }),
}));

vi.mock('@/hooks/useRealtimeSubscription', () => ({
  useRealtimeSubscription: () => undefined,
}));

const adminTimings = [
  { id: 'p1', label: 'Period 1', kind: 'period' as const, startTime: '10:00', endTime: '10:45' },
  { id: 'p2', label: 'Period 2', kind: 'period' as const, startTime: '10:45', endTime: '11:30' },
  { id: 'p3', label: 'Period 3', kind: 'period' as const, startTime: '11:45', endTime: '12:30' },
  { id: 'p4', label: 'Period 4', kind: 'period' as const, startTime: '12:30', endTime: '13:15' },
  { id: 'p5', label: 'Period 5', kind: 'period' as const, startTime: '14:00', endTime: '14:45' },
  { id: 'p6', label: 'Period 6', kind: 'period' as const, startTime: '14:45', endTime: '15:30' },
];

vi.mock('@/services/timetableTimingService', () => ({
  timetableTimingService: {
    getClassTimings: vi.fn(async () => adminTimings),
  },
  formatTimeRange12h: (s: string, e: string) => `${s} - ${e}`,
}));

const teacherASlots = [
  {
    id: 'a-1',
    class_name: 'CSE (Semester 1)',
    subject: 'Data Structures',
    teacher_id: 'teacher-a',
    day_of_week: 'Monday',
    start_time: '10:00',
    end_time: '10:45',
  },
  {
    id: 'a-2',
    class_name: 'CSE (Semester 1)',
    subject: 'Data Structures',
    teacher_id: 'teacher-a',
    day_of_week: 'Monday',
    start_time: '11:45',
    end_time: '12:30',
  },
  {
    id: 'a-3',
    class_name: 'CSE (Semester 1)',
    subject: 'Data Structures',
    teacher_id: 'teacher-a',
    day_of_week: 'Monday',
    start_time: '14:45',
    end_time: '15:30',
  },
  {
    id: 'a-4',
    class_name: 'CSE (Semester 1)',
    subject: 'Operating Systems',
    teacher_id: 'teacher-a',
    day_of_week: 'Tuesday',
    start_time: '10:45',
    end_time: '11:30',
  },
  {
    id: 'a-5',
    class_name: 'CSE (Semester 3)',
    subject: 'Database Systems',
    teacher_id: 'teacher-a',
    day_of_week: 'Monday',
    start_time: '12:30',
    end_time: '13:15',
  },
];

const teacherBSlots = [
  {
    id: 'b-1',
    class_name: 'CSE (Semester 1)',
    subject: 'Discrete Math',
    teacher_id: 'teacher-b',
    day_of_week: 'Monday',
    start_time: '12:30',
    end_time: '13:15',
  },
];

describe('Teacher-Specific Subject & Period Filtering', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.clearAllMocks();
    mockActiveUser = {
      id: 'teacher-a',
      name: 'Teacher A',
      role: 'teacher',
      department: 'Computer Science',
    };
  });

  it('isolates subjects and periods between Teacher A and Teacher B without showing unassigned periods', () => {
    const allSlots = [...teacherASlots, ...teacherBSlots] as any[];

    // Teacher A in CSE (Semester 1) sees only Data Structures & Operating Systems (never Discrete Math)
    const subjectsA = resolveTeacherSubjectsForClass(allSlots, 'CSE (Semester 1)', 'teacher-a');
    expect(subjectsA).toEqual(['Data Structures', 'Operating Systems']);

    // Teacher B in CSE (Semester 1) sees only Discrete Math
    const subjectsB = resolveTeacherSubjectsForClass(allSlots, 'CSE (Semester 1)', 'teacher-b');
    expect(subjectsB).toEqual(['Discrete Math']);

    // Teacher A's periods for Data Structures: ONLY Period 1, Period 3, Period 6
    const periodsA = resolveTeacherPeriodsForClassSubject({
      slots: allSlots,
      periodTimings: adminTimings,
      className: 'CSE (Semester 1)',
      subject: 'Data Structures',
      sessionDate: '2026-12-14', // Monday
      teacherId: 'teacher-a',
    });
    expect(periodsA.map((p) => p.num)).toEqual([1, 3, 6]);
    expect(periodsA.map((p) => p.label)).toEqual([
      'Period 1 (10:00 - 10:45) • Scheduled',
      'Period 3 (11:45 - 12:30) • Scheduled',
      'Period 6 (14:45 - 15:30) • Scheduled',
    ]);

    // Teacher B's periods for Discrete Math: ONLY Period 4
    const periodsB = resolveTeacherPeriodsForClassSubject({
      slots: allSlots,
      periodTimings: adminTimings,
      className: 'CSE (Semester 1)',
      subject: 'Discrete Math',
      sessionDate: '2026-12-14',
      teacherId: 'teacher-b',
    });
    expect(periodsB.map((p) => p.num)).toEqual([4]);

    // Changing class to CSE (Semester 3) updates subjects for Teacher A
    const sem3SubjectsA = resolveTeacherSubjectsForClass(allSlots, 'CSE (Semester 3)', 'teacher-a');
    expect(sem3SubjectsA).toEqual(['Database Systems']);
  });

  it('shows empty states when no subjects or periods are assigned without fallback leaks', async () => {
    vi.spyOn(db, 'getTeacherAssignedClassesAndSubjects').mockResolvedValue({
      assignedSlots: [],
      assignedClasses: ['CSE (Semester 1)'],
      assignedSubjects: [],
      classSubjectPairs: [],
      hasAssignments: true,
    });
    vi.spyOn(db, 'getClassAttendanceSession').mockResolvedValue({ session: null, records: [] });
    vi.spyOn(db, 'getStudentsByClass').mockResolvedValue([
      { id: 'stu-1', name: 'Student One', roll_number: 'CS-01', department: 'CSE', status: 'active' } as any,
    ]);

    render(<PeriodAttendanceDesk />);

    await waitFor(() => {
      expect(screen.getAllByText('No subjects assigned to you.').length).toBeGreaterThan(0);
      expect(screen.getAllByText('No periods assigned for this subject.').length).toBeGreaterThan(0);
    });

    expect(screen.getByRole('button', { name: /Submit Roll Call/i })).toBeDisabled();
  });

  it('updates PeriodAttendanceDesk options dynamically when Admin timetable changes and submits valid period', async () => {
    vi.spyOn(db, 'getTeacherAssignedClassesAndSubjects').mockResolvedValue({
      assignedSlots: teacherASlots as any,
      assignedClasses: ['CSE (Semester 1)', 'CSE (Semester 3)'],
      assignedSubjects: ['Data Structures', 'Operating Systems', 'Database Systems'],
      classSubjectPairs: [],
      hasAssignments: true,
    });
    vi.spyOn(db, 'getClassAttendanceSession').mockResolvedValue({ session: null, records: [] });
    vi.spyOn(db, 'getStudentsByClass').mockResolvedValue([
      { id: 'stu-1', name: 'Student One', roll_number: 'CS-01', department: 'CSE', status: 'active' } as any,
    ]);
    const createSpy = vi.spyOn(db, 'createClassAttendanceSession').mockResolvedValue({
      success: true,
      session: { id: 'sess-1' } as any,
    });

    render(<PeriodAttendanceDesk />);

    await waitFor(() => expect(screen.getByText('Student One')).toBeInTheDocument());

    // Valid submission for Period 1 (assigned to Teacher A)
    fireEvent.click(screen.getByRole('button', { name: /Submit Roll Call/i }));

    await waitFor(() => {
      expect(createSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          teacher_id: 'teacher-a',
          class_name: 'CSE (Semester 1)',
          subject_title: 'Data Structures',
          period_number: 1,
        }),
        expect.any(Array),
        expect.any(Object)
      );
    });
  });

  it('rejects unauthorized period submission in db.createClassAttendanceSession', async () => {
    vi.spyOn(supabase, 'from').mockImplementation((table: string) => {
      if (table === 'profiles') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: { role: 'teacher' }, error: null }),
            }),
          }),
        } as any;
      }
      return {
        select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }),
      } as any;
    });
    vi.spyOn(supabase.auth, 'getUser').mockResolvedValue({
      data: { user: { id: 'teacher-a' } as any },
      error: null,
    });
    vi.spyOn(db, 'getTeacherTimetables').mockResolvedValue(teacherASlots as any);

    // Teacher A attempts to submit attendance for Period 4 (which belongs to Teacher B!)
    const res = await db.createClassAttendanceSession(
      {
        teacher_id: 'teacher-a',
        teacher_name: 'Teacher A',
        class_name: 'CSE (Semester 1)',
        subject_title: 'Data Structures',
        subject_code: 'Data Structures',
        session_date: '2026-12-14',
        period_number: 4,
      },
      []
    );

    expect(res.success).toBe(false);
    expect(res.error).toContain('Unauthorized');
  });
});
