import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { PeriodAttendanceDesk } from '@/components/teachers/PeriodAttendanceDesk';
import { db } from '@/services/supabase/database';

const mockUser = {
  id: 'teacher-uuid-1',
  name: 'Prof. Meera Nair',
  role: 'teacher',
  department: 'Medical Lab Technology',
};

vi.mock('@/context/AuthContext', () => ({
  useAuth: () => ({
    user: mockUser,
  }),
}));

const mockToast = vi.fn();
vi.mock('@/hooks/use-toast', () => ({
  useToast: () => ({ toast: mockToast }),
}));

vi.mock('@/hooks/useRealtimeSubscription', () => ({
  useRealtimeSubscription: () => undefined,
}));

vi.mock('@/services/timetableTimingService', () => ({
  timetableTimingService: {
    getClassTimings: vi.fn().mockResolvedValue([
      { id: 'p1', label: 'Period 1', kind: 'period', startTime: '08:30', endTime: '09:30' },
      { id: 'p2', label: 'Period 2', kind: 'period', startTime: '09:30', endTime: '10:30' },
      { id: 'b1', label: 'Break', kind: 'break', startTime: '10:30', endTime: '10:45' },
      { id: 'p3', label: 'Period 3', kind: 'period', startTime: '10:45', endTime: '11:45' },
    ]),
  },
  formatTimeRange12h: (s: string, e: string) => `${s} - ${e}`,
}));

