import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { ComprehensiveStudentSearchDialog } from '@/components/reception/ComprehensiveStudentSearchDialog';

const { mockFrom } = vi.hoisted(() => ({
  mockFrom: vi.fn(),
}));

vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: mockFrom,
  },
}));

const SAMPLE_STUDENTS = [
  {
    id: 'stu-rec-1',
    user_id: 'usr-1',
    student_id: 'ADH-2026-1001',
    name: 'Aarav Menon',
    email: 'aarav@college.edu',
    phone: '9876543210',
    department: 'B.VOC Medical Lab Technology (MLT)',
    class_name: 'Semester 1',
    current_semester: 1,
    parent_name: 'Suresh Menon',
    parent_phone: '9123456780',
    status: 'active',
  },
];

const SAMPLE_ADMISSIONS = [
  {
    id: 'adm-1',
    application_number: 'ADH-2026-2751',
    applicant_name: 'NAVAYUGAN',
    email: 'nava@college.edu',
    phone: '4512589654',
    class_name: 'B.VOC Cardiac Care Technology',
    status: 'Submitted',
    parent_name: 'lekha',
    parent_phone: '8887458965',
    student_record_id: null,
    planned_student_id: null,
  },
];

function setupDefaultMocks() {
  mockFrom.mockImplementation((table: string) => {
    if (table === 'students') {
      return {
        select: vi.fn().mockResolvedValue({ data: SAMPLE_STUDENTS, error: null }),
      };
    }
    if (table === 'admission_applications') {
      return {
        select: vi.fn().mockResolvedValue({ data: SAMPLE_ADMISSIONS, error: null }),
      };
    }
    if (table === 'profiles') {
      return {
        select: vi.fn(() => ({
          in: vi.fn().mockResolvedValue({ data: [], error: null }),
        })),
      };
    }
    return {
      select: vi.fn(() => ({
        in: vi.fn().mockResolvedValue({ data: [], error: null }),
      })),
    };
  });
}

describe('ComprehensiveStudentSearchDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setupDefaultMocks();
  });

  const runSearch = async (term: string, onSelectStudent = vi.fn()) => {
    render(
      <ComprehensiveStudentSearchDialog
        open={true}
        onOpenChange={vi.fn()}
        onSelectStudent={onSelectStudent}
      />
    );
    const input = screen.getByPlaceholderText(/Search by Student ID/i);
    fireEvent.change(input, { target: { value: term } });
    fireEvent.click(screen.getByRole('button', { name: /Search/i }));
  };

  it('finds admitted student by exact name even when profiles is empty', async () => {
    await runSearch('NAVAYUGAN');
    await waitFor(() => {
      expect(screen.getByText('NAVAYUGAN')).toBeInTheDocument();
      expect(screen.getByText('ADH-2026-2751')).toBeInTheDocument();
      expect(screen.getByText('4512589654')).toBeInTheDocument();
      expect(screen.getByText('lekha')).toBeInTheDocument();
    });
  });

  it('supports partial, case-insensitive, and whitespace-padded search', async () => {
    await runSearch('  nava  ');
    await waitFor(() => {
      expect(screen.getByText('NAVAYUGAN')).toBeInTheDocument();
    });
  });

  it('finds student by Student ID and Admission Number', async () => {
    await runSearch('ADH-2026-1001');
    await waitFor(() => {
      expect(screen.getByText('Aarav Menon')).toBeInTheDocument();
    });
  });

  it('finds student by registered mobile number', async () => {
    await runSearch('9876543210');
    await waitFor(() => {
      expect(screen.getByText('Aarav Menon')).toBeInTheDocument();
    });
  });

  it('finds student by parent name and parent mobile number', async () => {
    await runSearch('8887458965');
    await waitFor(() => {
      expect(screen.getByText('NAVAYUGAN')).toBeInTheDocument();
    });
  });

  it('opens student record when Open Record is clicked', async () => {
    const onSelect = vi.fn();
    await runSearch('NAVAYUGAN', onSelect);
    const openBtn = await screen.findByRole('button', { name: /Open Record/i });
    fireEvent.click(openBtn);
    expect(onSelect).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'NAVAYUGAN',
        admission_number: 'ADH-2026-2751',
      })
    );
  });

  it('shows No Student Records Found when genuinely no match exists', async () => {
    await runSearch('NON_EXISTENT_XYZ_999');
    await waitFor(() => {
      expect(screen.getByText('No Student Records Found')).toBeInTheDocument();
    });
  });

  it('shows Search Failed error state when all queries fail', async () => {
    mockFrom.mockImplementation((table: string) => {
      if (table === 'profiles') {
        return {
          select: vi.fn(() => ({
            in: vi.fn().mockResolvedValue({ data: null, error: { message: 'RLS denied' } }),
          })),
        };
      }
      return {
        select: vi.fn().mockResolvedValue({ data: null, error: { message: 'Network unavailable' } }),
      };
    });

    await runSearch('NAVAYUGAN');
    await waitFor(() => {
      expect(screen.getByText('Search Failed')).toBeInTheDocument();
      expect(screen.getByText('Network unavailable')).toBeInTheDocument();
    });
  });
});
