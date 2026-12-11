import React from 'react';
import {
  PortalSidebar,
  type PortalNavSection,
} from '@/components/navigation/PortalSidebar';
import {
  iconForPath,
} from '@/components/navigation/icons';

export type PrincipalView =
  | 'dashboard'
  | 'departments'
  | 'students'
  | 'faculty'
  | 'attendance'
  | 'academics'
  | 'examinations'
  | 'admissions'
  | 'reports'
  | 'approvals'
  | 'events'
  | 'announcements'
  | 'settings';

interface PrincipalSidebarProps {
  currentView: PrincipalView;
  onSelectView: (view: PrincipalView) => void;
  onLogout: () => void;
  mobileOpen: boolean;
  onMobileClose: () => void;
  counts: {
    students: number;
    faculty: number;
    departments: number;
    pendingApprovals: number;
    pendingAdmissions: number;
  };
  principalName?: string;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
}

export function PrincipalSidebar({
  currentView,
  onSelectView,
  onLogout,
  mobileOpen,
  onMobileClose,
  counts,
  principalName = 'Executive Principal',
  collapsed = false,
  onToggleCollapse,
}: PrincipalSidebarProps) {
  const menuItems = [
    { id: 'dashboard', label: 'Dashboard', path: '/dashboard/principal' },
    { id: 'departments', label: 'Departments', path: '/dashboard/principal?view=departments', badge: counts.departments },
    { id: 'students', label: 'Students', path: '/dashboard/principal?view=students', badge: counts.students },
    { id: 'faculty', label: 'Faculty & Staff', path: '/dashboard/principal?view=faculty', badge: counts.faculty },
    { id: 'attendance', label: 'Attendance', path: '/dashboard/principal?view=attendance' },
    { id: 'academics', label: 'Academics', path: '/dashboard/principal?view=academics' },
    { id: 'examinations', label: 'Examinations', path: '/dashboard/principal?view=examinations' },
    {
      id: 'admissions',
      label: 'Admissions',
      path: '/dashboard/principal?view=admissions',
      badge: counts.pendingAdmissions > 0 ? counts.pendingAdmissions : undefined,
    },
    { id: 'reports', label: 'Reports', path: '/dashboard/principal?view=reports' },
    {
      id: 'approvals',
      label: 'Approvals',
      path: '/dashboard/principal?view=approvals',
      badge: counts.pendingApprovals > 0 ? counts.pendingApprovals : undefined,
    },
    { id: 'events', label: 'Events & Calendar', path: '/dashboard/principal?view=events' },
    { id: 'announcements', label: 'Announcements', path: '/dashboard/principal?view=announcements' },
    { id: 'settings', label: 'Settings', path: '/dashboard/principal?view=settings' },
  ] as const;

  const groups: { id: string; label: string; ids: PrincipalView[] }[] = [
    { id: 'executive', label: 'Executive', ids: ['dashboard'] },
    { id: 'academics', label: 'Academics', ids: ['departments', 'students', 'faculty', 'attendance', 'academics', 'examinations'] },
    { id: 'governance', label: 'Admissions & Governance', ids: ['admissions', 'reports', 'approvals', 'events', 'announcements'] },
    { id: 'account', label: 'Account', ids: ['settings'] },
  ];

  const sections: PortalNavSection[] = groups.map((group) => ({
    id: group.id,
    label: group.label,
    items: group.ids
      .map((id) => menuItems.find((item) => item.id === id))
      .filter(Boolean)
      .map((item) => ({
        id: item!.id,
        label: item!.label,
        icon: iconForPath(item!.id, item!.label),
        onClick: () => onSelectView(item!.id as PrincipalView),
        active: currentView === item!.id,
        badge: 'badge' in item! ? item!.badge : undefined,
      })),
  }));

  return (
    <PortalSidebar
      sections={sections}
      homeTo="/dashboard/principal"
      subtitle="Principal Portal"
      collapsed={collapsed}
      onToggleCollapse={onToggleCollapse || (() => undefined)}
      mobileOpen={mobileOpen}
      onCloseMobile={onMobileClose}
      onLogout={onLogout}
      footerNote={`Executive Office · ${principalName}`}
    />
  );
}
