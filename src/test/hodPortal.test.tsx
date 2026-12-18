import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ROLE_CONFIGS } from '@/config/roles';
import { STAFF_ROLES_LIST } from '@/components/admin/UserManagement';
import { ALLOWED_ROLES } from '@/server/adminBackend';
import HODDashboard from '@/components/dashboards/HODDashboard';

const mockGetHodDashboardOverview = vi.fn();
const mockGetHodTeachers = vi.fn();
const mockGetHodTeacherLeaves = vi.fn();
const mockDecideHodTeacherLeave = vi.fn();
const mockGetHodStudents = vi.fn();
const mockGetHodStudentLeaves = vi.fn();
const mockGetHodDisciplinaryRecords = vi.fn();
const mockGetHodDepartmentAttendance = vi.fn();
const mockGetHodNotifications = vi.fn();

vi.mock('@/context/AuthContext', () => ({
  useAuth: () => ({
    user: {
      id: 'hod-1',
      name: 'Dr. Priya Nair',
      email: 'hod.cardiac@adhityan.edu.in',
      role: 'hod',
      department: 'B.VOC Cardiac Care Technology',
    },
    logout: vi.fn(),
  }),
}));

vi.mock('@/services/supabase/database', () => ({
  db: {
    getHodDashboardOverview: (...args: any[]) => mockGetHodDashboardOverview(...args),
    getHodTeachers: (...args: any[]) => mockGetHodTeachers(...args),
    getHodTeacherLeaves: (...args: any[]) => mockGetHodTeacherLeaves(...args),
    decideHodTeacherLeave: (...args: any[]) => mockDecideHodTeacherLeave(...args),
    getHodStudents: (...args: any[]) => mockGetHodStudents(...args),
    getHodStudentLeaves: (...args: any[]) => mockGetHodStudentLeaves(...args),
    decideHodStudentLeave: vi.fn(),
    getHodDisciplinaryRecords: (...args: any[]) => mockGetHodDisciplinaryRecords(...args),
    createHodDisciplinaryRecord: vi.fn(),
    updateHodDisciplinaryRecord: vi.fn(),
    getHodDepartmentAttendance: (...args: any[]) => mockGetHodDepartmentAttendance(...args),
    getHodNotifications: (...args: any[]) => mockGetHodNotifications(...args),
    markHodNotificationRead: vi.fn(),
  },
}));

describe('HOD Portal & Role Isolation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetHodDashboardOverview.mockResolvedValue({
      department: 'B.VOC Cardiac Care Technology',
      stats: {
        totalStudents: 42,
        totalTeachers: 6,
        pendingTeacherLeaves: 1,
        pendingStudentLeaves: 2,
        departmentAttendancePct: 88,
        lowAttendanceCount: 1,
        recentDisciplinaryCount: 1,
      },
      lowAttendanceStudents: [
        { id: 's1', student_id: 'STU-2026-0001', name: 'Arun Kumar', class_name: 'B.VOC Cardiac Care Technology (Semester 1)', semester: 1, present: 10, total: 16, percentage: 63 },
      ],
      recentDisciplinary: [],
    });
    mockGetHodTeachers.mockResolvedValue({
      department: 'B.VOC Cardiac Care Technology',
      teachers: [{ id: 't1', name: 'Prof. Karthik', email: 'karthik@adhityan.edu.in', department: 'B.VOC Cardiac Care Technology', status: 'active' }],
    });
    mockGetHodTeacherLeaves.mockResolvedValue({
      department: 'B.VOC Cardiac Care Technology',
      leaves: [
        {
          id: 'lv-101',
          user_id: 't1',
          staff_name: 'Prof. Karthik',
          department: 'B.VOC Cardiac Care Technology',
          leave_type: 'Casual Leave',
          start_date: '2026-12-20',
          end_date: '2026-12-21',
          total_days: 2,
          reason: 'Family function',
          status: 'Pending_HOD',
          created_at: '2026-12-17T08:00:00Z',
        },
      ],
    });
    mockDecideHodTeacherLeave.mockResolvedValue({ success: true, leave: { id: 'lv-101', status: 'Pending_Principal' } });
    mockGetHodStudents.mockResolvedValue({ department: 'B.VOC Cardiac Care Technology', students: [] });
    mockGetHodStudentLeaves.mockResolvedValue({ department: 'B.VOC Cardiac Care Technology', requests: [] });
    mockGetHodDisciplinaryRecords.mockResolvedValue({ department: 'B.VOC Cardiac Care Technology', records: [] });
    mockGetHodDepartmentAttendance.mockResolvedValue({ department: 'B.VOC Cardiac Care Technology', students: [], sessions: [], records: [] });
    mockGetHodNotifications.mockResolvedValue({ notifications: [] });
  });

  it('configures HOD role home to /hod and excludes Admin/Principal routes', () => {
    expect(ROLE_CONFIGS.hod.home).toBe('/hod');
    expect(ROLE_CONFIGS.hod.allowedRoutes).toContain('/hod');
    expect(ROLE_CONFIGS.hod.allowedRoutes).not.toContain('/admin');
    expect(ROLE_CONFIGS.hod.allowedRoutes).not.toContain('/principal');
  });

  it('includes Head of Department (HOD) in Admin staff provisioning role list and backend ALLOWED_ROLES', () => {
    const hodRole = STAFF_ROLES_LIST.find((r) => r.id === 'hod');
    expect(hodRole).toBeDefined();
    expect(hodRole?.title).toContain('HOD');
    expect(ALLOWED_ROLES).toContain('hod');
  });

  it('renders all 10 HOD sidebar items and forwards teacher leave to Principal on HOD approval', async () => {
    render(
      <MemoryRouter>
        <HODDashboard />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('42')).toBeInTheDocument();
      expect(screen.getAllByText('88%').length).toBeGreaterThanOrEqual(1);
    });

    const navLabels = [
      'Teachers',
      'Teacher Leave Requests',
      'Students',
      'Student Leave Requests',
      'Disciplinary Management',
      'Department Attendance',
      'Reports',
      'Notifications',
      'Settings',
    ];
    for (const label of navLabels) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }

    fireEvent.click(screen.getByText('Teacher Leave Requests'));
    await waitFor(() => {
      expect(screen.getByText('Prof. Karthik')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText('Approve & Forward'));
    await waitFor(() => {
      expect(mockDecideHodTeacherLeave).toHaveBeenCalledWith('lv-101', 'Approve', undefined);
    });
  });
});
