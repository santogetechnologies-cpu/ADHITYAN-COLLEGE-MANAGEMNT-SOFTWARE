import React, { useEffect, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  ChevronRight,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  User,
  X,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAuth } from '@/context/AuthContext';
import { NotificationCenter } from '@/components/NotificationCenter';
import { UserSettings } from '@/components/UserSettings';
import { StaffPayrollSelfService } from '@/components/hr/StaffPayrollSelfService';
import { InstitutionName } from '@/lib/institution';
import type { SidebarIconProps } from './icons';

export const SIDEBAR_WIDTH = 280;
export const SIDEBAR_COLLAPSED_WIDTH = 84;

type PortalIcon = React.ComponentType<SidebarIconProps>;

export interface PortalNavItem {
  id: string;
  label: string;
  icon: PortalIcon;
  /** Route target. Omit when the item is handled by an onClick callback. */
  to?: string;
  onClick?: () => void;
  /** Used for callback-driven navigation (student/principal/parent tab views). */
  active?: boolean;
  badge?: string | number;
  description?: string;
  end?: boolean;
}

export interface PortalNavSection {
  id: string;
  label?: string;
  items: PortalNavItem[];
}

/* -------------------------------------------------------------------------- */
/* Persistent collapse state                                                   */
/* -------------------------------------------------------------------------- */

export function usePortalSidebarState(storageKey = 'adhityan_portal_sidebar_collapsed') {
  const [collapsed, setCollapsedState] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.localStorage.getItem(storageKey) === 'true';
    } catch {
      return false;
    }
  });

  const setCollapsed = (value: boolean) => {
    setCollapsedState(value);
    try {
      window.localStorage.setItem(storageKey, String(value));
    } catch {
      /* storage can be unavailable in private mode */
    }
  };

  const toggleCollapsed = () => setCollapsed(!collapsed);

  return { collapsed, setCollapsed, toggleCollapsed };
}

/* -------------------------------------------------------------------------- */
/* Unique Per-Portal Color Themes & SVG Motifs                                 */
/* -------------------------------------------------------------------------- */

interface PortalTheme {
  id: string;
  gradient: string;
  accentBar: string;
  accentText: string;
  accentBg: string;
  accentRing: string;
  sectionText: string;
  badgeActive: string;
  pattern: 'grid' | 'diagonal' | 'rings' | 'hex' | 'dots' | 'waves' | 'chevrons';
  patternColor: string;
  glyph: 'command' | 'book' | 'chart' | 'users' | 'stack' | 'box' | 'route' | 'building' | 'briefcase' | 'award';
}

