export type QATestStatus = 'Passed' | 'Failed' | 'Blocked' | 'Untested';
export type QADiscipline = 'UI' | 'Functional' | 'Database' | 'Security' | 'Integration' | 'Performance';
export type QAExecutionType = 'Automated (Vitest/RTL)' | 'Automated (Playwright)' | 'Live Probe (Read-Only)' | 'Manual';
export type QABugSeverity = 'Critical' | 'High' | 'Medium' | 'Low';

export interface QARoleSpec {
  role: string;
  label: string;
  portalRoute: string;
  category: 'Executive' | 'Academic' | 'Finance & Store' | 'Operations' | 'Student & Parent';
  keyModules: string[];
}

export interface QATestCase {
  id: string;
  name: string;
  module: string;
  role: string;
  discipline: QADiscipline;
  executionType: QAExecutionType;
  status: QATestStatus;
  durationMs?: number;
  error?: string;
  affectedFiles?: string[];
  screenshot?: string;
  severity?: QABugSeverity;
  lastRunAt?: string;
  notes?: string;
}

export interface QARunSummary {
  runId: string;
  timestamp: string;
  source: 'automated-cli' | 'live-probe' | 'manual-update';
  total: number;
  passed: number;
  failed: number;
  blocked: number;
  untested: number;
  durationMs: number;
  suites: {
    vitest: { passed: number; failed: number; total: number; durationMs: number };
    playwright: { passed: number; failed: number; blocked: number; total: number; durationMs: number };
  };
}

export interface QAReportPayload {
  generatedAt: string;
  environment: {
    isolationMode: 'Isolated Test Accounts & Mocked Backend (Zero Production Writes)';
    vitestVersion?: string;
    playwrightVersion?: string;
  };
  summary: QARunSummary;
  tests: QATestCase[];
}

export const ERP_20_ROLES: QARoleSpec[] = [
  { role: 'admin', label: 'Super Admin', portalRoute: '/admin', category: 'Executive', keyModules: ['Executive Overview', 'Control Centre', 'User Accounts', 'Settings', 'QA Centre'] },
  { role: 'principal', label: 'Principal', portalRoute: '/principal', category: 'Executive', keyModules: ['Principal Desk (13 Sections)', 'Approvals', 'Reports', 'NAAC'] },
  { role: 'naac_coordinator', label: 'NAAC Coordinator', portalRoute: '/admin/naac', category: 'Academic', keyModules: ['NAAC Dashboard', 'Criteria 1-7', 'Repository', 'Reports'] },
  { role: 'hod', label: 'Head of Department', portalRoute: '/teacher', category: 'Academic', keyModules: ['Department Oversight', 'Faculty Assignments', 'NAAC Evidence'] },
  { role: 'teacher', label: 'Faculty / Teacher', portalRoute: '/teacher', category: 'Academic', keyModules: ['Attendance', 'Assignments', 'Marks', 'Timetable'] },
  { role: 'coe', label: 'Controller of Exams', portalRoute: '/exam-management', category: 'Academic', keyModules: ['Exam Schedules', 'Hall Tickets', 'Result Publishing'] },
  { role: 'student', label: 'Student', portalRoute: '/dashboard/student', category: 'Student & Parent', keyModules: ['Attendance', 'Fees', 'Timetable', 'Results', 'Track Bus'] },
  { role: 'parent', label: 'Parent', portalRoute: '/parent', category: 'Student & Parent', keyModules: ['Ward Progress', 'Fee Payments', 'Message Teacher', 'Track Bus'] },
  { role: 'finance_manager', label: 'Finance Manager', portalRoute: '/finance', category: 'Finance & Store', keyModules: ['Fee Collection', 'Ledgers', 'Approvals', 'Financial Reports'] },
  { role: 'accountant', label: 'Accountant', portalRoute: '/accounts', category: 'Finance & Store', keyModules: ['Vouchers', 'Transactions', 'Reconciliation'] },
  { role: 'financier', label: 'Financier', portalRoute: '/finance', category: 'Finance & Store', keyModules: ['Budgets', 'Fee Structures', 'Audit Summary'] },
  { role: 'store_manager', label: 'Store Manager', portalRoute: '/store-manager', category: 'Finance & Store', keyModules: ['Inventory', 'Purchase Orders', 'Stock Alerts'] },
  { role: 'storekeeper', label: 'Storekeeper', portalRoute: '/storekeeper', category: 'Finance & Store', keyModules: ['Issue/Return', 'Stock Verification', 'Store Catalog'] },
  { role: 'transport_driver', label: 'Transport Driver', portalRoute: '/transport-driver', category: 'Operations', keyModules: ['Route GPS', 'QR Check-in', 'Trip Logs'] },
  { role: 'driver', label: 'Driver (Fleet)', portalRoute: '/transport-driver', category: 'Operations', keyModules: ['Assigned Vehicle', 'Student Boarding', 'Trip Status'] },
  { role: 'receptionist', label: 'Receptionist', portalRoute: '/receptionist', category: 'Operations', keyModules: ['Visitor Logs', 'Enquiries', 'Front Desk'] },
  { role: 'hr_manager', label: 'HR Manager', portalRoute: '/hr', category: 'Operations', keyModules: ['Staff Directory', 'Leave Approvals', 'Payroll'] },
  { role: 'librarian', label: 'Librarian', portalRoute: '/library', category: 'Operations', keyModules: ['Catalog', 'Issue/Return', 'Fines'] },
  { role: 'hostel_warden', label: 'Hostel Warden', portalRoute: '/hostel', category: 'Operations', keyModules: ['Room Allocation', 'Hostel Attendance', 'Complaints'] },
  { role: 'placement_officer', label: 'Placement Officer', portalRoute: '/placement', category: 'Operations', keyModules: ['Drives', 'Student Eligibility', 'Offers'] },
];

