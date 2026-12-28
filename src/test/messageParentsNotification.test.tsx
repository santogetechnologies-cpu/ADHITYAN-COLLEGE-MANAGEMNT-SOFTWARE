import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import MessageParents, { formatRecipientNoun } from '@/pages/teachers/MessageParents';
import { db } from '@/services/supabase/database';

if (typeof globalThis.ResizeObserver === 'undefined') {
  globalThis.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as any;
}
if (typeof Element !== 'undefined' && !Element.prototype.scrollIntoView) {
  Element.prototype.scrollIntoView = vi.fn();
}

const { mockToast, mockDismiss, mockSupabaseFrom, MOCK_USER } = vi.hoisted(() => ({
  mockToast: vi.fn(),
  mockDismiss: vi.fn(),
  mockSupabaseFrom: vi.fn(),
  MOCK_USER: { id: 'admin-1', name: 'Admin User', email: 'admin@college.edu', role: 'admin' },
}));

vi.mock('@/context/AuthContext', () => ({
  useAuth: () => ({
    user: MOCK_USER,
  }),
}));

vi.mock('@/hooks/use-toast', () => ({
  useToast: () => ({ toast: mockToast, dismiss: mockDismiss }),
}));

vi.mock('@/components/Navigation', () => ({
  Navigation: ({ children }: { children: any }) => <div>{children}</div>,
}));

vi.mock('@/components/ui/select', () => ({
  Select: ({ value, onValueChange, children }: any) => (
    <div data-testid="mock-select">
      <select
        aria-label="mock-select"
        value={value}
        onChange={(e) => onValueChange?.(e.target.value)}
      >
        {children}
      </select>
    </div>
  ),
  SelectTrigger: () => null,
  SelectValue: () => null,
  SelectContent: ({ children }: any) => <>{children}</>,
  SelectItem: ({ value, children }: any) => <option value={value}>{children}</option>,
}));

vi.mock('@/services/supabase/client', () => ({
  supabase: {
    from: mockSupabaseFrom,
    channel: vi.fn(() => ({
      on: vi.fn().mockReturnThis(),
      subscribe: vi.fn().mockReturnThis(),
    })),
    removeChannel: vi.fn(),
  },
}));

vi.mock('@/services/supabase/database', () => ({
  db: {
    getTeacherMessages: vi.fn().mockResolvedValue([]),
    getParentsForTeacher: vi.fn(),
    sendMessageToTeacher: vi.fn(),
    createNotification: vi.fn().mockResolvedValue({ id: 'notif-1' }),
  },
}));

const MOCK_PARENTS = [
  { id: 'par-1', name: 'Parent One', email: 'p1@test.com', phone: '9000000001', student_name: 'Stu 1', student_class: 'Sem 1' },
  { id: 'par-2', name: 'Parent Two', email: 'p2@test.com', phone: '9000000002', student_name: 'Stu 2', student_class: 'Sem 1' },
];

const MOCK_BY_ROLE: Record<string, Array<{ id: string; name: string; email: string }>> = {
  hod: [
    { id: 'hod-1', name: 'Dr. HOD One', email: 'hod1@test.com' },
    { id: 'hod-2', name: 'Dr. HOD Two', email: 'hod2@test.com' },
  ],
  student: [
    { id: 'stu-1', name: 'Student One', email: 's1@test.com' },
    { id: 'stu-2', name: 'Student Two', email: 's2@test.com' },
  ],
  teacher: [
    { id: 'tch-1', name: 'Teacher One', email: 't1@test.com' },
    { id: 'tch-2', name: 'Teacher Two', email: 't2@test.com' },
  ],
};

function setupRoleMocks() {
  vi.mocked(db.getParentsForTeacher).mockResolvedValue(MOCK_PARENTS as any);
  mockSupabaseFrom.mockImplementation(() => ({
    select: vi.fn(() => ({
      eq: vi.fn((_col: string, roleVal: string) => ({
        neq: vi.fn(() => ({
          order: vi.fn().mockResolvedValue({
            data: MOCK_BY_ROLE[roleVal] || [],
            error: null,
          }),
        })),
      })),
    })),
  }));
}

