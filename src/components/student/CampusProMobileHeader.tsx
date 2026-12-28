import React, { useState } from 'react';
import { ChevronLeft, X, LogOut, ChevronRight } from 'lucide-react';
import { NotificationCenter } from '@/components/NotificationCenter';
import { InstitutionName } from '@/lib/institution';
import {
  NavMoreSvg,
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

interface MobileHeaderProps {
  currentView: string;
  onBackToHome: () => void;
  onSelectView?: (view: string) => void;
  onLogout?: () => void;
  title?: string;
  collegeName?: string;
  collegeLogoUrl?: string;
}

const SECONDARY_MODULES = [
  { id: 'announcements', label: 'Announcements', description: 'Principal circulars & notices', icon: NavDailyUpdatesSvg },
  { id: 'learning', label: 'AI Study Assistant', description: '24/7 academic tutor', icon: NavAiTutorSvg },
  { id: 'daily-updates', label: 'Daily Teaching Updates', description: 'Classroom logs & notes', icon: NavDailyUpdatesSvg },
  { id: 'performance', label: 'Performance Analytics', description: 'Grades & subject trends', icon: NavPerformanceSvg },
  { id: 'exams', label: 'Exams & Results', description: 'Schedules & hall tickets', icon: NavExamsSvg },
  { id: 'store', label: 'Campus Store', description: 'Books & essentials', icon: NavStoreSvg },
  { id: 'transport', label: 'Bus Tracking', description: 'Routes & live status', icon: NavBusSvg },
  { id: 'hostel', label: 'Hostel & Mess', description: 'Room & dining updates', icon: NavHostelSvg },
  { id: 'placement', label: 'Placements', description: 'Drives & internships', icon: NavPlacementSvg },
  { id: 'admin-concerns', label: 'Admin Concerns', description: 'Notices from administration', icon: NavComplaintsSvg },
  { id: 'complaints', label: 'Student Helpdesk', description: 'Support & grievances', icon: NavComplaintsSvg },
  { id: 'settings', label: 'Settings & Profile', description: 'Account preferences', icon: NavSettingsSvg },
];

const VIEW_TITLES: Record<string, string> = {
  dashboard: 'Student Portal',
  attendance: 'Attendance',
  timetable: 'Class Timetable',
  assignments: 'Assignments',
  fees: 'Fees & Payments',
  announcements: 'Announcements',
  learning: 'AI Assistant',
  'daily-updates': 'Daily Updates',
  performance: 'Performance',
  exams: 'Exams & Results',
  store: 'Campus Store',
  transport: 'Bus Tracking',
  hostel: 'Hostel & Mess',
  placement: 'Placements',
  'admin-concerns': 'Admin Concerns',
  complaints: 'Helpdesk',
  settings: 'Settings',
};

export const CampusProMobileHeader: React.FC<MobileHeaderProps> = ({
  currentView,
  onBackToHome,
  onSelectView,
  onLogout,
  title,
  collegeName,
  collegeLogoUrl,
}) => {
  const [isMoreOpen, setIsMoreOpen] = useState(false);
  const pageTitle = title || VIEW_TITLES[currentView] || 'Student Portal';
  const resolvedLogoSrc = collegeLogoUrl || '/lovable-uploads/8ea95178-bb37-43e2-ae4d-595e31707954.png';

  const handleSelectModule = (id: string) => {
    setIsMoreOpen(false);
    if (onSelectView) {
      onSelectView(id);
    }
  };

  return (
    <>
      <header className="lg:hidden sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-blue-100 px-3.5 py-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          {currentView !== 'dashboard' ? (
            <button
              type="button"
              onClick={onBackToHome}
              aria-label="Back to home"
              className="w-9 h-9 rounded-xl bg-[#F4F8FE] border border-blue-100 flex items-center justify-center text-[#1D61E7] active:scale-95 transition-transform shrink-0"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
          ) : (
            <div className="w-9 h-9 rounded-xl bg-[#F4F8FE] border border-blue-200/80 flex items-center justify-center p-1 shrink-0">
              <img
                src={resolvedLogoSrc}
                alt={collegeName && collegeName !== 'Your Institution' ? `${collegeName} Logo` : 'College Logo'}
                className="w-full h-full object-contain"
              />
            </div>
          )}

          <div className="min-w-0">
            <h1 className="text-[14.5px] font-extrabold text-slate-900 truncate leading-tight">
              {currentView === 'dashboard'
                ? collegeName && collegeName !== 'Your Institution'
                  ? collegeName
                  : <InstitutionName />
                : pageTitle}
            </h1>
            <p className="text-[11px] font-semibold text-[#1D61E7] truncate leading-tight">
              {currentView === 'dashboard' ? 'Student Portal' : (collegeName && collegeName !== 'Your Institution' ? collegeName : <InstitutionName />)}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="rounded-xl bg-[#F4F8FE] border border-blue-100 p-0.5">
            <NotificationCenter />
          </div>

          <button
            type="button"
            onClick={() => setIsMoreOpen(true)}
            aria-label="Open more modules menu"
            className="h-9 px-2.5 rounded-xl bg-[#F4F8FE] border border-blue-100 flex items-center gap-1.5 text-[12px] font-bold text-[#0F3774] hover:border-[#1D61E7] active:scale-95 transition-all"
          >
            <NavMoreSvg className="w-4 h-4 text-[#1D61E7]" active={isMoreOpen} />
            <span>More</span>
          </button>
        </div>
      </header>

      {/* Secondary Modules Drawer ("More") */}
      {isMoreOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex justify-end">
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs"
            onClick={() => setIsMoreOpen(false)}
            aria-hidden="true"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="More student portal modules"
            className="relative w-full max-w-xs bg-white h-full shadow-2xl flex flex-col z-10 animate-in slide-in-from-right duration-200"
          >
            <div className="px-4 py-3.5 border-b border-blue-100 flex items-center justify-between bg-[#F8FBFF]">
              <div>
                <h2 className="text-[15px] font-extrabold text-slate-900">All Campus Modules</h2>
                <p className="text-[11.5px] font-medium text-slate-600">Academics, services &amp; account</p>
              </div>
              <button
                type="button"
                onClick={() => setIsMoreOpen(false)}
                aria-label="Close menu"
                className="w-9 h-9 rounded-xl bg-white border border-blue-100 flex items-center justify-center text-slate-700 hover:text-[#1D61E7]"
              >
                <X className="w-4.5 h-4.5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-1.5">
              {SECONDARY_MODULES.map((mod) => {
                const Icon = mod.icon;
                const isActive = currentView === mod.id;
                return (
                  <button
                    key={mod.id}
                    type="button"
                    onClick={() => handleSelectModule(mod.id)}
                    className={`w-full flex items-center gap-3 p-3 rounded-xl text-left transition-colors ${
                      isActive
                        ? 'bg-[#1D61E7] text-white'
                        : 'bg-white border border-blue-100/80 text-slate-900 hover:bg-[#EFF6FF]'
                    }`}
                  >
                    <div
                      className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                        isActive ? 'bg-white/15 text-white' : 'bg-[#EFF6FF] text-[#1D61E7]'
                      }`}
                    >
                      <Icon className="w-5 h-5" active={isActive} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className={`text-[13.5px] font-bold truncate ${isActive ? 'text-white' : 'text-slate-900'}`}>
                        {mod.label}
                      </p>
                      <p className={`text-[11px] truncate ${isActive ? 'text-blue-100' : 'text-slate-600'}`}>
                        {mod.description}
                      </p>
                    </div>
                    <ChevronRight className={`w-4 h-4 shrink-0 ${isActive ? 'text-white' : 'text-slate-400'}`} />
                  </button>
                );
              })}
            </div>

            {onLogout && (
              <div className="p-3.5 border-t border-blue-100 bg-[#F8FBFF]">
                <button
                  type="button"
                  onClick={() => {
                    setIsMoreOpen(false);
                    onLogout();
                  }}
                  className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-bold text-[13.5px] hover:bg-rose-100 transition-colors"
                >
                  <LogOut className="w-4 h-4" />
                  <span>Sign Out</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
};
