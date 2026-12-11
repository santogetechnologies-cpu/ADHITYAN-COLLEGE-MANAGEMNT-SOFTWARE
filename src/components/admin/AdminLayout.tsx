import { Suspense } from 'react';
import { Outlet } from 'react-router-dom';
import { cn } from '@/lib/utils';
import { PageLoader } from '@/components/PageLoader';
import { ManagementRoute } from '@/components/guards/ManagementRoute';
import { AdminExecutiveNavbar } from './AdminExecutiveNavbar';
import { AdminSidebar } from './navigation/AdminSidebar';
import { AdminSidebarProvider, useAdminSidebar } from '@/context/AdminSidebarContext';

function AdminWorkspace() {
  const { collapsed } = useAdminSidebar();

  return (
    <>
      <AdminSidebar />
      <div
        className={cn(
          'relative z-10 flex min-h-screen w-full min-w-0 flex-col transition-[padding-left] duration-300 ease-out',
          collapsed ? 'lg:pl-[84px]' : 'lg:pl-[280px]',
        )}
      >
        <AdminExecutiveNavbar />
        <main className="w-full min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-8">
          <Suspense fallback={<PageLoader />}>
            <Outlet />
          </Suspense>
        </main>
      </div>
    </>
  );
}

export function AdminLayout() {
  return (
    <ManagementRoute>
      <AdminSidebarProvider>
        <div className="admin-layout-root relative min-h-screen w-full overflow-x-hidden bg-slate-50 font-['Plus_Jakarta_Sans','Inter',sans-serif] text-slate-900">
          {/* Lightweight static pastel mesh gradient background */}
          <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
            <div className="absolute -left-24 -top-32 h-[34rem] w-[34rem] rounded-full bg-emerald-200/35 blur-3xl" />
            <div className="absolute -right-28 top-1/4 h-[36rem] w-[36rem] rounded-full bg-sky-200/40 blur-3xl" />
            <div className="absolute -bottom-36 left-1/3 h-[32rem] w-[32rem] rounded-full bg-purple-200/35 blur-3xl" />
          </div>
          <AdminWorkspace />
        </div>
      </AdminSidebarProvider>
    </ManagementRoute>
  );
}
