import { Suspense } from 'react';
import { Outlet, NavLink } from 'react-router-dom';
import { PageLoader } from '@/components/PageLoader';
import { SidebarProvider } from '@/components/ui/sidebar';
import { NAACProvider } from '@/context/NAACContext';
import { ProtectedRoute } from '@/components/guards/ProtectedRoute';
import { useAuth } from '@/context/AuthContext';
import { AdminSidebarProvider, useAdminSidebar } from '@/context/AdminSidebarContext';
import { AdminExecutiveNavbar } from '@/components/admin/AdminExecutiveNavbar';
import { AdminSidebar } from '@/components/admin/navigation/AdminSidebar';
import { cn } from '@/lib/utils';
import { NAACNavigation } from './NAACNavigation';
import { NAACHeader } from './NAACHeader';

const NAAC_INLINE_TABS = [
  { label: 'Overview', to: '/admin/naac', end: true },
  { label: 'C1 Curricular', to: '/admin/naac/criterion-1' },
  { label: 'C2 Teaching', to: '/admin/naac/criterion-2' },
  { label: 'C3 Research', to: '/admin/naac/criterion-3' },
  { label: 'C4 Infra', to: '/admin/naac/criterion-4' },
  { label: 'C5 Support', to: '/admin/naac/criterion-5' },
  { label: 'C6 Governance', to: '/admin/naac/criterion-6' },
  { label: 'C7 Values', to: '/admin/naac/criterion-7' },
  { label: 'Repository', to: '/admin/naac/repository' },
  { label: 'Reports', to: '/admin/naac/reports' },
  { label: 'Settings', to: '/admin/naac/settings' },
];

function NAACAdminWorkspace() {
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
        <main className="w-full min-w-0 flex-1 space-y-6 px-4 py-6 sm:px-6 lg:px-8">
          <nav
            aria-label="NAAC Criterion Tabs"
            className="no-scrollbar flex items-center gap-1.5 overflow-x-auto rounded-2xl border border-slate-200/60 bg-white/80 p-2 shadow-[0_8px_30px_rgb(0,0,0,0.04)] backdrop-blur-xl"
          >
            {NAAC_INLINE_TABS.map((tab) => (
              <NavLink
                key={tab.to}
                to={tab.to}
                end={tab.end}
                className={({ isActive }) =>
                  `whitespace-nowrap rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors ${
                    isActive
                      ? 'bg-slate-900 text-white shadow-xs'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`
                }
              >
                {tab.label}
              </NavLink>
            ))}
          </nav>
          <Suspense fallback={<PageLoader />}>
            <Outlet />
          </Suspense>
        </main>
      </div>
    </>
  );
}

export function NAACLayout() {
  const { user } = useAuth();
  const isAdminOrPrincipal = user?.role === 'admin' || user?.role === 'principal';

  if (isAdminOrPrincipal) {
    return (
      <ProtectedRoute allowedRoles={['admin', 'principal', 'naac_coordinator', 'hod', 'teacher']}>
        <AdminSidebarProvider>
          <NAACProvider>
            <div className="admin-layout-root relative min-h-screen w-full overflow-x-hidden bg-slate-50 font-['Plus_Jakarta_Sans','Inter',sans-serif] text-slate-900">
              <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
                <div className="absolute -left-24 -top-32 h-[34rem] w-[34rem] rounded-full bg-emerald-200/35 blur-3xl" />
                <div className="absolute -right-28 top-1/4 h-[36rem] w-[36rem] rounded-full bg-sky-200/40 blur-3xl" />
                <div className="absolute -bottom-36 left-1/3 h-[32rem] w-[32rem] rounded-full bg-purple-200/35 blur-3xl" />
              </div>
              <NAACAdminWorkspace />
            </div>
          </NAACProvider>
        </AdminSidebarProvider>
      </ProtectedRoute>
    );
  }

  return (
    <ProtectedRoute allowedRoles={['admin', 'principal', 'naac_coordinator', 'hod', 'teacher']}>
      <NAACProvider>
        <div className="min-h-screen bg-background">
          <SidebarProvider
            style={
              {
                '--sidebar-width': '19rem',
                '--sidebar-width-icon': '3.5rem',
              } as React.CSSProperties
            }
          >
            <div className="flex min-h-screen w-full">
              <NAACNavigation />
              <main className="flex min-w-0 flex-1 flex-col overflow-x-hidden">
                <NAACHeader />
                <div className="mx-auto w-full max-w-[1600px] flex-1 p-4 sm:p-6">
                  <Suspense fallback={<PageLoader />}>
                    <Outlet />
                  </Suspense>
                </div>
              </main>
            </div>
          </SidebarProvider>
        </div>
      </NAACProvider>
    </ProtectedRoute>
  );
}
