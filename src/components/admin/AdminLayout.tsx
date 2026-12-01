import { Suspense } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { motion } from 'framer-motion';
import { PageLoader } from '@/components/PageLoader';
import { ManagementRoute } from '@/components/guards/ManagementRoute';
import { AdminExecutiveNavbar } from './AdminExecutiveNavbar';
import { AdminSidebarProvider } from '@/context/AdminSidebarContext';

export function AdminLayout() {
  const location = useLocation();

  return (
    <ManagementRoute>
      <AdminSidebarProvider>
        <div className="min-h-screen flex flex-col w-full bg-slate-50 text-slate-900 overflow-x-hidden admin-layout-root relative font-['Plus_Jakarta_Sans','Inter',sans-serif]">
          {/* Animated Pastel Mesh Gradient Background */}
          <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden z-0">
            <motion.div
              animate={{
                x: [0, 60, -30, 0],
                y: [0, -40, 30, 0],
                scale: [1, 1.12, 0.96, 1],
              }}
              transition={{ duration: 18, repeat: Infinity, ease: 'easeInOut' }}
              className="absolute -top-32 -left-24 h-[34rem] w-[34rem] rounded-full bg-emerald-200/45 blur-3xl"
            />
            <motion.div
              animate={{
                x: [0, -50, 40, 0],
                y: [0, 50, -30, 0],
                scale: [1, 0.94, 1.1, 1],
              }}
              transition={{ duration: 22, repeat: Infinity, ease: 'easeInOut' }}
              className="absolute top-1/4 -right-28 h-[36rem] w-[36rem] rounded-full bg-sky-200/50 blur-3xl"
            />
            <motion.div
              animate={{
                x: [0, 40, -50, 0],
                y: [0, -30, 40, 0],
                scale: [1, 1.08, 0.95, 1],
              }}
              transition={{ duration: 20, repeat: Infinity, ease: 'easeInOut' }}
              className="absolute -bottom-36 left-1/3 h-[32rem] w-[32rem] rounded-full bg-purple-200/45 blur-3xl"
            />
            {/* Subtle tactile noise overlay */}
            <div
              className="absolute inset-0 opacity-[0.035] mix-blend-multiply"
              style={{
                backgroundImage:
                  "url(\"data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E\")",
              }}
            />
          </div>

          <div className="relative z-10 flex flex-col min-h-screen w-full">
            <AdminExecutiveNavbar />
            <main className="flex-1 w-full max-w-screen-2xl mx-auto p-6 min-w-0">
              <Suspense fallback={<PageLoader />}>
                <motion.div
                  key={location.pathname}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.16, ease: 'easeOut' }}
                >
                  <Outlet />
                </motion.div>
              </Suspense>
            </main>
          </div>
        </div>
      </AdminSidebarProvider>
    </ManagementRoute>
  );
}
