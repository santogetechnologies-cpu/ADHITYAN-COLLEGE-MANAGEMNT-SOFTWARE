import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { useAdminSidebar } from '@/context/AdminSidebarContext';
import { ADMIN_SIDEBAR_CATEGORIES } from '@/config/adminSidebarNavigation';
import { PortalSidebar, type PortalNavSection } from '@/components/navigation/PortalSidebar';
import { iconForPath } from '@/components/navigation/icons';

export function AdminSidebar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { collapsed, toggleSidebar, mobileOpen, setMobileOpen } = useAdminSidebar();

  const canAccess = (roles: string[]) => {
    if (!user) return false;
    if (user.role === 'admin') return true;
    return roles.includes(user.role);
  };

  const sections: PortalNavSection[] = ADMIN_SIDEBAR_CATEGORIES.map((category) => ({
    id: category.id,
    label: category.name,
    items: category.items
      .filter((item) => canAccess(item.roles))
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

  const handleLogout = async () => {
    await logout();
    navigate('/', { replace: true });
  };

  return (
    <PortalSidebar
      sections={sections}
      homeTo="/admin"
      subtitle={user?.role === 'principal' ? 'Principal ERP Console' : 'Admin ERP Console'}
      collapsed={collapsed}
      onToggleCollapse={toggleSidebar}
      mobileOpen={mobileOpen}
      onCloseMobile={() => setMobileOpen(false)}
      onLogout={handleLogout}
      footerNote="Admissions · Academics · Finance · Governance"
    />
  );
}
