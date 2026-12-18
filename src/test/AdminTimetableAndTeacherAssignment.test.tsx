import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { departmentSubjectsService } from '@/services/departmentSubjectsService';
import TimetableManagement from '@/components/admin/TimetableManagement';
import TeacherAssignments from '@/components/admin/TeacherAssignments';

const { mockSupabaseFrom, mockSupabaseRpc, mockToast } = vi.hoisted(() => ({
  mockSupabaseFrom: vi.fn(),
  mockSupabaseRpc: vi.fn().mockResolvedValue({ error: null }),
  mockToast: vi.fn(),
}));

vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: mockSupabaseFrom,
    rpc: mockSupabaseRpc,
  },
}));

vi.mock('@/hooks/use-toast', () => ({
  useToast: () => ({ toast: mockToast }),
}));

vi.mock('@/context/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'admin-1', name: 'Admin User', role: 'admin' },
  }),
}));

vi.mock('@/hooks/useRealtimeSubscription', () => ({
  useRealtimeSubscription: () => undefined,
}));

vi.mock('@/hooks/useCollegeCourses', () => ({
  useCollegeCourses: () => ({
    courses: [{ id: 'dept-1', name: 'B.VOC Medical Lab Technology (MLT)' }],
  }),
}));

vi.mock('@/services/timetableTimingService', () => ({
  WEEKDAYS_MONDAY_TO_FRIDAY: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
  DAYS_OF_WEEK: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
  resolveDayForTimetable: (day: string, saturdaySourceDay = 'Monday') =>
    day.trim().toLowerCase() === 'saturday' ? saturdaySourceDay : day,
  timetableTimingService: {
    getClassTimings: vi.fn().mockResolvedValue([
      { id: 'p1', label: 'Period 1', startTime: '09:00', endTime: '10:00', kind: 'period' },
    ]),
    getCommonTimings: vi.fn().mockResolvedValue([
      { id: 'p1', label: 'Period 1', startTime: '09:00', endTime: '10:00', kind: 'period' },
    ]),
    getSaturdaySourceDay: vi.fn().mockResolvedValue('Monday'),
    saveSaturdaySourceDay: vi.fn().mockResolvedValue({ success: true }),
  },
  formatTimeRange12h: (s: string, e: string) => `${s} - ${e}`,
  DEFAULT_COMMON_CLASS_TIMINGS: [{ id: 'p1', label: 'Period 1', startTime: '09:00', endTime: '10:00', kind: 'period' }],
}));

vi.mock('@/services/employeeDirectoryService', () => ({
  fetchEmployeeDirectory: vi.fn().mockResolvedValue([
    { id: 'teacher-1', employeeId: 'EMP001', name: 'Dr. Kavitha', role: 'teacher' },
  ]),
  formatEmployeeLabel: (empId: string, name: string) => `${empId} — ${name}`,
}));

vi.mock('@/services/supabase/database', () => ({
  db: {
    getTimetables: vi.fn().mockResolvedValue([]),
    getAllTimetables: vi.fn().mockResolvedValue([]),
    getAllProfiles: vi.fn().mockResolvedValue([
      { id: 'teacher-1', name: 'Dr. Kavitha', role: 'teacher', email: 'kavitha@college.edu', department: 'B.VOC Medical Lab Technology (MLT)' },
    ]),
    getStudentsByClass: vi.fn().mockResolvedValue([]),
    addTimetableSlot: vi.fn().mockResolvedValue({ id: 'slot-new' }),
  },
}));

const makeDefaultChain = (data: any = []) => {
  const result = { data, error: null };
  const chain: any = {
    select: () => chain,
    eq: () => chain,
    neq: () => chain,
    in: () => chain,
    order: () => chain,
    limit: () => chain,
    maybeSingle: () => Promise.resolve({ data: Array.isArray(data) ? data[0] ?? null : data, error: null }),
    single: () => Promise.resolve({ data: Array.isArray(data) ? data[0] ?? null : data, error: null }),
    then: (resolve: any, reject: any) => Promise.resolve(result).then(resolve, reject),
  };
  return chain;
};

