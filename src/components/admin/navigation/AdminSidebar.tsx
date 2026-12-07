import React, { useState, useEffect } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { useAdminSidebar } from '@/context/AdminSidebarContext';
import {
  ADMIN_SIDEBAR_CATEGORIES,
  isRouteActive,
} from '@/config/adminSidebarNavigation';
import { prefetchAdminRoute } from '@/lib/routePrefetch';
import { InstitutionName } from '@/lib/institution';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import {
  ChevronDown,
  PanelLeftClose,
  PanelLeftOpen,
  X,
} from 'lucide-react';

export function AdminSidebar() {
  const { user } = useAuth();
  const location = useLocation();
  const { collapsed, toggleSidebar, mobileOpen, setMobileOpen } = useAdminSidebar();

  // Keep all sidebar categories expanded by default on page load, but allow users to collapse and expand each category manually
  const [openCategoryIds, setOpenCategoryIds] = useState<Set<string>>(() => {
    return new Set(ADMIN_SIDEBAR_CATEGORIES.map(cat => cat.id));
  });

  const toggleCategory = (catId: string) => {
    setOpenCategoryIds(prev => {
      const next = new Set(prev);
      if (next.has(catId)) {
        next.delete(catId);
      } else {
        next.add(catId);
      }
      return next;
    });
  };

  // Permission check
  const canAccess = (roles: string[]) => {
    if (!user) return false;
    if (user.role === 'admin') return true;
    return roles.includes(user.role);
  };

  // Accessible categories
  const accessibleCategories = ADMIN_SIDEBAR_CATEGORIES.map(cat => ({
    ...cat,
    items: cat.items.filter(item => canAccess(item.roles)),
  })).filter(cat => cat.items.length > 0);

  // Render Sidebar Navigation Content
  const renderNavContent = (isMobile = false) => {
    return (
      <div className="relative flex flex-col h-full overflow-hidden select-none bg-[#164E63] text-white">
        {/* ========================================================= */}
        {/* SIDEBAR TOP LOGO & INSTITUTION BRAND                     */}
        {/* (The college logo is exclusively here at sidebar top)    */}
        {/* ========================================================= */}
        <div className="h-16 shrink-0 relative flex items-center justify-between px-3.5 border-b border-white/15 bg-[#164E63] z-10">
          <NavLink
            to="/admin"
            onClick={() => isMobile && setMobileOpen(false)}
            className="flex items-center gap-2.5 min-w-0 group"
          >
            <div className="relative">
              <img
                src="/lovable-uploads/8ea95178-bb37-43e2-ae4d-595e31707954.png"
                alt="Logo"
                className="h-9 w-9 object-contain rounded-xl bg-white p-1 shadow-md border border-white/25 shrink-0 group-hover:scale-105 transition-all duration-300"
              />
              <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-emerald-400 ring-2 ring-[#164E63]" />
            </div>
            {(!collapsed || isMobile) && (
              <div className="flex flex-col min-w-0">
                <span className="text-sm font-bold text-white tracking-tight truncate transition-colors">
                  <InstitutionName />
                </span>
                <span className="text-[10px] font-bold tracking-wider uppercase text-white/80">
                  Admin ERP Console
                </span>
              </div>
            )}
          </NavLink>

          {!isMobile && (
            <Button
              variant="ghost"
              size="icon"
              onClick={toggleSidebar}
              className="h-8 w-8 text-white hover:text-white hover:bg-white/10 border border-transparent rounded-lg transition-all duration-200"
              title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            >
              {collapsed ? <PanelLeftOpen className="h-4 w-4 text-white" /> : <PanelLeftClose className="h-4 w-4 text-white" />}
            </Button>
          )}

          {isMobile && (
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setMobileOpen(false)}
              className="h-8 w-8 text-white hover:text-white hover:bg-white/10 rounded-lg transition-colors"
            >
              <X className="h-5 w-5 text-white" />
            </Button>
          )}
        </div>

        {/* Navigation Accordion: All categories expanded by default, smooth independent scrolling */}
        <div className="flex-1 overflow-y-auto overscroll-contain p-2 flex flex-col justify-between relative z-10 scrollbar-thin scrollbar-thumb-white/20 hover:scrollbar-thumb-white/30">
          <div className="space-y-1 pb-3">
            {accessibleCategories.map(category => {
              const CatIcon = category.icon;
              const isOpen = openCategoryIds.has(category.id);
              const hasActiveChild = category.items.some(item => isRouteActive(location.pathname, item.url));

              // In desktop collapsed mode: show compact icon groups with glowing tooltip
              if (collapsed && !isMobile) {
                return (
                  <div key={category.id} className="space-y-1 py-1 border-b border-white/15 last:border-b-0">
                    {category.items.map(item => {
                      const ItemIcon = item.icon;
                      const active = isRouteActive(location.pathname, item.url);

                      return (
                        <Tooltip key={item.id} delayDuration={150}>
                          <TooltipTrigger asChild>
                            <NavLink
                              to={item.url}
                              className={`relative flex items-center justify-center h-9 w-9 mx-auto rounded-xl transition-all duration-200 ${
                                active
                                  ? 'bg-white/20 text-white ring-1 ring-white/40 scale-105'
                                  : 'text-white/85 hover:bg-white/10 hover:text-white hover:scale-105'
                              }`}
                            >
                              <ItemIcon className="h-4 w-4 shrink-0 text-white" />
                              {active && (
                                <span className="absolute -left-1 top-2 bottom-2 w-1 rounded-r-full bg-white" />
                              )}
                            </NavLink>
                          </TooltipTrigger>
                          <TooltipContent side="right" className="text-xs p-2.5 max-w-xs bg-[#164E63] text-white border-white/20 shadow-lg">
                            <p className="font-semibold text-sm text-white">{item.title}</p>
                            <p className="text-xs text-white/85 mt-0.5">{item.description}</p>
                          </TooltipContent>
                        </Tooltip>
                      );
                    })}
                  </div>
                );
              }

              // In expanded mode or mobile
              return (
                <div key={category.id} className="space-y-0.5">
                  {/* Category Header with Visually Prominent Styling & Smooth Hover */}
                  <button
                    type="button"
                    onClick={() => toggleCategory(category.id)}
                    className={`w-full group flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-bold uppercase tracking-wider transition-all duration-200 ${
                      isOpen
                        ? 'bg-white/15 text-white border border-white/25'
                        : hasActiveChild
                        ? 'bg-white/10 text-white border border-white/20 hover:bg-white/15'
                        : 'text-white/90 hover:text-white hover:bg-white/10 border border-transparent hover:border-white/15'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <div className={`p-1 rounded-md transition-all duration-200 ${
                        isOpen || hasActiveChild
                          ? 'bg-white/20 text-white'
                          : 'bg-white/10 text-white group-hover:bg-white/20'
                      }`}>
                        <CatIcon className="h-3.5 w-3.5 shrink-0 text-white" />
                      </div>
                      <span className="truncate text-white">{category.name}</span>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="text-[10px] font-semibold px-1.5 py-0.2 rounded-full border transition-colors bg-white/15 text-white border-white/25">
                        {category.items.length}
                      </span>
                      <ChevronDown
                        className={`h-3.5 w-3.5 text-white transition-transform duration-300 ease-out ${
                          isOpen ? 'rotate-0' : '-rotate-90'
                        }`}
                      />
                    </div>
                  </button>

                  {/* Active Category Items with Smooth Accordion Expand & Glowing Highlights */}
                  <div
                    className={`grid transition-all duration-300 ease-in-out ${
                      isOpen ? 'grid-rows-[1fr] opacity-100 mt-1 mb-1' : 'grid-rows-[0fr] opacity-0'
                    }`}
                  >
                    <div className="overflow-hidden">
                      <div className="space-y-0.5 pl-2.5 ml-3 border-l-2 border-white/25">
                        {category.items.map(item => {
                          const ItemIcon = item.icon;
                          const active = isRouteActive(location.pathname, item.url);

                          return (
                            <NavLink
                              key={item.id}
                              to={item.url}
                              onMouseEnter={() => prefetchAdminRoute(item.url)}
                              onFocus={() => prefetchAdminRoute(item.url)}
                              onClick={() => isMobile && setMobileOpen(false)}
                              className={`relative group flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs sm:text-[13px] transition-all duration-150 ${
                                active
                                  ? 'bg-white/20 text-white font-semibold ring-1 ring-white/35'
                                  : 'text-white/90 hover:bg-white/10 hover:text-white font-medium border border-transparent'
                              }`}
                            >
                              {/* Left Accent Bar for Active Item */}
                              {active && (
                                <span className="absolute left-0 top-1.5 bottom-1.5 w-1 rounded-r-full bg-white" />
                              )}

                              <div className="flex items-center gap-2 min-w-0">
                                <ItemIcon
                                  className="h-3.5 w-3.5 shrink-0 text-white transition-transform duration-150 group-hover:scale-110"
                                />
                                <span className="truncate text-white">{item.shortTitle}</span>
                              </div>

                              {item.badge && (
                                <Badge
                                  variant={active ? 'secondary' : 'outline'}
                                  className="text-[10px] px-1.5 py-0.2 h-4 shrink-0 font-medium bg-white/20 text-white border-white/25"
                                >
                                  {item.badge}
                                </Badge>
                              )}
                            </NavLink>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Footer Status Indicator */}
          {(!collapsed || isMobile) && (
            <div className="p-2 pt-2.5 border-t border-white/15 text-[11px] text-white flex items-center justify-between bg-[#164E63] rounded-lg ring-1 ring-white/15">
              <span className="flex items-center gap-2">
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400" />
                </span>
                <span className="font-medium text-white">Live ERP Console</span>
              </span>
              <span className="text-white font-mono text-[10px] bg-white/15 px-1.5 py-0.5 rounded border border-white/20">
                v2.6.4
              </span>
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <>
      {/* 1. Desktop Spacer to reserve exact column width in layout */}
      <div
        className={`hidden lg:block shrink-0 transition-all duration-300 ease-in-out ${
          collapsed ? 'w-[72px]' : 'w-[270px]'
        }`}
        aria-hidden="true"
      />

      {/* 2. Desktop Fixed/Sticky Sidebar: Locked to viewport (top-0 left-0), NEVER scrolls when main page scrolls */}
      <aside
        className={`hidden lg:flex flex-col h-screen fixed top-0 left-0 z-30 shrink-0 border-r border-white/15 bg-[#164E63] shadow-[4px_0_30px_rgba(0,0,0,0.2)] transition-all duration-300 ease-in-out overflow-hidden ${
          collapsed ? 'w-[72px]' : 'w-[270px]'
        }`}
      >
        {renderNavContent(false)}
      </aside>

      {/* 3. Tablet / Mobile Slide-Out Drawer */}
      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent side="left" className="w-[85vw] max-w-[320px] p-0 flex flex-col h-full bg-[#164E63] text-white border-r border-white/15 overflow-hidden">
          <SheetHeader className="sr-only">
            <SheetTitle>Admin ERP Navigation</SheetTitle>
          </SheetHeader>
          {renderNavContent(true)}
        </SheetContent>
      </Sheet>
    </>
  );
}
