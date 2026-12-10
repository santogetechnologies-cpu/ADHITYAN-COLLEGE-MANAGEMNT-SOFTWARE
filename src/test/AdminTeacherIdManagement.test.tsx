import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import UserManagement from '@/components/admin/UserManagement';
import { resolveEmployeeId } from '@/services/employeeDirectoryService';

const { mockListUsers, mockCreateUser, mockUpdateUser, mockToast } = vi.hoisted(() => ({
  mockListUsers: vi.fn(),
  mockCreateUser: vi.fn(),
  mockUpdateUser: vi.fn(),
  mockToast: vi.fn(),
}));

vi.mock('@/services/adminUserService', () => ({
  adminUserService: {
    listUsers: mockListUsers,
    createUser: mockCreateUser,
    updateUser: mockUpdateUser,
    getUserStats: vi.fn().mockResolvedValue({
      total: 2,
      active: 2,
      inactive: 0,
      students: 0,
      teachers: 1,
      admins: 1,
      parents: 0,
    }),
    bulkToggleStatus: vi.fn(),
    toggleUserStatus: vi.fn(),
    resetPassword: vi.fn(),
    deleteUser: vi.fn(),
    createStudentWithOptionalParent: vi.fn(),
    listUnprovisionedApprovedStudents: vi.fn().mockResolvedValue([]),
    listStudentsForParentLinking: vi.fn().mockResolvedValue([]),
  },
}));

vi.mock('@/hooks/use-toast', () => ({
  useToast: () => ({ toast: mockToast }),
  toast: mockToast,
}));

vi.mock('@/context/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'admin-uuid-1', role: 'admin', name: 'Admin User', email: 'admin@adhityan.edu.in' },
  }),
}));

vi.mock('@/context/PresenceContext', () => ({
  usePresence: () => ({ isUserOnline: () => false }),
}));

vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: vi.fn(() => ({
      select: () => ({
        eq: () => ({
          order: () => Promise.resolve({ data: [], error: null }),
        }),
        order: () => Promise.resolve({ data: [], error: null }),
      }),
    })),
    rpc: vi.fn().mockResolvedValue({ data: 'Adhityan College', error: null }),
    channel: vi.fn(() => ({
      on: vi.fn().mockReturnThis(),
      subscribe: vi.fn().mockReturnThis(),
    })),
    removeChannel: vi.fn(),
  },
}));

vi.mock('@/components/admin/TeacherClassAssignmentSelector', () => ({
  TeacherClassAssignmentSelector: () => <div data-testid="teacher-class-selector" />,
}));

vi.mock('@/components/admin/AdminCredentialsDialog', () => ({
  AdminCredentialsDialog: () => null,
}));

vi.mock('@/components/admin/ParentLinkingSection', () => ({
  ParentLinkingSection: () => null,
}));

const existingUsers = [
  {
    id: 'teacher-uuid-1',
    name: 'Dr. Existing Teacher',
    email: 'existing.teacher@adhityan.edu.in',
    role: 'teacher',
    login_id: 'TCH-2026-01',
    status: 'active',
    assigned_classes: [],
    preferences: { employee_id: 'TCH-2026-01' },
  },
  {
    id: 'teacher-uuid-unmapped',
    name: 'Dr. Legacy Teacher',
    email: 'legacy.teacher@adhityan.edu.in',
    role: 'teacher',
    status: 'active',
    assigned_classes: [],
    preferences: {},
  },
];

describe('Admin-Controlled Teacher ID During Account Creation & Mapping', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockListUsers.mockResolvedValue(existingUsers);
    mockCreateUser.mockResolvedValue({ user: { id: 'teacher-uuid-new' } });
    mockUpdateUser.mockResolvedValue({ user: { id: 'teacher-uuid-unmapped' } });
  });

  const renderComponent = () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(
      <QueryClientProvider client={qc}>
        <UserManagement />
      </QueryClientProvider>
    );
  };

  it('requires manual Teacher ID on creation (no auto-generation) and rejects duplicates', async () => {
    renderComponent();

    await waitFor(() => {
      expect(mockListUsers).toHaveBeenCalled();
    });

    // Switch to Staff & Faculty tab so staff table & Add Staff button are visible
    const staffTab = screen.getByRole('tab', { name: /Staff & Faculty/i });
    fireEvent.mouseDown(staffTab, { button: 0 });
    fireEvent.click(staffTab);

    const addStaffBtn = await screen.findByRole('button', { name: /Add Staff Member/i });
    fireEvent.click(addStaffBtn);

    const teacherIdInput = await screen.findByPlaceholderText(/TCH-2026-01/i);
    expect((teacherIdInput as HTMLInputElement).value).toBe('');

    fireEvent.change(screen.getByPlaceholderText(/Dr\. K\. Murugan/i), {
      target: { value: 'Dr. New Faculty' },
    });
    fireEvent.change(screen.getByPlaceholderText(/staff@adithyan\.edu\.in/i), {
      target: { value: 'new.faculty@adhityan.edu.in' },
    });

    // Submitting without Teacher ID must fail validation
    fireEvent.click(screen.getByRole('button', { name: /Create Staff Account/i }));
    expect(mockCreateUser).not.toHaveBeenCalled();
    expect(mockToast).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Teacher ID Required' })
    );

    // Submitting a duplicate Teacher ID (case-insensitive) must be blocked
    fireEvent.change(teacherIdInput, { target: { value: 'tch-2026-01' } });
    fireEvent.click(screen.getByRole('button', { name: /Create Staff Account/i }));
    expect(mockCreateUser).not.toHaveBeenCalled();
    expect(mockToast).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Duplicate Teacher ID' })
    );

    // Submitting a valid unique Teacher ID sends login_id & employee_id without hardcoded Paramedical Faculty
    fireEvent.change(teacherIdInput, { target: { value: 'TCH-2026-09' } });
    fireEvent.click(screen.getByRole('button', { name: /Create Staff Account/i }));

    await waitFor(() => {
      expect(mockCreateUser).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'Dr. New Faculty',
          email: 'new.faculty@adhityan.edu.in',
          role: 'teacher',
          login_id: 'TCH-2026-09',
          employee_id: 'TCH-2026-09',
        })
      );
    });
    expect(mockCreateUser.mock.calls[0][0].department).toBeUndefined();
  }, 15000);

  it('resolves Admin-entered Teacher ID consistently in employeeDirectoryService', () => {
    expect(
      resolveEmployeeId({
        id: 'teacher-uuid-1',
        login_id: 'TCH-2026-09',
        preferences: { employee_id: 'TCH-2026-09' },
      })
    ).toBe('TCH-2026-09');
  });
});
