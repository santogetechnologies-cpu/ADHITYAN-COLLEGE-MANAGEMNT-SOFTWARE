import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { useAdminSidebar } from '@/context/AdminSidebarContext';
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
  Menu,
  PanelLeft,
  LogOut,
  User,
  Settings,
  FileText,
  Shield,
  ChevronDown,
} from 'lucide-react';
import { AdminCommandPalette } from './navigation/AdminCommandPalette';
import { AdminNotificationCenter } from './navigation/AdminNotificationCenter';

export function AdminExecutiveNavbar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { collapsed, toggleSidebar, setMobileOpen } = useAdminSidebar();

  const [searchOpen, setSearchOpen] = useState(false);

  // Global Ctrl+K / Cmd+K keyboard shortcut
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen(prev => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const handleLogout = () => {
    logout();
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
        return role ? role.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase()) : 'Administrator';
    }
  };

  return (
    <>
      <header className="sticky top-0 z-30 w-full border-b border-white/15 bg-[#164E63] text-white shadow-2xs transition-all">
        <div className="w-full max-w-screen-2xl mx-auto px-2 sm:px-4 lg:px-6">
          <div className="flex h-14 sm:h-16 items-center justify-between gap-2 sm:gap-4">

            {/* ========================================================= */}
            {/* 1. LEFT CONTROLS: SIDEBAR TOGGLE ONLY (NO NAVBAR LOGO)    */}
            {/* ========================================================= */}
            <div className="flex items-center gap-1.5 shrink-0">
              {/* Mobile Sidebar Toggle (screens < lg) */}
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setMobileOpen(true)}
                className="lg:hidden h-9 w-9 rounded-xl text-white hover:text-white hover:bg-white/10"
                aria-label="Open Navigation Menu"
              >
                <Menu className="h-5 w-5 text-white" />
              </Button>

              {/* Desktop Sidebar Toggle (screens >= lg) */}
              <Button
                variant="ghost"
                size="icon"
                onClick={toggleSidebar}
                className="hidden lg:flex h-9 w-9 rounded-xl text-white hover:text-white hover:bg-white/10"
                title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
                aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              >
                <PanelLeft className="h-5 w-5 text-white" />
              </Button>
            </div>

            {/* ========================================================= */}
            {/* 2. CENTER: GLOBAL SEARCH BAR                              */}
            {/* ========================================================= */}
            <div className="flex-1 max-w-xl mx-2 sm:mx-4">
              <button
                type="button"
                onClick={() => setSearchOpen(true)}
                className="w-full flex items-center justify-between h-9 px-3 text-sm text-white/90 bg-white/10 hover:bg-white/15 border border-white/20 rounded-xl transition-all shadow-2xs group cursor-pointer"
                aria-label="Search all admin modules"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Search className="h-4 w-4 text-white shrink-0" />
                  <span className="font-normal text-xs sm:text-sm truncate text-white/90">Search all admin modules, workflows & pages...</span>
                </div>
                <kbd className="pointer-events-none hidden sm:inline-flex h-5 select-none items-center gap-1 rounded border border-white/25 bg-white/10 px-2 font-mono text-[10px] font-medium text-white shrink-0">
                  <span>Ctrl</span> K
                </kbd>
              </button>
            </div>

            {/* ========================================================= */}
            {/* 3. RIGHT UTILITY CONTROLS: NOTIFICATIONS, PROFILE        */}
            {/* ========================================================= */}
            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">

              {/* Notifications with Live Indicator */}
              <AdminNotificationCenter />

              {/* Super Admin Control Center Direct Shortcut */}
              {user?.role === 'admin' && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => navigate('/admin/control-center')}
                  className="h-8 sm:h-9 px-2 sm:px-2.5 text-xs font-semibold text-white bg-white/15 hover:bg-white/25 hover:text-white border-white/25 rounded-xl flex items-center gap-1.5 shadow-2xs transition-all"
                  title="Super Admin Control Center"
                >
                  <Shield className="h-4 w-4 text-white shrink-0" />
                  <span className="hidden lg:inline text-xs text-white">Control Center</span>
                </Button>
              )}

              {/* Admin Profile & Account Menu */}
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    className="relative h-8 sm:h-9 px-1 sm:px-2 flex items-center gap-1.5 sm:gap-2 rounded-xl text-white hover:text-white hover:bg-white/10 transition-colors"
                  >
                    <Avatar className="h-7 w-7 ring-1 ring-white/30 shadow-2xs">
                      <AvatarImage src={user?.avatar} alt={user?.name} />
                      <AvatarFallback className="bg-white/20 text-white text-xs font-bold">
                        {user?.name?.charAt(0).toUpperCase() || 'A'}
                      </AvatarFallback>
                    </Avatar>
                    <div className="hidden xl:flex flex-col text-left leading-tight">
                      <span className="text-xs font-bold text-white truncate max-w-[120px]">
                        {user?.name || 'Administrator'}
                      </span>
                      <span className="text-[11px] text-white/80 truncate max-w-[120px]">
                        {getRoleDisplayName(user?.role || 'admin')}
                      </span>
                    </div>
                    <ChevronDown className="h-3.5 w-3.5 text-white hidden sm:block" />
                  </Button>
                </DropdownMenuTrigger>

                <DropdownMenuContent className="w-64 p-2 rounded-2xl shadow-2xl border-slate-200 dark:border-slate-800" align="end" sideOffset={8}>
                  <DropdownMenuLabel className="font-normal p-2.5 bg-slate-50 dark:bg-slate-900 rounded-xl mb-1">
                    <div className="flex flex-col space-y-1">
                      <p className="text-sm font-bold text-slate-900 dark:text-slate-100 leading-none">{user?.name}</p>
                      <p className="text-xs leading-none text-slate-400">{user?.email}</p>
                      <Badge variant="outline" className="w-fit text-xs mt-1.5 font-semibold text-blue-700 dark:text-blue-300 border-blue-200 bg-blue-50 dark:bg-blue-950/40">
                        {getRoleDisplayName(user?.role || '')}
                      </Badge>
                    </div>
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />

                  <DropdownMenuItem onClick={() => navigate('/dashboard')} className="cursor-pointer text-xs rounded-lg py-2">
                    <User className="mr-2 h-4 w-4 text-slate-400" />
                    <span>Personal User Dashboard</span>
                  </DropdownMenuItem>

                  <DropdownMenuItem onClick={() => navigate('/admin/settings')} className="cursor-pointer text-xs rounded-lg py-2">
                    <Settings className="mr-2 h-4 w-4 text-slate-400" />
                    <span>System Settings & Profile</span>
                  </DropdownMenuItem>

                  {user?.role === 'admin' && (
                    <DropdownMenuItem 
                      onClick={() => navigate('/admin/control-center')} 
                      className="cursor-pointer text-xs rounded-lg py-2 font-semibold text-indigo-700 bg-indigo-50/60 hover:bg-indigo-100/80"
                    >
                      <Shield className="mr-2 h-4 w-4 text-indigo-600" />
                      <span>Super Admin Control Center</span>
                    </DropdownMenuItem>
                  )}

                  <DropdownMenuItem onClick={() => navigate('/admin/reports')} className="cursor-pointer text-xs rounded-lg py-2">
                    <FileText className="mr-2 h-4 w-4 text-slate-400" />
                    <span>Audit & Compliance Logs</span>
                  </DropdownMenuItem>

                  <DropdownMenuSeparator />

                  <DropdownMenuItem onClick={handleLogout} className="cursor-pointer text-xs rounded-lg py-2 text-rose-600 focus:text-rose-600 focus:bg-rose-50 dark:focus:bg-rose-950/40">
                    <LogOut className="mr-2 h-4 w-4" />
                    <span>Sign Out of Console</span>
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>

            </div>
          </div>
        </div>
      </header>

      {/* Global Command Palette Dialog */}
      <AdminCommandPalette open={searchOpen} onOpenChange={setSearchOpen} />
    </>
  );
}
