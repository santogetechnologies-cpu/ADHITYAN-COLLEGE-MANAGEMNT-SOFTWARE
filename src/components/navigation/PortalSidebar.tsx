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
              'absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-r-full transition-opacity duration-200',
              isItemActive ? 'bg-sky-400 opacity-100' : 'opacity-0',
            )}
          />
        )}

        <span
          className={cn(
            'flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] transition-all duration-200',
            'group-hover:scale-[1.04]',
            isCollapsedDesktop ? 'mx-auto' : '',
          )}
        >
          <Icon className="h-[19px] w-[19px] shrink-0" active={isItemActive} />
        </span>

        {!isCollapsedDesktop && (
          <>
            <span className="min-w-0 flex-1 truncate text-left text-[13.5px] font-medium leading-5 tracking-[0.005em]">
              {item.label}
            </span>
            {item.badge !== undefined && item.badge !== '' && (
              <span
                className={cn(
                  'inline-flex h-5 min-w-[20px] shrink-0 items-center justify-center rounded-full px-1.5 text-[10.5px] font-semibold',
                  isItemActive
                    ? 'bg-sky-400/20 text-sky-100'
                    : 'bg-white/10 text-slate-200',
                )}
              >
                {item.badge}
              </span>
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
      <div className="flex h-full min-h-0 flex-col bg-[linear-gradient(180deg,#0B2340_0%,#0A1F39_52%,#081A30_100%)] text-slate-100">
        {/* Brand */}
        <div
          className={cn(
            'flex h-[76px] shrink-0 items-center gap-3 px-4',
            isCollapsedDesktop ? 'justify-center px-0' : '',
          )}
        >
          <NavLink
            to={homeTo}
            onClick={isMobile ? onCloseMobile : undefined}
            className={cn(
              'flex min-w-0 items-center gap-3 rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70',
              isCollapsedDesktop ? 'hidden' : '',
            )}
          >
            <span className="relative shrink-0">
              <img
                src="/lovable-uploads/8ea95178-bb37-43e2-ae4d-595e31707954.png"
                alt="Adithyan College"
                className="h-10 w-10 rounded-xl border border-white/15 bg-white object-contain p-1 shadow-sm"
              />
              <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-emerald-400 ring-2 ring-[#0B2340]" />
            </span>
            {!isCollapsedDesktop && (
              <span className="min-w-0 leading-tight">
                <span className="block truncate text-[13.5px] font-semibold tracking-[-0.01em] text-white">
                  <InstitutionName />
                </span>
                <span className="mt-0.5 block truncate text-[10.5px] font-semibold uppercase tracking-[0.14em] text-sky-200/65">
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
            'sidebar-scroll flex-1 overflow-y-auto pb-4',
            isCollapsedDesktop ? 'px-2.5 pt-2' : 'px-3 pt-2',
          )}
        >
          {sections.map((section) => (
            <div key={section.id} className={cn(isCollapsedDesktop ? 'mb-2' : 'mb-5')}>
              {section.label &&
                (isCollapsedDesktop ? (
                  <div className="mx-auto mb-2 h-px w-7 bg-white/10" />
                ) : (
                  <p className="mb-2 px-2.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-sky-200/45">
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
                <p className="mb-2 px-2.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-sky-200/45">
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
        <div className={cn('shrink-0 border-t border-white/10', isCollapsedDesktop ? 'p-2.5' : 'p-3')}>
          {isCollapsedDesktop ? (
            <div className="flex flex-col items-center gap-2">
              <div className="flex h-9 w-9 items-center justify-center rounded-full bg-sky-500/15 text-[11px] font-semibold text-sky-100">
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
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-sky-500/20 text-[11px] font-semibold text-sky-50">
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
              <p className="mt-2 truncate border-t border-white/[0.07] pt-2 text-[9.5px] font-medium uppercase tracking-[0.12em] text-slate-500">
                {footerNote}
              </p>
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
