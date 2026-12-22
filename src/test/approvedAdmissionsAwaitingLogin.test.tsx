import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { ApprovedAdmissionsAwaitingLoginSection } from '@/components/admission/ApprovedAdmissionsAwaitingLoginSection';

const mockListUnprovisioned = vi.fn();
const mockLookupApprovedStudent = vi.fn();
const mockProvisionStudent = vi.fn();
const mockToast = vi.fn();

vi.mock('@/services/adminUserService', () => ({
  adminUserService: {
    listUnprovisionedApprovedStudents: (...args: any[]) => mockListUnprovisioned(...args),
    lookupApprovedStudentById: (...args: any[]) => mockLookupApprovedStudent(...args),
    provisionStudentAccount: (...args: any[]) => mockProvisionStudent(...args),
  },
}));

vi.mock('@/hooks/useRealtimeSubscription', () => ({
  useRealtimeSubscription: vi.fn(),
}));

vi.mock('@/hooks/use-toast', () => ({
  useToast: () => ({ toast: mockToast }),
}));

vi.mock('@/hooks/useCollegeCourses', () => ({
  useCollegeCourses: () => ({
    courses: [],
    collegeCourses: [
      { id: 'c1', code: 'BAE', name: 'B.A English', durationYears: 3, type: 'Degree', department: 'B.A English', tuitionFee: 60000, description: '' },
      { id: 'c2', code: 'BTAI', name: 'B.tech AI&DS', durationYears: 4, type: 'Degree', department: 'B.tech AI&DS', tuitionFee: 60000, description: '' },
    ],
    loading: false,
    refresh: vi.fn(),
  }),
}));

const SAMPLE_ROWS = [
  {
    id: 'adm-1',
    student_id: 'STU-2026-001',
    student_record_id: 'rec-1',
    name: 'Aarav Menon',
    email: 'aarav.menon@example.com',
    phone: '9876543210',
    department: 'Computer Science',
    course: 'B.Sc Computer Science',
    class_name: 'Semester 1',
    admission_date: '2026-06-10T09:00:00Z',
    status: 'Approved',
    account_status: 'Not Created',
  },
  {
    id: 'adm-2',
    student_id: 'STU-2026-002',
    student_record_id: 'rec-2',
    name: 'Diya Sharma',
    email: 'diya.sharma@example.com',
    phone: '9123456789',
    department: 'Commerce',
    course: 'B.Com Accounting',
    class_name: 'Semester 1',
    admission_date: '2026-06-12T10:30:00Z',
    status: 'Enrolled',
    account_status: 'Not Created',
  },
];

