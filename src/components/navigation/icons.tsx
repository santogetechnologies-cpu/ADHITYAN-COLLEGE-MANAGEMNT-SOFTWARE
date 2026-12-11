import React from 'react';

export interface SidebarIconProps {
  className?: string;
  active?: boolean;
}

type IconComponent = React.ComponentType<SidebarIconProps>;

/**
 * Custom, hand-drawn 24x24 navigation icons.
 * They share one optical grid, 1.7px strokes and a subtle fill used only for
 * the active state, so the whole sidebar feels like one consistent icon family.
 */
const svgProps = {
  viewBox: '0 0 24 24',
  fill: 'none',
  xmlns: 'http://www.w3.org/2000/svg',
  'aria-hidden': true as const,
};

export const OverviewIcon: IconComponent = ({ className = 'h-5 w-5', active }) => (
  <svg {...svgProps} className={className}>
    <rect x="3.5" y="3.5" width="7" height="7" rx="2" fill={active ? 'currentColor' : 'none'} fillOpacity={active ? 0.16 : 0} stroke="currentColor" strokeWidth="1.7" />
    <rect x="13.5" y="3.5" width="7" height="7" rx="2" stroke="currentColor" strokeWidth="1.7" />
    <rect x="3.5" y="13.5" width="7" height="7" rx="2" stroke="currentColor" strokeWidth="1.7" />
    <rect x="13.5" y="13.5" width="7" height="7" rx="2" fill={active ? 'currentColor' : 'none'} fillOpacity={active ? 0.16 : 0} stroke="currentColor" strokeWidth="1.7" />
  </svg>
);

export const HomeIcon: IconComponent = ({ className = 'h-5 w-5', active }) => (
  <svg {...svgProps} className={className}>
    <path d="M3.75 10.4 12 3.75l8.25 6.65v8.1a1.5 1.5 0 0 1-1.5 1.5h-3.5v-5.25a1.25 1.25 0 0 0-1.25-1.25h-4a1.25 1.25 0 0 0-1.25 1.25V20h-3.5a1.5 1.5 0 0 1-1.5-1.5v-8.1Z" fill={active ? 'currentColor' : 'none'} fillOpacity={active ? 0.14 : 0} stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
  </svg>
);

export const UsersIcon: IconComponent = ({ className = 'h-5 w-5', active }) => (
  <svg {...svgProps} className={className}>
    <circle cx="9" cy="8" r="3.1" fill={active ? 'currentColor' : 'none'} fillOpacity={active ? 0.14 : 0} stroke="currentColor" strokeWidth="1.7" />
    <path d="M3.75 19.5c0-3 2.35-5.1 5.25-5.1s5.25 2.1 5.25 5.1" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    <path d="M15.4 5.35a2.8 2.8 0 0 1 0 5.3M17.2 14.7c1.8.55 3.05 2.1 3.05 4.05" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
  </svg>
);

export const UserPlusIcon: IconComponent = ({ className = 'h-5 w-5', active }) => (
  <svg {...svgProps} className={className}>
    <circle cx="9.25" cy="7.75" r="3.15" fill={active ? 'currentColor' : 'none'} fillOpacity={active ? 0.14 : 0} stroke="currentColor" strokeWidth="1.7" />
    <path d="M3.75 19.5c0-3.05 2.45-5.2 5.5-5.2 1.2 0 2.3.35 3.2.95" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    <path d="M18 13.5v6M15 16.5h6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
  </svg>
);

export const IdCardIcon: IconComponent = ({ className = 'h-5 w-5', active }) => (
  <svg {...svgProps} className={className}>
    <rect x="2.75" y="5" width="18.5" height="14" rx="3" fill={active ? 'currentColor' : 'none'} fillOpacity={active ? 0.12 : 0} stroke="currentColor" strokeWidth="1.7" />
    <circle cx="8.4" cy="11" r="1.9" stroke="currentColor" strokeWidth="1.6" />
    <path d="M5.6 16c.35-1.55 1.45-2.4 2.8-2.4s2.45.85 2.8 2.4M13.6 10h4.4M13.6 13.1h4.4M13.6 16.2h2.9" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
  </svg>
);

