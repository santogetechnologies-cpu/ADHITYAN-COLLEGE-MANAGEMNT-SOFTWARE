import React from 'react';
import { LogOut, PanelLeftClose, PanelLeftOpen, Sparkles } from 'lucide-react';
import { InstitutionName } from '@/lib/institution';
import {
  NavHomeSvg,
  NavAttendanceSvg,
  NavTimetableSvg,
  NavAssignmentsSvg,
  NavFeesSvg,
  NavAiTutorSvg,
  NavDailyUpdatesSvg,
  NavPerformanceSvg,
  NavExamsSvg,
  NavStoreSvg,
  NavBusSvg,
  NavHostelSvg,
  NavPlacementSvg,
  NavComplaintsSvg,
  NavSettingsSvg,
} from './StudentPortalSvgs';

interface DesktopSidebarProps {
  currentView: string;
  onSelectView: (view: string) => void;
  onLogout: () => void;
  pendingAssignmentsCount?: number;
  collegeName?: string;
  collegeLogoUrl?: string;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
}

interface SidebarNavItem {
  id: string;
  label: string;
  badge?: number;
  icon: React.ComponentType<{ className?: string; active?: boolean }>;
}

export const CampusProDesktopSidebar: React.FC<DesktopSidebarProps> = ({
  currentView,
  onSelectView,
  onLogout,
  pendingAssignmentsCount = 0,
  collegeName,
  collegeLogoUrl,
  collapsed = false,
  onToggleCollapse,
}) => {
  const resolvedLogoSrc = collegeLogoUrl || '/lovable-uploads/8ea95178-bb37-43e2-ae4d-595e31707954.png';
  const coreItems: SidebarNavItem[] = [
    { id: 'dashboard', label: 'Dashboard', icon: NavHomeSvg },
    { id: 'attendance', label: 'Attendance', icon: NavAttendanceSvg },
    { id: 'timetable', label: 'Timetable', icon: NavTimetableSvg },
    { id: 'assignments', label: 'Assignments', icon: NavAssignmentsSvg, badge: pendingAssignmentsCount },
    { id: 'fees', label: 'Fees & Payments', icon: NavFeesSvg },
    { id: 'announcements', label: 'Announcements', icon: NavDailyUpdatesSvg },
  ];

  const academicItems: SidebarNavItem[] = [
    { id: 'learning', label: 'AI Assistant', icon: NavAiTutorSvg },
    { id: 'daily-updates', label: 'Daily Updates', icon: NavDailyUpdatesSvg },
    { id: 'performance', label: 'Performance', icon: NavPerformanceSvg },
    { id: 'exams', label: 'Exams & Results', icon: NavExamsSvg },
  ];

  const campusItems: SidebarNavItem[] = [
    { id: 'store', label: 'Campus Store', icon: NavStoreSvg },
    { id: 'transport', label: 'Bus Tracking', icon: NavBusSvg },
    { id: 'hostel', label: 'Hostel & Mess', icon: NavHostelSvg },
    { id: 'sports', label: 'Sports & Activities', icon: NavPerformanceSvg },
    { id: 'disciplinary', label: 'Disciplinary', icon: NavComplaintsSvg },
    { id: 'admin-concerns', label: 'Admin Concerns', icon: NavComplaintsSvg },
    { id: 'placement', label: 'Placements', icon: NavPlacementSvg },
    { id: 'complaints', label: 'Helpdesk', icon: NavComplaintsSvg },
  ];

  const renderNavButton = (item: SidebarNavItem) => {
    const Icon = item.icon;
    const isActive = currentView === item.id;

    return (
      <button
        key={item.id}
        type="button"
        onClick={() => onSelectView(item.id)}
        title={collapsed ? item.label : undefined}
        className={`group relative flex w-full items-center rounded-xl text-[13.5px] font-semibold transition-all duration-200 ${
          collapsed ? 'h-11 w-11 justify-center px-0 mx-auto' : 'gap-3 px-3.5 py-2.5'
        } ${
          isActive
            ? 'bg-white/[0.11] text-white'
            : 'text-slate-300 hover:bg-white/[0.07] hover:text-white'
        }`}
      >
        {!collapsed && (
          <span
            aria-hidden="true"
            className={`absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-r-full transition-opacity ${
              isActive ? 'bg-sky-400 opacity-100' : 'opacity-0'
            }`}
          />
        )}

        <span className="flex shrink-0 items-center justify-center transition-transform duration-200 group-hover:scale-105">
          <Icon className="h-[19px] w-[19px]" active={isActive} />
        </span>

        {!collapsed && (
          <>
            <span className="min-w-0 flex-1 truncate text-left">{item.label}</span>
            {item.badge !== undefined && item.badge > 0 && (
              <span
                className={`inline-flex h-5 min-w-[20px] items-center justify-center rounded-full px-1.5 text-[10.5px] font-bold ${
                  isActive ? 'bg-sky-400/20 text-sky-100' : 'bg-white/10 text-slate-200'
                }`}
              >
                {item.badge}
              </span>
            )}
          </>
        )}

        {collapsed && (
          <span className="sr-only">{item.label}</span>
        )}
      </button>
    );
  };

  const renderSection = (label: string, items: SidebarNavItem[]) => (
    <div className={collapsed ? 'mb-2' : 'mb-5'}>
      {collapsed ? (
        <div className="mx-auto mb-2 h-px w-7 bg-white/10" />
      ) : (
        <p className="mb-2 px-3 text-[10px] font-semibold uppercase tracking-[0.16em] text-sky-200/45">{label}</p>
      )}
      <div className="space-y-0.5">{items.map(renderNavButton)}</div>
    </div>
  );

  return (
    <aside
      className={`fixed inset-y-0 left-0 z-30 hidden h-screen flex-col overflow-hidden select-none bg-[linear-gradient(180deg,#0B2340_0%,#0A1F39_52%,#081A30_100%)] text-slate-100 transition-[width] duration-300 ease-out lg:flex ${
        collapsed ? 'w-[84px]' : 'w-[264px]'
      }`}
    >
      {/* Brand Header */}
      <div className={`flex h-[76px] shrink-0 items-center gap-3 px-4 ${collapsed ? 'justify-center px-0' : ''}`}>
        <button
          type="button"
          onClick={() => onSelectView('dashboard')}
          className={`flex min-w-0 items-center gap-3 text-left group ${collapsed ? 'hidden' : ''}`}
        >
          <span className="relative shrink-0">
            <span className="flex h-10 w-10 items-center justify-center overflow-hidden rounded-xl border border-white/15 bg-white p-1.5 shadow-sm">
              <img
                src={resolvedLogoSrc}
                alt={collegeName && collegeName !== 'Your Institution' ? `${collegeName} Logo` : 'College Logo'}
                className="h-full w-full object-contain"
              />
            </span>
            <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-emerald-400 ring-2 ring-[#0B2340]" />
          </span>
          {!collapsed && (
            <span className="min-w-0">
              <span className="flex items-center gap-1.5">
                <span className="truncate text-[13.5px] font-semibold tracking-tight text-white">
                  {collegeName && collegeName !== 'Your Institution' ? collegeName : <InstitutionName />}
                </span>
                <span className="inline-flex shrink-0 items-center gap-0.5 rounded-md bg-sky-400/15 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-sky-200">
                  <Sparkles className="h-2.5 w-2.5" />
                  ERP
                </span>
              </span>
              <span className="mt-0.5 block truncate text-[10.5px] font-semibold uppercase tracking-[0.13em] text-sky-200/65">
                Student Academic Portal
              </span>
            </span>
          )}
        </button>

        {!collapsed && onToggleCollapse && (
          <button
            type="button"
            onClick={onToggleCollapse}
            className="ml-auto hidden h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-300 transition-colors hover:bg-white/10 hover:text-white lg:flex"
            aria-label="Collapse sidebar"
            title="Collapse sidebar"
          >
            <PanelLeftClose className="h-4 w-4" />
          </button>
        )}

        {collapsed && onToggleCollapse && (
          <button
            type="button"
            onClick={onToggleCollapse}
            className="mx-auto flex h-9 w-9 items-center justify-center rounded-xl bg-white/[0.06] text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
            aria-label="Expand sidebar"
            title="Expand sidebar"
          >
            <PanelLeftOpen className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Navigation Groups */}
      <nav
        className={`sidebar-scroll flex-1 overflow-y-auto pb-4 ${collapsed ? 'px-2.5 pt-2' : 'px-3 pt-2'}`}
        aria-label="Student portal navigation"
      >
        {renderSection('Core Portal', coreItems)}
        {renderSection('Academics & AI', academicItems)}
        {renderSection('Campus Services', campusItems)}
      </nav>

      {/* Footer Actions */}
      <div className={`shrink-0 border-t border-white/10 ${collapsed ? 'p-2.5' : 'p-3'}`}>
        <button
          type="button"
          onClick={() => onSelectView('settings')}
          title={collapsed ? 'Settings' : undefined}
          className={`group relative flex w-full items-center rounded-xl text-[13.5px] font-semibold transition-all duration-200 ${
            collapsed ? 'h-11 w-11 justify-center px-0 mx-auto' : 'gap-3 px-3.5 py-2.5'
          } ${
            currentView === 'settings'
              ? 'bg-white/[0.11] text-white'
              : 'text-slate-300 hover:bg-white/[0.07] hover:text-white'
          }`}
        >
          {!collapsed && (
            <span
              aria-hidden="true"
              className={`absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-r-full ${
                currentView === 'settings' ? 'bg-sky-400' : 'opacity-0'
              }`}
            />
          )}
          <NavSettingsSvg className="h-[19px] w-[19px]" active={currentView === 'settings'} />
          {!collapsed && <span>Settings</span>}
          {collapsed && <span className="sr-only">Settings</span>}
        </button>

        <button
          type="button"
          onClick={onLogout}
          title={collapsed ? 'Sign Out' : undefined}
          className={`mt-0.5 flex w-full items-center rounded-xl text-[13.5px] font-semibold text-rose-300 transition-colors hover:bg-rose-500/15 hover:text-rose-200 ${
            collapsed ? 'h-11 w-11 justify-center px-0 mx-auto' : 'gap-3 px-3.5 py-2.5'
          }`}
        >
          <LogOut className="h-[19px] w-[19px] shrink-0" />
          {!collapsed && <span>Sign Out</span>}
        </button>
      </div>
    </aside>
  );
};
