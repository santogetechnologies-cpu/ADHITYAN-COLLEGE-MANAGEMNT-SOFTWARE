import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { ParentFeesView } from '@/components/parent/ParentFeesView';
import type { Profile } from '@/types/database.types';

const mockGetStudentFees = vi.fn();
const mockGetFeeReceipts = vi.fn();

vi.mock('@/hooks/useRealtimeSubscription', () => ({
  useRealtimeSubscription: vi.fn(),
}));

vi.mock('@/services/supabase/database', () => ({
  db: {
    getStudentFees: (...args: any[]) => mockGetStudentFees(...args),
    getFeeReceipts: (...args: any[]) => mockGetFeeReceipts(...args),
    getInstitutionalSettings: vi.fn().mockResolvedValue({ online_payments_enabled: true }),
  },
}));

const studentA: Profile = {
  id: 'stu-a',
  name: 'Aarav Kumar',
  email: 'aarav@adhityan.edu.in',
  role: 'student',
  department: 'B.VOC Cardiac Care Technology',
  student_id: 'STU-2026-0001',
  roll_number: 'STU-2026-0001',
  current_semester: 1,
} as any;

const studentB: Profile = {
  id: 'stu-b',
  name: 'Diya Kumar',
  email: 'diya@adhityan.edu.in',
  role: 'student',
  department: 'B.VOC Medical Lab Technology',
  student_id: 'STU-2026-0002',
  roll_number: 'STU-2026-0002',
  current_semester: 2,
} as any;

describe('ParentFeesView — Student Portal Parity & Multi-Student Sync', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetStudentFees.mockResolvedValue([
      {
        id: 'fee-1',
        student_id: 'stu-a',
        term_label: 'Semester 1',
        description: 'Tuition & Lab Fee',
        due_date: '2026-12-31',
        original_amount: 50000,
        waived_amount: 5000,
        paid_amount: 20000,
        total_due: 25000,
        status: 'partial',
      },
    ]);
    mockGetFeeReceipts.mockResolvedValue([
      {
        id: 'rec-1',
        receipt_number: 'RCPT-2026-1001',
        payment_date: '2026-12-01T10:00:00Z',
        payment_mode: 'UPI',
        amount_paid: 20000,
      },
    ]);
  });

  it('matches StudentFeesTab summary cards, semester breakdown, status badges, and payment history', async () => {
    const onSelect = vi.fn();
    render(<ParentFeesView student={studentA} students={[studentA, studentB]} onSelectStudent={onSelect} />);

    await waitFor(() => {
      expect(screen.getAllByText('₹50,000').length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText('-₹5,000').length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText('₹45,000').length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText('₹20,000').length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText('₹25,000').length).toBeGreaterThanOrEqual(1);
    });

    expect(screen.getByText('Semester-wise Fee Breakdown')).toBeInTheDocument();
    expect(screen.getByText('Partially Paid')).toBeInTheDocument();
    expect(screen.getByText('Pay Now (₹25,000)')).toBeInTheDocument();
    expect(screen.getByText('RCPT-2026-1001')).toBeInTheDocument();
    expect(screen.getByLabelText('Select linked student')).toBeInTheDocument();
    expect(mockGetStudentFees).toHaveBeenCalledWith('stu-a');
    expect(mockGetFeeReceipts).toHaveBeenCalledWith('stu-a');
  });
});