export const ERP_MODULES: string[] = [
  'Executive Overview',
  'Principal Academic Desk',
  'Super Admin Control Centre',
  'User Accounts & Roles',
  'Admissions Management',
  'Departments & Curriculum',
  'Timetable & Attendance',
  'Examinations & Results',
  'Finance & Fee Management',
  'Store & Inventory',
  'Transport Management Hub',
  'Hostel, Library, HR & Placement',
  'NAAC Accreditation Suite',
  'Settings & Profile (20 Roles)',
  'Integrations & Data Centre',
  'QA Testing Centre',
];

/**
 * Manual QA test cases always start as 'Untested' and are NEVER auto-marked as 'Passed'.
 */
export const INITIAL_MANUAL_QA_CASES: QATestCase[] = [
  {
    id: 'manual-ui-mobile-overflow',
    name: 'Verify responsive mobile drawer & zero horizontal clipping on physical devices',
    module: 'Executive Overview',
    role: 'admin',
    discipline: 'UI',
    executionType: 'Manual',
    status: 'Untested',
    affectedFiles: ['src/components/admin/AdminLayout.tsx', 'src/components/admin/navigation/AdminSidebar.tsx'],
  },
  {
    id: 'manual-func-principal-approvals',
    name: 'End-to-end Principal Desk approval syncs to HOD & Faculty portals',
    module: 'Principal Academic Desk',
    role: 'principal',
    discipline: 'Functional',
    executionType: 'Manual',
    status: 'Untested',
    affectedFiles: ['src/pages/admin/PrincipalDashboard.tsx'],
  },
  {
    id: 'manual-db-naac-storage',
    name: 'Upload real PDF evidence to private naac-evidence bucket & verify 120s signed URL',
    module: 'NAAC Accreditation Suite',
    role: 'naac_coordinator',
    discipline: 'Database',
    executionType: 'Manual',
    status: 'Untested',
    affectedFiles: ['src/services/naacService.ts', 'src/pages/naac/Repository.tsx'],
  },
  {
    id: 'manual-sec-rls-cross-tenant',
    name: 'Verify student/parent JWT cannot mutate other students records via REST API',
    module: 'Settings & Profile (20 Roles)',
    role: 'student',
    discipline: 'Security',
    executionType: 'Manual',
    status: 'Untested',
    affectedFiles: ['supabase/migrations/202601010025_policies_part_3.sql'],
  },
  {
    id: 'manual-int-razorpay-webhook',
    name: 'Verify Razorpay test-mode payment webhook updates student_fees ledger',
    module: 'Integrations & Data Centre',
    role: 'finance_manager',
    discipline: 'Integration',
    executionType: 'Manual',
    status: 'Untested',
    affectedFiles: ['src/pages/Integrations.tsx', 'supabase/functions/payments-webhook'],
  },
  {
    id: 'manual-perf-large-table',
    name: 'Benchmark User Accounts & Data Centre table filtering with 1,000+ rows',
    module: 'User Accounts & Roles',
    role: 'admin',
    discipline: 'Performance',
    executionType: 'Manual',
    status: 'Untested',
    affectedFiles: ['src/pages/admin/UserManagement.tsx'],
  },
];
