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

vi.mock('@/services/parentLinkingService', () => ({
  parentLinkingService: {
    listParentLinks: vi.fn().mockResolvedValue([]),
    listParentAccounts: vi.fn().mockResolvedValue([]),
  },
}));

describe('ComprehensiveStudentSearchDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFrom.mockImplementation((table: string) => {
      if (table === 'students') {
        return {
          select: vi.fn().mockResolvedValue({
            data: [
              {
                id: 'stu-rec-1',
                user_id: 'u-1',
                student_id: 'ADH-2026-7709',
                name: 'sha',
                email: 'sha@gmail.com',
                phone: '3287565964',
                department: 'B.A English',
                class_name: 'B.A English (Semester 1)',
                status: 'active',
                parent_name: 'hceffyieruv',
                parent_phone: '8643957895',
              },
            ],
            error: null,
          }),
        };
      }
      if (table === 'admission_applications') {
        return {
          select: vi.fn().mockResolvedValue({
            data: [
              {
                id: 'app-1',
                application_number: 'ADH-2026-2744',
                applicant_name: 'NAVAYUGAN',
                email: 'navayugan@example.com',
                phone: '9876543210',
                class_name: 'B.VOC Cardiac Care Technology',
                status: 'Submitted',
                parent_name: 'Mohan',
                parent_phone: '9876500000',
              },
            ],
            error: null,
          }),
        };
      }
      return { select: vi.fn().mockResolvedValue({ data: [], error: null }) };
    });
  });

  it('finds both enrolled students and admission applicants like NAVAYUGAN', async () => {
    render(<ComprehensiveStudentSearchDialog open onOpenChange={vi.fn()} />);

    const input = screen.getByPlaceholderText(/Search by Student ID/i);
    fireEvent.change(input, { target: { value: 'NAVAYUGAN' } });
    fireEvent.click(screen.getByRole('button', { name: /Search/i }));

    await waitFor(() => {
      expect(screen.getByText('NAVAYUGAN')).toBeInTheDocument();
      expect(screen.getByText('ADH-2026-2744')).toBeInTheDocument();
    });
  });
});
