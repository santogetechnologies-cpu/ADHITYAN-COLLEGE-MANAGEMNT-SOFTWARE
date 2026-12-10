import React from 'react';
import { LogOut, Sparkles } from 'lucide-react';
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
}) => {
  const resolvedLogoSrc = collegeLogoUrl || '/lovable-uploads/8ea95178-bb37-43e2-ae4d-595e31707954.png';
  const coreItems: SidebarNavItem[] = [
    { id: 'dashboard', label: 'Dashboard', icon: NavHomeSvg },
    { id: 'attendance', label: 'Attendance', icon: NavAttendanceSvg },
    { id: 'timetable', label: 'Timetable', icon: NavTimetableSvg },
    { id: 'assignments', label: 'Assignments', icon: NavAssignmentsSvg, badge: pendingAssignmentsCount },
    { id: 'fees', label: 'Fees & Payments', icon: NavFeesSvg },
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
        className={`group relative w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-[13.5px] font-semibold transition-all duration-200 ${
          isActive
            ? 'bg-[#1D61E7] text-white shadow-sm shadow-blue-600/25'
            : 'text-slate-700 hover:bg-[#EFF6FF] hover:text-[#0F3774]'
        }`}
      >
        {/* Active left accent bar */}
        {isActive && (
          <span
            aria-hidden="true"
            className="absolute -left-2 top-1/2 -translate-y-1/2 w-1 h-6 rounded-r-full bg-[#0F3774]"
          />
        )}

        <span
          className={`flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-105 ${
            isActive ? 'text-white' : 'text-[#1D61E7]'
          }`}
        >
          <Icon className="w-5 h-5" active={isActive} />
        </span>

        <span className="truncate flex-1 text-left">{item.label}</span>

        {item.badge !== undefined && item.badge > 0 && (
          <span
            className={`inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-bold ${
              isActive ? 'bg-white text-[#1D61E7]' : 'bg-blue-100 text-[#1D61E7]'
            }`}
          >
            {item.badge}
          </span>
        )}
      </button>
    );
  };

  return (
    <aside className="hidden lg:flex flex-col fixed inset-y-0 left-0 w-[264px] h-screen bg-white border-r border-blue-100 select-none z-30">
      {/* Brand Header */}
      <div className="px-5 pt-5 pb-4 border-b border-blue-100/80">
        <button
          type="button"
          onClick={() => onSelectView('dashboard')}
          className="flex items-center gap-3 w-full text-left group"
        >
          <div className="w-10 h-10 rounded-xl bg-[#F4F8FE] border border-blue-200/80 flex items-center justify-center p-1.5 shrink-0 shadow-xs group-hover:border-[#1D61E7] transition-colors">
            <img
              src={resolvedLogoSrc}
              alt={collegeName && collegeName !== 'Your Institution' ? `${collegeName} Logo` : 'College Logo'}
              className="w-full h-full object-contain"
            />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="text-[14.5px] font-extrabold tracking-tight text-slate-900 truncate">
                {collegeName && collegeName !== 'Your Institution' ? collegeName : <InstitutionName />}
              </span>
              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-blue-50 text-[#1D61E7] text-[10px] font-bold uppercase tracking-wider border border-blue-100 shrink-0">
                <Sparkles className="w-2.5 h-2.5" />
                ERP
              </span>
            </div>
            <p className="text-[11px] font-semibold text-slate-600 truncate">
              Student Academic Portal
            </p>
          </div>
        </button>
      </div>

      {/* Navigation Groups */}
      <nav className="flex-1 overflow-y-auto px-4 py-4 space-y-5" aria-label="Student portal navigation">
        <div>
          <p className="px-3 mb-2 text-[10.5px] font-bold uppercase tracking-wider text-slate-500">
            Core Portal
          </p>
          <div className="space-y-1">{coreItems.map(renderNavButton)}</div>
        </div>

        <div>
          <p className="px-3 mb-2 text-[10.5px] font-bold uppercase tracking-wider text-slate-500">
            Academics &amp; AI
          </p>
          <div className="space-y-1">{academicItems.map(renderNavButton)}</div>
        </div>

        <div>
          <p className="px-3 mb-2 text-[10.5px] font-bold uppercase tracking-wider text-slate-500">
            Campus Services
          </p>
          <div className="space-y-1">{campusItems.map(renderNavButton)}</div>
        </div>
      </nav>

      {/* Footer Actions */}
      <div className="p-4 border-t border-blue-100/80 bg-[#F8FBFF] space-y-1">
        <button
          type="button"
          onClick={() => onSelectView('settings')}
          className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-[13.5px] font-semibold transition-all duration-200 ${
            currentView === 'settings'
              ? 'bg-[#1D61E7] text-white shadow-sm'
              : 'text-slate-700 hover:bg-blue-100/70 hover:text-[#0F3774]'
          }`}
        >
          <NavSettingsSvg className="w-5 h-5" active={currentView === 'settings'} />
          <span>Settings</span>
        </button>

        <button
          type="button"
          onClick={onLogout}
          className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-[13.5px] font-semibold text-rose-700 hover:bg-rose-50 transition-colors"
        >
          <LogOut className="w-5 h-5 shrink-0" />
          <span>Sign Out</span>
        </button>
      </div>
    </aside>
  );
};
