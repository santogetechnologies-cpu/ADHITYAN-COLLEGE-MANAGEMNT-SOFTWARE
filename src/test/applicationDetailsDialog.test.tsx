import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { ApplicationDetailsDialog } from '@/components/admission/ApplicationDetailsDialog';

const mockApp = {
  id: 'app-1',
  application_number: 'STU-2026-0042',
  applicant_name: 'Meera Krishnan',
  email: 'meera.krishnan.longemail@example.edu.in',
  phone: '9876543210',
  date_of_birth: '2007-05-14',
  gender: 'Female',
  blood_group: 'O+',
  previous_school: 'St. Mary Higher Secondary School',
  address: '42, Anna Salai, Chennai - 600002',
  parent_name: 'Krishnan R',
  relationship: 'Father',
  parent_phone: '9876500001',
  parent_email: 'krishnan@example.com',
  occupation: 'Engineer',
  annual_income: '6,00,000',
  class_name: 'B.VOC Cardiac Care Technology',
  academic_year: '2026-2027',
  admission_batch: 'Batch A',
  admission_type: 'Merit',
  quota: 'General',
  merit_category: 'State Board',
  qualifying_board: 'Tamil Nadu State Board',
  passing_year: '2026',
  qualifying_marks: 91.5,
  science_score: 94,
  eligibility_verified: true,
  status: 'Submitted',
  submission_date: '2026-12-10',
  documents: [{ type: '12th Marksheet', file_name: 'marksheet.pdf', file_url: 'https://example.com/m.pdf', status: 'Uploaded' }],
  extra: {
    custom_fields: { hostel_required: 'Yes' },
    fee_payment: { total_tuition: 75000, application_fee: 500, deposit_amount: 15000, payment_method: 'UPI' },
  },
};

vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: (table: string) => ({
      select: () => ({
        eq: () => {
          if (table === 'admission_applications') {
            return { maybeSingle: vi.fn().mockResolvedValue({ data: mockApp, error: null }) };
          }
          if (table === 'admission_fees') {
            return {
              order: vi.fn().mockResolvedValue({
                data: [{ id: 'af-1', amount: 15000, payment_status: 'Paid', payment_method: 'UPI', transaction_id: 'TXN-901', paid_at: '2026-12-10T10:00:00Z' }],
                error: null,
              }),
            };
          }
          if (table === 'admission_document_verifications') {
            return Promise.resolve({ data: [], error: null });
          }
          if (table === 'admission_entrance_tests') {
            return { maybeSingle: vi.fn().mockResolvedValue({ data: { status: 'Completed', score: 88, max_score: 100 }, error: null }) };
          }
          return Promise.resolve({ data: [], error: null });
        },
      }),
    }),
  },
}));

describe('ApplicationDetailsDialog — Complete Admission Review', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('displays all personal, parent, academic, custom, document, and counter deposit details', async () => {
    render(
      <ApplicationDetailsDialog
        application={{ id: 'app-1', name: 'Meera Krishnan', status: 'Submitted' }}
        open={true}
        onOpenChange={vi.fn()}
        onAction={vi.fn().mockResolvedValue(true)}
      />
    );

    await waitFor(() => {
      expect(screen.getByText('Female')).toBeInTheDocument();
      expect(screen.getByText('O+')).toBeInTheDocument();
      expect(screen.getByText('Engineer')).toBeInTheDocument();
      expect(screen.getByText('6,00,000')).toBeInTheDocument();
      expect(screen.getByText('Tamil Nadu State Board')).toBeInTheDocument();
      expect(screen.getByText('91.5%')).toBeInTheDocument();
      expect(screen.getByText('88 / 100')).toBeInTheDocument();
      expect(screen.getByText('Yes')).toBeInTheDocument();
      expect(screen.getByText('12th Marksheet')).toBeInTheDocument();
      expect(screen.getByText('TXN-901')).toBeInTheDocument();
      expect(screen.getByText('₹75,000')).toBeInTheDocument();
    });
  });
});