function getPortalTheme(role?: string, subtitle = ''): PortalTheme {
  // Every portal shares the strict Emerald · Jade · Ivory · Antique Gold · Slate palette
  // while keeping its own unique SVG pattern, watermark, and gradient balance.
  const key = `${role || ''} ${subtitle}`.toLowerCase();

  if (key.includes('principal')) {
    return {
      id: 'principal',
      gradient: 'linear-gradient(180deg, #06382b 0%, #0a4a3a 55%, #0f172a 100%)',
      accentBar: 'bg-[#c89b3c] shadow-[0_0_12px_rgba(200,155,60,0.85)]',
      accentText: 'text-[#f3dfa7]',
      accentBg: 'bg-[#c89b3c]/25 text-[#faf6ec]',
      accentRing: 'ring-[#06382b]',
      sectionText: 'text-[#e5cc8d]/70',
      badgeActive: 'bg-[#c89b3c]/30 text-[#faf6ec]',
      pattern: 'rings',
      patternColor: '#c89b3c',
      glyph: 'award',
    };
  }
  if (key.includes('hod') || key.includes('department')) {
    return {
      id: 'hod',
      gradient: 'linear-gradient(180deg, #083b36 0%, #0c524b 55%, #111f24 100%)',
      accentBar: 'bg-[#10b981] shadow-[0_0_12px_rgba(16,185,129,0.8)]',
      accentText: 'text-[#a7f3d0]',
      accentBg: 'bg-[#0d9488]/25 text-[#faf6ec]',
      accentRing: 'ring-[#083b36]',
      sectionText: 'text-[#e5cc8d]/65',
      badgeActive: 'bg-[#c89b3c]/25 text-[#faf6ec]',
      pattern: 'dots',
      patternColor: '#c89b3c',
      glyph: 'building',
    };
  }
  if (key.includes('parent')) {
    return {
      id: 'parent',
      gradient: 'linear-gradient(180deg, #132a28 0%, #0b463d 58%, #0f1f1d 100%)',
      accentBar: 'bg-[#c89b3c] shadow-[0_0_12px_rgba(200,155,60,0.8)]',
      accentText: 'text-[#f3dfa7]',
      accentBg: 'bg-[#10b981]/20 text-[#faf6ec]',
      accentRing: 'ring-[#132a28]',
      sectionText: 'text-[#d9c38c]/70',
      badgeActive: 'bg-[#10b981]/25 text-[#faf6ec]',
      pattern: 'waves',
      patternColor: '#10b981',
      glyph: 'users',
    };
  }
  if (key.includes('student')) {
    return {
      id: 'student',
      gradient: 'linear-gradient(180deg, #05332a 0%, #084d40 55%, #162229 100%)',
      accentBar: 'bg-[#14b8a6] shadow-[0_0_12px_rgba(20,184,166,0.8)]',
      accentText: 'text-[#99f6e4]',
      accentBg: 'bg-[#c89b3c]/25 text-[#faf6ec]',
      accentRing: 'ring-[#05332a]',
      sectionText: 'text-[#f3dfa7]/65',
      badgeActive: 'bg-[#c89b3c]/25 text-[#faf6ec]',
      pattern: 'dots',
      patternColor: '#14b8a6',
      glyph: 'book',
    };
  }
  if (key.includes('librar')) {
    return {
      id: 'library',
      gradient: 'linear-gradient(180deg, #1b2428 0%, #0b3d33 58%, #10191d 100%)',
      accentBar: 'bg-[#c89b3c] shadow-[0_0_12px_rgba(200,155,60,0.85)]',
      accentText: 'text-[#f3dfa7]',
      accentBg: 'bg-[#c89b3c]/25 text-[#faf6ec]',
      accentRing: 'ring-[#1b2428]',
      sectionText: 'text-[#e5cc8d]/65',
      badgeActive: 'bg-[#c89b3c]/25 text-[#faf6ec]',
      pattern: 'chevrons',
      patternColor: '#c89b3c',
      glyph: 'stack',
    };
  }
  if (key.includes('finance') || key.includes('accountant')) {
    return {
      id: 'finance',
      gradient: 'linear-gradient(180deg, #121c21 0%, #08382c 58%, #0b1418 100%)',
      accentBar: 'bg-[#d4a843] shadow-[0_0_12px_rgba(212,168,67,0.85)]',
      accentText: 'text-[#f6e3b1]',
      accentBg: 'bg-[#c89b3c]/25 text-[#faf6ec]',
      accentRing: 'ring-[#121c21]',
      sectionText: 'text-[#e5cc8d]/70',
      badgeActive: 'bg-[#c89b3c]/30 text-[#faf6ec]',
      pattern: 'grid',
      patternColor: '#c89b3c',
      glyph: 'chart',
    };
  }
  if (key.includes('hr')) {
    return {
      id: 'hr',
      gradient: 'linear-gradient(180deg, #172326 0%, #0c443a 58%, #0f172a 100%)',
      accentBar: 'bg-[#10b981] shadow-[0_0_12px_rgba(16,185,129,0.8)]',
      accentText: 'text-[#a7f3d0]',
      accentBg: 'bg-[#10b981]/25 text-[#faf6ec]',
      accentRing: 'ring-[#172326]',
      sectionText: 'text-[#e5cc8d]/65',
      badgeActive: 'bg-[#c89b3c]/25 text-[#faf6ec]',
      pattern: 'rings',
      patternColor: '#10b981',
      glyph: 'users',
    };
  }
  if (key.includes('teacher') || key.includes('faculty')) {
    return {
      id: 'teacher',
      gradient: 'linear-gradient(180deg, #063d30 0%, #0a5443 55%, #0f1f1c 100%)',
      accentBar: 'bg-[#c89b3c] shadow-[0_0_12px_rgba(200,155,60,0.8)]',
      accentText: 'text-[#f3dfa7]',
      accentBg: 'bg-[#c89b3c]/25 text-[#faf6ec]',
      accentRing: 'ring-[#063d30]',
      sectionText: 'text-[#e5cc8d]/65',
      badgeActive: 'bg-[#c89b3c]/25 text-[#faf6ec]',
      pattern: 'diagonal',
      patternColor: '#c89b3c',
      glyph: 'book',
    };
  }
  if (key.includes('store') || key.includes('inventory')) {
    return {
      id: 'store',
      gradient: 'linear-gradient(180deg, #0d2a2a 0%, #0f4441 55%, #111827 100%)',
      accentBar: 'bg-[#14b8a6] shadow-[0_0_12px_rgba(20,184,166,0.8)]',
      accentText: 'text-[#99f6e4]',
      accentBg: 'bg-[#14b8a6]/25 text-[#faf6ec]',
      accentRing: 'ring-[#0d2a2a]',
      sectionText: 'text-[#e5cc8d]/65',
      badgeActive: 'bg-[#c89b3c]/25 text-[#faf6ec]',
      pattern: 'hex',
      patternColor: '#14b8a6',
      glyph: 'box',
    };
  }
  if (key.includes('transport') || key.includes('driver')) {
    return {
      id: 'transport',
      gradient: 'linear-gradient(180deg, #162328 0%, #0d4039 58%, #0f172a 100%)',
      accentBar: 'bg-[#c89b3c] shadow-[0_0_12px_rgba(200,155,60,0.8)]',
      accentText: 'text-[#f3dfa7]',
      accentBg: 'bg-[#0d9488]/25 text-[#faf6ec]',
      accentRing: 'ring-[#162328]',
      sectionText: 'text-[#e5cc8d]/65',
      badgeActive: 'bg-[#c89b3c]/25 text-[#faf6ec]',
      pattern: 'waves',
      patternColor: '#c89b3c',
      glyph: 'route',
    };
  }
  if (key.includes('hostel') || key.includes('warden')) {
    return {
      id: 'hostel',
      gradient: 'linear-gradient(180deg, #142126 0%, #0a3c34 58%, #1e293b 100%)',
      accentBar: 'bg-[#10b981] shadow-[0_0_12px_rgba(16,185,129,0.8)]',
      accentText: 'text-[#a7f3d0]',
      accentBg: 'bg-[#c89b3c]/25 text-[#faf6ec]',
      accentRing: 'ring-[#142126]',
      sectionText: 'text-[#e5cc8d]/65',
      badgeActive: 'bg-[#c89b3c]/25 text-[#faf6ec]',
      pattern: 'grid',
      patternColor: '#10b981',
      glyph: 'building',
    };
  }
  if (key.includes('placement')) {
    return {
      id: 'placement',
      gradient: 'linear-gradient(180deg, #0b2e28 0%, #0d4d42 55%, #1e293b 100%)',
      accentBar: 'bg-[#c89b3c] shadow-[0_0_12px_rgba(200,155,60,0.8)]',
      accentText: 'text-[#f3dfa7]',
      accentBg: 'bg-[#10b981]/25 text-[#faf6ec]',
      accentRing: 'ring-[#0b2e28]',
      sectionText: 'text-[#e5cc8d]/65',
      badgeActive: 'bg-[#c89b3c]/25 text-[#faf6ec]',
      pattern: 'dots',
      patternColor: '#c89b3c',
      glyph: 'briefcase',
    };
  }
  if (key.includes('naac')) {
    return {
      id: 'naac',
      gradient: 'linear-gradient(180deg, #073326 0%, #104538 55%, #1e293b 100%)',
      accentBar: 'bg-[#c89b3c] shadow-[0_0_12px_rgba(200,155,60,0.85)]',
      accentText: 'text-[#f3dfa7]',
      accentBg: 'bg-[#c89b3c]/25 text-[#faf6ec]',
      accentRing: 'ring-[#073326]',
      sectionText: 'text-[#e5cc8d]/70',
      badgeActive: 'bg-[#c89b3c]/30 text-[#faf6ec]',
      pattern: 'rings',
      patternColor: '#c89b3c',
      glyph: 'award',
    };
  }
  // Admin / Default — Deep Emerald · Jade · Antique Gold · Slate
  return {
    id: 'command',
    gradient: 'linear-gradient(180deg, #052e23 0%, #064e3b 50%, #111c24 100%)',
    accentBar: 'bg-[#c89b3c] shadow-[0_0_12px_rgba(200,155,60,0.88)]',
    accentText: 'text-[#f3dfa7]',
    accentBg: 'bg-[#c89b3c]/25 text-[#faf6ec]',
    accentRing: 'ring-[#052e23]',
    sectionText: 'text-[#e5cc8d]/70',
    badgeActive: 'bg-[#c89b3c]/28 text-[#faf6ec]',
    pattern: 'hex',
    patternColor: '#c89b3c',
    glyph: 'command',
  };
}

