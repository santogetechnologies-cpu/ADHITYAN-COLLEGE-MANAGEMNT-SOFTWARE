import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import SportsManagement from '@/pages/SportsManagement';
import { sportsService } from '@/services/sportsService';

const { mockToast, MOCK_USER } = vi.hoisted(() => ({
  mockToast: vi.fn(),
  MOCK_USER: { id: 'admin-1', name: 'Admin', email: 'admin@college.edu', role: 'admin' },
}));

vi.mock('@/context/AuthContext', () => ({
  useAuth: () => ({ user: MOCK_USER }),
}));

vi.mock('@/hooks/use-toast', () => ({
  useToast: () => ({ toast: mockToast }),
}));

vi.mock('@/hooks/useRealtimeSubscription', () => ({
  useRealtimeSubscription: vi.fn(),
}));

vi.mock('@/components/Navigation', () => ({
  Navigation: ({ children }: { children: any }) => <div>{children}</div>,
}));

vi.mock('@/components/sports/SportsTournamentPanels', () => ({
  SportsCategoriesPanel: () => <div />,
  SportsFixturesPanel: () => <div />,
  SportsStandingsAndAchievementsPanel: () => <div />,
}));

vi.mock('@/components/sports/SportsAchievementsModule', () => ({
  SportsAchievementsModule: () => <div />,
}));

vi.mock('@/services/sportsService', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/sportsService')>();
  return {
    ...actual,
    sportsService: {
      ...actual.sportsService,
      events: vi.fn(),
      saveEvent: vi.fn(),
      deleteEvent: vi.fn(),
      teams: vi.fn(),
      saveTeam: vi.fn(),
      deleteTeam: vi.fn(),
      listRegistrations: vi.fn(),
      listCategories: vi.fn(),
      listFixtures: vi.fn(),
      listAchievements: vi.fn(),
    },
  };
});

describe('SportsManagement Events Display', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(sportsService.teams).mockResolvedValue([]);
    vi.mocked(sportsService.listCategories).mockResolvedValue([]);
    vi.mocked(sportsService.listFixtures).mockResolvedValue([]);
    vi.mocked(sportsService.listAchievements).mockResolvedValue([]);
  });

  it('displays sports events even when listRegistrations rejects with session error', async () => {
    vi.mocked(sportsService.events).mockResolvedValue([
      {
        id: 'ev-1',
        name: 'Annual Athletics Meet',
        sport: 'Athletics',
        date: '2026-12-30',
        status: 'Upcoming',
        participants: 40,
        teams: 4,
      },
    ]);
    vi.mocked(sportsService.listRegistrations).mockRejectedValue(
      new Error('Invalid or expired session.')
    );

    render(
      <MemoryRouter>
        <SportsManagement />
      </MemoryRouter>
    );

    expect(await screen.findByText('Annual Athletics Meet')).toBeInTheDocument();
    expect(screen.queryByText('No sports events yet.')).not.toBeInTheDocument();
    expect(screen.queryByText('Invalid or expired session.')).not.toBeInTheDocument();
  });

  it('shows newly created event after saving even if secondary registrations endpoint fails', async () => {
    vi.mocked(sportsService.events)
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        {
          id: 'ev-2',
          name: 'Inter-Dept Cricket Cup',
          sport: 'Cricket',
          date: '2026-12-29',
          status: 'Upcoming',
          participants: 22,
          teams: 2,
        },
      ]);
    vi.mocked(sportsService.saveEvent).mockResolvedValue();
    vi.mocked(sportsService.listRegistrations).mockRejectedValue(
      new Error('Invalid or expired session.')
    );

    render(
      <MemoryRouter>
        <SportsManagement />
      </MemoryRouter>
    );

    expect(await screen.findByText('No sports events yet.')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Add event/i }));
    const dialogInputs = document.querySelectorAll('[role="dialog"] input');
    fireEvent.change(dialogInputs[0], { target: { value: 'Inter-Dept Cricket Cup' } });
    fireEvent.change(dialogInputs[1], { target: { value: 'Cricket' } });
    fireEvent.change(dialogInputs[2], { target: { value: '2026-12-29' } });
    fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));

    await waitFor(() => {
      expect(sportsService.saveEvent).toHaveBeenCalled();
    });
    expect(await screen.findByText('Inter-Dept Cricket Cup')).toBeInTheDocument();
    expect(mockToast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Event added' }));
  });
});
