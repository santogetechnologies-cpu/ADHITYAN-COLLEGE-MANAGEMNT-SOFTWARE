import { Suspense } from 'react';
import { Outlet, NavLink } from 'react-router-dom';
import { PageLoader } from '@/components/PageLoader';
import { SidebarProvider } from '@/components/ui/sidebar';
import { NAACProvider } from '@/context/NAACContext';
import { ProtectedRoute } from '@/components/guards/ProtectedRoute';
import { useAuth } from '@/context/AuthContext';
import { AdminSidebarProvider } from '@/context/AdminSidebarContext';
import { AdminExecutiveNavbar } from '@/components/admin/AdminExecutiveNavbar';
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

export function NAACLayout() {
  const { user } = useAuth();
  const isAdminOrPrincipal = user?.role === 'admin' || user?.role === 'principal';

  if (isAdminOrPrincipal) {
    return (
      <ProtectedRoute allowedRoles={['admin', 'principal', 'naac_coordinator', 'hod', 'teacher']}>
        <AdminSidebarProvider>
          <NAACProvider>
            <div className="min-h-screen flex flex-col w-full bg-slate-50 text-slate-900 overflow-x-hidden admin-layout-root relative font-['Plus_Jakarta_Sans','Inter',sans-serif]">
              <AdminExecutiveNavbar />
              <main className="flex-1 w-full max-w-screen-2xl mx-auto p-6 min-w-0 space-y-6">
                <nav
                  aria-label="NAAC Criterion Tabs"
                  className="flex items-center gap-1.5 overflow-x-auto no-scrollbar rounded-2xl bg-white/80 backdrop-blur-xl border border-slate-200/60 p-2 shadow-[0_8px_30px_rgb(0,0,0,0.04)]"
                >
                  {NAAC_INLINE_TABS.map((tab) => (
                    <NavLink
                      key={tab.to}
                      to={tab.to}
                      end={tab.end}
                      className={({ isActive }) =>
                        `px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors ${
                          isActive
                            ? 'bg-slate-900 text-white shadow-xs'
                            : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                        }`
                      }
                    >
                      {tab.label}
                    </NavLink>
                  ))}
                </nav>
                <Suspense fallback={<PageLoader />}><Outlet /></Suspense>
              </main>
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
              <main className="flex-1 flex flex-col min-w-0 overflow-x-hidden">
                <NAACHeader />
                <div className="flex-1 w-full max-w-[1600px] mx-auto p-4 sm:p-6">
                  <Suspense fallback={<PageLoader />}><Outlet /></Suspense>
                </div>
              </main>
            </div>
          </SidebarProvider>
        </div>
      </NAACProvider>
    </ProtectedRoute>
  );
}