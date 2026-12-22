import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import ReceptionistDashboard from '@/components/dashboards/ReceptionistDashboard';
import { db } from '@/services/supabase/database';

const { mockToast, mockSupabaseFrom } = vi.hoisted(() => ({
  mockToast: vi.fn(),
  mockSupabaseFrom: vi.fn(),
}));

vi.mock('@/hooks/use-toast', () => ({
  useToast: () => ({ toast: mockToast }),
}));

vi.mock('@/hooks/useCollegeCourses', () => ({
  useCollegeCourses: () => ({
    courses: [],
    collegeCourses: [{ id: 'c1', code: 'BAE', name: 'B.A English', durationYears: 3, type: 'Degree', department: 'B.A English', tuitionFee: 60000, description: '' }],
    loading: false,
    refresh: vi.fn(),
  }),
}));

vi.mock('@/hooks/useRealtimeSubscription', () => ({
  useRealtimeSubscription: vi.fn(),
}));

vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: mockSupabaseFrom,
    rpc: vi.fn().mockResolvedValue({ data: 'Adhityan College', error: null }),
  },
}));

vi.mock('@/services/supabase/database', () => ({
  db: {
    getReceptionVisitors: vi.fn().mockResolvedValue([]),
    getReceptionAppointments: vi.fn().mockResolvedValue([]),
    getReceptionEnquiries: vi.fn().mockResolvedValue([]),
    getCalendarEvents: vi.fn().mockResolvedValue([]),
    getStaffDirectory: vi.fn().mockResolvedValue([]),
    getAdmissionApplications: vi.fn().mockResolvedValue([]),
    createCalendarEvent: vi.fn(),
    notifyMany: vi.fn(),
  },
}));

vi.mock('@/components/admission/NewApplicationDialog', () => ({
  NewApplicationDialog: () => <div data-testid="new-app-dialog" />,
}));
vi.mock('@/components/admission/ComprehensiveAdmissionDialog', () => ({
  ComprehensiveAdmissionDialog: () => <div data-testid="comp-app-dialog" />,
}));
vi.mock('@/components/admission/ApprovedAdmissionsAwaitingLoginSection', () => ({
  ApprovedAdmissionsAwaitingLoginSection: () => <div data-testid="awaiting-login" />,
}));
vi.mock('@/components/reception/ComprehensiveStudentSearchDialog', () => ({
  ComprehensiveStudentSearchDialog: () => <div data-testid="search-dialog" />,
}));
vi.mock('@/components/parent/ParentAccountManagementDialog', () => ({
  ParentAccountManagementDialog: () => <div data-testid="parent-dialog" />,
}));

describe('Receptionist Post Notice & Targeted Notifications', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSupabaseFrom.mockImplementation(() => ({
      select: vi.fn(() => ({
        eq: vi.fn().mockResolvedValue({ data: [{ id: 'stu-1' }], error: null }),
      })),
    }));
  });

  const openNoticeModal = async () => {
    render(
      <MemoryRouter>
        <ReceptionistDashboard />
      </MemoryRouter>
    );
    const postBtn = await screen.findByRole('button', { name: /Post Notice/i });
    fireEvent.click(postBtn);
    await waitFor(() => {
      expect(screen.getByText('Post Notice & Targeted Notifications')).toBeInTheDocument();
    });
    fireEvent.change(screen.getByPlaceholderText(/Campus Holiday Notice/i), {
      target: { value: 'Exam Schedule Update' },
    });
    fireEvent.change(screen.getByPlaceholderText(/Enter details for targeted notification/i), {
      target: { value: 'Revised dates published.' },
    });
  };

  it('publishes notice with mapped target_audience (student -> students) and dispatches notifications', async () => {
    vi.mocked(db.createCalendarEvent).mockResolvedValue({ id: 'evt-1' } as any);
    vi.mocked(db.notifyMany).mockResolvedValue(1);

    await openNoticeModal();
    fireEvent.click(screen.getByRole('button', { name: /Publish & Dispatch Notifications/i }));

    await waitFor(() => {
      expect(db.createCalendarEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Exam Schedule Update',
          target_audience: 'students',
          category: 'meeting',
        })
      );
      expect(db.notifyMany).toHaveBeenCalledWith(
        ['stu-1'],
        'Exam Schedule Update',
        'Revised dates published.',
        'info',
        'medium'
      );
      expect(mockToast).toHaveBeenCalledWith(
        expect.objectContaining({ title: 'Notice Published & Dispatched' })
      );
    });
  });

  it('handles partial success when only calendar event creation succeeds', async () => {
    vi.mocked(db.createCalendarEvent).mockResolvedValue({ id: 'evt-2' } as any);
    vi.mocked(db.notifyMany).mockResolvedValue(0);

    await openNoticeModal();
    fireEvent.click(screen.getByRole('button', { name: /Publish & Dispatch Notifications/i }));

    await waitFor(() => {
      expect(mockToast).toHaveBeenCalledWith(
        expect.objectContaining({ title: 'Notice Published & Dispatched' })
      );
    });
  });

  it('handles partial success when calendar event creation fails but notification dispatch succeeds', async () => {
    vi.mocked(db.createCalendarEvent).mockResolvedValue(null);
    vi.mocked(db.notifyMany).mockResolvedValue(1);

    await openNoticeModal();
    fireEvent.click(screen.getByRole('button', { name: /Publish & Dispatch Notifications/i }));

    await waitFor(() => {
      expect(mockToast).toHaveBeenCalledWith(
        expect.objectContaining({ title: 'Notice Published & Dispatched' })
      );
    });
  });

  it('shows destructive Notice Failed toast when both calendar event and notification dispatch fail', async () => {
    vi.mocked(db.createCalendarEvent).mockResolvedValue(null);
    vi.mocked(db.notifyMany).mockResolvedValue(0);

    await openNoticeModal();
    fireEvent.click(screen.getByRole('button', { name: /Publish & Dispatch Notifications/i }));

    await waitFor(() => {
      expect(mockToast).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Notice Failed',
          variant: 'destructive',
        })
      );
    });
  });
});
