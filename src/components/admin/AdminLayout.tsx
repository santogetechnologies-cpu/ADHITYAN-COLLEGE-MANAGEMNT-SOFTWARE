import { Suspense } from 'react';
import { Outlet } from 'react-router-dom';
import { PageLoader } from '@/components/PageLoader';
import { ManagementRoute } from '@/components/guards/ManagementRoute';
import { AdminExecutiveNavbar } from './AdminExecutiveNavbar';
import { AdminSidebarProvider } from '@/context/AdminSidebarContext';

export function AdminLayout() {
  return (
    <ManagementRoute>
      <AdminSidebarProvider>
        <div className="min-h-screen flex flex-col w-full bg-slate-50 text-slate-900 overflow-x-hidden admin-layout-root relative font-['Plus_Jakarta_Sans','Inter',sans-serif]">
          {/* Lightweight Static Pastel Mesh Gradient Background */}
          <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden z-0">
            <div className="absolute -top-32 -left-24 h-[34rem] w-[34rem] rounded-full bg-emerald-200/35 blur-3xl" />
            <div className="absolute top-1/4 -right-28 h-[36rem] w-[36rem] rounded-full bg-sky-200/40 blur-3xl" />
            <div className="absolute -bottom-36 left-1/3 h-[32rem] w-[32rem] rounded-full bg-purple-200/35 blur-3xl" />
          </div>

          <div className="relative z-10 flex flex-col min-h-screen w-full">
            <AdminExecutiveNavbar />
            <main className="flex-1 w-full max-w-screen-2xl mx-auto p-6 min-w-0">
              <Suspense fallback={<PageLoader />}>
                <Outlet />
              </Suspense>
            </main>
          </div>
        </div>
      </AdminSidebarProvider>
    </ManagementRoute>
  );
}