function PortalWatermarkSvg({ glyph, color }: { glyph: PortalTheme['glyph']; color: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 120 120"
      fill="none"
      stroke={color}
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="pointer-events-none absolute -right-6 bottom-16 h-40 w-40 opacity-[0.06]"
    >
      {glyph === 'command' && (
        <>
          <path d="M60 14L102 32V62C102 86 84 102 60 108C36 102 18 86 18 62V32L60 14Z" />
          <path d="M44 60L55 71L78 48" />
        </>
      )}
      {glyph === 'book' && (
        <>
          <path d="M60 24L102 44L60 64L18 44L60 24Z" />
          <path d="M30 52V78C30 78 44 90 60 90C76 90 90 78 90 78V52" />
        </>
      )}
      {glyph === 'chart' && (
        <>
          <rect x="20" y="62" width="16" height="36" rx="3" />
          <rect x="52" y="42" width="16" height="56" rx="3" />
          <rect x="84" y="22" width="16" height="76" rx="3" />
        </>
      )}
      {glyph === 'users' && (
        <>
          <circle cx="48" cy="44" r="16" />
          <path d="M20 94C20 78 32 68 48 68C64 68 76 78 76 94" />
          <circle cx="84" cy="50" r="11" />
          <path d="M78 74C89 75 98 83 98 94" />
        </>
      )}
      {glyph === 'stack' && (
        <>
          <rect x="24" y="24" width="72" height="22" rx="4" />
          <rect x="24" y="54" width="72" height="22" rx="4" />
          <rect x="24" y="84" width="72" height="16" rx="4" />
        </>
      )}
      {glyph === 'box' && (
        <>
          <path d="M60 16L98 36V84L60 104L22 84V36L60 16Z" />
          <path d="M22 36L60 56L98 36M60 56V104" />
        </>
      )}
      {glyph === 'route' && (
        <>
          <circle cx="34" cy="86" r="12" />
          <circle cx="86" cy="34" r="12" />
          <path d="M46 86H64C74 86 78 78 78 68V52C78 44 74 34 74 34" />
        </>
      )}
      {glyph === 'building' && (
        <>
          <rect x="26" y="20" width="68" height="82" rx="4" />
          <path d="M44 40H52M68 40H76M44 58H52M68 58H76M44 76H52M68 76H76" />
        </>
      )}
      {glyph === 'briefcase' && (
        <>
          <rect x="18" y="38" width="84" height="58" rx="8" />
          <path d="M44 38V28C44 23 48 20 52 20H68C72 20 76 23 76 28V38" />
          <path d="M18 62H102" />
        </>
      )}
      {glyph === 'award' && (
        <>
          <circle cx="60" cy="46" r="26" />
          <path d="M46 68L36 102L60 88L84 102L74 68" />
        </>
      )}
    </svg>
  );
}