describe('ApprovedAdmissionsAwaitingLoginSection', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockListUnprovisioned.mockResolvedValue(SAMPLE_ROWS);
    mockLookupApprovedStudent.mockResolvedValue({
      admission_id: 'adm-1',
      student_id: 'STU-2026-001',
      name: 'Aarav Menon',
      email: 'aarav.menon@example.com',
      phone: '9876543210',
      department: 'Computer Science',
      course: 'B.Sc Computer Science',
      class_name: 'Semester 1',
      current_semester: 1,
      admission_status: 'Approved',
    });
    mockProvisionStudent.mockResolvedValue({ success: true, student_id: 'STU-2026-001' });
  });

  it('renders pending approved admissions with required columns and filters dynamically', async () => {
    render(<ApprovedAdmissionsAwaitingLoginSection />);

    expect(await screen.findByText('Approved Admissions Awaiting Portal Login Setup')).toBeInTheDocument();
    expect(await screen.findByText('Aarav Menon')).toBeInTheDocument();
    expect(screen.getByText('Diya Sharma')).toBeInTheDocument();
    expect(screen.getByText('STU-2026-001')).toBeInTheDocument();
    expect(screen.getByText('STU-2026-002')).toBeInTheDocument();

    // Verify required column headings
    for (const heading of [
      'Student Name',
      'Student ID',
      'Department',
      'Course',
      'Admission Date',
      'Account Status',
    ]) {
      expect(screen.getByRole('columnheader', { name: heading })).toBeInTheDocument();
    }

    // Filter by Department
    fireEvent.change(screen.getByLabelText('Department'), {
      target: { value: 'Commerce' },
    });
    expect(screen.queryByText('Aarav Menon')).not.toBeInTheDocument();
    expect(screen.getByText('Diya Sharma')).toBeInTheDocument();

    // Reset Department and filter by Search
    fireEvent.change(screen.getByLabelText('Department'), {
      target: { value: 'All' },
    });
    fireEvent.change(screen.getByLabelText('Search Student / ID'), {
      target: { value: 'STU-2026-001' },
    });
    expect(screen.getByText('Aarav Menon')).toBeInTheDocument();
    expect(screen.queryByText('Diya Sharma')).not.toBeInTheDocument();
  });

  it('validates login credentials, surfaces duplicate error, and removes provisioned student on success', async () => {
    const onProvisioned = vi.fn();
    mockListUnprovisioned
      .mockResolvedValueOnce(SAMPLE_ROWS)
      .mockResolvedValueOnce([SAMPLE_ROWS[1]]);

    render(<ApprovedAdmissionsAwaitingLoginSection onAccountProvisioned={onProvisioned} />);
    await screen.findByText('Aarav Menon');

    const createButtons = screen.getAllByRole('button', { name: /Create Student Account/i });
    fireEvent.click(createButtons[0]);

    // Auto-fetches admission record details via existing lookup service
    await waitFor(() => {
      expect(mockLookupApprovedStudent).toHaveBeenCalledWith('STU-2026-001');
    });

    const emailInput = (await screen.findByLabelText(/Student Portal Login Email/i)) as HTMLInputElement;
    const passwordInput = screen.getByLabelText(/Initial Portal Password/i) as HTMLInputElement;
    expect(emailInput.value).toBe('aarav.menon@example.com');
    expect(screen.getByText(/Links this login securely to the approved admission record and Student ID \(STU-2026-001\)/i)).toBeInTheDocument();

    // Submit form with too-short password -> client validation blocks submit
    fireEvent.change(passwordInput, { target: { value: '123' } });
    const form = emailInput.closest('form')!;
    fireEvent.submit(form);

    expect(await screen.findByText(/Initial password must be at least 6 characters long/i)).toBeInTheDocument();
    expect(mockProvisionStudent).not.toHaveBeenCalled();

    // Simulate backend duplicate rejection first
    fireEvent.change(passwordInput, { target: { value: 'StrongPass123' } });
    mockProvisionStudent.mockRejectedValueOnce(new Error('An account already exists for Student ID STU-2026-001.'));
    fireEvent.submit(form);

    expect(await screen.findByText(/already exists for Student ID STU-2026-001/i)).toBeInTheDocument();
    expect(screen.getAllByText('Aarav Menon').length).toBeGreaterThanOrEqual(1);

    // Valid submission succeeds and automatically removes student from pending list
    fireEvent.submit(form);

    await waitFor(() => {
      expect(mockProvisionStudent).toHaveBeenCalledTimes(2);
      expect(mockProvisionStudent).toHaveBeenLastCalledWith({
        admission_id: 'adm-1',
        student_id: 'STU-2026-001',
        name: 'Aarav Menon',
        email: 'aarav.menon@example.com',
        password: 'StrongPass123',
        department: 'Computer Science',
        class_name: 'Semester 1',
        phone: '9876543210',
      });
    });

    await waitFor(() => {
      expect(screen.queryByText('Aarav Menon')).not.toBeInTheDocument();
      expect(screen.getByText('Diya Sharma')).toBeInTheDocument();
    });
    expect(onProvisioned).toHaveBeenCalledTimes(1);
  });
});
