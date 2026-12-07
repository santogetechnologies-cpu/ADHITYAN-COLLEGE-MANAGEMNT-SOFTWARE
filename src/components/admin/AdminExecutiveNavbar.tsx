import React, { useState, useEffect, useMemo } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import {
  ADMIN_SIDEBAR_CATEGORIES,
  isRouteActive,
} from '@/config/adminSidebarNavigation';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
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
} from 'lucide-react';
import { AdminCommandPalette } from './navigation/AdminCommandPalette';
import { AdminNotificationCenter } from './navigation/AdminNotificationCenter';
import { prefetchAdminRoute, prefetchAdminRoutes } from '@/lib/routePrefetch';

export function AdminExecutiveNavbar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchOpen, setSearchOpen] = useState(false);
  const [openCatId, setOpenCatId] = useState<string | null>(null);

  useEffect(() => {
    setOpenCatId(null);
  }, [location.pathname]);

  const getCategoryTabLabel = (catId: string, fullName: string) => {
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
  };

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

  const handleLogout = () => {
    logout();
    navigate('/');
  };

  const canAccess = (roles: string[]) => {
    if (!user) return false;
    if (user.role === 'admin') return true;
    return roles.includes(user.role);
  };

  const accessibleCategories = useMemo(
    () =>
      ADMIN_SIDEBAR_CATEGORIES.map((cat) => ({
        ...cat,
        items: cat.items.filter((item) => canAccess(item.roles)),
      })).filter((cat) => cat.items.length > 0),
    [user]
  );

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

  return (
    <>
      <header className="sticky top-0 z-40 w-full pt-3 sm:pt-4 px-3 sm:px-6">
        <div className="max-w-screen-2xl mx-auto rounded-3xl bg-white/70 backdrop-blur-2xl border border-white/60 shadow-[0_8px_30px_rgb(0,0,0,0.05)]">
          {/* Top Bar */}
          <div className="flex h-16 items-center justify-between gap-3 sm:gap-4 px-4 sm:px-6 border-b border-slate-200/50">
            {/* Left: Logo & Admin Overview Title */}
            <NavLink to="/admin" className="flex items-center gap-3 shrink-0 group">
              <div className="relative">
                <img
                  src="/lovable-uploads/8ea95178-bb37-43e2-ae4d-595e31707954.png"
                  alt="Logo"
                  className="h-9 w-9 object-contain rounded-xl bg-slate-50 p-1 shadow-xs border border-slate-200 group-hover:scale-105 transition-transform"
                />
                <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-emerald-500 ring-2 ring-white" />
              </div>
              <div className="hidden sm:flex flex-col leading-tight">
                <span className="text-sm font-bold text-slate-900 tracking-tight">Admin Overview</span>
                <span className="text-[11px] text-slate-500">Executive Command</span>
              </div>
            </NavLink>

            {/* Center: Command Palette Search Bar */}
            <div className="flex-1 max-w-xl mx-auto">
              <button
                type="button"
                onClick={() => setSearchOpen(true)}
                className="w-full flex items-center justify-between h-10 px-3.5 text-sm text-slate-600 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-2xl transition-all cursor-pointer"
                aria-label="Search modules, students, or commands"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Search className="h-4 w-4 text-slate-400 shrink-0" />
                  <span className="text-xs sm:text-sm truncate text-slate-500">
                    Search modules, students, or commands...
                  </span>
                </div>
                <kbd className="pointer-events-none hidden sm:inline-flex h-5 select-none items-center gap-1 rounded-md border border-slate-200 bg-white px-2 font-mono text-[10px] font-medium text-slate-500 shrink-0">
                  Ctrl+K
                </kbd>
              </button>
            </div>

            {/* Right: System Status: Live, Notifications, Profile */}
            <div className="flex items-center gap-2 shrink-0">
              <div className="hidden md:flex items-center gap-2 px-3 py-1.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-medium">
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-500 opacity-75" />
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
                </span>
                System Status: Live
              </div>

              <AdminNotificationCenter />

              {user?.role === 'admin' && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => navigate('/admin/control-center')}
                  className="hidden lg:inline-flex h-9 px-3 text-xs font-semibold text-slate-700 bg-slate-50 hover:bg-slate-100 hover:text-slate-900 border border-slate-200 rounded-xl gap-1.5"
                  title="Super Admin Control Center"
                >
                  <Shield className="h-4 w-4 text-blue-600 shrink-0" />
                  <span>Control Center</span>
                </Button>
              )}

              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    className="relative h-9 px-1.5 sm:px-2 flex items-center gap-2 rounded-xl text-slate-800 hover:bg-slate-100 transition-colors"
                  >
                    <Avatar className="h-7 w-7 ring-1 ring-slate-200">
                      <AvatarImage src={user?.avatar} alt={user?.name} />
                      <AvatarFallback className="bg-emerald-600 text-white text-xs font-bold">
                        {user?.name?.charAt(0).toUpperCase() || 'A'}
                      </AvatarFallback>
                    </Avatar>
                    <div className="hidden xl:flex flex-col text-left leading-tight">
                      <span className="text-xs font-semibold text-slate-900 truncate max-w-[120px]">
                        {user?.name || 'Administrator'}
                      </span>
                      <span className="text-[11px] text-slate-500 truncate max-w-[120px]">
                        {getRoleDisplayName(user?.role || 'admin')}
                      </span>
                    </div>
                    <ChevronDown className="h-3.5 w-3.5 text-slate-400 hidden sm:block" />
                  </Button>
                </DropdownMenuTrigger>

                <DropdownMenuContent className="w-64 p-2 rounded-2xl shadow-xl border-slate-200 bg-white text-slate-900" align="end" sideOffset={8}>
                  <DropdownMenuLabel className="font-normal p-2.5 bg-slate-50 rounded-xl mb-1">
                    <div className="flex flex-col space-y-1">
                      <p className="text-sm font-bold text-slate-900 leading-none">{user?.name}</p>
                      <p className="text-xs leading-none text-slate-500">{user?.email}</p>
                      <Badge variant="outline" className="w-fit text-xs mt-1.5 font-semibold text-emerald-700 border-emerald-200 bg-emerald-50">
                        {getRoleDisplayName(user?.role || '')}
                      </Badge>
                    </div>
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator className="bg-slate-100" />
                  <DropdownMenuItem onClick={() => navigate('/dashboard')} className="cursor-pointer text-xs rounded-lg py-2 focus:bg-slate-100">
                    <User className="mr-2 h-4 w-4 text-slate-500" />
                    <span>Personal User Dashboard</span>
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => navigate('/admin/settings')} className="cursor-pointer text-xs rounded-lg py-2 focus:bg-slate-100">
                    <Settings className="mr-2 h-4 w-4 text-slate-500" />
                    <span>System Settings &amp; Profile</span>
                  </DropdownMenuItem>
                  {user?.role === 'admin' && (
                    <DropdownMenuItem onClick={() => navigate('/admin/control-center')} className="cursor-pointer text-xs rounded-lg py-2 font-semibold text-blue-600 focus:bg-blue-50">
                      <Shield className="mr-2 h-4 w-4 text-blue-600" />
                      <span>Super Admin Control Center</span>
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuItem onClick={() => navigate('/admin/reports')} className="cursor-pointer text-xs rounded-lg py-2 focus:bg-slate-100">
                    <FileText className="mr-2 h-4 w-4 text-slate-500" />
                    <span>Audit &amp; Compliance Logs</span>
                  </DropdownMenuItem>
                  <DropdownMenuSeparator className="bg-slate-100" />
                  <DropdownMenuItem onClick={handleLogout} className="cursor-pointer text-xs rounded-lg py-2 text-rose-600 focus:text-rose-700 focus:bg-rose-50">
                    <LogOut className="mr-2 h-4 w-4" />
                    <span>Sign Out of Console</span>
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>

          {/* Below Top Nav: Centered Responsive Module Strip */}
          <nav
            aria-label="Admin Top Module Navigation"
            className="w-full px-4 sm:px-6 py-2.5 overflow-x-auto no-scrollbar"
          >
            <div className="mx-auto flex w-fit items-center gap-1.5 sm:gap-2.5">
              {accessibleCategories.map((cat) => {
              const CatIcon = cat.icon;
              const hasActiveChild = cat.items.some((item) => isRouteActive(location.pathname, item.url));
              const isOpen = openCatId === cat.id;

              return (
                <Popover
                  key={cat.id}
                  open={isOpen}
                  onOpenChange={(open) => {
                    if (open) {
                      prefetchAdminRoutes(cat.items.map((item) => item.url));
                    }
                    setOpenCatId((prev) => (open ? cat.id : prev === cat.id ? null : prev));
                  }}
                >
                  <PopoverTrigger asChild>
                    <button
                      type="button"
                      className={`relative h-9 flex items-center gap-2 px-3.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors duration-150 ${
                        hasActiveChild
                          ? 'bg-slate-900 text-white shadow-sm'
                          : isOpen
                            ? 'bg-slate-800 text-white shadow-sm'
                            : 'text-slate-700 hover:text-slate-900 hover:bg-slate-100/80'
                      }`}
                    >
                      <CatIcon className="w-3.5 h-3.5 shrink-0" />
                      <span>{getCategoryTabLabel(cat.id, cat.name)}</span>
                      <ChevronDown className={`w-3 h-3 transition-transform duration-150 ${isOpen ? 'rotate-180' : ''}`} />
                    </button>
                  </PopoverTrigger>

                  <PopoverContent
                    align="start"
                    sideOffset={10}
                    onCloseAutoFocus={(e) => e.preventDefault()}
                    onFocusOutside={(e) => e.preventDefault()}
                    className="w-80 sm:w-96 p-2.5 rounded-2xl border-slate-200 bg-white text-slate-900 shadow-xl z-50"
                  >
                    <div className="px-2.5 py-2 border-b border-slate-100 mb-1.5">
                      <div className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                        {cat.name}
                      </div>
                      <p className="text-[11px] text-slate-500 mt-0.5">{cat.description}</p>
                    </div>
                    <div className="max-h-72 overflow-y-auto space-y-1">
                      {cat.items.map((item) => {
                        const ItemIcon = item.icon;
                        const active = isRouteActive(location.pathname, item.url);
                        return (
                          <NavLink
                            key={item.id}
                            to={item.url}
                            onMouseEnter={() => prefetchAdminRoute(item.url)}
                            onFocus={() => prefetchAdminRoute(item.url)}
                            onClick={(e) => {
                              if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                                e.preventDefault();
                                setOpenCatId(null);
                                navigate(item.url);
                              } else {
                                setOpenCatId(null);
                              }
                            }}
                            className={`flex items-start gap-3 p-2.5 rounded-xl transition-colors ${
                              active
                                ? 'bg-slate-900 text-white shadow-xs'
                                : 'hover:bg-slate-100 text-slate-800 hover:text-slate-900'
                            }`}
                          >
                            <div
                              className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                                active ? 'bg-white/15 text-white' : 'bg-slate-100 text-emerald-600'
                              }`}
                            >
                              <ItemIcon className="w-4 h-4" />
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-semibold truncate">{item.title}</span>
                                {item.badge && (
                                  <Badge variant="outline" className={`text-[10px] h-4 px-1.5 shrink-0 ${active ? 'border-white/30 text-white' : 'border-slate-200 text-slate-600'}`}>
                                    {item.badge}
                                  </Badge>
                                )}
                              </div>
                              <p className={`text-[11px] line-clamp-1 mt-0.5 ${active ? 'text-slate-300' : 'text-slate-500'}`}>
                                {item.description}
                              </p>
                            </div>
                          </NavLink>
                        );
                      })}
                    </div>
                  </PopoverContent>
                </Popover>
              );
            })}
            </div>
          </nav>
        </div>
      </header>

      <AdminCommandPalette open={searchOpen} onOpenChange={setSearchOpen} />
    </>
  );
}
