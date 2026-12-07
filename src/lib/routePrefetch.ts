const prefetched = new Set<string>();

const ROUTE_LOADERS: Record<string, () => Promise<unknown>> = {
  '/admin': () => import('@/components/admin/AdminOverview'),
  '/admin/principal': () => import('@/components/dashboards/PrincipalDashboard'),
  '/admin/control-center': () => import('@/components/admin/superAdmin/SuperAdminControlCenter'),
  '/admin/qa-centre': () => import('@/pages/admin/QATestingCenter'),
  '/admin/users': () => import('@/components/admin/UserManagement'),
  '/admin/admissions': () => import('@/pages/AdmissionManagement'),
  '/admin/student-lifecycle': () => import('@/pages/StudentLifecycle'),
  '/admin/student-leave': () => import('@/pages/StudentLeaveDesk'),
  '/admin/departments': () => import('@/components/admin/DepartmentManagement'),
  '/admin/teachers': () => import('@/components/admin/TeacherAssignments'),
  '/admin/timetable': () => import('@/components/admin/TimetableManagement'),
  '/admin/daily-update': () => import('@/components/teachers/DailyTeachingUpdate'),
  '/admin/create-assignment': () => import('@/pages/teachers/CreateAssignment'),
  '/admin/message-parents': () => import('@/pages/teachers/MessageParents'),
  '/admin/exams': () => import('@/pages/ExamManagement'),
  '/admin/finance': () => import('@/components/dashboards/FinanceManagerDashboard'),
  '/admin/store': () => import('@/components/dashboards/StoreManagerDashboard'),
  '/admin/campus-store': () => import('@/pages/Store'),
  '/admin/transport': () => import('@/components/transport/TransportAdminDesk'),
  '/admin/transport-driver': () => import('@/components/dashboards/TransportDriverDashboard'),
  '/admin/track-bus': () => import('@/pages/TrackSchoolBus'),
  '/admin/receptionist': () => import('@/components/dashboards/ReceptionistDashboard'),
  '/admin/library': () => import('@/pages/LibraryManagement'),
  '/admin/medical': () => import('@/pages/MedicalManagement'),
  '/admin/disciplinary': () => import('@/pages/DisciplinaryManagement'),
  '/admin/events': () => import('@/components/admin/EventsManagement'),
  '/admin/sports': () => import('@/pages/SportsManagement'),
  '/admin/alumni': () => import('@/pages/AlumniManagement'),
  '/admin/certificates': () => import('@/pages/CertificateGeneration'),
  '/admin/achievements': () => import('@/pages/ViewAchievements'),
  '/admin/report-concern': () => import('@/pages/ReportConcern'),
  '/admin/naac': () => import('@/pages/naac/NAACDashboard'),
  '/admin/settings': () => import('@/pages/admin/AdminSettings'),
  '/admin/integrations': () => import('@/pages/Integrations'),
  '/admin/data-centre': () => import('@/pages/DataCentre'),
  '/admin/announcements': () => import('@/pages/Announcements'),
  '/admin/reports': () => import('@/pages/admin/AdminReports'),
  '/admin/analytics': () => import('@/pages/admin/AdminAnalytics'),
  '/admin/audit-log': () => import('@/pages/AuditLogViewer'),
  '/admin/provisioning': () => import('@/components/admin/accountProvisioning/AccountProvisioningWorkspace'),
};

/**
 * Prefetches the lazy-loaded JS chunk for an Admin route once on hover/focus.
 */
export function prefetchAdminRoute(url?: string): void {
  if (!url) return;
  const clean = url.split('?')[0];
  if (prefetched.has(clean)) return;
  const loader = ROUTE_LOADERS[clean];
  if (!loader) return;
  prefetched.add(clean);
  void loader().catch(() => {
    prefetched.delete(clean);
  });
}

/**
 * Prefetches a batch of routes (e.g. when a navigation category menu opens).
 */
export function prefetchAdminRoutes(urls: string[]): void {
  for (const u of urls) {
    prefetchAdminRoute(u);
  }
}
