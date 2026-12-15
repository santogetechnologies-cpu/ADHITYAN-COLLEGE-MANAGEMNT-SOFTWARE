import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { CampusProMobileNav } from '@/components/student/CampusProMobileNav';
import { CampusProMobileHeader } from '@/components/student/CampusProMobileHeader';
import { CampusProDesktopHeader } from '@/components/student/CampusProDesktopHeader';
import { CampusProDesktopSidebar } from '@/components/student/CampusProDesktopSidebar';
import { CampusProDashboardView } from '@/components/student/CampusProDashboardView';

vi.mock('@/components/NotificationCenter', () => ({
  NotificationCenter: () => <div data-testid="notification-center" />,
}));

describe('Student Portal Dashboard Redesign', () => {
  it('renders exactly 5 required items in the mobile bottom navigation bar', () => {
    const onSelectView = vi.fn();
    render(
      <CampusProMobileNav
        currentView="dashboard"
        onSelectView={onSelectView}
        pendingAssignmentsCount={3}
      />,
    );

    const buttons = screen.getAllByRole('button');
    expect(buttons).toHaveLength(5);
    expect(buttons.map((b) => b.textContent?.replace(/^\d+/, '').trim())).toEqual([
      'Home',
      'Attendance',
      'Timetable',
      'Assignments',
      'Fees',
    ]);

    fireEvent.click(screen.getByRole('button', { name: /Timetable/i }));
    expect(onSelectView).toHaveBeenCalledWith('timetable');
  });

  it('opens the More drawer from mobile header and keeps college logo/name only in sidebar & mobile header', () => {
    const onSelectView = vi.fn();
    const onLogout = vi.fn();
    render(
      <>
        <CampusProDesktopSidebar
          currentView="dashboard"
          onSelectView={onSelectView}
          onLogout={onLogout}
          collegeName="Adhityan Institute of Paramedical Sciences"
        />
        <CampusProDesktopHeader
          studentName="Aarav Kumar"
          studentRoll="23CSE042"
          studentDepartment="Computer Science"
          currentView="dashboard"
          onSelectView={onSelectView}
          onLogout={onLogout}
        />
        <CampusProMobileHeader
          currentView="dashboard"
          onBackToHome={vi.fn()}
          onSelectView={onSelectView}
          onLogout={onLogout}
          collegeName="Adhityan Institute of Paramedical Sciences"
        />
      </>,
    );

    const logos = screen.getAllByAltText('Adhityan Institute of Paramedical Sciences Logo');
    expect(logos).toHaveLength(2);
    logos.forEach((img) => {
      expect(img).toHaveAttribute('src', '/lovable-uploads/8ea95178-bb37-43e2-ae4d-595e31707954.png');
    });
    expect(screen.getAllByText('Adhityan Institute of Paramedical Sciences')).toHaveLength(2);

    fireEvent.click(screen.getByRole('button', { name: /Open more modules menu/i }));
    const dialog = screen.getByRole('dialog', { name: /More student portal modules/i });
    expect(dialog).toBeInTheDocument();
    expect(within(dialog).getByText('AI Study Assistant')).toBeInTheDocument();
    expect(within(dialog).getByText('Daily Teaching Updates')).toBeInTheDocument();
    expect(within(dialog).getByText('Exams & Results')).toBeInTheDocument();

    fireEvent.click(within(dialog).getByText('AI Study Assistant'));
    expect(onSelectView).toHaveBeenCalledWith('learning');
  });

  it('keeps the desktop sidebar fixed and stationary with full viewport height', () => {
    const { container } = render(
      <CampusProDesktopSidebar
        currentView="dashboard"
        onSelectView={vi.fn()}
        onLogout={vi.fn()}
        collegeName="Adhityan Institute of Paramedical Sciences"
      />,
    );

    const aside = container.querySelector('aside');
    expect(aside).not.toBeNull();
    expect(aside?.className).toContain('fixed');
    expect(aside?.className).toContain('inset-y-0');
    expect(aside?.className).toContain('left-0');
    expect(aside?.className).toContain('h-screen');
  });

  it('renders redesigned dashboard without Admin EditableZone clutter or fake +2% badges', () => {
    const onNavigate = vi.fn();
    const onSubmitMood = vi.fn();

    const { container } = render(
      <CampusProDashboardView
        studentName="Aarav Kumar"
        studentRoll="23CSE042"
        studentDepartment="Computer Science"
        studentClass="B.E CSE - Sem 5"
        overallGrade={84}
        attendanceRate={91}
        pendingAssignmentsCount={2}
        upcomingExams={[
          {
            id: '1',
            subject_name: 'Operating Systems',
            exam_date: '2026-12-15',
            start_time: '10:00 AM',
            room_number: 'Hall A',
            daysLeft: 7,
          },
        ]}
        pendingFees={0}
        timeInfo={{ istTime: '09:30 AM', istDate: 'Monday, Dec 8', greeting: 'Good Morning', semester: 'Semester 5' }}
        sessionCheckedIn={false}
        sessionCheckInTime={null}
        submittedMood={null}
        subjectScores={[{ subject: 'Algorithms', score: 88, grade: 'A+' }]}
        recentAnnouncements={[
          {
            id: 'n1',
            title: 'Tech Symposium',
            category: 'Event',
            message: 'Register by Friday at the CS department office.',
            time: 'Dec 8',
          },
        ]}
        busInfo={{ busNumber: 'Not Assigned', driverName: '—', routeName: 'Contact Transport Desk', status: 'unassigned' }}
        onNavigate={onNavigate}
        onSubmitSessionMood={onSubmitMood}
        dailyUpdatesSlot={<div data-testid="daily-updates-slot">Daily Updates Content</div>}
      />,
    );

    expect(screen.getByRole('heading', { name: 'Aarav' })).toBeInTheDocument();
    expect(screen.queryByText(/ready for today's classes/i)).not.toBeInTheDocument();
    expect(screen.getByText('91%')).toBeInTheDocument();
    expect(screen.getByText('84%')).toBeInTheDocument();
    expect(screen.getByText('7d')).toBeInTheDocument();
    expect(screen.getByText('No Bus Route Assigned')).toBeInTheDocument();
    expect(screen.getByTestId('daily-updates-slot')).toBeInTheDocument();

    // Test interactive notice expansion & exam navigation
    fireEvent.click(screen.getByText('Tech Symposium'));
    expect(screen.getByText('Register by Friday at the CS department office.')).toBeInTheDocument();
    fireEvent.click(screen.getAllByText('Operating Systems')[0]);
    expect(onNavigate).toHaveBeenCalledWith('exams');
    fireEvent.click(screen.getByText('Summarize Notes'));
    expect(onNavigate).toHaveBeenCalledWith('learning');

    // Ensure no fake "+2%" badge or EditableZone exists
    expect(container.textContent).not.toContain('+2%');
    expect(container.querySelector('[data-zone-id]')).toBeNull();

    // Daily updates must appear before footer
    const footer = container.querySelector('footer');
    const updates = screen.getByTestId('daily-updates-slot');
    expect(footer).not.toBeNull();
    expect(updates.compareDocumentPosition(footer!)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });
});
