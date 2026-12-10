import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import DepartmentManagement from '@/components/admin/DepartmentManagement';
import { departmentService } from '@/services/departmentService';
import { OFFICIAL_COURSES } from '@/constants/courses';
import { matchesStudentClass } from '@/config/academicClassRegistry';

const { mockSupabaseFrom, mockToast } = vi.hoisted(() => ({
  mockSupabaseFrom: vi.fn(),
  mockToast: vi.fn(),
}));

vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: mockSupabaseFrom,
    rpc: vi.fn().mockResolvedValue({ error: null }),
  },
}));

vi.mock('@/hooks/use-toast', () => ({
  useToast: () => ({ toast: mockToast }),
}));

vi.mock('@/services/departmentSubjectsService', () => ({
  departmentSubjectsService: {
    getAll: vi.fn().mockResolvedValue({}),
    getAllSemesterSubjects: vi.fn().mockResolvedValue({}),
  },
}));

describe('Admin Department Management & Duplicate Prevention', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders direct Department Name input without Quick Select or Program / Department Name', async () => {
    mockSupabaseFrom.mockImplementation((table: string) => {
      if (table === 'departments') {
        return {
          select: () => ({
            order: () =>
              Promise.resolve({
                data: [{ id: 'dept-1', name: 'Biomedical Science', duration: 3, code: 'BS' }],
                error: null,
              }),
          }),
        };
      }
      if (table === 'sections') {
        return {
          select: () => ({
            order: () => Promise.resolve({ data: [], error: null }),
          }),
        };
      }
      return {
        select: () => ({
          eq: () => ({
            order: () => Promise.resolve({ data: [], error: null }),
          }),
        }),
      };
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <DepartmentManagement />
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText('Biomedical Science')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Add Department \/ Course/i }));

    await waitFor(() => {
      expect(screen.getByText('Add New Department')).toBeInTheDocument();
    });

    expect(screen.queryByText(/Quick Select From Official College Courses/i)).toBeNull();
    expect(screen.queryByText(/Program \/ Department Name/i)).toBeNull();
    expect(screen.getByLabelText(/Department Name \*/i)).toBeInTheDocument();
  });

  it('prevents duplicate departments case-insensitively in departmentService.createDepartment', async () => {
    mockSupabaseFrom.mockImplementation((table: string) => {
      if (table === 'departments') {
        return {
          select: () =>
            Promise.resolve({
              data: [{ id: 'dept-1', name: 'Biomedical Science' }],
              error: null,
            }),
        };
      }
      return { select: () => Promise.resolve({ data: [], error: null }) };
    });

    await expect(
      departmentService.createDepartment({
        name: 'biomedical science',
        duration: 3,
      }),
    ).rejects.toThrow(/already exists/i);
  });

  it('has no hardcoded OFFICIAL_COURSES and matches students dynamically for newly created departments', () => {
    expect(OFFICIAL_COURSES).toHaveLength(0);

    expect(
      matchesStudentClass('Biomedical Science (Semester 2)', {
        department: 'Biomedical Science',
        current_semester: 2,
      }),
    ).toBe(true);

    expect(
      matchesStudentClass('Biomedical Science (Semester 2)', {
        department: 'Biomedical Science',
        current_semester: 1,
      }),
    ).toBe(false);
  });
});