describe('Admin Timetable Subject Combobox & Teacher Subject Assignment', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSupabaseFrom.mockImplementation(() => makeDefaultChain([]));
  });

  it('prevents duplicate subjects and saves new subjects in departmentSubjectsService', async () => {
    mockSupabaseFrom.mockImplementation((table: string) => {
      if (table === 'departments') {
        return {
          select: () => Promise.resolve({
            data: [{ id: 'dept-1', name: 'B.VOC Medical Lab Technology (MLT)', code: 'BVOC-MLT' }],
            error: null,
          }),
        };
      }
      if (table === 'app_settings') {
        return {
          select: () => ({
            eq: (_col: string, key: string) => ({
              maybeSingle: () =>
                Promise.resolve({
                  data: {
                    value:
                      key === 'department_semester_subjects'
                        ? { 'dept-1': { 'Semester 1': ['Clinical Pathology'] } }
                        : { 'dept-1': ['Clinical Pathology'] },
                  },
                  error: null,
                }),
            }),
          }),
        };
      }
      return makeDefaultChain([]);
    });

    const dupRes = await departmentSubjectsService.addSubjectForCourse(
      'B.VOC Medical Lab Technology (MLT)',
      'Semester 1',
      'clinical pathology',
    );
    expect(dupRes.duplicate).toBe(true);
    expect(dupRes.added).toBe(false);
    expect(dupRes.resolvedName).toBe('Clinical Pathology');

    const addRes = await departmentSubjectsService.addSubjectForCourse(
      'B.VOC Medical Lab Technology (MLT)',
      'Semester 1',
      'Hematology',
    );
    expect(addRes.duplicate).toBe(false);
    expect(addRes.added).toBe(true);
    expect(addRes.subjects).toContain('Hematology');
    expect(mockSupabaseRpc).toHaveBeenCalledWith(
      'app_settings_publish',
      expect.objectContaining({ p_key: 'department_semester_subjects' }),
    );
  });

  it('renders searchable Subject dropdown in Timetable Add Session and prevents duplicates', async () => {
    vi.spyOn(departmentSubjectsService, 'getSubjectsForCourse').mockResolvedValue([
      'Clinical Pathology',
      'Microbiology',
    ]);
    const addSpy = vi.spyOn(departmentSubjectsService, 'addSubjectForCourse').mockResolvedValue({
      added: true,
      duplicate: false,
      subjects: ['Clinical Pathology', 'Microbiology', 'Immunology'],
      resolvedName: 'Immunology',
    });

    render(<TimetableManagement />);

    fireEvent.click(screen.getByRole('button', { name: /Add Session/i }));

    await waitFor(() => {
      expect(screen.getByText(/Add Timetable Session/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Search or select subject/i }));

    const searchInput = screen.getByLabelText('Search or add subject');
    expect(screen.getByRole('option', { name: 'Clinical Pathology' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Microbiology' })).toBeInTheDocument();

    // Case-insensitive duplicate check prevents adding duplicate
    fireEvent.change(searchInput, { target: { value: 'clinical pathology' } });
    expect(screen.getByText(/already exists \(duplicates prevented\)/i)).toBeInTheDocument();

    // Typing a new subject offers to add and save it
    fireEvent.change(searchInput, { target: { value: 'Immunology' } });
    fireEvent.click(screen.getByRole('button', { name: /Add .*Immunology.* as new subject/i }));

    await waitFor(() => {
      expect(addSpy).toHaveBeenCalledWith(
        'B.VOC Medical Lab Technology (MLT)',
        'Semester 1',
        'Immunology',
      );
    });
  });

  it('queries valid department columns (duration, code) and loads departments in TeacherAssignments', async () => {
    const selectColumnsUsed: string[] = [];

    mockSupabaseFrom.mockImplementation((table: string) => {
      if (table === 'departments') {
        return {
          select: (cols: string) => {
            selectColumnsUsed.push(cols);
            return {
              order: () =>
                Promise.resolve({
                  data: [
                    { id: 'dept-1', name: 'B.VOC Medical Lab Technology (MLT)', duration: 3, code: 'BVOC-MLT' },
                    { id: 'dept-2', name: 'B.VOC Dialysis Technology', duration: 3, code: 'BVOC-DT' },
                  ],
                  error: null,
                }),
            };
          },
        };
      }
      if (table === 'sections') {
        return {
          select: () => Promise.resolve({ data: [], error: null }),
        };
      }
      return {
        select: () => ({
          eq: () => ({
            maybeSingle: () => Promise.resolve({ data: { value: {} }, error: null }),
          }),
        }),
      };
    });

    vi.spyOn(departmentSubjectsService, 'getAll').mockResolvedValue({
      'dept-1': ['Clinical Pathology'],
    });
    vi.spyOn(departmentSubjectsService, 'getAllSemesterSubjects').mockResolvedValue({
      'dept-1': { 'Semester 1': ['Clinical Pathology'] },
    });

    render(<TeacherAssignments />);

    await waitFor(() => {
      expect(selectColumnsUsed[0]).toBe('id, name, duration, code');
      expect(selectColumnsUsed[0]).not.toContain('duration_years');
      expect(screen.getByText('Dr. Kavitha')).toBeInTheDocument();
    });

    // Teacher & Subject Allocations must be strictly View Only
    expect(screen.getByText(/View Only \(Timetable Synced\)/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /New Assignment/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /Assign Teacher/i })).toBeNull();
  });

  it('extracts semester from cohort class strings and fetches matching subjects globally', async () => {
    vi.restoreAllMocks();
    mockSupabaseFrom.mockImplementation((table: string) => {
      if (table === 'departments') {
        return {
          select: () =>
            Promise.resolve({
              data: [{ id: 'dept-1', name: 'B.VOC Medical Lab Technology (MLT)', code: 'BVOC-MLT' }],
              error: null,
            }),
        };
      }
      if (table === 'app_settings') {
        return {
          select: () => ({
            eq: (_col: string, key: string) => ({
              maybeSingle: () =>
                Promise.resolve({
                  data: {
                    value:
                      key === 'department_semester_subjects'
                        ? {
                            'dept-1': {
                              'Semester 1': ['Anatomy'],
                              'Semester 2': ['Hematology', 'Biochemistry'],
                            },
                          }
                        : { 'dept-1': ['Anatomy', 'Hematology', 'Biochemistry'] },
                  },
                  error: null,
                }),
            }),
          }),
        };
      }
      return makeDefaultChain([]);
    });

    const sem2Subjects = await departmentSubjectsService.getSubjectsForCourse(
      'B.VOC Medical Lab Technology (MLT) - Year 1 (Semester 2)'
    );
    expect(sem2Subjects).toEqual(['Hematology', 'Biochemistry']);
  });

  it('reuses selected weekday timetable for Saturday and preserves selected day after saving a slot', async () => {
    const { db } = await import('@/services/supabase/database');
    const { timetableTimingService } = await import('@/services/timetableTimingService');
    const { fetchEmployeeDirectory } = await import('@/services/employeeDirectoryService');

    (timetableTimingService.getClassTimings as any).mockResolvedValue([
      { id: 'p1', label: 'Period 1', startTime: '09:00', endTime: '10:00', kind: 'period' },
    ]);
    (timetableTimingService.getSaturdaySourceDay as any).mockResolvedValue('Monday');
    (timetableTimingService.saveSaturdaySourceDay as any).mockResolvedValue({ success: true });
    (fetchEmployeeDirectory as any).mockResolvedValue([
      { id: 'teacher-1', employeeId: 'EMP001', name: 'Dr. Kavitha', role: 'teacher' },
    ]);

    const mockSlots = [
      {
        id: 'slot-mon',
        subject: 'Pathology Lab',
        teacher_name: 'Dr. Kavitha',
        room: 'Lab 101',
        room_lab: 'Lab 101',
        start_time: '09:00:00',
        end_time: '10:00:00',
        day_of_week: 'Monday',
        session_type: 'theory',
        course_name: 'B.VOC Medical Lab Technology (MLT)',
        year_semester: 'Semester 1',
      },
      {
        id: 'slot-wed',
        subject: 'Clinical Hematology',
        teacher_name: 'Dr. Kavitha',
        room: 'Room 202',
        room_lab: 'Room 202',
        start_time: '09:00:00',
        end_time: '10:00:00',
        day_of_week: 'Wednesday',
        session_type: 'theory',
        course_name: 'B.VOC Medical Lab Technology (MLT)',
        year_semester: 'Semester 1',
      },
    ];

    (db.getTimetables as any).mockResolvedValue(mockSlots);
    (db as any).updateTimetableSlot = vi.fn().mockResolvedValue({ ...mockSlots[1], room: 'Room 205' });

    render(<TimetableManagement />);

    // Wait for initial load
    await waitFor(() => {
      expect(screen.getByText('Saturday')).toBeInTheDocument();
    });

    // Switch to Saturday tab -> should reuse Monday's timetable ('Pathology Lab') and disallow Saturday editing/creation
    fireEvent.click(screen.getByRole('button', { name: /Saturday/i }));
    await waitFor(() => {
      expect(screen.getByText('Pathology Lab')).toBeInTheDocument();
      expect(screen.getByText(/Saturday follows Monday/i)).toBeInTheDocument();
      expect(screen.queryByTitle('Edit Session')).toBeNull();
      expect(screen.queryByTitle('Delete Session')).toBeNull();
      expect(screen.queryByTitle(/Add class on/i)).toBeNull();
    });

    // Switch to Wednesday tab -> shows Clinical Hematology
    fireEvent.click(screen.getByRole('button', { name: /Wednesday/i }));
    await waitFor(() => {
      expect(screen.getByText('Clinical Hematology')).toBeInTheDocument();
    });

    // Edit the Wednesday slot and save
    const editBtn = screen.getByTitle('Edit Session');
    fireEvent.click(editBtn);

    await waitFor(() => {
      expect(screen.getByText('Edit Timetable Session')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Save Changes to Database/i }));

    await waitFor(() => {
      expect((db as any).updateTimetableSlot).toHaveBeenCalledTimes(1);
    });

    // Selected day must remain Wednesday (not jump back to today)
    expect(screen.getByText('Clinical Hematology')).toBeInTheDocument();
    const wedBtn = screen.getByRole('button', { name: /Wednesday/i });
    expect(wedBtn.className).toContain('bg-blue-600');
  });
});
