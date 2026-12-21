import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import HRManagerDashboard from '@/components/dashboards/HRManagerDashboard';

const mockCollegeCourses = [
  { id: 'd1', code: 'BAE', name: 'B.A English', durationYears: 3, type: 'Degree' as const, department: 'B.A English', tuitionFee: 60000, description: '' },
  { id: 'd2', code: 'BTAI', name: 'B.tech AI&DS', durationYears: 4, type: 'Degree' as const, department: 'B.tech AI&DS', tuitionFee: 60000, description: '' },
  { id: 'd3', code: 'BSCN', name: 'B.Sc Nursing', durationYears: 4, type: 'Degree' as const, department: 'B.Sc Nursing', tuitionFee: 60000, description: '' },
  { id: 'd4', code: 'CCT', name: 'B.VOC Cardiac Care Technology', durationYears: 3, type: 'Degree' as const, department: 'B.VOC Cardiac Care Technology', tuitionFee: 60000, description: '' },
];

vi.mock('@/hooks/useCollegeCourses', () => ({
  useCollegeCourses: () => ({
    courses: [],
    collegeCourses: mockCollegeCourses,
    loading: false,
    refresh: vi.fn(),
  }),
}));

vi.mock('@/context/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'hr-1', name: 'HR Manager', role: 'hr_manager', email: 'hr@college.edu' },
    logout: vi.fn(),
  }),
}));

vi.mock('@/services/supabase/database', () => ({
  db: {
    getStaffLeaveApplications: vi.fn().mockResolvedValue([]),
    getStaffPayrollRuns: vi.fn().mockResolvedValue([]),
    getStaffServiceRecords: vi.fn().mockResolvedValue([]),
  },
}));

vi.mock('@/lib/supabase', () => ({
  supabase: {
    rpc: vi.fn().mockResolvedValue({ data: 'Adhityan College', error: null }),
    from: vi.fn(() => ({
      select: vi.fn(() => ({
        not: vi.fn().mockResolvedValue({
          data: [
            { id: 'u-1', name: 'Anisha', email: 'anisha@college.edu', role: 'teacher', status: 'active' },
          ],
          error: null,
        }),
      })),
    })),
  },
}));

vi.mock('@/services/hrBankVerificationService', () => ({
  hrBankVerificationService: {
    getAll: vi.fn().mockResolvedValue({}),
  },
}));

vi.mock('@/components/hr/CorporatePayrollConsole', () => ({
  CorporatePayrollConsole: () => <div data-testid="payroll-console" />,
}));
vi.mock('@/components/hr/PayrollRulesConfig', () => ({
  PayrollRulesConfig: () => <div data-testid="payroll-rules" />,
}));
vi.mock('@/components/hr/StaffAttendanceManager', () => ({
  StaffAttendanceManager: () => <div data-testid="staff-attendance" />,
}));
vi.mock('@/components/hr/StaffLeaveManager', () => ({
  StaffLeaveManager: () => <div data-testid="staff-leaves" />,
}));

describe('HRManagerDashboard Department Dropdown', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('displays all Admin-created departments in the Onboard New Staff Member modal', async () => {
    render(
      <MemoryRouter>
        <HRManagerDashboard />
      </MemoryRouter>
    );

    const onboardBtn = await screen.findByRole('button', { name: /Onboard New Staff/i });
    fireEvent.click(onboardBtn);

    await waitFor(() => {
      expect(screen.getByText('Onboard New Staff Member & Service Record')).toBeInTheDocument();
    });

    for (const dept of ['B.A English', 'B.tech AI&DS', 'B.Sc Nursing', 'B.VOC Cardiac Care Technology', 'Human Resources & Admin', 'Campus Finance & Accounts']) {
      expect(screen.getAllByRole('option', { name: dept }).length).toBeGreaterThanOrEqual(1);
    }
  });
});