export const BuildingIcon: IconComponent = ({ className = 'h-5 w-5', active }) => (
  <svg {...svgProps} className={className}>
    <path d="M4 20.25V5.1c0-.75.6-1.35 1.35-1.35h8.3c.75 0 1.35.6 1.35 1.35v15.15M14 9h4.65c.75 0 1.35.6 1.35 1.35v9.9M2.75 20.25h18.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M7 7.2h1.5M10.5 7.2H12M7 10.6h1.5M10.5 10.6H12M7 14h1.5M10.5 14H12M16.2 12.3h1.3M16.2 15.7h1.3M16.2 19h1.3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    <path d="M7.6 20.25v-2.9h4.1v2.9" stroke="currentColor" strokeWidth="1.6" fill={active ? 'currentColor' : 'none'} fillOpacity={active ? 0.12 : 0} />
  </svg>
);

export const CalendarIcon: IconComponent = ({ className = 'h-5 w-5', active }) => (
  <svg {...svgProps} className={className}>
    <rect x="3.25" y="4.75" width="17.5" height="16" rx="3" fill={active ? 'currentColor' : 'none'} fillOpacity={active ? 0.12 : 0} stroke="currentColor" strokeWidth="1.7" />
    <path d="M3.25 9.5h17.5M8 2.75v4M16 2.75v4" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    <path d="M8 13.5h.01M12 13.5h.01M16 13.5h.01M8 17h.01M12 17h.01M16 17h.01" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
  </svg>
);

export const BookIcon: IconComponent = ({ className = 'h-5 w-5', active }) => (
  <svg {...svgProps} className={className}>
    <path d="M4 5.2c0-.8.65-1.45 1.45-1.45h4.3c1.2 0 2.25.9 2.25 2.05v13.5c0-1.15-1.05-2.05-2.25-2.05h-4.3A1.45 1.45 0 0 1 4 15.8V5.2Z" fill={active ? 'currentColor' : 'none'} fillOpacity={active ? 0.12 : 0} stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
    <path d="M20 5.2c0-.8-.65-1.45-1.45-1.45h-4.3c-1.2 0-2.25.9-2.25 2.05v13.5c0-1.15 1.05-2.05 2.25-2.05h4.3c.8 0 1.45-.65 1.45-1.45V5.2Z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
    <path d="M7 7.5h2.2M7 10.4h2.2M14.8 7.5H17M14.8 10.4H17" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
  </svg>
);

export const PenIcon: IconComponent = ({ className = 'h-5 w-5', active }) => (
  <svg {...svgProps} className={className}>
    <path d="M4 20l1.05-4.2L15.9 4.95a2.15 2.15 0 0 1 3.05 0l.1.1a2.15 2.15 0 0 1 0 3.05L8.2 18.95 4 20Z" fill={active ? 'currentColor' : 'none'} fillOpacity={active ? 0.12 : 0} stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
    <path d="M13.9 6.95l3.15 3.15M5.05 15.8l3.15 3.15" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
  </svg>
);

export const MessageIcon: IconComponent = ({ className = 'h-5 w-5', active }) => (
  <svg {...svgProps} className={className}>
    <path d="M4.25 5.75c0-.9.75-1.6 1.6-1.6h12.3c.9 0 1.6.75 1.6 1.6v9c0 .9-.75 1.6-1.6 1.6H9.1l-4.2 3.15a.55.55 0 0 1-.88-.45V5.75Z" fill={active ? 'currentColor' : 'none'} fillOpacity={active ? 0.12 : 0} stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
    <path d="M8 9h8M8 12.2h5.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
  </svg>
);

