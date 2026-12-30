import { Suspense } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { cn } from '@/lib/utils';
import { PageLoader } from '@/components/PageLoader';
import { ManagementRoute } from '@/components/guards/ManagementRoute';
import { PortalSvgBackground, resolvePortalBgVariant } from '@/components/ui/PortalSvgBackground';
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
  const { pathname } = useLocation();
  const bgVariant = resolvePortalBgVariant(pathname === '/admin' ? 'admin' : pathname);

  return (
    <ManagementRoute>
      <AdminSidebarProvider>
        <div className="admin-layout-root relative min-h-screen w-full overflow-x-hidden bg-[#F7F4EE] font-['Plus_Jakarta_Sans','Inter',sans-serif] text-[#0B2340]">
          <PortalSvgBackground variant={bgVariant} />
          <AdminWorkspace />
        </div>
      </AdminSidebarProvider>
    </ManagementRoute>
  );
}
