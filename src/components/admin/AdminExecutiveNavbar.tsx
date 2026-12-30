import React, { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { useAdminSidebar } from '@/context/AdminSidebarContext';
import { isRouteActive } from '@/config/adminSidebarNavigation';
import { ADMIN_SIDEBAR_CATEGORIES } from '@/config/adminSidebarNavigation';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Search,
  LogOut,
  User,
  Settings,
  FileText,
  Shield,
  ChevronDown,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react';
import { AdminCommandPalette } from './navigation/AdminCommandPalette';
import { AdminNotificationCenter } from './navigation/AdminNotificationCenter';

function categoryLabel(catId: string, fullName: string) {
  switch (catId) {
    case 'executive':
      return 'Executive';
    case 'people':
      return 'People';
    case 'academics':
      return 'Academics';
    case 'finance':
      return 'Financial Governance';
    case 'logistics':
      return 'Logistics & Stores';
    case 'campus_life':
      return 'Campus Life';
    case 'governance':
      return 'Governance';
    default:
      return fullName.split('&')[0].trim();
  }
}

export function AdminExecutiveNavbar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchOpen, setSearchOpen] = useState(false);
  const { collapsed, toggleSidebar, setMobileOpen } = useAdminSidebar();

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  const getRoleDisplayName = (role: string) => {
    switch (role) {
      case 'admin':
        return 'System Administrator';
      case 'principal':
        return 'Executive Principal';
      case 'finance_manager':
        return 'Finance Manager';
      case 'store_manager':
        return 'Central Store Manager';
      case 'transport_driver':
        return 'Transport Officer';
      default:
        return role ? role.replace(/_/g, ' ').replace(/\b\w/g, (l) => l.toUpperCase()) : 'Administrator';
    }
  };

  const activeCategory = ADMIN_SIDEBAR_CATEGORIES.find((category) =>
    category.items.some((item) => isRouteActive(location.pathname, item.url)),
  );

  return (
    <>
      <header className="sticky top-0 z-30 flex h-16 w-full shrink-0 items-center gap-3 border-b border-slate-200/70 bg-white/85 px-4 backdrop-blur-xl sm:px-6 lg:px-7">
        <button
          type="button"
          onClick={() => setMobileOpen(true)}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 lg:hidden"
          aria-label="Open navigation"
        >
          <Menu className="h-5 w-5" />
        </button>

        <button
          type="button"
          onClick={toggleSidebar}
          className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-xl text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 lg:flex"
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          aria-expanded={!collapsed}
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {collapsed ? <PanelLeftOpen className="h-[18px] w-[18px]" /> : <PanelLeftClose className="h-[18px] w-[18px]" />}
        </button>

        <div className="min-w-0">
          <h1 className="truncate text-[15px] font-semibold tracking-[-0.01em] text-slate-900">
            {activeCategory ? categoryLabel(activeCategory.id, activeCategory.name) : 'Executive Overview'}
          </h1>
          <p className="truncate text-[11.5px] font-medium text-slate-500">Admin Command Centre</p>
        </div>

        <div className="mx-auto hidden max-w-md flex-1 md:block">
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            className="flex h-9 w-full items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm text-slate-600 transition-all hover:border-slate-300 hover:bg-slate-100"
            aria-label="Search modules, students, or commands"
          >
            <span className="flex min-w-0 items-center gap-2.5">
              <Search className="h-4 w-4 shrink-0 text-slate-400" />
              <span className="truncate text-xs text-slate-500">Search modules, students, or commands...</span>
            </span>
            <kbd className="pointer-events-none hidden h-5 shrink-0 select-none items-center gap-1 rounded-md border border-slate-200 bg-white px-2 font-mono text-[10px] font-medium text-slate-500 sm:inline-flex">
              Ctrl+K
            </kbd>
          </button>
        </div>

        <div className="ml-auto flex shrink-0 items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 md:hidden"
            aria-label="Search modules"
          >
            <Search className="h-[18px] w-[18px]" />
          </button>

          <div className="hidden items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-700 lg:flex">
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-500 opacity-75" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
            </span>
            Live
          </div>

          <AdminNotificationCenter />

          {user?.role === 'admin' && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => navigate('/admin/control-center')}
              className="hidden h-9 gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 hover:text-slate-900 xl:inline-flex"
              title="Super Admin Control Center"
            >
              <Shield className="h-4 w-4 shrink-0 text-blue-600" />
              <span>Control Center</span>
            </Button>
          )}

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                className="relative flex h-9 items-center gap-2 rounded-xl px-1.5 text-slate-800 transition-colors hover:bg-slate-100 sm:px-2"
              >
                <Avatar className="h-7 w-7 ring-1 ring-slate-200">
                  <AvatarImage src={user?.avatar} alt={user?.name} />
                  <AvatarFallback className="bg-[#0B2A4A] text-xs font-bold text-white">
                    {user?.name?.charAt(0).toUpperCase() || 'A'}
                  </AvatarFallback>
                </Avatar>
                <div className="hidden flex-col text-left leading-tight xl:flex">
                  <span className="max-w-[120px] truncate text-xs font-semibold text-slate-900">
                    {user?.name || 'Administrator'}
                  </span>
                  <span className="max-w-[120px] truncate text-[11px] text-slate-500">
                    {getRoleDisplayName(user?.role || 'admin')}
                  </span>
                </div>
                <ChevronDown className="hidden h-3.5 w-3.5 text-slate-400 sm:block" />
              </Button>
            </DropdownMenuTrigger>

            <DropdownMenuContent className="w-64 rounded-2xl border-slate-200 bg-white p-2 text-slate-900 shadow-xl" align="end" sideOffset={8}>
              <DropdownMenuLabel className="mb-1 rounded-xl bg-slate-50 p-2.5 font-normal">
                <div className="flex flex-col space-y-1">
                  <p className="text-sm font-bold leading-none text-slate-900">{user?.name}</p>
                  <p className="text-xs leading-none text-slate-500">{user?.email}</p>
                  <Badge variant="outline" className="mt-1.5 w-fit border-emerald-200 bg-emerald-50 text-xs font-semibold text-emerald-700">
                    {getRoleDisplayName(user?.role || '')}
                  </Badge>
                </div>
              </DropdownMenuLabel>
              <DropdownMenuSeparator className="bg-slate-100" />
              <DropdownMenuItem onClick={() => navigate('/dashboard')} className="cursor-pointer rounded-lg py-2 text-xs focus:bg-slate-100">
                <User className="mr-2 h-4 w-4 text-slate-500" />
                <span>Personal User Dashboard</span>
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => navigate('/admin/settings')} className="cursor-pointer rounded-lg py-2 text-xs focus:bg-slate-100">
                <Settings className="mr-2 h-4 w-4 text-slate-500" />
                <span>System Settings &amp; Profile</span>
              </DropdownMenuItem>
              {user?.role === 'admin' && (
                <DropdownMenuItem onClick={() => navigate('/admin/control-center')} className="cursor-pointer rounded-lg py-2 text-xs font-semibold text-blue-600 focus:bg-blue-50">
                  <Shield className="mr-2 h-4 w-4 text-blue-600" />
                  <span>Super Admin Control Center</span>
                </DropdownMenuItem>
              )}
              <DropdownMenuItem onClick={() => navigate('/admin/audit-log')} className="cursor-pointer rounded-lg py-2 text-xs focus:bg-slate-100">
                <FileText className="mr-2 h-4 w-4 text-slate-500" />
                <span>Audit &amp; Compliance Logs</span>
              </DropdownMenuItem>
              <DropdownMenuSeparator className="bg-slate-100" />
              <DropdownMenuItem onClick={handleLogout} className="cursor-pointer rounded-lg py-2 text-xs text-rose-600 focus:bg-rose-50 focus:text-rose-700">
                <LogOut className="mr-2 h-4 w-4" />
                <span>Sign Out of Console</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>

      <AdminCommandPalette open={searchOpen} onOpenChange={setSearchOpen} />
    </>
  );
}
