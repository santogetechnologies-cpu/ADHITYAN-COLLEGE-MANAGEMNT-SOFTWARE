import { Suspense } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { PageLoader } from '@/components/PageLoader';
import { ManagementRoute } from '@/components/guards/ManagementRoute';
import { AdminExecutiveNavbar } from './AdminExecutiveNavbar';
import { AdminContextBreadcrumbs } from './navigation/AdminContextBreadcrumbs';
import { AdminSidebar } from './navigation/AdminSidebar';
import { AdminSidebarProvider } from '@/context/AdminSidebarContext';

export function AdminLayout() {
  const location = useLocation();
  const isOverviewPage = location.pathname === '/admin' || location.pathname === '/admin/';

  return (
    <ManagementRoute>
      <AdminSidebarProvider>
        <div className="min-h-screen flex w-full bg-slate-50/50 dark:bg-background text-foreground overflow-x-hidden admin-layout-root">
          {/* Unified Left ERP Sidebar (independent scrolling) */}
          <AdminSidebar />

          {/* Main Working Area: Non-scrollable on desktop for Overview, responsive natural scroll on mobile/tablet and all other modules */}
          <div className={`flex-1 flex flex-col min-w-0 ${isOverviewPage ? 'min-h-screen lg:h-screen lg:overflow-hidden' : 'min-h-screen overflow-x-hidden'}`}>
            <AdminExecutiveNavbar />
            <AdminContextBreadcrumbs />
            <main className={`flex-1 w-full max-w-screen-2xl mx-auto px-3 sm:px-6 lg:px-8 min-w-0 ${
              isOverviewPage 
                ? 'py-3 sm:py-4 overflow-y-auto lg:overflow-hidden flex flex-col justify-between' 
                : 'py-5 sm:py-6'
            }`}>
              <Suspense fallback={<PageLoader />}><Outlet /></Suspense>
            </main>
          </div>
        </div>
      </AdminSidebarProvider>
    </ManagementRoute>
  );
}