export const ExamIcon: IconComponent = ({ className = 'h-5 w-5', active }) => (
  <svg {...svgProps} className={className}>
    <path d="M6.5 3.75h7.2L18.5 8.5v10.75c0 .95-.75 1.7-1.7 1.7H6.5c-.95 0-1.7-.75-1.7-1.7v-13.8c0-.95.75-1.7 1.7-1.7Z" fill={active ? 'currentColor' : 'none'} fillOpacity={active ? 0.12 : 0} stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
    <path d="M13.4 3.85V8.6h4.75" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
    <path d="M8.1 12.5h3M8.1 15.9h1.6M13.1 15.9l1.2 1.2 2.1-2.3" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const WalletIcon: IconComponent = ({ className = 'h-5 w-5', active }) => (
  <svg {...svgProps} className={className}>
    <rect x="2.75" y="5.25" width="18.5" height="13.5" rx="3" fill={active ? 'currentColor' : 'none'} fillOpacity={active ? 0.12 : 0} stroke="currentColor" strokeWidth="1.7" />
    <path d="M2.75 9.5h18.5" stroke="currentColor" strokeWidth="1.7" />
    <path d="M6 13.2h4.4" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    <circle cx="17.1" cy="13.6" r="1.35" fill="currentColor" />
  </svg>
);

export const StoreIcon: IconComponent = ({ className = 'h-5 w-5', active }) => (
  <svg {...svgProps} className={className}>
    <path d="M5.1 8.1h13.8l.95 10.6c.07.82-.58 1.55-1.4 1.55H5.55c-.82 0-1.47-.73-1.4-1.55L5.1 8.1Z" fill={active ? 'currentColor' : 'none'} fillOpacity={active ? 0.12 : 0} stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
    <path d="M8.7 8.1V6.35a3.3 3.3 0 0 1 6.6 0V8.1" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    <path d="M9.2 12.1v1.4a2.8 2.8 0 0 0 5.6 0v-1.4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
  </svg>
);

export const PackageIcon: IconComponent = ({ className = 'h-5 w-5', active }) => (
  <svg {...svgProps} className={className}>
    <path d="M4 7.2 12 3l8 4.2v9.6L12 21l-8-4.2V7.2Z" fill={active ? 'currentColor' : 'none'} fillOpacity={active ? 0.12 : 0} stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
    <path d="M4 7.2 12 11.4l8-4.2M12 11.4V21M8 5.1l8 4.2" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const TruckIcon: IconComponent = ({ className = 'h-5 w-5', active }) => (
  <svg {...svgProps} className={className}>
    <path d="M2.75 6.6h9.5v9.15h-9.5z" fill={active ? 'currentColor' : 'none'} fillOpacity={active ? 0.12 : 0} stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
    <path d="M12.25 9.3h3.9l3.1 3.1v3.35h-7V9.3Z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
    <circle cx="6.7" cy="17.4" r="1.65" fill={active ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.6" />
    <circle cx="16.1" cy="17.4" r="1.65" fill={active ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.6" />
  </svg>
);

export const BusIcon: IconComponent = ({ className = 'h-5 w-5', active }) => (
  <svg {...svgProps} className={className}>
    <rect x="4.4" y="3.9" width="15.2" height="14.4" rx="3.2" fill={active ? 'currentColor' : 'none'} fillOpacity={active ? 0.12 : 0} stroke="currentColor" strokeWidth="1.7" />
    <path d="M4.4 11.3h15.2" stroke="currentColor" strokeWidth="1.6" />
    <circle cx="8.2" cy="14.8" r="1.1" fill="currentColor" />
    <circle cx="15.8" cy="14.8" r="1.1" fill="currentColor" />
    <path d="M7.4 18.3v1.7M16.6 18.3v1.7" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
  </svg>
);

export const MapPinIcon: IconComponent = ({ className = 'h-5 w-5', active }) => (
  <svg {...svgProps} className={className}>
    <path d="M12 21s6.15-5.15 6.15-10.1a6.15 6.15 0 1 0-12.3 0C5.85 15.85 12 21 12 21Z" fill={active ? 'currentColor' : 'none'} fillOpacity={active ? 0.12 : 0} stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
    <circle cx="12" cy="10.7" r="2.2" stroke="currentColor" strokeWidth="1.6" />
  </svg>
);

export const LibraryIcon: IconComponent = ({ className = 'h-5 w-5', active }) => (
  <svg {...svgProps} className={className}>
    <path d="M3.75 6.3c0-.6.5-1.1 1.1-1.1h3.9v14.1h-4c-.55 0-1-.45-1-1V6.3ZM8.75 5.2h4.3v14.1h-4.3zM13.05 5.2h3.2l2.85 12.9-3.6.8-2.45-13.7Z" fill={active ? 'currentColor' : 'none'} fillOpacity={active ? 0.12 : 0} stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
    <path d="M3.75 20.25h16.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
  </svg>
);

export const MedicalIcon: IconComponent = ({ className = 'h-5 w-5', active }) => (
  <svg {...svgProps} className={className}>
    <path d="M12 20.75c4.7-2.4 7.25-5.85 7.25-9.7V6.1L12 3.25 4.75 6.1v4.95c0 3.85 2.55 7.3 7.25 9.7Z" fill={active ? 'currentColor' : 'none'} fillOpacity={active ? 0.12 : 0} stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
    <path d="M12 8.2v6M9 11.2h6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
  </svg>
);

export const ShieldIcon: IconComponent = ({ className = 'h-5 w-5', active }) => (
  <svg {...svgProps} className={className}>
    <path d="M12 20.75c4.7-2.4 7.25-5.85 7.25-9.7V6.1L12 3.25 4.75 6.1v4.95c0 3.85 2.55 7.3 7.25 9.7Z" fill={active ? 'currentColor' : 'none'} fillOpacity={active ? 0.12 : 0} stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
    <path d="m8.9 11.7 2.05 2.05 4.15-4.3" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const TrophyIcon: IconComponent = ({ className = 'h-5 w-5', active }) => (
  <svg {...svgProps} className={className}>
    <path d="M7.1 4.25h9.8v4.1a4.9 4.9 0 0 1-9.8 0v-4.1Z" fill={active ? 'currentColor' : 'none'} fillOpacity={active ? 0.12 : 0} stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
    <path d="M7.1 6H4.4v1.3a3.35 3.35 0 0 0 3.3 3.35M16.9 6h2.7v1.3a3.35 3.35 0 0 1-3.3 3.35M12 13.25v4M8.8 20.25h6.4M9.7 17.25h4.6" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const AwardIcon: IconComponent = ({ className = 'h-5 w-5', active }) => (
  <svg {...svgProps} className={className}>
    <circle cx="12" cy="9" r="5.4" fill={active ? 'currentColor' : 'none'} fillOpacity={active ? 0.12 : 0} stroke="currentColor" strokeWidth="1.7" />
    <path d="m8.7 13.5-1.35 6.25L12 17.2l4.65 2.55-1.35-6.25" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
    <path d="m10.15 9.1 1.25 1.25 2.45-2.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const CertificateIcon: IconComponent = ({ className = 'h-5 w-5', active }) => (
  <svg {...svgProps} className={className}>
    <path d="M6.4 3.75h8l3.85 3.85v9.35c0 .95-.75 1.7-1.7 1.7H6.4c-.95 0-1.7-.75-1.7-1.7V5.45c0-.95.75-1.7 1.7-1.7Z" fill={active ? 'currentColor' : 'none'} fillOpacity={active ? 0.12 : 0} stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
    <path d="M14.2 3.85v3.95h3.95" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
    <circle cx="10.4" cy="12.5" r="2.15" stroke="currentColor" strokeWidth="1.5" />
    <path d="m9.1 14.35-.5 3.1 1.8-1 1.8 1-.5-3.1M15.7 11.1v3.4M14 12.8h3.4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const AlertIcon: IconComponent = ({ className = 'h-5 w-5', active }) => (
  <svg {...svgProps} className={className}>
    <path d="M12 3.75 21 19.4a.65.65 0 0 1-.57.95H3.57a.65.65 0 0 1-.57-.95L12 3.75Z" fill={active ? 'currentColor' : 'none'} fillOpacity={active ? 0.12 : 0} stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
    <path d="M12 9.3v4.4" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
    <circle cx="12" cy="16.6" r="1.05" fill="currentColor" />
  </svg>
);

export const DatabaseIcon: IconComponent = ({ className = 'h-5 w-5', active }) => (
  <svg {...svgProps} className={className}>
    <ellipse cx="12" cy="5.5" rx="7.2" ry="2.75" fill={active ? 'currentColor' : 'none'} fillOpacity={active ? 0.12 : 0} stroke="currentColor" strokeWidth="1.7" />
    <path d="M4.8 5.5v6c0 1.5 3.2 2.7 7.2 2.7s7.2-1.2 7.2-2.7v-6M4.8 11.5v6c0 1.5 3.2 2.7 7.2 2.7s7.2-1.2 7.2-2.7v-6" stroke="currentColor" strokeWidth="1.7" />
  </svg>
);

export const PlugIcon: IconComponent = ({ className = 'h-5 w-5', active }) => (
  <svg {...svgProps} className={className}>
    <path d="M8.4 3.5v4.1M15.6 3.5v4.1M6.2 7.6h11.6v2.5a5.8 5.8 0 0 1-11.6 0V7.6Z" fill={active ? 'currentColor' : 'none'} fillOpacity={active ? 0.12 : 0} stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
    <path d="M12 15.9v4.1M8.9 20.3h6.2" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
  </svg>
);

export const RadioIcon: IconComponent = ({ className = 'h-5 w-5', active }) => (
  <svg {...svgProps} className={className}>
    <circle cx="12" cy="12" r="2.1" fill={active ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.7" />
    <path d="M8.8 8.8a4.5 4.5 0 0 0 0 6.4M15.2 8.8a4.5 4.5 0 0 1 0 6.4M6.2 6.2a8.2 8.2 0 0 0 0 11.6M17.8 6.2a8.2 8.2 0 0 1 0 11.6" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
  </svg>
);

export const ChartIcon: IconComponent = ({ className = 'h-5 w-5', active }) => (
  <svg {...svgProps} className={className}>
    <rect x="3.5" y="3.5" width="17" height="17" rx="3" fill={active ? 'currentColor' : 'none'} fillOpacity={active ? 0.1 : 0} stroke="currentColor" strokeWidth="1.7" />
    <path d="M7.75 16.2v-3.4M12 16.2V8.7M16.25 16.2v-5.1" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" />
  </svg>
);

export const HistoryIcon: IconComponent = ({ className = 'h-5 w-5', active }) => (
  <svg {...svgProps} className={className}>
    <path d="M4.4 6.4A8.3 8.3 0 1 1 3.8 12" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    <path d="M4.4 3.4v3.2h3.2" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M12 7.7v4.7l3.1 1.85" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const CogIcon: IconComponent = ({ className = 'h-5 w-5', active }) => (
  <svg {...svgProps} className={className}>
    <circle cx="12" cy="12" r="3.1" fill={active ? 'currentColor' : 'none'} fillOpacity={active ? 0.14 : 0} stroke="currentColor" strokeWidth="1.7" />
    <path d="M12 3.4v2.2M12 18.4v2.2M4.6 12H6.8M17.2 12h2.2M6.75 6.75l1.55 1.55M15.7 15.7l1.55 1.55M17.25 6.75 15.7 8.3M8.3 15.7l-1.55 1.55" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
  </svg>
);

export const DocumentIcon: IconComponent = ({ className = 'h-5 w-5', active }) => (
  <svg {...svgProps} className={className}>
    <path d="M6.5 3.75h7.2L18.5 8.5v10.75c0 .95-.75 1.7-1.7 1.7H6.5c-.95 0-1.7-.75-1.7-1.7v-13.8c0-.95.75-1.7 1.7-1.7Z" fill={active ? 'currentColor' : 'none'} fillOpacity={active ? 0.12 : 0} stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
    <path d="M13.4 3.85V8.6h4.75M8 12.4h7M8 15.7h5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const SparkIcon: IconComponent = ({ className = 'h-5 w-5', active }) => (
  <svg {...svgProps} className={className}>
    <path d="M12 3.5 14.1 9 19.5 11.1 14.1 13.2 12 18.7 9.9 13.2 4.5 11.1 9.9 9 12 3.5Z" fill={active ? 'currentColor' : 'none'} fillOpacity={active ? 0.14 : 0} stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
    <circle cx="18.5" cy="5.5" r="1.15" fill="currentColor" />
  </svg>
);

export const HeartIcon: IconComponent = ({ className = 'h-5 w-5', active }) => (
  <svg {...svgProps} className={className}>
    <path d="M12 20.2s-7.7-4.5-7.7-9.85A4.35 4.35 0 0 1 12 7.55a4.35 4.35 0 0 1 7.7 2.8c0 5.35-7.7 9.85-7.7 9.85Z" fill={active ? 'currentColor' : 'none'} fillOpacity={active ? 0.14 : 0} stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
  </svg>
);

/** Path-aware icon resolver so every navigation item gets a crisp custom glyph. */
export function iconForPath(path: string, label = ''): IconComponent {
  const target = `${path} ${label}`.toLowerCase();

  if (target.includes('control-center')) return ShieldIcon;
  if (target.includes('user') || target.includes('faculty') || target.includes('alumni') || target.includes('child') || target.includes('ward')) return UsersIcon;
  if (target.includes('department') || target.includes('building') || target.includes('hostel')) return BuildingIcon;
  if (target.includes('timetable') || target.includes('calendar') || target.includes('leave') || target.includes('events')) return CalendarIcon;
  if (target.includes('assign')) return PenIcon;
  if (target.includes('message') || target.includes('contact')) return MessageIcon;
  if (target.includes('exam')) return ExamIcon;
  if (target.includes('finance') || target.includes('fee') || target.includes('account') || target.includes('salary') || target.includes('cashier') || target.includes('ledger')) return WalletIcon;
  if (target.includes('store') || target.includes('inventory') || target.includes('catalog')) return StoreIcon;
  if (target.includes('package') || target.includes('stock') || target.includes('dispatch')) return PackageIcon;
  if (target.includes('transport') || target.includes('fleet') || target.includes('driver')) return TruckIcon;
  if (target.includes('track-bus') || target.includes('bus') || target.includes('transit')) return BusIcon;
  if (target.includes('map') || target.includes('gps')) return MapPinIcon;
  if (target.includes('library') || target.includes('book')) return LibraryIcon;
  if (target.includes('medical') || target.includes('infirmary') || target.includes('health')) return MedicalIcon;
  if (target.includes('sports') || target.includes('athletic') || target.includes('trophy')) return TrophyIcon;
  if (target.includes('achievement') || target.includes('award') || target.includes('naac') || target.includes('accreditation')) return AwardIcon;
  if (target.includes('certificate') || target.includes('ticket')) return CertificateIcon;
  if (target.includes('result') || target.includes('marks') || target.includes('grade')) return ChartIcon;
  if (target.includes('concern') || target.includes('disciplinary') || target.includes('grievance') || target.includes('complaint') || target.includes('discipline')) return AlertIcon;
  if (target.includes('data') || target.includes('export')) return DatabaseIcon;
  if (target.includes('integration') || target.includes('gateway')) return PlugIcon;
  if (target.includes('announcement') || target.includes('broadcast')) return RadioIcon;
  if (target.includes('analytics') || target.includes('report') || target.includes('performance')) return ChartIcon;
  if (target.includes('audit') || target.includes('history')) return HistoryIcon;
  if (target.includes('setting') || target.includes('profile') || target.includes('preference')) return CogIcon;
  if (target.includes('admission')) return IdCardIcon;
  if (target.includes('lifecycle') || target.includes('promotion') || target.includes('transfer')) return UserPlusIcon;
  if (target.includes('reception') || target.includes('front desk') || target.includes('visitor')) return IdCardIcon;
  if (target.includes('dashboard') || target.includes('overview') || target.includes('home') || target.includes('portal') || target.includes('hub') || target.includes('desk')) return HomeIcon;
  if (target.includes('concern')) return AlertIcon;
  if (target.includes('spark') || target.includes('ai')) return SparkIcon;

  return DocumentIcon;
}
