import React, { useState, useRef, useEffect } from 'react';
import { Search, Settings, LogOut, ChevronDown, X, ArrowRight } from 'lucide-react';
import { NotificationCenter } from '@/components/NotificationCenter';

interface DesktopHeaderProps {
  studentName: string;
  studentRoll: string;
  studentDepartment: string;
  avatarUrl?: string | null;
  currentView: string;
  onSelectView: (view: string) => void;
  onLogout: () => void;
}

const SEARCHABLE_MODULES = [
  { id: 'dashboard', label: 'Dashboard Overview', category: 'Home', keywords: 'home summary overview stats' },
  { id: 'attendance', label: 'Attendance Register', category: 'Academics', keywords: 'present absent leave percentage' },
  { id: 'timetable', label: 'Class Timetable', category: 'Academics', keywords: 'schedule periods classes weekly' },
  { id: 'assignments', label: 'Assignments & Homework', category: 'Academics', keywords: 'tasks homework submit pending' },
  { id: 'fees', label: 'Fees & Payments', category: 'Finance', keywords: 'tuition payment receipt due' },
  { id: 'learning', label: 'AI Study Assistant', category: 'Academics', keywords: 'ai tutor chat study assistant' },
  { id: 'daily-updates', label: 'Daily Teaching Updates', category: 'Academics', keywords: 'topics taught today faculty notes' },
  { id: 'performance', label: 'Performance Analytics', category: 'Academics', keywords: 'grades gpa marks analytics' },
  { id: 'exams', label: 'Exams & Results', category: 'Academics', keywords: 'hall ticket marksheet schedule' },
  { id: 'store', label: 'Campus Store', category: 'Services', keywords: 'books uniform stationery' },
  { id: 'transport', label: 'Bus Tracking', category: 'Services', keywords: 'bus route driver transport' },
  { id: 'hostel', label: 'Hostel & Mess', category: 'Services', keywords: 'room mess food outpass' },
  { id: 'placement', label: 'Placement Cell', category: 'Careers', keywords: 'jobs internship resume' },
  { id: 'complaints', label: 'Student Helpdesk', category: 'Support', keywords: 'grievance ticket issue support' },
  { id: 'settings', label: 'Account Settings', category: 'Account', keywords: 'profile password theme' },
];

