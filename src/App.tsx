import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClientProvider } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import { BrowserRouter, Routes, Route, Navigate, useLocation } from "react-router-dom";
import { AuthProvider } from "@/context/AuthContext";
import { PresenceProvider } from "@/context/PresenceContext";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { ProtectedRoute } from "@/components/guards/ProtectedRoute";
import { NAACLayout } from "@/components/naac/NAACLayout";
import { AdminLayout } from "@/components/admin/AdminLayout";
import Index from "./pages/Index";
import NotFound from "./pages/NotFound";
import { DialogHost } from '@/lib/dialogs';
import { useAuth } from '@/context/AuthContext';
import { CollegeProvider } from '@/context/CollegeContext';
import { VisualCustomizerProvider } from '@/context/VisualCustomizerContext';
import { Suspense, type ReactNode } from 'react';
import { lazyWithRetry } from '@/lib/lazyWithRetry';
import { PageLoader } from '@/components/PageLoader';
import { AppSafetyNet } from '@/components/AppSafetyNet';
import { Navigation } from '@/components/Navigation';

// Each screen is downloaded the first time it is opened, so the app starts fast.
const AdminReports = lazyWithRetry(() => import('@/pages/admin/AdminReports'));
const AdminAnalytics = lazyWithRetry(() => import('@/pages/admin/AdminAnalytics'));
const AdminSettings = lazyWithRetry(() => import('@/pages/admin/AdminSettings'));
const ProfileSettingsPage = lazyWithRetry(() => import('@/pages/ProfileSettingsPage'));
const AdminOverview = lazyWithRetry(() => import('@/components/admin/AdminOverview'));
const PrincipalDashboard = lazyWithRetry(() => import('@/components/dashboards/PrincipalDashboard'));
const HODDashboard = lazyWithRetry(() => import('@/components/dashboards/HODDashboard'));
const HodLogin = lazyWithRetry(() => import('@/pages/HodLogin'));
const UserManagement = lazyWithRetry(() => import('@/components/admin/UserManagement'));
const DepartmentManagement = lazyWithRetry(() => import('@/components/admin/DepartmentManagement'));
const Dashboard = lazyWithRetry(() => import('./pages/Dashboard'));
const MessageTeacher = lazyWithRetry(() => import('./pages/MessageTeacher'));
const TrackSchoolBus = lazyWithRetry(() => import('./pages/TrackSchoolBus'));
const ViewAchievements = lazyWithRetry(() => import('./pages/ViewAchievements'));
const ReportConcern = lazyWithRetry(() => import('./pages/ReportConcern'));
const CreateAssignment = lazyWithRetry(() => import('@/pages/teachers/CreateAssignment'));
const MessageParents = lazyWithRetry(() => import('@/pages/teachers/MessageParents'));
const GenerateReport = lazyWithRetry(() => import('@/pages/teachers/GenerateReport'));
const DailyTeachingUpdate = lazyWithRetry(() => import('@/components/teachers/DailyTeachingUpdate').then(m => ({ default: m.DailyTeachingUpdate })));
const TeacherAssignments = lazyWithRetry(() => import('./components/admin/TeacherAssignments'));
const TimetableManagement = lazyWithRetry(() => import('./components/admin/TimetableManagement'));
const NAACDashboard = lazyWithRetry(() => import('./pages/naac/NAACDashboard'));
const Criterion1 = lazyWithRetry(() => import('./pages/naac/Criterion1'));
const Criterion2 = lazyWithRetry(() => import('./pages/naac/Criterion2'));
const Criterion3 = lazyWithRetry(() => import('./pages/naac/Criterion3'));
const Criterion4 = lazyWithRetry(() => import('./pages/naac/Criterion4'));
const Criterion5 = lazyWithRetry(() => import('./pages/naac/Criterion5'));
const Criterion6 = lazyWithRetry(() => import('./pages/naac/Criterion6'));
const Criterion7 = lazyWithRetry(() => import('./pages/naac/Criterion7'));
const Repository = lazyWithRetry(() => import('./pages/naac/Repository'));
const Reports = lazyWithRetry(() => import('./pages/naac/Reports'));
const Settings = lazyWithRetry(() => import('./pages/naac/Settings'));
const EventsManagement = lazyWithRetry(() => import('@/components/admin/EventsManagement').then(m => ({ default: m.EventsManagement })));
const ExamManagement = lazyWithRetry(() => import('@/pages/ExamManagement'));
const LibraryManagement = lazyWithRetry(() => import('@/pages/LibraryManagement'));
const AdmissionManagement = lazyWithRetry(() => import('@/pages/AdmissionManagement'));
const AlumniManagement = lazyWithRetry(() => import('@/pages/AlumniManagement'));
const StudentLifecycle = lazyWithRetry(() => import('@/pages/StudentLifecycle'));
const StudentLeaveDesk = lazyWithRetry(() => import('@/pages/StudentLeaveDesk'));
const Announcements = lazyWithRetry(() => import('@/pages/Announcements'));
const Integrations = lazyWithRetry(() => import('@/pages/Integrations'));
const DataCentre = lazyWithRetry(() => import('@/pages/DataCentre'));
const AuditLogViewer = lazyWithRetry(() => import('@/pages/AuditLogViewer'));
const MedicalManagement = lazyWithRetry(() => import('@/pages/MedicalManagement'));
const CertificateGeneration = lazyWithRetry(() => import('@/pages/CertificateGeneration'));
const SportsManagement = lazyWithRetry(() => import('@/pages/SportsManagement'));
const DisciplinaryManagement = lazyWithRetry(() => import('@/pages/DisciplinaryManagement'));
const Store = lazyWithRetry(() => import('@/pages/Store'));
const ReceptionistDashboard = lazyWithRetry(() => import('@/components/dashboards/ReceptionistDashboard'));
const StoreManagerDashboard = lazyWithRetry(() => import('@/components/dashboards/StoreManagerDashboard'));
const FinanceManagerDashboard = lazyWithRetry(() => import('@/components/dashboards/FinanceManagerDashboard'));
const TransportDriverDashboard = lazyWithRetry(() => import('@/components/dashboards/TransportDriverDashboard'));
const TransportAdminDesk = lazyWithRetry(() => import('@/components/transport/TransportAdminDesk'));
const SuperAdminControlCenter = lazyWithRetry(() => import('@/components/admin/superAdmin/SuperAdminControlCenter'));
const AccountProvisioningWorkspace = lazyWithRetry(() => import('@/components/admin/accountProvisioning/AccountProvisioningWorkspace'));
const SalaryPaymentPage = lazyWithRetry(() => import('@/pages/hr/SalaryPaymentPage'));