describe('MessageParents Dynamic Success Notification', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    setupRoleMocks();
    vi.mocked(db.sendMessageToTeacher).mockResolvedValue(true);
  });

  it('formats singular and plural recipient nouns accurately', () => {
    expect(formatRecipientNoun('hod', 1)).toBe('HOD');
    expect(formatRecipientNoun('hod', 9)).toBe('HODs');
    expect(formatRecipientNoun('parent', 1)).toBe('parent');
    expect(formatRecipientNoun('parent', 9)).toBe('parents');
    expect(formatRecipientNoun('student', 1)).toBe('student');
    expect(formatRecipientNoun('student', 25)).toBe('students');
    expect(formatRecipientNoun('teacher', 1)).toBe('teacher');
    expect(formatRecipientNoun('teacher', 12)).toBe('teachers');
    expect(formatRecipientNoun('hod', 1, true)).toBe('selected recipient');
    expect(formatRecipientNoun('hod', 3, true)).toBe('selected recipients');
  });

  const selectRoleAndWait = async (roleLabel: string, firstRecipientName: string) => {
    const selects = screen.getAllByLabelText('mock-select') as HTMLSelectElement[];
    const roleSelect = selects[2];
    const matchingOpt = Array.from(roleSelect.options).find((o) => o.text === roleLabel);
    if (!matchingOpt) throw new Error(`Option not found: ${roleLabel}`);
    fireEvent.change(roleSelect, { target: { value: matchingOpt.value } });
    await screen.findByText(firstRecipientName);
  };

  const fillAndSend = async (selectAll = true, singleRecipientName?: string) => {
    if (selectAll) {
      fireEvent.click(screen.getByRole('button', { name: /Select All/i }));
    } else if (singleRecipientName) {
      fireEvent.click(screen.getByText(singleRecipientName));
    }
    fireEvent.change(screen.getByPlaceholderText(/Enter message subject/i), {
      target: { value: 'Important Circular' },
    });
    fireEvent.change(screen.getByPlaceholderText(/Type your message/i), {
      target: { value: 'Please review the updated schedule.' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Send Message/i }));
  };

  it('shows HODs in success toast when sending to all HODs and dismisses prior toasts', async () => {
    render(<MemoryRouter><MessageParents embedded /></MemoryRouter>);
    await screen.findByText('Parent One');

    await selectRoleAndWait('Heads of Department (HOD)', 'Dr. HOD One');
    expect(mockDismiss).toHaveBeenCalled();

    await fillAndSend(true);

    await waitFor(() => {
      expect(mockToast).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Message Sent',
          description: 'Message successfully sent to 2 HODs.',
        })
      );
    });
  });

  it('shows parents in success toast when sending to all parents', async () => {
    render(<MemoryRouter><MessageParents embedded /></MemoryRouter>);
    await screen.findByText('Parent One');
    expect(db.getParentsForTeacher).toHaveBeenCalledWith(undefined);

    await fillAndSend(true);

    await waitFor(() => {
      expect(mockToast).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Message Sent',
          description: 'Message successfully sent to 2 parents.',
        })
      );
    });
  });

  it('shows students in success toast when sending to all students', async () => {
    render(<MemoryRouter><MessageParents embedded /></MemoryRouter>);
    await screen.findByText('Parent One');

    await selectRoleAndWait('Students', 'Student One');
    await fillAndSend(true);

    await waitFor(() => {
      expect(mockToast).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Message Sent',
          description: 'Message successfully sent to 2 students.',
        })
      );
    });
  });

  it('shows teachers in success toast when sending to all teachers', async () => {
    render(<MemoryRouter><MessageParents embedded /></MemoryRouter>);
    await screen.findByText('Parent One');

    await selectRoleAndWait('Teachers & Faculty', 'Teacher One');
    await fillAndSend(true);

    await waitFor(() => {
      expect(mockToast).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Message Sent',
          description: 'Message successfully sent to 2 teachers.',
        })
      );
    });
  });

  it('shows selected recipient wording when sending to a custom subset of recipients', async () => {
    render(<MemoryRouter><MessageParents embedded /></MemoryRouter>);
    await screen.findByText('Parent One');

    await selectRoleAndWait('Heads of Department (HOD)', 'Dr. HOD One');
    await fillAndSend(false, 'Dr. HOD One');

    await waitFor(() => {
      expect(mockToast).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Message Sent',
          description: 'Message successfully sent to 1 selected recipient.',
        })
      );
    });
  });

  it('handles partial delivery failures with accurate success and failure counts', async () => {
    vi.mocked(db.sendMessageToTeacher)
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(false);

    render(<MemoryRouter><MessageParents embedded /></MemoryRouter>);
    await screen.findByText('Parent One');

    await selectRoleAndWait('Heads of Department (HOD)', 'Dr. HOD One');
    await fillAndSend(true);

    await waitFor(() => {
      expect(mockToast).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Message Partially Sent',
          description: 'Message successfully sent to 1 HOD. 1 delivery failed.',
          variant: 'destructive',
        })
      );
    });
  });

  it('shows Send Failed and never shows success popup when zero messages are delivered', async () => {
    vi.mocked(db.sendMessageToTeacher).mockResolvedValue(false);

    render(<MemoryRouter><MessageParents embedded /></MemoryRouter>);
    await screen.findByText('Parent One');

    await selectRoleAndWait('Heads of Department (HOD)', 'Dr. HOD One');
    await fillAndSend(true);

    await waitFor(() => {
      expect(mockToast).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Send Failed',
          variant: 'destructive',
        })
      );
    });
    expect(mockToast).not.toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Message Sent' })
    );
  });
});
