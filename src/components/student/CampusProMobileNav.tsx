import React from 'react';
import {
  NavHomeSvg,
  NavAttendanceSvg,
  NavTimetableSvg,
  NavAssignmentsSvg,
  NavFeesSvg,
} from './StudentPortalSvgs';

interface MobileNavProps {
  currentView: string;
  onSelectView: (view: string) => void;
  onLogout?: () => void;
  pendingAssignmentsCount?: number;
}

interface MobileNavItem {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string; active?: boolean }>;
  badge?: number;
}

export const CampusProMobileNav: React.FC<MobileNavProps> = ({
  currentView,
  onSelectView,
  pendingAssignmentsCount = 0,
}) => {
  // Strictly 5 primary mobile navigation items
  const navItems: MobileNavItem[] = [
    { id: 'dashboard', label: 'Home', icon: NavHomeSvg },
    { id: 'attendance', label: 'Attendance', icon: NavAttendanceSvg },
    { id: 'timetable', label: 'Timetable', icon: NavTimetableSvg },
    {
      id: 'assignments',
      label: 'Assignments',
      icon: NavAssignmentsSvg,
      badge: pendingAssignmentsCount,
    },
    { id: 'fees', label: 'Fees', icon: NavFeesSvg },
  ];

  return (
    <nav
      aria-label="Mobile bottom navigation"
      className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-blue-100 shadow-[0_-4px_20px_rgba(15,55,116,0.08)] pb-[env(safe-area-inset-bottom)]"
    >
      <div className="grid grid-cols-5 items-center max-w-lg mx-auto px-1.5 py-1.5">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = currentView === item.id;

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectView(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`relative min-w-0 min-h-[52px] touch-manipulation flex flex-col items-center justify-center py-1.5 px-1 rounded-2xl transition-all duration-200 active:scale-95 ${
                isActive
                  ? 'bg-[#EFF6FF] text-[#1D61E7]'
                  : 'text-slate-700 hover:text-[#0F3774] hover:bg-blue-50/50'
              }`}
            >
              {/* Active top indicator bar */}
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute top-0.5 w-6 h-1 rounded-full bg-[#1D61E7] transition-all duration-200"
                />
              )}

              <div className="relative mt-0.5">
                <Icon
                  className={`w-5 h-5 transition-transform duration-200 ${
                    isActive ? 'scale-110 text-[#1D61E7]' : 'text-slate-600'
                  }`}
                  active={isActive}
                />
                {item.badge !== undefined && item.badge > 0 && (
                  <span className="absolute -top-1.5 -right-2 min-w-[16px] h-4 px-1 rounded-full bg-[#1D61E7] text-white text-[9.5px] font-bold flex items-center justify-center shadow-xs">
                    {item.badge > 9 ? '9+' : item.badge}
                  </span>
                )}
              </div>

              <span
                className={`mt-1 text-[10.5px] leading-tight tracking-tight truncate max-w-full ${
                  isActive ? 'font-bold text-[#1D61E7]' : 'font-semibold text-slate-700'
                }`}
              >
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