function PortalBgPattern({ pattern, color, id }: { pattern: PortalTheme['pattern']; color: string; id: string }) {
  const pid = `portal-pat-${id}`;
  return (
    <svg
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.07]"
    >
      <defs>
        {pattern === 'dots' && (
          <pattern id={pid} width="22" height="22" patternUnits="userSpaceOnUse">
            <circle cx="3" cy="3" r="1.3" fill={color} />
          </pattern>
        )}
        {pattern === 'grid' && (
          <pattern id={pid} width="28" height="28" patternUnits="userSpaceOnUse">
            <path d="M 28 0 L 0 0 0 28" fill="none" stroke={color} strokeWidth="0.9" />
          </pattern>
        )}
        {pattern === 'diagonal' && (
          <pattern id={pid} width="24" height="24" patternUnits="userSpaceOnUse" patternTransform="rotate(35)">
            <line x1="0" y1="0" x2="0" y2="24" stroke={color} strokeWidth="1" />
          </pattern>
        )}
        {pattern === 'chevrons' && (
          <pattern id={pid} width="28" height="18" patternUnits="userSpaceOnUse">
            <path d="M0 14 L14 4 L28 14" fill="none" stroke={color} strokeWidth="1" />
          </pattern>
        )}
        {pattern === 'waves' && (
          <pattern id={pid} width="40" height="20" patternUnits="userSpaceOnUse">
            <path d="M0 10 Q10 2 20 10 T40 10" fill="none" stroke={color} strokeWidth="1" />
          </pattern>
        )}
        {pattern === 'rings' && (
          <pattern id={pid} width="48" height="48" patternUnits="userSpaceOnUse">
            <circle cx="24" cy="24" r="14" fill="none" stroke={color} strokeWidth="0.9" />
            <circle cx="24" cy="24" r="5" fill="none" stroke={color} strokeWidth="0.9" />
          </pattern>
        )}
        {pattern === 'hex' && (
          <pattern id={pid} width="36" height="32" patternUnits="userSpaceOnUse">
            <path d="M18 2 L32 10 L32 22 L18 30 L4 22 L4 10 Z" fill="none" stroke={color} strokeWidth="0.85" />
          </pattern>
        )}
      </defs>
      <rect width="100%" height="100%" fill={`url(#${pid})`} />
    </svg>
  );
}