function TransportRouteSwitch() {
  const { user } = useAuth();
  return user?.role === 'admin' || user?.role === 'principal' ? <TransportAdminDesk /> : <TransportDriverDashboard />;
}

function RouteErrorBoundary({ children }: { children: ReactNode }) {
  const location = useLocation();
  return <ErrorBoundary resetKey={`${location.pathname}${location.search}`}>{children}</ErrorBoundary>;
}

const App = () => (
  <ErrorBoundary>
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <CollegeProvider>
          <VisualCustomizerProvider>
            <PresenceProvider>
          <TooltipProvider>
            <Toaster />
            <DialogHost />
            <Sonner />
            <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
              <AppSafetyNet />
              <RouteErrorBoundary>
              <Suspense fallback={<PageLoader />}>
              <Routes>
                {/* Public Routes */}
                <Route path="/" element={<Index />} />
                <Route path="/hod-login" element={<HodLogin />} />

                {/* Authenticated Dashboard Core */}
                <Route
                  path="/dashboard"
                  element={
                    <ProtectedRoute>
                      <Dashboard />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/dashboard/:role"
                  element={
                    <ProtectedRoute>
                      <Dashboard />
                    </ProtectedRoute>
                  }
                />

                {/* Direct Role Shortcut Landing Paths */}
                <Route
                  path="/principal"
                  element={
                    <ProtectedRoute allowedRoles={['principal', 'admin']}>
                      <Dashboard />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/hod"
                  element={
                    <ProtectedRoute allowedRoles={['hod']}>
                      <HODDashboard />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/hod/*"
                  element={
                    <ProtectedRoute allowedRoles={['hod']}>
                      <HODDashboard />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/teacher"
                  element={
                    <ProtectedRoute allowedRoles={['teacher', 'hod', 'admin']}>
                      <Dashboard />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/student"
                  element={<Navigate to="/dashboard/student" replace />}
                />
                <Route
                  path="/parent"
                  element={
                    <ProtectedRoute allowedRoles={['parent', 'admin']}>
                      <Dashboard />
                    </ProtectedRoute>
                  }
                />

                {/* Common Protected Services */}
                <Route
                  path="/message-teacher"
                  element={
                    <ProtectedRoute allowedRoles={['student', 'parent', 'admin', 'teacher']}>
                      <MessageTeacher />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/track-bus"
                  element={
                    <ProtectedRoute allowedRoles={['student', 'parent', 'transport_driver', 'driver', 'admin']}>
                      <TrackSchoolBus />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/achievements"
                  element={
                    <ProtectedRoute allowedRoles={['student', 'teacher', 'admin', 'principal']}>
                      <ViewAchievements />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/report-concern"
                  element={
                    <ProtectedRoute>
                      <ReportConcern />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/store"
                  element={
                    <ProtectedRoute>
                      <Store />
                    </ProtectedRoute>
                  }
                />

                {/* Teacher Faculty Routes */}
                <Route
                  path="/teachers/create-assignment"
                  element={
                    <ProtectedRoute allowedRoles={['teacher', 'hod', 'admin']}>
                      <CreateAssignment />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/teachers/message-parents"
                  element={
                    <ProtectedRoute allowedRoles={['teacher', 'hod', 'admin']}>
                      <MessageParents />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/teachers/generate-report"
                  element={
                    <ProtectedRoute allowedRoles={['teacher', 'hod', 'admin', 'principal']}>
                      <GenerateReport />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/teachers/daily-update"
                  element={
                    <ProtectedRoute allowedRoles={['teacher', 'hod', 'admin', 'principal']}>
                      <DailyTeachingUpdate />
                    </ProtectedRoute>
                  }
                />

                {/* Academic & Administrative Modules */}
                <Route
                  path="/exam-management"
                  element={
                    <ProtectedRoute allowedRoles={['admin', 'principal', 'teacher', 'student', 'coe']}>
                      <ExamManagement />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/library-management"
                  element={
                    <ProtectedRoute allowedRoles={['admin', 'principal', 'teacher', 'student', 'librarian']}>
                      <LibraryManagement />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admission-management"
                  element={
                    <ProtectedRoute allowedRoles={['admin', 'principal', 'receptionist']}>
                      <AdmissionManagement />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/student-lifecycle"
                  element={
                    <ProtectedRoute allowedRoles={['admin', 'principal']}>
                      <StudentLifecycle />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/student-leave"
                  element={
                    <ProtectedRoute allowedRoles={['admin', 'principal', 'hod', 'teacher']}>
                      <StudentLeaveDesk />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/announcements"
                  element={
                    <ProtectedRoute allowedRoles={['admin', 'principal']}>
                      <Announcements />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/data-centre"
                  element={
                    <ProtectedRoute allowedRoles={['admin', 'principal', 'hod', 'teacher', 'finance_manager', 'financier', 'accountant', 'hr_manager', 'receptionist']}>
                      <DataCentre />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/integrations"
                  element={
                    <ProtectedRoute allowedRoles={['admin']}>
                      <Integrations />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/audit-log"
                  element={
                    <ProtectedRoute allowedRoles={['admin', 'principal']}>
                      <AuditLogViewer />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/alumni-management"
                  element={
                    <ProtectedRoute allowedRoles={['admin', 'principal']}>
                      <AlumniManagement />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/medical-management"
                  element={
                    <ProtectedRoute allowedRoles={['admin', 'principal']}>
                      <MedicalManagement />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/certificate-generation"
                  element={
                    <ProtectedRoute allowedRoles={['admin', 'principal']}>
                      <CertificateGeneration />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/sports-management"
                  element={
                    <ProtectedRoute allowedRoles={['admin', 'principal', 'teacher']}>
                      <SportsManagement />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/disciplinary-management"
                  element={
                    <ProtectedRoute allowedRoles={['admin', 'principal', 'teacher']}>
                      <DisciplinaryManagement />
                    </ProtectedRoute>
                  }
                />

                {/* Finance workspaces for the finance roles (the /admin layout is admin/principal only) */}
                <Route
                  path="/finance"
                  element={
                    <ProtectedRoute allowedRoles={['finance_manager', 'financier', 'admin', 'principal']}>
                      <FinanceManagerDashboard />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/accounts"
                  element={
                    <ProtectedRoute allowedRoles={['finance_manager', 'accountant', 'admin', 'principal']}>
                      <FinanceManagerDashboard />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/hr/salary-payment"
                  element={
                    <ProtectedRoute allowedRoles={['hr_manager', 'finance_manager', 'admin', 'principal']}>
                      <SalaryPaymentPage />
                    </ProtectedRoute>
                  }
                />

                {/* Admin Management System (Nested) */}
                <Route
                  path="/admin"
                  element={
                    <ProtectedRoute allowedRoles={['admin', 'principal']}>
                      <AdminLayout />
                    </ProtectedRoute>
                  }
                >
                  <Route index element={<AdminOverview />} />
                  <Route path="principal" element={<PrincipalDashboard />} />
                  <Route path="finance" element={<FinanceManagerDashboard />} />
                  <Route path="store" element={<StoreManagerDashboard />} />
                  <Route path="transport" element={<TransportRouteSwitch />} />
                  <Route path="users" element={<ProtectedRoute allowedRoles={['admin']}><UserManagement /></ProtectedRoute>} />
                  <Route path="departments" element={<DepartmentManagement />} />
                  <Route path="teachers" element={<TeacherAssignments />} />
                  <Route path="timetable" element={<TimetableManagement />} />
                  <Route path="storekeeper" element={<StoreManagerDashboard />} />
                  <Route path="accounts" element={<FinanceManagerDashboard />} />
                  <Route path="events" element={<EventsManagement />} />
                  <Route path="receptionist" element={<ReceptionistDashboard />} />
                  <Route path="store-manager" element={<StoreManagerDashboard />} />
                  <Route path="finance-manager" element={<FinanceManagerDashboard />} />
                  <Route path="transport-driver" element={<TransportDriverDashboard />} />
                  <Route path="reports" element={<AdminReports />} />
                  <Route path="analytics" element={<AdminAnalytics />} />
                  <Route path="settings" element={<ProtectedRoute allowedRoles={['admin']}><AdminSettings /></ProtectedRoute>} />
                  <Route path="control-center" element={<ProtectedRoute allowedRoles={['admin']}><SuperAdminControlCenter /></ProtectedRoute>} />
                  <Route path="account-provisioning" element={<Navigate to="/admin/users" replace />} />
                  {/* Unified Admin Workspace Routes (keep all Admin modules inside AdminLayout) */}
                  <Route path="admissions" element={<AdmissionManagement />} />
                  <Route path="student-lifecycle" element={<StudentLifecycle />} />
                  <Route path="student-leave" element={<StudentLeaveDesk />} />
                  <Route path="daily-update" element={<DailyTeachingUpdate />} />
                  <Route path="create-assignment" element={<CreateAssignment />} />
                  <Route path="message-parents" element={<MessageParents />} />
                  <Route path="exams" element={<ExamManagement />} />
                  <Route path="campus-store" element={<Store />} />
                  <Route path="track-bus" element={<TrackSchoolBus />} />
                  <Route path="library" element={<LibraryManagement />} />
                  <Route path="medical" element={<MedicalManagement />} />
                  <Route path="disciplinary" element={<DisciplinaryManagement />} />
                  <Route path="sports" element={<SportsManagement />} />
                  <Route path="alumni" element={<AlumniManagement />} />
                  <Route path="certificates" element={<CertificateGeneration />} />
                  <Route path="achievements" element={<ViewAchievements />} />
                  <Route path="report-concern" element={<ReportConcern />} />
                  <Route path="integrations" element={<ProtectedRoute allowedRoles={['admin']}><Integrations /></ProtectedRoute>} />
                  <Route path="data-centre" element={<DataCentre />} />
                  <Route path="announcements" element={<Announcements />} />
                  <Route path="audit-log" element={<AuditLogViewer />} />
                </Route>
                
                {/* Super Admin Direct Shortcut */}
                <Route
                  path="/control-center"
                  element={
                    <ProtectedRoute allowedRoles={['admin']}>
                      <SuperAdminControlCenter />
                    </ProtectedRoute>
                  }
                />

                {/* Student & Parent Accounts Provisioning Workspace */}
                <Route
                  path="/account-provisioning"
                  element={
                    <ProtectedRoute allowedRoles={['admin', 'principal', 'receptionist']}>
                      <Navigation className="min-h-screen bg-slate-50/70">
                        <AccountProvisioningWorkspace />
                      </Navigation>
                    </ProtectedRoute>
                  }
                />
                

                
                <Route
                  path="/settings"
                  element={
                    <ProtectedRoute>
                      <ProfileSettingsPage />
                    </ProtectedRoute>
                  }
                />

                {/* NAAC Accreditation System (Nested) */}
                <Route
                  path="/admin/naac"
                  element={
                    <ProtectedRoute allowedRoles={['admin', 'principal', 'naac_coordinator', 'hod', 'teacher']}>
                      <NAACLayout />
                    </ProtectedRoute>
                  }
                >
                  <Route index element={<NAACDashboard />} />
                  <Route path="criterion-1" element={<Criterion1 />} />
                  <Route path="criterion-2" element={<Criterion2 />} />
                  <Route path="criterion-3" element={<Criterion3 />} />
                  <Route path="criterion-4" element={<Criterion4 />} />
                  <Route path="criterion-5" element={<Criterion5 />} />
                  <Route path="criterion-6" element={<Criterion6 />} />
                  <Route path="criterion-7" element={<Criterion7 />} />
                  <Route path="repository" element={<Repository />} />
                  <Route path="reports" element={<Reports />} />
                  <Route path="settings" element={<Settings />} />
                </Route>

                {/* 404 Catch-All */}
                <Route path="*" element={<NotFound />} />
              </Routes>
              </Suspense>
              </RouteErrorBoundary>
            </BrowserRouter>
          </TooltipProvider>
            </PresenceProvider>
          </VisualCustomizerProvider>
        </CollegeProvider>
    </AuthProvider>
    </QueryClientProvider>
  </ErrorBoundary>
);

export default App;
