import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { matchesCourseAndSemester, parseCourseAndSemester } from '@/constants/courses';
import { db } from '@/services/supabase/database';
import { supabase } from '@/lib/supabase';
import { StudentDashboard } from '@/components/dashboards/StudentDashboard';

const { mockUseAuth, mockToast, mockLogout } = vi.hoisted(() => ({
  mockUseAuth: vi.fn(),
  mockToast: vi.fn(),
  mockLogout: vi.fn(),
}));

vi.mock('@/context/AuthContext', () => ({
  useAuth: mockUseAuth,
}));

vi.mock('@/context/CollegeContext', () => ({
  useCollege: () => ({
    currentCollege: { id: 'col-1', name: 'Adhityan College', logo_url: '' },
  }),
}));

vi.mock('@/hooks/use-toast', () => ({
  useToast: () => ({ toast: mockToast }),
}));

vi.mock('@/hooks/useRealtimeSubscription', () => ({
  useRealtimeSubscription: () => undefined,
}));

vi.mock('@/components/student/CampusProDesktopSidebar', () => ({
  CampusProDesktopSidebar: () => <div data-testid="sidebar" />,
}));
vi.mock('@/components/student/CampusProDesktopHeader', () => ({
  CampusProDesktopHeader: () => <div data-testid="desktop-header" />,
}));
vi.mock('@/components/student/CampusProMobileHeader', () => ({
  CampusProMobileHeader: () => <div data-testid="mobile-header" />,
}));
vi.mock('@/components/student/CampusProMobileNav', () => ({
  CampusProMobileNav: () => <div data-testid="mobile-nav" />,
}));
vi.mock('@/components/student/StudentDailyUpdatesTab', () => ({
  StudentDailyUpdatesTab: () => <div data-testid="daily-updates" />,
}));

describe('Student Portal Backend Queries & Lifecycle Rules', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.clearAllMocks();
  });

  it('matchesCourseAndSemester handles canonical Year + Semester class_name format', () => {
    const parsed = parseCourseAndSemester('B.VOC Medical Lab Technology (MLT) - Year 1 (Semester 2)');
    expect(parsed).toEqual({
      course: 'B.VOC Medical Lab Technology (MLT)',
      semester: 'Semester 2',
    });

    expect(
      matchesCourseAndSemester(
        'B.VOC Medical Lab Technology (MLT) - Year 1 (Semester 2)',
        'B.VOC Medical Lab Technology (MLT)',
        'B.VOC Medical Lab Technology (MLT) - Year 1 (Semester 2)'
      )
    ).toBe(true);

    expect(
      matchesCourseAndSemester(
        'B.VOC Medical Lab Technology (MLT) - Year 1 (Semester 1)',
        'B.VOC Medical Lab Technology (MLT)',
        'B.VOC Medical Lab Technology (MLT) - Year 1 (Semester 2)'
      )
    ).toBe(false);
  });

  it('preserves student_attendance_records even when class_attendance_sessions RLS returns empty', async () => {
    const mockFrom = vi.spyOn(supabase, 'from').mockImplementation((table: string) => {
      if (table === 'student_attendance') {
        return {
          select: () => ({
            eq: () => ({
              order: () => Promise.resolve({ data: [], error: null }),
            }),
          }),
        } as any;
      }
      if (table === 'student_attendance_records') {
        return {
          select: () => ({
            eq: () =>
              Promise.resolve({
                data: [
                  {
                    id: 'rec-1',
                    student_id: 'stu-uid-1',
                    session_id: 'sess-1',
                    status: 'present',
                    remarks: 'Period 2',
                    created_at: '2026-12-08T09:30:00Z',
                  },
                ],
                error: null,
              }),
          }),
        } as any;
      }
      if (table === 'class_attendance_sessions') {
        // Simulate att_sessions_select RLS returning [] for student role
        return {
          select: () => ({
            in: () => Promise.resolve({ data: [], error: null }),
          }),
        } as any;
      }
      return { select: () => Promise.resolve({ data: [], error: null }) } as any;
    });

    const rows = await db.getStudentAttendance('stu-uid-1');
    expect(rows).toHaveLength(1);
    expect(rows[0].status).toBe('present');
    expect(rows[0].date).toBe('2026-12-08');

    mockFrom.mockRestore();
  });

  it('blocks discontinued students from Student Portal access', () => {
    mockUseAuth.mockReturnValue({
      user: {
        id: 'stu-disc-1',
        name: 'Withdrawn Student',
        role: 'student',
        status: 'discontinued',
        is_discontinued: true,
        is_graduated: false,
      },
      logout: mockLogout,
    });

    render(
      <MemoryRouter>
        <StudentDashboard />
      </MemoryRouter>
    );

    expect(screen.getByText(/Portal Access Disabled/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Sign Out/i })).toBeInTheDocument();
  });

  it('shows read-only banner for graduated students and loads real attendance/marks/fees', async () => {
    mockUseAuth.mockReturnValue({
      user: {
        id: 'stu-grad-1',
        name: 'Graduated Alumni',
        role: 'student',
        department: 'B.VOC Medical Lab Technology (MLT)',
        class_name: 'B.VOC Medical Lab Technology (MLT) - Year 3 (Semester 6)',
        current_semester: 6,
        status: 'graduated',
        is_graduated: true,
        is_discontinued: false,
      },
      logout: mockLogout,
    });

    vi.spyOn(db, 'getExamResults').mockResolvedValue([
      { id: 'r1', subject: 'Clinical Pathology', marks_obtained: 84, max_marks: 100 } as any,
      { id: 'r2', subject: 'Zero Max Edge', marks_obtained: 0, max_marks: 0 } as any,
    ]);
    vi.spyOn(db, 'getStudentAttendance').mockResolvedValue([]);
    vi.spyOn(db, 'getStudentAttendanceSummary').mockResolvedValue({
      records: [],
      totalConducted: 10,
      totalPresent: 9,
      totalAbsent: 1,
      totalLate: 0,
      totalLeave: 0,
      percentage: 90,
      isEligible: true,
      subjectSummary: [],
      monthlySummary: [],
    });
    vi.spyOn(db, 'getAssignments').mockResolvedValue([]);
    vi.spyOn(db, 'getAssignmentSubmissions').mockResolvedValue([]);
    vi.spyOn(db, 'getExamSchedules').mockResolvedValue([]);
    vi.spyOn(db, 'getTodayWellnessCheckin').mockResolvedValue(null);
    vi.spyOn(db, 'getTodayStudentMoodCheckin').mockResolvedValue({});
    vi.spyOn(db, 'getStudentFees').mockResolvedValue([]);
    vi.spyOn(db, 'getNotifications').mockResolvedValue([]);
    vi.spyOn(db, 'getStudentTransportAssignment').mockResolvedValue(null);
    vi.spyOn(db, 'getSemesterClassTeacher').mockResolvedValue(null);
    vi.spyOn(db, 'getInstitutionalBroadcasts').mockResolvedValue([]);

    render(
      <MemoryRouter>
        <StudentDashboard />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText(/Graduated Student \(Read-Only Mode\)/i)).toBeInTheDocument();
      expect(screen.getAllByText('84%').length).toBeGreaterThanOrEqual(1);
      expect(screen.getByText('90%')).toBeInTheDocument();
    });
  });
});