/* -------------------------------------------------------------------------- */
/* Sidebar                                                                     */
/* -------------------------------------------------------------------------- */

interface PortalSidebarProps {
  sections: PortalNavSection[];
  homeTo: string;
  subtitle: string;
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onLogout: () => void;
  footerNote?: string;
}

export function PortalSidebar({
  sections,
  homeTo,
  subtitle,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
  onLogout,
  footerNote = 'College Management ERP',
}: PortalSidebarProps) {
  const { user } = useAuth();
  const location = useLocation();
  const theme = getPortalTheme(user?.role, subtitle);
  const initials = (user?.name || 'U')
    .split(' ')
    .filter(Boolean)
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
  const roleLabel = user?.role ? user.role.replace(/_/g, ' ') : 'Portal User';

  // Close the mobile drawer whenever the route changes.
  useEffect(() => {
    onCloseMobile();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCloseMobile();
    };
    if (mobileOpen) window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileOpen, onCloseMobile]);

  const renderItem = (item: PortalNavItem, isMobile: boolean) => {
    const Icon = item.icon;
    const isCollapsedDesktop = collapsed && !isMobile;
    const hasLink = Boolean(item.to);
    const routeActive = Boolean(
      hasLink &&
        item.to &&
        (location.pathname === item.to ||
          (!item.end && location.pathname.startsWith(`${item.to}/`))),
    );
    const isItemActive = Boolean(item.active || routeActive);

    const content = (
      <>
        {!isCollapsedDesktop && (
          <span
            aria-hidden="true"
            className={cn(
              'absolute left-0 top-1/2 h-6 w-[3.5px] -translate-y-1/2 rounded-r-full transition-all duration-300',
              isItemActive ? `${theme.accentBar} opacity-100 scale-y-100` : 'opacity-0 scale-y-50',
            )}
          />
        )}

        <span
          className={cn(
            'flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] transition-all duration-200',
            'group-hover:scale-110 group-hover:translate-x-0.5',
            isItemActive ? 'bg-white/15 shadow-xs' : 'bg-white/[0.04] group-hover:bg-white/10',
            isCollapsedDesktop ? 'mx-auto' : '',
          )}
        >
          <Icon className="h-[19px] w-[19px] shrink-0" active={isItemActive} />
        </span>

        {!isCollapsedDesktop && (
          <>
            <span className="min-w-0 flex-1 truncate text-left text-[13.5px] font-medium leading-5 tracking-[0.005em] transition-transform duration-200 group-hover:translate-x-0.5">
              {item.label}
            </span>
            {item.badge !== undefined && item.badge !== '' && (
              <span
                className={cn(
                  'inline-flex h-5 min-w-[20px] shrink-0 items-center justify-center rounded-full px-1.5 text-[10.5px] font-semibold',
                  isItemActive
                    ? theme.badgeActive
                    : 'bg-white/10 text-slate-200',
                )}
              >
                {item.badge}
              </span>
            )}
            {isItemActive && (item.badge === undefined || item.badge === '') && (
              <span className="h-1.5 w-1.5 rounded-full bg-white/80 animate-pulse shrink-0" />
            )}
          </>
        )}

        {isCollapsedDesktop && (
          <span className="sr-only">{item.label}</span>
        )}
      </>
    );

    const sharedClassName = cn(
      'group relative flex items-center gap-3 rounded-xl transition-all duration-200 outline-none',
      isCollapsedDesktop ? 'h-11 w-11 justify-center px-0 mx-auto' : 'h-10 px-2.5',
      'focus-visible:ring-2 focus-visible:ring-sky-400/70 focus-visible:ring-offset-0',
      isItemActive
        ? 'bg-white/[0.11] text-white'
        : 'text-slate-300 hover:bg-white/[0.07] hover:text-white',
    );

    if (hasLink && item.to) {
      return (
        <NavLink
          key={item.id}
          to={item.to}
          end={item.end}
          title={isCollapsedDesktop ? item.label : undefined}
          onClick={isMobile ? onCloseMobile : undefined}
          className={sharedClassName}
          aria-current={isItemActive ? 'page' : undefined}
        >
          {content}
        </NavLink>
      );
    }

    return (
      <button
        key={item.id}
        type="button"
        title={isCollapsedDesktop ? item.label : undefined}
        onClick={() => {
          item.onClick?.();
          if (isMobile) onCloseMobile();
        }}
        className={sharedClassName}
        aria-current={item.active ? 'page' : undefined}
      >
        {content}
        {!isCollapsedDesktop && <ChevronRight className="h-3.5 w-3.5 shrink-0 text-white/25 opacity-0 transition-opacity group-hover:opacity-100" />}
      </button>
    );
  };

  const content = (isMobile: boolean) => {
    const isCollapsedDesktop = collapsed && !isMobile;

    return (
      <div
        className="relative flex h-full min-h-0 flex-col overflow-hidden text-slate-100"
        style={{ background: theme.gradient }}
      >
        <PortalBgPattern pattern={theme.pattern} color={theme.patternColor} id={`${theme.id}-${isMobile ? 'm' : 'd'}`} />
        <PortalWatermarkSvg glyph={theme.glyph} color={theme.patternColor} />

        {/* Subtle Top Decorative Glow Orb */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-12 -right-12 h-36 w-36 rounded-full opacity-20 blur-2xl"
          style={{ background: theme.patternColor }}
        />

        {/* Brand */}
        <div
          className={cn(
            'relative z-10 flex h-[76px] shrink-0 items-center gap-3 px-4 border-b border-white/[0.08]',
            isCollapsedDesktop ? 'justify-center px-0' : '',
          )}
        >
          <NavLink
            to={homeTo}
            onClick={isMobile ? onCloseMobile : undefined}
            className={cn(
              'group flex min-w-0 items-center gap-3 rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70',
              isCollapsedDesktop ? 'hidden' : '',
            )}
          >
            <span className="relative shrink-0">
              <img
                src="/lovable-uploads/8ea95178-bb37-43e2-ae4d-595e31707954.png"
                alt="Institution Logo"
                className="h-10 w-10 rounded-xl border border-white/20 bg-white object-contain p-1 shadow-sm transition-transform duration-300 group-hover:scale-105"
              />
              <span className={cn('absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-emerald-400 ring-2 animate-pulse', theme.accentRing)} />
            </span>
            {!isCollapsedDesktop && (
              <span className="min-w-0 leading-tight">
                <span className="block truncate text-[13.5px] font-bold tracking-[-0.01em] text-white">
                  <InstitutionName />
                </span>
                <span className={cn('mt-0.5 block truncate text-[10px] font-bold uppercase tracking-[0.14em]', theme.accentText)}>
                  {subtitle}
                </span>
              </span>
            )}
          </NavLink>

          {!isMobile && (
            <button
              type="button"
              onClick={onToggleCollapse}
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className={cn(
                'ml-auto hidden h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-300 transition-colors hover:bg-white/10 hover:text-white lg:flex',
                isCollapsedDesktop ? 'mx-auto ml-0 h-9 w-9 rounded-xl bg-white/[0.06]' : '',
              )}
            >
              {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
            </button>
          )}

          {isMobile && (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Close navigation"
              className="ml-auto flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>
          )}
        </div>

        {/* Sections */}
        <nav
          aria-label="Primary navigation"
          className={cn(
            'sidebar-scroll relative z-10 flex-1 overflow-y-auto pb-4',
            isCollapsedDesktop ? 'px-2.5 pt-2' : 'px-3 pt-2',
          )}
        >
          {sections.map((section) => (
            <div key={section.id} className={cn(isCollapsedDesktop ? 'mb-2' : 'mb-5')}>
              {section.label &&
                (isCollapsedDesktop ? (
                  <div className="mx-auto mb-2 h-px w-7 bg-white/10" />
                ) : (
                  <p className={cn('mb-2 px-2.5 text-[10px] font-bold uppercase tracking-[0.16em]', theme.sectionText)}>
                    {section.label}
                  </p>
                ))}
              <div className="space-y-0.5">{section.items.map((item) => renderItem(item, isMobile))}</div>
            </div>
          ))}
          {user?.role && !['student', 'parent', 'admin', 'super_admin'].includes(user.role) && (
            <div className={cn(isCollapsedDesktop ? 'mb-2' : 'mb-5')}>
              {isCollapsedDesktop ? (
                <div className="mx-auto mb-2 h-px w-7 bg-white/10" />
              ) : (
                <p className={cn('mb-2 px-2.5 text-[10px] font-bold uppercase tracking-[0.16em]', theme.sectionText)}>
                  Staff Services
                </p>
              )}
              <StaffPayrollSelfService
                variant="sidebar"
                collapsed={isCollapsedDesktop}
                onSelect={isMobile ? onCloseMobile : undefined}
              />
            </div>
          )}
        </nav>

        {/* Footer */}
        <div className={cn('relative z-10 shrink-0 border-t border-white/10 bg-black/10', isCollapsedDesktop ? 'p-2.5' : 'p-3')}>
          {isCollapsedDesktop ? (
            <div className="flex flex-col items-center gap-2">
              <div className={cn('flex h-9 w-9 items-center justify-center rounded-full text-[11px] font-semibold', theme.accentBg)}>
                {initials}
              </div>
              <button
                type="button"
                onClick={onLogout}
                title="Sign out"
                aria-label="Sign out"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-rose-500/15 hover:text-rose-300"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <div className="rounded-xl bg-white/[0.05] p-2.5">
              <div className="flex items-center gap-2.5">
                {user?.avatar ? (
                  <img
                    src={user.avatar}
                    alt={user.name}
                    className="h-9 w-9 shrink-0 rounded-full border border-white/15 object-cover"
                  />
                ) : (
                  <div className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold', theme.accentBg)}>
                    {initials}
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[12.5px] font-semibold text-white">{user?.name || 'User'}</p>
                  <p className="truncate text-[10.5px] capitalize text-slate-400">{roleLabel}</p>
                </div>
                <button
                  type="button"
                  onClick={onLogout}
                  title="Sign out"
                  aria-label="Sign out"
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-rose-500/15 hover:text-rose-300"
                >
                  <LogOut className="h-4 w-4" />
                </button>
              </div>
              {footerNote && (
                <p className="mt-2 truncate border-t border-white/[0.07] pt-2 text-[9.5px] font-medium uppercase tracking-[0.12em] text-slate-400">
                  {footerNote}
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <>
      {/* Desktop */}
      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-40 hidden h-screen shrink-0 overflow-hidden transition-[width] duration-300 ease-out lg:flex',
          collapsed ? 'w-[84px]' : 'w-[280px]',
        )}
        aria-label={`${subtitle} sidebar`}
      >
        {content(false)}
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-[70] lg:hidden">
          <div
            className="absolute inset-0 bg-slate-950/55 backdrop-blur-[2px] animate-in fade-in duration-200"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside
            role="dialog"
            aria-modal="true"
            aria-label={`${subtitle} navigation`}
            className="absolute inset-y-0 left-0 flex w-[286px] max-w-[88vw] flex-col overflow-hidden shadow-2xl animate-in slide-in-from-left duration-300"
          >
            {content(true)}
          </aside>
        </div>
      )}
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* Top utility bar                                                            */
/* -------------------------------------------------------------------------- */

interface PortalTopbarProps {
  title: string;
  subtitle?: string;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onOpenMobile: () => void;
  extra?: React.ReactNode;
  showCollapse?: boolean;
}

export function PortalTopbar({
  title,
  subtitle,
  collapsed,
  onToggleCollapse,
  onOpenMobile,
  extra,
  showCollapse = true,
}: PortalTopbarProps) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const initials = (user?.name || 'U')
    .split(' ')
    .filter(Boolean)
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <header className="sticky top-0 z-30 flex h-16 w-full shrink-0 items-center gap-3 border-b border-slate-200/70 bg-white/85 px-4 backdrop-blur-xl sm:px-6 lg:px-7">
      <button
        type="button"
        onClick={onOpenMobile}
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 lg:hidden"
        aria-label="Open navigation"
      >
        <Menu className="h-5 w-5" />
      </button>

      {showCollapse && (
        <button
          type="button"
          onClick={onToggleCollapse}
          className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-xl text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 lg:flex"
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {collapsed ? <PanelLeftOpen className="h-[18px] w-[18px]" /> : <PanelLeftClose className="h-[18px] w-[18px]" />}
        </button>
      )}

      <div className="min-w-0 flex-1">
        <h1 className="truncate text-[15px] font-semibold tracking-[-0.01em] text-slate-900">{title}</h1>
        {subtitle && <p className="truncate text-[11.5px] font-medium text-slate-500">{subtitle}</p>}
      </div>

      <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
        {extra}
        <NotificationCenter />
        <UserSettings />

        <div className="mx-1 hidden h-6 w-px bg-slate-200 sm:block" />

        <button
          type="button"
          onClick={() => navigate('/settings')}
          className="flex items-center gap-2 rounded-xl py-1 pl-1 pr-2 transition-colors hover:bg-slate-100"
          aria-label="Open profile settings"
        >
          {user?.avatar ? (
            <img src={user.avatar} alt={user.name} className="h-8 w-8 rounded-full border border-slate-200 object-cover" />
          ) : (
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#0B2A4A] text-[11px] font-semibold text-white">
              {initials}
            </span>
          )}
          <span className="hidden min-w-0 text-left xl:block">
            <span className="block max-w-[140px] truncate text-[12.5px] font-semibold leading-tight text-slate-900">
              {user?.name || 'User'}
            </span>
            <span className="block max-w-[140px] truncate text-[10.5px] capitalize leading-tight text-slate-500">
              {user?.role?.replace(/_/g, ' ')}
            </span>
          </span>
        </button>

        <button
          type="button"
          onClick={logout}
          title="Sign out"
          aria-label="Sign out"
          className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 transition-colors hover:bg-rose-50 hover:text-rose-600"
        >
          <LogOut className="h-[18px] w-[18px]" />
        </button>
      </div>
    </header>
  );
}

/* -------------------------------------------------------------------------- */
/* Helpers                                                                    */
/* -------------------------------------------------------------------------- */

export function activeLabelForPath(sections: PortalNavSection[], pathname: string): string | undefined {
  let best: { label: string; length: number } | undefined;

  for (const section of sections) {
    for (const item of section.items) {
      if (!item.to) continue;
      const matches =
        pathname === item.to ||
        (!item.end && item.to !== '/admin' && pathname.startsWith(`${item.to}/`));
      if (!matches) continue;
      if (!best || item.to.length > best.length) {
        best = { label: item.label, length: item.to.length };
      }
    }
  }

  return best?.label;
}

export function SidebarUserBadge() {
  return <User className="h-4 w-4" />;
}
