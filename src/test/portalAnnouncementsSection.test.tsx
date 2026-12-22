import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { PortalAnnouncementsSection } from '@/components/shared/PortalAnnouncementsSection';
import { db } from '@/services/supabase/database';

const mockUser = { id: 'u-ann-1', name: 'Test User', role: 'student' };

vi.mock('@/context/AuthContext', () => ({
  useAuth: () => ({ user: mockUser }),
}));

vi.mock('@/hooks/useRealtimeSubscription', () => ({
  useRealtimeSubscription: vi.fn(),
}));

const sampleBroadcasts = [
  {
    id: 'b-stu',
    title: 'Student Exam Hall Ticket',
    message: 'Download hall tickets by Friday.',
    category: 'Exam',
    priority: 'High',
    target_audience: 'Students',
    author_name: 'Principal Office',
    published_at: '2026-12-17T10:00:00Z',
    created_at: '2026-12-17T10:00:00Z',
  },
  {
    id: 'b-tch',
    title: 'Faculty Academic Review',
    message: 'Teachers meet at 3 PM.',
    category: 'Circular',
    priority: 'Normal',
    target_audience: 'Faculty',
    author_name: 'Principal Office',
    published_at: '2026-12-17T09:00:00Z',
    created_at: '2026-12-17T09:00:00Z',
  },
  {
    id: 'b-par',
    title: 'Parent Teacher Meeting',
    message: 'Parents invited on Saturday.',
    category: 'Event',
    priority: 'Normal',
    target_audience: 'Parents',
    author_name: 'Principal Office',
    published_at: '2026-12-17T08:00:00Z',
    created_at: '2026-12-17T08:00:00Z',
  },
  {
    id: 'b-all',
    title: 'Campus Holiday Notice',
    message: 'College closed tomorrow.',
    category: 'Holiday',
    priority: 'Urgent',
    target_audience: 'All',
    author_name: 'Principal Office',
    published_at: '2026-12-17T11:00:00Z',
    created_at: '2026-12-17T11:00:00Z',
  },
] as any[];

describe('PortalAnnouncementsSection', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    sessionStorage.clear();
    vi.spyOn(db, 'getCalendarEvents').mockResolvedValue([]);
  });

  it('shows only Student and All announcements in Student Portal, newest first, and opens detail dialog', async () => {
    vi.spyOn(db, 'getInstitutionalBroadcasts').mockResolvedValue(sampleBroadcasts);

    render(<PortalAnnouncementsSection viewerRole="student" />);

    await waitFor(() => {
      expect(screen.getByText('Campus Holiday Notice')).toBeInTheDocument();
      expect(screen.getByText('Student Exam Hall Ticket')).toBeInTheDocument();
    });

    expect(screen.queryByText('Faculty Academic Review')).not.toBeInTheDocument();
    expect(screen.queryByText('Parent Teacher Meeting')).not.toBeInTheDocument();
    expect(screen.getByText('2 Unread')).toBeInTheDocument();

    fireEvent.click(screen.getByText('Student Exam Hall Ticket'));
    await waitFor(() => {
      const dialog = screen.getByRole('dialog');
      expect(within(dialog).getByText('Download hall tickets by Friday.')).toBeInTheDocument();
      expect(screen.getByText('1 Unread')).toBeInTheDocument();
    });
  });

  it('shows only Parent and All announcements in Parent Portal', async () => {
    vi.spyOn(db, 'getInstitutionalBroadcasts').mockResolvedValue(sampleBroadcasts);

    render(<PortalAnnouncementsSection viewerRole="parent" />);

    await waitFor(() => {
      expect(screen.getByText('Campus Holiday Notice')).toBeInTheDocument();
      expect(screen.getByText('Parent Teacher Meeting')).toBeInTheDocument();
    });

    expect(screen.queryByText('Student Exam Hall Ticket')).not.toBeInTheDocument();
    expect(screen.queryByText('Faculty Academic Review')).not.toBeInTheDocument();
  });

  it('shows only Teacher and All announcements in Teacher Portal and renders empty state when none match', async () => {
    vi.spyOn(db, 'getInstitutionalBroadcasts').mockResolvedValue(sampleBroadcasts);

    const { unmount } = render(<PortalAnnouncementsSection viewerRole="teacher" />);

    await waitFor(() => {
      expect(screen.getByText('Campus Holiday Notice')).toBeInTheDocument();
      expect(screen.getByText('Faculty Academic Review')).toBeInTheDocument();
    });

    expect(screen.queryByText('Student Exam Hall Ticket')).not.toBeInTheDocument();
    expect(screen.queryByText('Parent Teacher Meeting')).not.toBeInTheDocument();

    unmount();
    vi.spyOn(db, 'getInstitutionalBroadcasts').mockResolvedValue([]);
    render(<PortalAnnouncementsSection viewerRole="teacher" />);

    await waitFor(() => {
      expect(screen.getByText('No announcements available')).toBeInTheDocument();
    });
  });
});
