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

  it('renders separate semester-wise Class Teacher dropdowns and displays each semester teacher independently', async () => {
    mockSupabaseFrom.mockImplementation((table: string) => {
      if (table === 'departments') {
        return {
          select: () => ({
            order: () =>
              Promise.resolve({
                data: [{ id: 'dept-1', name: 'B.VOC Cardiac Care Technology', duration: 1, code: 'CCT' }],
                error: null,
              }),
          }),
        };
      }
      if (table === 'sections') {
        return {
          select: () => ({
            order: () =>
              Promise.resolve({
                data: [
                  {
                    id: 'sec-1',
                    department_id: 'dept-1',
                    name: 'Semester 1',
                    capacity: 60,
                    current_students: 20,
                    assigned_teacher_id: 't-1',
                    assigned_teacher_name: 'Dr. Anitha',
                  },
                  {
                    id: 'sec-2',
                    department_id: 'dept-1',
                    name: 'Semester 2',
                    capacity: 60,
                    current_students: 18,
                    assigned_teacher_id: 't-2',
                    assigned_teacher_name: 'Prof. Karthik',
                  },
                ],
                error: null,
              }),
          }),
        };
      }
      if (table === 'profiles') {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                order: () =>
                  Promise.resolve({
                    data: [
                      { id: 't-1', name: 'Dr. Anitha', role: 'teacher', status: 'active', employee_id: 'FAC-101' },
                      { id: 't-2', name: 'Prof. Karthik', role: 'teacher', status: 'active', employee_id: 'FAC-102' },
                    ],
                    error: null,
                  }),
              }),
            }),
          }),
        };
      }
      return {
        select: () => ({
          order: () => Promise.resolve({ data: [], error: null }),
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
      expect(screen.getByText('B.VOC Cardiac Care Technology')).toBeInTheDocument();
    });

    expect(screen.getByLabelText(/Assign Class Teacher for B\.VOC Cardiac Care Technology Semester 1/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Assign Class Teacher for B\.VOC Cardiac Care Technology Semester 2/i)).toBeInTheDocument();
    expect(screen.getAllByText(/Dr\. Anitha/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/Prof\. Karthik/i).length).toBeGreaterThanOrEqual(1);
    // Fixed /50 or /60 capacity labels must not be shown
    expect(screen.queryByText(/\/\s*(50|60)\s*Students/i)).toBeNull();
  });

  it('computes live semester student counts from enrolled students without fixed capacity', async () => {
    mockSupabaseFrom.mockImplementation((table: string) => {
      if (table === 'departments') {
        return {
          select: () => ({
            order: () =>
              Promise.resolve({
                data: [{ id: 'dept-1', name: 'B.VOC Cardiac Care Technology', duration: 1, code: 'CCT' }],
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
      if (table === 'students') {
        return {
          select: () => ({
            order: () =>
              Promise.resolve({
                data: [
                  { id: 's-1', student_id: 'CCT-1', department: 'B.VOC Cardiac Care Technology', current_semester: 1, status: 'active' },
                  { id: 's-2', student_id: 'CCT-2', department: 'B.VOC Cardiac Care Technology', current_semester: 1, status: 'active' },
                  { id: 's-3', student_id: 'CCT-3', department: 'B.VOC Cardiac Care Technology', current_semester: 2, status: 'active' },
                  { id: 's-4', student_id: 'CCT-4', department: 'B.VOC Cardiac Care Technology', current_semester: 1, status: 'withdrawn' },
                ],
                error: null,
              }),
          }),
        };
      }
      return {
        select: () => ({
          eq: () => ({
            eq: () => ({
              order: () => Promise.resolve({ data: [], error: null }),
            }),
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

    expect(await screen.findByText('2 Students')).toBeInTheDocument();
    expect(screen.getByText('1 Student')).toBeInTheDocument();
    expect(screen.queryByText(/\/\s*(50|60)\s*Students/i)).toBeNull();
  });
});
