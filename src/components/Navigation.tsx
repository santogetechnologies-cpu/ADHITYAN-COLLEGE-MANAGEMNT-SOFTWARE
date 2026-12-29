import React, { useMemo } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { ROLE_CONFIGS, type RoleNavItem } from '@/config/roles';
import { ADMIN_SIDEBAR_CATEGORIES } from '@/config/adminSidebarNavigation';
import { cn } from '@/lib/utils';
import { PortalSvgBackground, resolvePortalBgVariant } from '@/components/ui/PortalSvgBackground';
import { iconForPath, type SidebarIconProps } from '@/components/navigation/icons';
import {
  PortalSidebar,
  PortalTopbar,
  activeLabelForPath,
  usePortalSidebarState,
  type PortalNavSection,
} from '@/components/navigation/PortalSidebar';

interface NavigationProps {
  children?: React.ReactNode;
  className?: string;
  contentClassName?: string;
  /** Retained for backwards compatibility with existing page callers. */
  showBackButton?: boolean;
  backUrl?: string;
  backLabel?: string;
  title?: string;
  /** When true the page is embedded inside another shell and should render bare content. */
  bare?: boolean;
}

function sectionKeyForPath(path: string): { id: string; label: string } {
  if (path.startsWith('/teachers') || path.startsWith('/exam-management') || path.startsWith('/library-management')) {
    return { id: 'academics', label: 'Academics' };
  }
  if (path.startsWith('/finance') || path.startsWith('/accounts')) {
    return { id: 'finance', label: 'Finance' };
  }
  if (
    path.startsWith('/admin') ||
    path.startsWith('/admission-management') ||
    path.startsWith('/account-provisioning') ||
    path.startsWith('/data-centre')
  ) {
    return { id: 'administration', label: 'Administration' };
  }
  if (
    path.startsWith('/track-bus') ||
    path === '/store' ||
    path.startsWith('/achievements') ||
    path.startsWith('/report-concern') ||
    path.startsWith('/message-teacher')
  ) {
    return { id: 'campus', label: 'Campus & Support' };
  }
  return { id: 'workspace', label: 'Workspace' };
}

function groupRoleNavItems(items: RoleNavItem[], home: string): PortalNavSection[] {
  const order = ['workspace', 'academics', 'administration', 'finance', 'campus'];
  const labels: Record<string, string> = {
    workspace: 'Workspace',
    academics: 'Academics',
    administration: 'Administration',
    finance: 'Finance',
    campus: 'Campus & Support',
  };

  const grouped = new Map<string, RoleNavItem[]>();
  items.forEach((item, index) => {
    const group = index === 0 || item.path === home ? 'workspace' : sectionKeyForPath(item.path).id;
    if (!grouped.has(group)) grouped.set(group, []);
    grouped.get(group)!.push(item);
  });

  return order
    .filter((key) => (grouped.get(key)?.length ?? 0) > 0)
    .map((key) => ({
      id: key,
      label: labels[key],
      items: (grouped.get(key) || []).map((item) => ({
        id: `${key}-${item.path}`,
        label: item.label,
        to: item.path,
        icon: iconForPath(item.path, item.label),
        end: item.path === '/admin' || item.path === '/dashboard',
      })),
    }));
}

function adminSectionsForRole(role: string): PortalNavSection[] {
  return ADMIN_SIDEBAR_CATEGORIES.map((category) => ({
    id: category.id,
    label: category.name,
    items: category.items
      .filter((item) => role === 'admin' || item.roles.includes(role))
      .map((item) => ({
        id: item.id,
        label: item.title,
        to: item.url,
        icon: iconForPath(item.url, item.title),
        badge: item.badge,
        description: item.description,
        end: item.url === '/admin',
      })),
  })).filter((section) => section.items.length > 0);
}

function humanizePath(pathname: string): string | undefined {
  const segment = pathname.split('/').filter(Boolean).pop();
  if (!segment) return undefined;
  return segment
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

export function Navigation({
  children,
  className,
  contentClassName,
  title,
  bare = false,
}: NavigationProps) {
  const { user, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const { collapsed, toggleCollapsed } = usePortalSidebarState();
  const [mobileOpen, setMobileOpen] = React.useState(false);

  const role = user?.role || 'student';
  const roleConfig = ROLE_CONFIGS[role];
  const home = roleConfig?.home || '/dashboard';

  const sections = useMemo<PortalNavSection[]>(() => {
    if (!user) return [];
    if (user.role === 'admin' || user.role === 'principal') {
      return adminSectionsForRole(user.role);
    }
    const items = roleConfig?.navItems || [];
    return groupRoleNavItems(items, home);
  }, [user, roleConfig, home]);

  if (bare) return <>{children}</>;
  if (!user) return null;

  // The unified /admin workspace and NAAC admin workspace own their layout.
  // Render only page content there so the page does not get a nested sidebar.
  if (location.pathname.startsWith('/admin')) {
    return <>{children}</>;
  }

  const handleLogout = async () => {
    await logout();
    navigate('/', { replace: true });
  };

  const currentLabel =
    title ||
    activeLabelForPath(sections, location.pathname) ||
    humanizePath(location.pathname) ||
    roleConfig?.label ||
    'Portal';

  const subtitle = roleConfig?.label
    ? `${roleConfig.label} Workspace`
    : 'College Management ERP';

  const bgVariant = resolvePortalBgVariant(`${user?.role || ''} ${roleConfig?.label || ''} ${location.pathname}`);

  return (
    <div className={cn('relative min-h-screen w-full overflow-x-hidden bg-[#fffaf2]', className)}>
      <PortalSvgBackground variant={bgVariant} />
      <PortalSidebar
        sections={sections}
        homeTo={home}
        subtitle={subtitle}
        collapsed={collapsed}
        onToggleCollapse={toggleCollapsed}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
        onLogout={handleLogout}
      />

      <div
        className={cn(
          'relative z-10 flex min-h-screen min-w-0 flex-col transition-[padding-left] duration-300 ease-out',
          collapsed ? 'lg:pl-[84px]' : 'lg:pl-[280px]',
        )}
      >
        <PortalTopbar
          title={currentLabel}
          subtitle={roleConfig?.label}
          collapsed={collapsed}
          onToggleCollapse={toggleCollapsed}
          onOpenMobile={() => setMobileOpen(true)}
        />
        <div className={cn('min-w-0 flex-1', contentClassName)}>{children}</div>
      </div>
    </div>
  );
}

export default Navigation;

export type { SidebarIconProps };