describe('Teacher Portal Student Fetching & Attendance Workflow', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('loads assigned classes/subjects, fetches enrolled students, and marks + saves attendance', async () => {
    vi.spyOn(db, 'getTeacherAssignedClassesAndSubjects').mockResolvedValue({
      assignedSlots: [
        {
          id: 'slot-1',
          class_name: 'B.VOC Medical Lab Technology (MLT) - Year 1 (Semester 1)',
          subject: 'Clinical Pathology',
          teacher_id: 'teacher-uuid-1',
          teacher_name: 'Prof. Meera Nair',
          day_of_week: 'Monday',
          start_time: '09:00',
          end_time: '10:00',
        } as any,
      ],
      assignedClasses: ['B.VOC Medical Lab Technology (MLT) - Year 1 (Semester 1)'],
      assignedSubjects: ['Clinical Pathology'],
      classSubjectPairs: [
        {
          className: 'B.VOC Medical Lab Technology (MLT) - Year 1 (Semester 1)',
          subject: 'Clinical Pathology',
        },
      ],
      hasAssignments: true,
    });

    vi.spyOn(db, 'getClassAttendanceSession').mockResolvedValue({
      session: null,
      records: [],
    });

    vi.spyOn(db, 'getStudentsByClass').mockResolvedValue([
      {
        id: 'stu-1',
        name: 'Ananya Rao',
        roll_number: 'MLT-101',
        department: 'Medical Lab Technology',
        status: 'active',
      } as any,
      {
        id: 'stu-2',
        name: 'Karthik Raj',
        roll_number: 'MLT-102',
        department: 'Medical Lab Technology',
        status: 'active',
      } as any,
    ]);

    const createSpy = vi.spyOn(db, 'createClassAttendanceSession').mockResolvedValue({
      success: true,
      session: { id: 'sess-1' } as any,
    });

    render(<PeriodAttendanceDesk />);

    await waitFor(
      () => {
        expect(screen.getByText('Ananya Rao')).toBeInTheDocument();
        expect(screen.getByText('Karthik Raj')).toBeInTheDocument();
      },
      { timeout: 4000 },
    );

    // Mark Karthik Raj as Absent
    const absentButtons = screen.getAllByRole('button', { name: 'Absent' });
    fireEvent.click(absentButtons[1]);

    // Submit Roll Call
    fireEvent.click(screen.getByRole('button', { name: /Submit Roll Call/i }));

    await waitFor(() => {
      expect(createSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          teacher_id: 'teacher-uuid-1',
          class_name: 'B.VOC Medical Lab Technology (MLT) - Year 1 (Semester 1)',
          subject_title: 'Clinical Pathology',
          total_enrolled: 2,
          total_present: 1,
          total_absent: 1,
        }),
        expect.arrayContaining([
          expect.objectContaining({ student_id: 'stu-1', status: 'Present' }),
          expect.objectContaining({ student_id: 'stu-2', status: 'Absent' }),
        ]),
        { mode: 'create' },
      );
    });
  });

  it('retrieves an existing session, merges newly enrolled students, and updates in place', async () => {
    vi.spyOn(db, 'getTeacherAssignedClassesAndSubjects').mockResolvedValue({
      assignedSlots: [
        {
          id: 'slot-1',
          class_name: 'B.VOC Medical Lab Technology (MLT) - Year 1 (Semester 1)',
          subject: 'Clinical Pathology',
        } as any,
      ],
      assignedClasses: ['B.VOC Medical Lab Technology (MLT) - Year 1 (Semester 1)'],
      assignedSubjects: ['Clinical Pathology'],
      classSubjectPairs: [],
      hasAssignments: true,
    });

    vi.spyOn(db, 'getClassAttendanceSession').mockResolvedValue({
      session: {
        id: 'sess-existing',
        teacher_name: 'Prof. Meera Nair',
        created_at: new Date().toISOString(),
        total_present: 1,
        total_absent: 0,
      } as any,
      records: [
        {
          student_id: 'stu-1',
          student_name: 'Ananya Rao',
          roll_number: 'MLT-101',
          status: 'absent', // verify lowercase DB status is normalized
          remarks: 'Medical leave',
        },
      ],
    });

    vi.spyOn(db, 'getStudentsByClass').mockResolvedValue([
      {
        id: 'stu-1',
        name: 'Ananya Rao',
        roll_number: 'MLT-101',
        status: 'active',
      } as any,
      {
        id: 'stu-3',
        name: 'Divya Menon',
        roll_number: 'MLT-103',
        status: 'active',
      } as any,
    ]);

    const updateSpy = vi.spyOn(db, 'createClassAttendanceSession').mockResolvedValue({
      success: true,
      session: { id: 'sess-existing' } as any,
    });

    render(<PeriodAttendanceDesk />);

    await waitFor(() => {
      expect(screen.getByText('Ananya Rao')).toBeInTheDocument();
      expect(screen.getByText('Divya Menon')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Update Attendance/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Update Attendance/i }));

    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          total_enrolled: 2,
          total_present: 1,
          total_absent: 1,
        }),
        expect.arrayContaining([
          expect.objectContaining({ student_id: 'stu-1', status: 'Absent', remarks: 'Medical leave' }),
          expect.objectContaining({ student_id: 'stu-3', status: 'Present' }),
        ]),
        { mode: 'update' },
      );
    });
  });

  it('surfaces submission errors via destructive toast instead of failing silently', async () => {
    vi.spyOn(db, 'getTeacherAssignedClassesAndSubjects').mockResolvedValue({
      assignedSlots: [{ id: 'slot-1', class_name: 'Class A', subject: 'Anatomy' } as any],
      assignedClasses: ['Class A'],
      assignedSubjects: ['Anatomy'],
      classSubjectPairs: [],
      hasAssignments: true,
    });

    vi.spyOn(db, 'getClassAttendanceSession').mockResolvedValue({ session: null, records: [] });
    vi.spyOn(db, 'getStudentsByClass').mockResolvedValue([
      { id: 'stu-1', name: 'Ananya Rao', roll_number: 'A-01', status: 'active' } as any,
    ]);

    vi.spyOn(db, 'createClassAttendanceSession').mockResolvedValue({
      success: false,
      error: 'You are not authorized to submit attendance for this class and subject. Please verify your timetable assignment.',
    });

    render(<PeriodAttendanceDesk />);

    await waitFor(() => {
      expect(screen.getByText('Ananya Rao')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Submit Roll Call/i }));

    await waitFor(() => {
      expect(mockToast).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Attendance Submission Failed',
          variant: 'destructive',
        }),
      );
    });
  });

  it('scopes PeriodAttendanceDesk subjects strictly to the teacher assigned slots for the selected class', async () => {
    vi.spyOn(db, 'getTeacherAssignedClassesAndSubjects').mockResolvedValue({
      assignedSlots: [
        { id: 'slot-1', class_name: 'Class A', subject: 'Clinical Pathology' } as any,
        { id: 'slot-2', class_name: 'Class B', subject: 'Hematology' } as any,
      ],
      assignedClasses: ['Class A', 'Class B'],
      assignedSubjects: ['Clinical Pathology', 'Hematology'],
      classSubjectPairs: [
        { className: 'Class A', subject: 'Clinical Pathology' },
        { className: 'Class B', subject: 'Hematology' },
      ],
      hasAssignments: true,
    });

    vi.spyOn(db, 'getClassAttendanceSession').mockResolvedValue({ session: null, records: [] });
    vi.spyOn(db, 'getStudentsByClass').mockResolvedValue([
      { id: 'stu-1', name: 'Ananya Rao', roll_number: 'A-01', status: 'active' } as any,
    ]);

    render(<PeriodAttendanceDesk initialClassName="Class A" />);

    await waitFor(() => {
      expect(screen.getByText('Ananya Rao')).toBeInTheDocument();
    });

    // Class A should select Clinical Pathology, not Hematology or faculty/department names
    expect(screen.getByText('Clinical Pathology')).toBeInTheDocument();
    expect(screen.queryByText('Paramedical Faculty')).toBeNull();
  });

  it('fetches period numbers and timings from Admin-published timetable and auto-selects scheduled period', async () => {
    vi.spyOn(db, 'getTeacherAssignedClassesAndSubjects').mockResolvedValue({
      assignedSlots: [
        {
          id: 'slot-p3',
          class_name: 'Class A',
          subject: 'Clinical Pathology',
          teacher_id: 'teacher-uuid-1',
          day_of_week: 'Tuesday',
          start_time: '10:45:00',
          end_time: '11:45:00',
        } as any,
      ],
      assignedClasses: ['Class A'],
      assignedSubjects: ['Clinical Pathology'],
      classSubjectPairs: [{ className: 'Class A', subject: 'Clinical Pathology' }],
      hasAssignments: true,
    });

    vi.spyOn(db, 'getClassAttendanceSession').mockResolvedValue({ session: null, records: [] });
    vi.spyOn(db, 'getStudentsByClass').mockResolvedValue([
      { id: 'stu-1', name: 'Ananya Rao', roll_number: 'A-01', status: 'active' } as any,
    ]);
    const createSpy = vi.spyOn(db, 'createClassAttendanceSession').mockResolvedValue({
      success: true,
      session: { id: 'sess-p3' } as any,
    });

    render(<PeriodAttendanceDesk initialClassName="Class A" />);

    await waitFor(() => {
      expect(screen.getByText('Ananya Rao')).toBeInTheDocument();
      expect(screen.getByText(/Period 3 \(10:45 - 11:45\) • Scheduled/)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Submit Roll Call/i }));

    await waitFor(() => {
      expect(createSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          period_number: 3,
          class_name: 'Class A',
          subject_title: 'Clinical Pathology',
        }),
        expect.any(Array),
        expect.anything(),
      );
    });
  });

  it('submits exact timetables.class_name and subject for RLS authorization even when initialClassName uses Year+Semester format', async () => {
    vi.spyOn(db, 'getTeacherAssignedClassesAndSubjects').mockResolvedValue({
      assignedSlots: [
        {
          id: 'slot-mlt-4',
          class_name: 'B.VOC Medical Lab Technology (MLT) (Semester 4)',
          subject: 'Immunology',
          teacher_id: 'teacher-uuid-1',
          day_of_week: 'Wednesday',
          start_time: '09:30:00',
          end_time: '10:30:00',
        } as any,
      ],
      assignedClasses: ['B.VOC Medical Lab Technology (MLT) (Semester 4)'],
      assignedSubjects: ['Immunology'],
      classSubjectPairs: [
        {
          className: 'B.VOC Medical Lab Technology (MLT) (Semester 4)',
          subject: 'Immunology',
        },
      ],
      hasAssignments: true,
    });

    vi.spyOn(db, 'getClassAttendanceSession').mockResolvedValue({ session: null, records: [] });
    vi.spyOn(db, 'getStudentsByClass').mockResolvedValue([
      {
        id: 'stu-mlt-4',
        name: 'Divya Krishnan',
        roll_number: 'MLT-401',
        status: 'active',
      } as any,
    ]);
    const createSpy = vi.spyOn(db, 'createClassAttendanceSession').mockResolvedValue({
      success: true,
      session: { id: 'sess-mlt-4' } as any,
    });

    render(
      <PeriodAttendanceDesk initialClassName="B.VOC Medical Lab Technology (MLT) - Year 2 (Semester 4)" />,
    );

    await waitFor(() => {
      expect(screen.getByText('Divya Krishnan')).toBeInTheDocument();
      expect(screen.getByText('Immunology')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Submit Roll Call/i }));

    await waitFor(() => {
      expect(createSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          teacher_id: 'teacher-uuid-1',
          class_name: 'B.VOC Medical Lab Technology (MLT) (Semester 4)',
          subject_code: 'Immunology',
          subject_title: 'Immunology',
        }),
        expect.arrayContaining([
          expect.objectContaining({ student_id: 'stu-mlt-4', status: 'Present' }),
        ]),
        expect.anything(),
      );
    });
  });
});
