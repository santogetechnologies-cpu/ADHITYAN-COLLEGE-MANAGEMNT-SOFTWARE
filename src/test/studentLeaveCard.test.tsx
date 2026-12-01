import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { StudentLeaveCard } from '@/components/student/StudentLeaveCard';

const mockLeaveApply = vi.fn().mockResolvedValue({ success: true });
const mockLeaveList = vi.fn().mockResolvedValue([
  {
    id: 'lv-1',
    student_id: 'stu-1',
    leave_type: 'Medical',
    from_date: '2026-12-01',
    to_date: '2026-12-02',
    reason: 'Fever and rest advised by doctor',
    status: 'Approved',
    decision_note: 'Approved by class advisor. Submit medical note on return.',
    created_at: '2026-11-30T10:00:00Z',
  },
]);

vi.mock('@/services/campusOpsService', () => ({
  campusOpsService: {
    leaveList: (...args: any[]) => mockLeaveList(...args),
    leaveApply: (...args: any[]) => mockLeaveApply(...args),
    leaveCancel: vi.fn().mockResolvedValue({ success: true }),
  },
}));

vi.mock('@/hooks/useRealtimeSubscription', () => ({
  useRealtimeSubscription: vi.fn(),
}));

describe('StudentLeaveCard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('hides the leave form by default, opens on click, shows Submitted green tick after submit, and toggles Leave History', async () => {
    render(<StudentLeaveCard />);

    // Form and history are hidden by default
    expect(screen.queryByLabelText('Reason')).not.toBeInTheDocument();
    expect(screen.queryByText('Leave Request History')).not.toBeInTheDocument();

    // Open Apply for Leave form
    fireEvent.click(screen.getByRole('button', { name: /Apply for Leave/i }));
    const reasonBox = screen.getByLabelText('Reason');
    expect(reasonBox).toBeInTheDocument();

    fireEvent.change(reasonBox, { target: { value: 'Attending medical checkup' } });
    fireEvent.click(screen.getByRole('button', { name: /Submit Leave Request/i }));

    await waitFor(() => {
      expect(mockLeaveApply).toHaveBeenCalledTimes(1);
      expect(screen.getByText('Submitted')).toBeInTheDocument();
    });

    // Open Leave History
    fireEvent.click(screen.getByRole('button', { name: /Leave History/i }));
    await waitFor(() => {
      expect(screen.getByText('Leave Request History')).toBeInTheDocument();
      expect(screen.getByText('Approved')).toBeInTheDocument();
      expect(screen.getByText(/Approved by class advisor/)).toBeInTheDocument();
    });
  });
});