export const CampusProDesktopHeader: React.FC<DesktopHeaderProps> = ({
  studentName,
  studentRoll,
  studentDepartment,
  avatarUrl,
  currentView,
  onSelectView,
  onLogout,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const searchRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) {
        setIsSearchOpen(false);
      }
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
        setIsProfileOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
        setIsSearchOpen(true);
      } else if (e.key === 'Escape') {
        setIsSearchOpen(false);
        setIsProfileOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const filteredModules = searchQuery.trim()
    ? SEARCHABLE_MODULES.filter((m) =>
      `${m.label} ${m.category} ${m.keywords}`.toLowerCase().includes(searchQuery.toLowerCase()),
    )
    : SEARCHABLE_MODULES.slice(0, 6);

  const initials = (studentName || 'ST')
    .split(' ')
    .filter(Boolean)
    .map((n) => n[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const currentModuleLabel =
    SEARCHABLE_MODULES.find((m) => m.id === currentView)?.label || 'Student Portal';

  return (
    <header className="hidden lg:flex items-center justify-between gap-4 px-6 py-3.5 bg-white border-b border-blue-100 sticky top-0 z-20">
      {/* Left: Current section breadcrumb */}
      <div className="flex items-center gap-3 min-w-0">
        <span className="inline-flex h-2.5 w-2.5 rounded-full bg-[#1D61E7] shrink-0" />
        <div className="min-w-0">
          <h2 className="text-[15px] font-bold text-slate-900 truncate">{currentModuleLabel}</h2>
          <p className="text-[11.5px] font-medium text-slate-600 truncate">
            {studentDepartment || 'Academic Session'}
          </p>
        </div>
      </div>

      {/* Center: Quick Module Search */}
      <div className="relative flex-1 max-w-md" ref={searchRef}>
        <div className="relative">
          <Search className="w-4 h-4 text-[#1D61E7] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            ref={searchInputRef}
            type="text"
            value={searchQuery}
            onFocus={() => setIsSearchOpen(true)}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setIsSearchOpen(true);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && filteredModules.length > 0) {
                onSelectView(filteredModules[0].id);
                setIsSearchOpen(false);
                setSearchQuery('');
              }
            }}
            placeholder="Search attendance, timetable, assignments, fees..."
            aria-label="Search student portal modules"
            className="w-full h-10 pl-10 pr-16 rounded-xl bg-[#F4F8FE] border border-blue-200/80 text-[13px] font-medium text-slate-900 placeholder:text-slate-500 focus:outline-none focus:bg-white focus:border-[#1D61E7] focus:ring-2 focus:ring-blue-500/15 transition-all"
          />
          {searchQuery ? (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-slate-600 hover:text-slate-900 hover:bg-blue-100/60"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          ) : (
            <kbd className="hidden xl:inline-flex items-center px-1.5 py-0.5 rounded-md bg-white border border-blue-200 text-[10px] font-bold text-slate-600 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none">
              Ctrl K
            </kbd>
          )}
        </div>

        {isSearchOpen && (
          <div className="absolute left-0 right-0 mt-2 bg-white rounded-2xl border border-blue-100 shadow-xl shadow-blue-950/10 py-2 z-50 max-h-80 overflow-y-auto">
            <div className="px-3.5 py-1.5 text-[10.5px] font-bold uppercase tracking-wider text-slate-500">
              {searchQuery ? 'Matching Modules' : 'Quick Jump'}
            </div>
            {filteredModules.length > 0 ? (
              filteredModules.map((mod) => (
                <button
                  key={mod.id}
                  type="button"
                  onClick={() => {
                    onSelectView(mod.id);
                    setIsSearchOpen(false);
                    setSearchQuery('');
                  }}
                  className="w-full flex items-center justify-between px-3.5 py-2.5 text-left hover:bg-[#EFF6FF] transition-colors"
                >
                  <div>
                    <p className="text-[13px] font-semibold text-slate-900">{mod.label}</p>
                    <p className="text-[11px] font-medium text-slate-600">{mod.category}</p>
                  </div>
                  <ArrowRight className="w-4 h-4 text-[#1D61E7]" />
                </button>
              ))
            ) : (
              <div className="px-4 py-5 text-center text-[13px] font-medium text-slate-600">
                No modules found for &ldquo;{searchQuery}&rdquo;
              </div>
            )}
          </div>
        )}
      </div>

      {/* Right: Notifications, Settings, Profile */}
      <div className="flex items-center gap-2.5 shrink-0">
        <div className="flex items-center justify-center rounded-xl bg-[#F4F8FE] border border-blue-100 p-1">
          <NotificationCenter />
        </div>

        <button
          type="button"
          onClick={() => onSelectView('settings')}
          aria-label="Open student settings"
          className={`w-10 h-10 rounded-xl border flex items-center justify-center transition-all ${currentView === 'settings'
            ? 'bg-[#1D61E7] border-[#1D61E7] text-white'
            : 'bg-[#F4F8FE] border-blue-100 text-slate-700 hover:border-[#1D61E7] hover:text-[#1D61E7]'
            }`}
        >
          <Settings className="w-4.5 h-4.5" />
        </button>

        {/* Student Profile Dropdown */}
        <div className="relative" ref={profileRef}>
          <button
            type="button"
            onClick={() => setIsProfileOpen((prev) => !prev)}
            className="flex items-center gap-2.5 pl-2 pr-3 py-1.5 rounded-xl bg-[#F4F8FE] border border-blue-100 hover:border-[#1D61E7] transition-all"
          >
            {avatarUrl ? (
              <img
                src={avatarUrl}
                alt={studentName}
                className="w-8 h-8 rounded-lg object-cover border border-blue-200"
              />
            ) : (
              <div className="w-8 h-8 rounded-lg bg-[#1D61E7] text-white text-xs font-bold flex items-center justify-center">
                {initials}
              </div>
            )}
            <div className="text-left max-w-[140px]">
              <p className="text-[12.5px] font-bold text-slate-900 truncate leading-tight">
                {studentName || 'Student'}
              </p>
              <p className="text-[11px] font-semibold text-[#1D61E7] truncate leading-tight">
                {studentRoll || 'ID Pending'}
              </p>
            </div>
            <ChevronDown className="w-4 h-4 text-slate-600" />
          </button>

          {isProfileOpen && (
            <div className="absolute right-0 mt-2 w-56 bg-white rounded-2xl border border-blue-100 shadow-xl shadow-blue-950/10 py-2 z-50">
              <div className="px-4 py-2.5 border-b border-blue-50">
                <p className="text-[13px] font-bold text-slate-900 truncate">{studentName}</p>
                <p className="text-[11.5px] font-medium text-slate-600 truncate">{studentRoll}</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setIsProfileOpen(false);
                  onSelectView('settings');
                }}
                className="w-full flex items-center gap-2.5 px-4 py-2.5 text-[13px] font-semibold text-slate-800 hover:bg-[#EFF6FF] hover:text-[#1D61E7] transition-colors"
              >
                <Settings className="w-4 h-4 text-[#1D61E7]" />
                <span>Profile &amp; Settings</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsProfileOpen(false);
                  onLogout();
                }}
                className="w-full flex items-center gap-2.5 px-4 py-2.5 text-[13px] font-semibold text-rose-700 hover:bg-rose-50 transition-colors"
              >
                <LogOut className="w-4 h-4" />
                <span>Sign Out</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
