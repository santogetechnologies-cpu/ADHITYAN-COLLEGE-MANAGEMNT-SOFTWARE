import React from 'react';

interface SvgIconProps {
  className?: string;
  active?: boolean;
}

/* ============================================================================
 * NAVIGATION ICONS (Sidebar & Mobile Bottom Nav)
 * Crisp 24x24 multi-tone vector icons with strong blue accents
 * ========================================================================== */

export const NavHomeSvg: React.FC<SvgIconProps> = ({ className = 'w-5 h-5', active }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path
      d="M3.75 10.5L12 3.75L20.25 10.5V19.5C20.25 20.3284 19.5784 21 18.75 21H5.25C4.42157 21 3.75 20.3284 3.75 19.5V10.5Z"
      fill={active ? '#DBEAFE' : 'currentColor'}
      fillOpacity={active ? 1 : 0.08}
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M9.5 21V14.25C9.5 13.6977 9.94772 13.25 10.5 13.25H13.5C14.0523 13.25 14.5 13.6977 14.5 14.25V21"
      fill={active ? '#1D61E7' : 'none'}
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

export const NavAttendanceSvg: React.FC<SvgIconProps> = ({ className = 'w-5 h-5', active }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <rect
      x="3.5"
      y="4.5"
      width="17"
      height="16"
      rx="3"
      fill={active ? '#DBEAFE' : 'currentColor'}
      fillOpacity={active ? 1 : 0.08}
      stroke="currentColor"
      strokeWidth="1.8"
    />
    <path d="M8 2.75V5.75M16 2.75V5.75M3.5 9.25H20.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    <path
      d="M8.75 14.75L11 17L15.5 12.25"
      stroke={active ? '#1D61E7' : 'currentColor'}
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

export const NavTimetableSvg: React.FC<SvgIconProps> = ({ className = 'w-5 h-5', active }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <rect
      x="3.5"
      y="4"
      width="17"
      height="16.5"
      rx="3"
      fill={active ? '#DBEAFE' : 'currentColor'}
      fillOpacity={active ? 1 : 0.08}
      stroke="currentColor"
      strokeWidth="1.8"
    />
    <path d="M3.5 9.25H20.5M9.5 9.25V20.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    <circle cx="15" cy="14.75" r="2.75" fill={active ? '#1D61E7' : 'none'} stroke="currentColor" strokeWidth="1.6" />
    <path d="M15 13.75V14.85L15.75 15.35" stroke={active ? '#FFFFFF' : 'currentColor'} strokeWidth="1.5" strokeLinecap="round" />
  </svg>
);

export const NavAssignmentsSvg: React.FC<SvgIconProps> = ({ className = 'w-5 h-5', active }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path
      d="M7 3.75H14.5L19 8.25V19.25C19 20.0784 18.3284 20.75 17.5 20.75H7C6.17157 20.75 5.5 20.0784 5.5 19.25V5.25C5.5 4.42157 6.17157 3.75 7 3.75Z"
      fill={active ? '#DBEAFE' : 'currentColor'}
      fillOpacity={active ? 1 : 0.08}
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinejoin="round"
    />
    <path d="M14.25 3.75V8.5H19" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
    <path
      d="M9 12.5H15M9 16H13"
      stroke={active ? '#1D61E7' : 'currentColor'}
      strokeWidth="1.8"
      strokeLinecap="round"
    />
  </svg>
);

export const NavFeesSvg: React.FC<SvgIconProps> = ({ className = 'w-5 h-5', active }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <rect
      x="2.75"
      y="5.25"
      width="18.5"
      height="13.5"
      rx="3"
      fill={active ? '#DBEAFE' : 'currentColor'}
      fillOpacity={active ? 1 : 0.08}
      stroke="currentColor"
      strokeWidth="1.8"
    />
    <path d="M2.75 9.75H21.25" stroke="currentColor" strokeWidth="1.8" />
    <rect x="6" y="13.25" width="5" height="2" rx="1" fill={active ? '#1D61E7' : 'currentColor'} />
    <circle cx="17.25" cy="14.25" r="1.5" fill={active ? '#1D61E7' : 'currentColor'} />
  </svg>
);

export const NavAiTutorSvg: React.FC<SvgIconProps> = ({ className = 'w-5 h-5', active }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path
      d="M12 3L14.2 8.8L20 11L14.2 13.2L12 19L9.8 13.2L4 11L9.8 8.8L12 3Z"
      fill={active ? '#DBEAFE' : 'currentColor'}
      fillOpacity={active ? 1 : 0.1}
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinejoin="round"
    />
    <circle cx="18.5" cy="5.5" r="1.5" fill={active ? '#1D61E7' : 'currentColor'} />
    <circle cx="5.5" cy="17.5" r="1.25" fill={active ? '#1D61E7' : 'currentColor'} />
  </svg>
);

export const NavDailyUpdatesSvg: React.FC<SvgIconProps> = ({ className = 'w-5 h-5', active }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path
      d="M4.5 5.5C4.5 4.67157 5.17157 4 6 4H18C18.8284 4 19.5 4.67157 19.5 5.5V16.5C19.5 17.3284 18.8284 18 18 18H9L5.25 20.75V18H6C5.17157 18 4.5 17.3284 4.5 16.5V5.5Z"
      fill={active ? '#DBEAFE' : 'currentColor'}
      fillOpacity={active ? 1 : 0.08}
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinejoin="round"
    />
    <path d="M8.5 9H15.5M8.5 12.75H13.25" stroke={active ? '#1D61E7' : 'currentColor'} strokeWidth="1.8" strokeLinecap="round" />
  </svg>
);

export const NavPerformanceSvg: React.FC<SvgIconProps> = ({ className = 'w-5 h-5', active }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <rect
      x="3.5"
      y="3.5"
      width="17"
      height="17"
      rx="3"
      fill={active ? '#DBEAFE' : 'currentColor'}
      fillOpacity={active ? 1 : 0.08}
      stroke="currentColor"
      strokeWidth="1.8"
    />
    <path
      d="M7.75 16.25V12.75M12 16.25V8.75M16.25 16.25V11"
      stroke={active ? '#1D61E7' : 'currentColor'}
      strokeWidth="2.1"
      strokeLinecap="round"
    />
  </svg>
);

export const NavExamsSvg: React.FC<SvgIconProps> = ({ className = 'w-5 h-5', active }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path
      d="M12 3.5L21 8L12 12.5L3 8L12 3.5Z"
      fill={active ? '#DBEAFE' : 'currentColor'}
      fillOpacity={active ? 1 : 0.1}
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinejoin="round"
    />
    <path
      d="M6.5 10.25V15.5C6.5 17.25 9 19 12 19C15 19 17.5 17.25 17.5 15.5V10.25"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
    />
    <path d="M20 9V14.5" stroke={active ? '#1D61E7' : 'currentColor'} strokeWidth="1.8" strokeLinecap="round" />
  </svg>
);

export const NavStoreSvg: React.FC<SvgIconProps> = ({ className = 'w-5 h-5', active }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path
      d="M5.25 8.25H18.75L19.75 19.25C19.83 20.1 19.16 20.75 18.31 20.75H5.69C4.84 20.75 4.17 20.1 4.25 19.25L5.25 8.25Z"
      fill={active ? '#DBEAFE' : 'currentColor'}
      fillOpacity={active ? 1 : 0.08}
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinejoin="round"
    />
    <path
      d="M8.75 8.25V6.5C8.75 4.70507 10.2051 3.25 12 3.25C13.7949 3.25 15.25 4.70507 15.25 6.5V8.25"
      stroke={active ? '#1D61E7' : 'currentColor'}
      strokeWidth="1.8"
      strokeLinecap="round"
    />
  </svg>
);

export const NavBusSvg: React.FC<SvgIconProps> = ({ className = 'w-5 h-5', active }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <rect
      x="4.5"
      y="4"
      width="15"
      height="14.5"
      rx="3.2"
      fill={active ? '#DBEAFE' : 'currentColor'}
      fillOpacity={active ? 1 : 0.08}
      stroke="currentColor"
      strokeWidth="1.8"
    />
    <path d="M4.5 11.75H19.5" stroke="currentColor" strokeWidth="1.7" />
    <circle cx="8.25" cy="15.25" r="1.15" fill={active ? '#1D61E7' : 'currentColor'} />
    <circle cx="15.75" cy="15.25" r="1.15" fill={active ? '#1D61E7' : 'currentColor'} />
    <path d="M7.5 18.5V20.25M16.5 18.5V20.25" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
  </svg>
);

export const NavHostelSvg: React.FC<SvgIconProps> = ({ className = 'w-5 h-5', active }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <rect
      x="4"
      y="4"
      width="16"
      height="16.5"
      rx="2.5"
      fill={active ? '#DBEAFE' : 'currentColor'}
      fillOpacity={active ? 1 : 0.08}
      stroke="currentColor"
      strokeWidth="1.8"
    />
    <path
      d="M8.5 8.25H10.5M13.5 8.25H15.5M8.5 12H10.5M13.5 12H15.5M10 20.5V16H14V20.5"
      stroke={active ? '#1D61E7' : 'currentColor'}
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

export const NavPlacementSvg: React.FC<SvgIconProps> = ({ className = 'w-5 h-5', active }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <rect
      x="3.5"
      y="7.25"
      width="17"
      height="12.5"
      rx="2.8"
      fill={active ? '#DBEAFE' : 'currentColor'}
      fillOpacity={active ? 1 : 0.08}
      stroke="currentColor"
      strokeWidth="1.8"
    />
    <path
      d="M9 7.25V5.5C9 4.67157 9.67157 4 10.5 4H13.5C14.3284 4 15 4.67157 15 5.5V7.25"
      stroke="currentColor"
      strokeWidth="1.8"
    />
    <path d="M3.5 12.25H20.5" stroke={active ? '#1D61E7' : 'currentColor'} strokeWidth="1.7" />
  </svg>
);

export const NavComplaintsSvg: React.FC<SvgIconProps> = ({ className = 'w-5 h-5', active }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path
      d="M12 3.75L20.5 18.5C20.9 19.2 20.4 20 19.6 20H4.4C3.6 20 3.1 19.2 3.5 18.5L12 3.75Z"
      fill={active ? '#DBEAFE' : 'currentColor'}
      fillOpacity={active ? 1 : 0.08}
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinejoin="round"
    />
    <path d="M12 9.5V13.5" stroke={active ? '#1D61E7' : 'currentColor'} strokeWidth="2" strokeLinecap="round" />
    <circle cx="12" cy="16.5" r="1" fill={active ? '#1D61E7' : 'currentColor'} />
  </svg>
);

export const NavSettingsSvg: React.FC<SvgIconProps> = ({ className = 'w-5 h-5', active }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <circle
      cx="12"
      cy="12"
      r="3.25"
      fill={active ? '#1D61E7' : 'none'}
      stroke="currentColor"
      strokeWidth="1.8"
    />
    <path
      d="M12 3.5V5.5M12 18.5V20.5M4.5 12H6.5M17.5 12H19.5M6.34 6.34L7.76 7.76M16.24 16.24L17.66 17.66M17.66 6.34L16.24 7.76M7.76 16.24L6.34 17.66"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
    />
  </svg>
);

export const NavMoreSvg: React.FC<SvgIconProps> = ({ className = 'w-5 h-5', active }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <rect x="4" y="4" width="6.5" height="6.5" rx="2" fill={active ? '#1D61E7' : 'none'} stroke="currentColor" strokeWidth="1.8" />
    <rect x="13.5" y="4" width="6.5" height="6.5" rx="2" fill={active ? '#DBEAFE' : 'none'} stroke="currentColor" strokeWidth="1.8" />
    <rect x="4" y="13.5" width="6.5" height="6.5" rx="2" fill={active ? '#DBEAFE' : 'none'} stroke="currentColor" strokeWidth="1.8" />
    <rect x="13.5" y="13.5" width="6.5" height="6.5" rx="2" fill={active ? '#1D61E7' : 'none'} stroke="currentColor" strokeWidth="1.8" />
  </svg>
);

/* ============================================================================
 * DASHBOARD ILLUSTRATIONS & STAT CARD VISUALS
 * Multi-tone white + soft blue + strong blue custom illustrations
 * ========================================================================== */

export const StudentHeroIllustration: React.FC<{ className?: string }> = ({ className = 'w-36 h-36' }) => (
  <svg viewBox="0 0 180 150" fill="none" className={className} aria-hidden="true">
    <defs>
      <linearGradient id="heroCardGrad" x1="20" y1="20" x2="160" y2="135" gradientUnits="userSpaceOnUse">
        <stop stopColor="#EFF6FF" />
        <stop offset="1" stopColor="#DBEAFE" />
      </linearGradient>
      <linearGradient id="heroAccentGrad" x1="50" y1="30" x2="135" y2="120" gradientUnits="userSpaceOnUse">
        <stop stopColor="#2563EB" />
        <stop offset="1" stopColor="#0F3774" />
      </linearGradient>
    </defs>
    {/* Soft decorative backdrop */}
    <circle cx="94" cy="76" r="60" fill="url(#heroCardGrad)" />
    <circle cx="145" cy="36" r="10" fill="#BFDBFE" className="animate-pulse" />
    <circle cx="34" cy="112" r="7" fill="#93C5FD" />

    {/* Floating academic tablet/book */}
    <rect x="42" y="34" width="96" height="80" rx="14" fill="#FFFFFF" stroke="#BFDBFE" strokeWidth="2.5" />
    <rect x="52" y="46" width="44" height="8" rx="4" fill="#1D61E7" />
    <rect x="52" y="61" width="74" height="6" rx="3" fill="#DBEAFE" />
    <rect x="52" y="73" width="58" height="6" rx="3" fill="#DBEAFE" />

    {/* Mini progress chart inside card */}
    <rect x="52" y="88" width="12" height="16" rx="3" fill="#93C5FD" />
    <rect x="68" y="82" width="12" height="22" rx="3" fill="#3B82F6" />
    <rect x="84" y="76" width="12" height="28" rx="3" fill="#1D61E7" />

    {/* Graduation cap floating top-right */}
    <g transform="translate(106, 20)">
      <path d="M24 4L46 15L24 26L2 15L24 4Z" fill="url(#heroAccentGrad)" />
      <path d="M11 20.5V30C11 33 17 36 24 36C31 36 37 33 37 30V20.5" fill="#1D61E7" stroke="#0F3774" strokeWidth="1.5" />
      <path d="M43 16.5V28" stroke="#1D61E7" strokeWidth="2.5" strokeLinecap="round" />
      <circle cx="43" cy="29.5" r="2.5" fill="#60A5FA" />
    </g>

    {/* Verified badge */}
    <circle cx="132" cy="102" r="14" fill="#1D61E7" stroke="#FFFFFF" strokeWidth="3" />
    <path d="M126.5 102L130.2 105.7L137.8 98.2" stroke="#FFFFFF" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const AttendanceStatSvg: React.FC<{ percentage: number | null; className?: string }> = ({
  percentage,
  className = 'w-12 h-12',
}) => {
  const pct = percentage !== null ? Math.min(100, Math.max(0, percentage)) : 0;
  const radius = 18;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (pct / 100) * circumference;

  return (
    <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
      <circle cx="24" cy="24" r="22" fill="#EFF6FF" />
      <circle cx="24" cy="24" r={radius} stroke="#DBEAFE" strokeWidth="4.5" />
      <circle
        cx="24"
        cy="24"
        r={radius}
        stroke="#1D61E7"
        strokeWidth="4.5"
        strokeLinecap="round"
        strokeDasharray={circumference}
        strokeDashoffset={offset}
        transform="rotate(-90 24 24)"
      />
      <path
        d="M18.5 24.5L22.2 28.2L29.5 20.5"
        stroke="#0F3774"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
};

export const AssignmentsStatSvg: React.FC<{ className?: string }> = ({ className = 'w-12 h-12' }) => (
  <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
    <rect x="4" y="4" width="40" height="40" rx="12" fill="#EFF6FF" />
    <rect x="13" y="11" width="22" height="26" rx="4" fill="#FFFFFF" stroke="#1D61E7" strokeWidth="2.2" />
    <rect x="18" y="8" width="12" height="6" rx="2.5" fill="#1D61E7" />
    <path d="M18 20H30M18 25.5H27M18 31H24" stroke="#3B82F6" strokeWidth="2.2" strokeLinecap="round" />
    <circle cx="33" cy="33" r="6" fill="#0F3774" />
    <path d="M33 30.5V33.2L34.8 34.4" stroke="#FFFFFF" strokeWidth="1.8" strokeLinecap="round" />
  </svg>
);

export const ExamsStatSvg: React.FC<{ className?: string }> = ({ className = 'w-12 h-12' }) => (
  <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
    <rect x="4" y="4" width="40" height="40" rx="12" fill="#EFF6FF" />
    <path d="M24 12L38 19L24 26L10 19L24 12Z" fill="#1D61E7" />
    <path d="M15 22.5V30C15 32.8 19 35 24 35C29 35 33 32.8 33 30V22.5" fill="#BFDBFE" stroke="#0F3774" strokeWidth="2" />
    <path d="M36 20.5V29.5" stroke="#0F3774" strokeWidth="2" strokeLinecap="round" />
    <circle cx="36" cy="31" r="2" fill="#1D61E7" />
  </svg>
);

export const AcademicProgressStatSvg: React.FC<{ className?: string }> = ({ className = 'w-12 h-12' }) => (
  <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
    <rect x="4" y="4" width="40" height="40" rx="12" fill="#EFF6FF" />
    <rect x="13" y="26" width="5.5" height="10" rx="2" fill="#93C5FD" />
    <rect x="21.25" y="20" width="5.5" height="16" rx="2" fill="#3B82F6" />
    <rect x="29.5" y="13" width="5.5" height="23" rx="2" fill="#1D61E7" />
    <path
      d="M14 19L23 14L33 10"
      stroke="#0F3774"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <circle cx="33" cy="10" r="2.2" fill="#0F3774" />
  </svg>
);

export const AiTutorBannerSvg: React.FC<{ className?: string }> = ({ className = 'w-16 h-16' }) => (
  <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
    <rect x="4" y="4" width="56" height="56" rx="16" fill="#EFF6FF" stroke="#BFDBFE" strokeWidth="1.5" />
    <path
      d="M32 14L36.5 25.5L48 30L36.5 34.5L32 46L27.5 34.5L16 30L27.5 25.5L32 14Z"
      fill="#1D61E7"
    />
    <path
      d="M32 20L34.5 27.5L42 30L34.5 32.5L32 40L29.5 32.5L22 30L29.5 27.5L32 20Z"
      fill="#93C5FD"
    />
    <circle cx="48" cy="17" r="3" fill="#0F3774" />
    <circle cx="16" cy="46" r="2.5" fill="#3B82F6" />
  </svg>
);

export const WellbeingSvg: React.FC<{ className?: string }> = ({ className = 'w-11 h-11' }) => (
  <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
    <circle cx="24" cy="24" r="20" fill="#EFF6FF" stroke="#BFDBFE" strokeWidth="1.5" />
    <path
      d="M24 35.5C24 35.5 13 28.8 13 20.8C13 17.2 15.8 14.5 19.2 14.5C21.3 14.5 23.1 15.6 24 17.2C24.9 15.6 26.7 14.5 28.8 14.5C32.2 14.5 35 17.2 35 20.8C35 28.8 24 35.5 24 35.5Z"
      fill="#1D61E7"
    />
    <path d="M19.5 21.5L22.5 24.5L28.5 18.5" stroke="#FFFFFF" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const TimetableCardSvg: React.FC<{ className?: string }> = ({ className = 'w-11 h-11' }) => (
  <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
    <rect x="4" y="4" width="40" height="40" rx="12" fill="#EFF6FF" />
    <rect x="11" y="13" width="26" height="23" rx="4" fill="#FFFFFF" stroke="#1D61E7" strokeWidth="2" />
    <path d="M11 20H37" stroke="#1D61E7" strokeWidth="2" />
    <path d="M18 10V15M30 10V15" stroke="#0F3774" strokeWidth="2.2" strokeLinecap="round" />
    <rect x="15" y="24" width="8" height="4" rx="1.5" fill="#93C5FD" />
    <rect x="25" y="24" width="8" height="4" rx="1.5" fill="#1D61E7" />
    <rect x="15" y="30" width="14" height="3" rx="1.5" fill="#DBEAFE" />
  </svg>
);

export const BusTransitSvg: React.FC<{ className?: string }> = ({ className = 'w-12 h-12' }) => (
  <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
    <rect x="4" y="4" width="40" height="40" rx="12" fill="#EFF6FF" />
    <rect x="11" y="11" width="26" height="21" rx="5" fill="#FFFFFF" stroke="#1D61E7" strokeWidth="2.2" />
    <rect x="14" y="15" width="20" height="8" rx="2" fill="#DBEAFE" />
    <circle cx="16.5" cy="27.5" r="2" fill="#1D61E7" />
    <circle cx="31.5" cy="27.5" r="2" fill="#1D61E7" />
    <path d="M16 32V36M32 32V36" stroke="#0F3774" strokeWidth="2.4" strokeLinecap="round" />
    <path d="M21 12.5H27" stroke="#0F3774" strokeWidth="2" strokeLinecap="round" />
  </svg>
);

export const NoticesCardSvg: React.FC<{ className?: string }> = ({ className = 'w-11 h-11' }) => (
  <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
    <rect x="4" y="4" width="40" height="40" rx="12" fill="#EFF6FF" />
    <path
      d="M15 21V27C15 27.5523 15.4477 28 16 28H20L29 33.5V14.5L20 20H16C15.4477 20 15 20.4477 15 21Z"
      fill="#1D61E7"
    />
    <path d="M32.5 19.5C34.2 21.5 34.2 26.5 32.5 28.5" stroke="#0F3774" strokeWidth="2.2" strokeLinecap="round" />
    <path d="M19 28V34" stroke="#0F3774" strokeWidth="2.2" strokeLinecap="round" />
  </svg>
);

export const PerformanceCardSvg: React.FC<{ className?: string }> = ({ className = 'w-11 h-11' }) => (
  <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
    <rect x="4" y="4" width="40" height="40" rx="12" fill="#EFF6FF" />
    <rect x="12" y="25" width="5.5" height="11" rx="2" fill="#93C5FD" />
    <rect x="21" y="19" width="5.5" height="17" rx="2" fill="#3B82F6" />
    <rect x="30" y="14" width="5.5" height="22" rx="2" fill="#1D61E7" />
    <path
      d="M13.5 19.5L23.5 13.5L33 9.5"
      stroke="#0F3774"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <circle cx="33" cy="9.5" r="2.2" fill="#1D61E7" />
  </svg>
);

export const UpcomingExamsCardSvg: React.FC<{ className?: string }> = ({ className = 'w-11 h-11' }) => (
  <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
    <rect x="4" y="4" width="40" height="40" rx="12" fill="#EFF6FF" />
    <rect x="12" y="11" width="24" height="26" rx="4" fill="#FFFFFF" stroke="#1D61E7" strokeWidth="2" />
    <path d="M12 18H36" stroke="#1D61E7" strokeWidth="2" />
    <path d="M18 9V13.5M30 9V13.5" stroke="#0F3774" strokeWidth="2.2" strokeLinecap="round" />
    <path d="M18.5 26L22 29.5L29.5 22" stroke="#1D61E7" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const QuickAccessCardSvg: React.FC<{ className?: string }> = ({ className = 'w-10 h-10' }) => (
  <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
    <rect x="4" y="4" width="40" height="40" rx="12" fill="#EFF6FF" />
    <rect x="12" y="12" width="10" height="10" rx="3" fill="#1D61E7" />
    <rect x="26" y="12" width="10" height="10" rx="3" fill="#93C5FD" />
    <rect x="12" y="26" width="10" height="10" rx="3" fill="#BFDBFE" />
    <rect x="26" y="26" width="10" height="10" rx="3" fill="#0F3774" />
  </svg>
);

export const EmptyStateAcademicSvg: React.FC<{ className?: string }> = ({ className = 'w-14 h-14' }) => (
  <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
    <circle cx="32" cy="32" r="28" fill="#EFF6FF" />
    <rect x="18" y="18" width="28" height="28" rx="6" fill="#FFFFFF" stroke="#BFDBFE" strokeWidth="2" />
    <path d="M24 27H40M24 33H36M24 39H31" stroke="#93C5FD" strokeWidth="2.4" strokeLinecap="round" />
    <circle cx="44" cy="44" r="9" fill="#1D61E7" stroke="#FFFFFF" strokeWidth="2.5" />
    <path d="M41 44H47M44 41V47" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" />
  </svg>
);
