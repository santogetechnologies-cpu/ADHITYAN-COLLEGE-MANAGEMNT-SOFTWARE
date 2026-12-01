import React from 'react';
import {
  Home,
  Shield,
  GraduationCap,
  Users,
  UserPlus,
  BookOpen,
  Calendar,
  PenTool,
  MessageSquare,
  DollarSign,
  Package,
  ShoppingBag,
  Truck,
  MapPin,
  ClipboardList,
  Stethoscope,
  Award,
  Trophy,
  FileCheck,
  FileText,
  BarChart3,
  Settings,
  Sliders,
  Database,
  Radio,
  History,
  AlertTriangle
} from 'lucide-react';

export interface AdminSidebarItem {
  id: string;
  title: string;
  shortTitle: string;
  url: string;
  icon: React.ComponentType<{ className?: string }>;
  description: string;
  roles: string[];
  badge?: string;
  badgeVariant?: 'default' | 'secondary' | 'outline' | 'destructive';
}

export interface AdminSidebarCategory {
  id: string;
  name: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
  items: AdminSidebarItem[];
}

export const ADMIN_SIDEBAR_CATEGORIES: AdminSidebarCategory[] = [
  // -------------------------------------------------------------
  // 1. EXECUTIVE & OVERVIEW
  // -------------------------------------------------------------
  {
    id: 'executive',
    name: 'Executive & Overview',
    description: 'Central command, executive metrics and administrative control',
    icon: Home,
    items: [
      {
        id: 'admin-overview',
        title: 'Executive Overview',
        shortTitle: 'Overview',
        url: '/admin',
        icon: Home,
        description: 'Live institutional telemetry, real-time database metrics and operational status',
        roles: ['admin', 'principal'],
        badge: 'Live',
        badgeVariant: 'default'
      },
      {
        id: 'principal-desk',
        title: 'Principal Academic Desk',
        shortTitle: 'Principal Desk',
        url: '/admin/principal',
        icon: GraduationCap,
        description: 'Academic leadership, curriculum oversight and faculty performance review',
        roles: ['admin', 'principal']
      },
      {
        id: 'control-center',
        title: 'Super Admin Control Center',
        shortTitle: 'Control Center',
        url: '/admin/control-center',
        icon: Shield,
        description: 'Emergency safeguards, administrative overrides and database verification',
        roles: ['admin'],
        badge: 'Root',
        badgeVariant: 'destructive'
      },
      {
        id: 'qa-testing-centre',
        title: 'QA Testing Centre',
        shortTitle: 'QA Centre',
        url: '/admin/qa-centre',
        icon: FileCheck,
        description: 'Automated Vitest, RTL & Playwright suites, 20-role coverage and defect tracking',
        roles: ['admin', 'principal'],
        badge: 'QA',
        badgeVariant: 'secondary'
      }
    ]
  },

  // -------------------------------------------------------------
  // 2. PEOPLE & ADMISSIONS
  // -------------------------------------------------------------
  {
    id: 'people',
    name: 'People & Admissions',
    description: 'User access governance, onboarding and admissions',
    icon: Users,
    items: [
      {
        id: 'user-management',
        title: 'User Accounts & Roles',
        shortTitle: 'User Accounts',
        url: '/admin/users',
        icon: Users,
        description: 'Master account registry, security credentials and permission management',
        roles: ['admin']
      },
      {
        id: 'admissions-desk',
        title: 'Student Admission Management',
        shortTitle: 'Admissions Desk',
        url: '/admin/admissions',
        icon: ClipboardList,
        description: 'Candidate applications, verification pipelines and merit allocations',
        roles: ['admin', 'principal', 'receptionist']
      },
      {
        id: 'student-lifecycle',
        title: 'Student Lifecycle & Transfers',
        shortTitle: 'Student Lifecycle',
        url: '/admin/student-lifecycle',
        icon: UserPlus,
        description: 'Enrollment progression, branch transfers, discontinuations and re-admissions',
        roles: ['admin', 'principal']
      },
      {
        id: 'student-leave',
        title: 'Student Leave Requests',
        shortTitle: 'Leave Requests',
        url: '/admin/student-leave',
        icon: Calendar,
        description: 'Medical and personal absence approvals with faculty workflow',
        roles: ['admin', 'principal', 'hod', 'teacher']
      },
      {
        id: 'student-promotion',
        title: 'Year-End Batch Promotion',
        shortTitle: 'Batch Promotion',
        url: '/admin/student-promotion',
        icon: GraduationCap,
        description: 'Semester advancement, roll-over processing and batch graduation',
        roles: ['admin', 'principal']
      }
    ]
  },

  // -------------------------------------------------------------
  // 3. ACADEMICS & FACULTY
  // -------------------------------------------------------------
  {
    id: 'academics',
    name: 'Academics & Faculty',
    description: 'Degree programs, faculty scheduling, timetables and exams',
    icon: GraduationCap,
    items: [
      {
        id: 'departments',
        title: 'Departments & Programs',
        shortTitle: 'Departments',
        url: '/admin/departments',
        icon: BookOpen,
        description: 'Paramedical degree courses, laboratories, semesters and curricula',
        roles: ['admin', 'principal']
      },
      {
        id: 'teachers',
        title: 'Teacher & Subject Allocations',
        shortTitle: 'Faculty Allocation',
        url: '/admin/teachers',
        icon: Users,
        description: 'Faculty class mappings, subject assignments and teaching load balancing',
        roles: ['admin', 'principal']
      },
      {
        id: 'timetable',
        title: 'Class Timetable Management',
        shortTitle: 'Class Timetable',
        url: '/admin/timetable',
        icon: Calendar,
        description: 'Conflict-free weekly lecture and clinical lab schedules',
        roles: ['admin', 'principal']
      },
      {
        id: 'daily-teaching-update',
        title: 'Daily Teaching Updates',
        shortTitle: 'Teaching Logs',
        url: '/admin/daily-update',
        icon: BookOpen,
        description: 'Daily syllabus completion tracking and class attendance logs',
        roles: ['admin', 'principal', 'hod', 'teacher']
      },
      {
        id: 'faculty-assignments',
        title: 'Faculty Assignments Desk',
        shortTitle: 'Assignments',
        url: '/admin/create-assignment',
        icon: PenTool,
        description: 'Coursework assignments, project submissions and deadline tracking',
        roles: ['admin', 'principal', 'hod', 'teacher']
      },
      {
        id: 'faculty-parent-messages',
        title: 'Faculty-Parent Messages',
        shortTitle: 'Parent Messages',
        url: '/admin/message-parents',
        icon: MessageSquare,
        description: 'Direct communication desk between teaching faculty and guardians',
        roles: ['admin', 'principal', 'hod', 'teacher']
      },
      {
        id: 'exam-management',
        title: 'Examination Desk',
        shortTitle: 'Examinations',
        url: '/admin/exams',
        icon: FileText,
        description: 'Internal and semester exams, hall tickets, marks entry and results',
        roles: ['admin', 'principal', 'teacher', 'coe']
      }
    ]
  },

  // -------------------------------------------------------------
  // 4. FINANCIAL GOVERNANCE
  // -------------------------------------------------------------
  {
    id: 'finance',
    name: 'Financial Governance',
    description: 'Tuition collections, fee structures, receipts and reconciliations',
    icon: DollarSign,
    items: [
      {
        id: 'finance-desk',
        title: 'Finance & Fee Management',
        shortTitle: 'Finance & Fees',
        url: '/admin/finance',
        icon: DollarSign,
        description: 'Student tuition fees, installment plans, online collections and cashier ledgers',
        roles: ['admin', 'finance_manager', 'financier', 'accountant', 'principal']
      }
    ]
  },

  // -------------------------------------------------------------
  // 5. LOGISTICS, STORE & FLEET
  // -------------------------------------------------------------
  {
    id: 'logistics',
    name: 'Logistics, Store & Fleet',
    description: 'Inventory management, store requisitions and transit fleet',
    icon: Package,
    items: [
      {
        id: 'store-inventory',
        title: 'Central Store & Inventory',
        shortTitle: 'Store & Inventory',
        url: '/admin/store',
        icon: Package,
        description: 'Lab consumables, reagents, purchase orders and stock inward logs',
        roles: ['admin', 'store_manager', 'storekeeper', 'principal']
      },
      {
        id: 'campus-store-catalog',
        title: 'Campus Store Catalog',
        shortTitle: 'Store Catalog',
        url: '/admin/campus-store',
        icon: ShoppingBag,
        description: 'Direct student store for lab uniforms, scrubs, textbooks and kits',
        roles: ['admin', 'principal', 'store_manager']
      },
      {
        id: 'transport-fleet',
        title: 'Transport Fleet Management',
        shortTitle: 'Transport Fleet',
        url: '/admin/transport',
        icon: Truck,
        description: 'College bus fleet, transit routes, pickup checkpoints and maintenance logs',
        roles: ['admin', 'principal', 'transport_driver', 'driver']
      },
      {
        id: 'driver-live-operations',
        title: 'Driver Live Operations',
        shortTitle: 'Driver Operations',
        url: '/admin/transport-driver',
        icon: Truck,
        description: 'Daily trip monitoring, student transit boarding and driver rosters',
        roles: ['admin', 'principal', 'transport_driver']
      },
      {
        id: 'bus-gps-tracking',
        title: 'Live Bus GPS Tracking',
        shortTitle: 'Bus Tracking',
        url: '/admin/track-bus',
        icon: MapPin,
        description: 'Real-time vehicle location, route stops and arrival timings',
        roles: ['admin', 'principal', 'transport_driver', 'driver']
      }
    ]
  },

  // -------------------------------------------------------------
  // 6. CAMPUS LIFE & SERVICES
  // -------------------------------------------------------------
  {
    id: 'campus_life',
    name: 'Campus Life & Services',
    description: 'Reception, library, infirmary, events, discipline and student welfare',
    icon: Stethoscope,
    items: [
      {
        id: 'reception-desk',
        title: 'Reception & Front Desk',
        shortTitle: 'Front Desk',
        url: '/admin/receptionist',
        icon: ClipboardList,
        description: 'Visitor logs, counter inquiries, appointment passes and reception records',
        roles: ['admin', 'receptionist', 'principal']
      },
      {
        id: 'library-system',
        title: 'Paramedical Central Library',
        shortTitle: 'Central Library',
        url: '/admin/library',
        icon: BookOpen,
        description: 'Medical reference books, journals, barcode checkouts and overdue fines',
        roles: ['admin', 'librarian', 'principal']
      },
      {
        id: 'medical-management',
        title: 'Medical & Campus Infirmary',
        shortTitle: 'Campus Infirmary',
        url: '/admin/medical',
        icon: Stethoscope,
        description: 'Student medical histories, clinic consultations and emergency care',
        roles: ['admin', 'principal']
      },
      {
        id: 'disciplinary-management',
        title: 'Disciplinary & Grievances',
        shortTitle: 'Discipline & Grievance',
        url: '/admin/disciplinary',
        icon: Shield,
        description: 'Incident logs, anti-ragging compliance, warnings and grievance inquiries',
        roles: ['admin', 'principal', 'teacher']
      },
      {
        id: 'college-events',
        title: 'College Events & Seminars',
        shortTitle: 'Events & Seminars',
        url: '/admin/events',
        icon: Calendar,
        description: 'Conferences, CMEs, campus symposiums, workshops and annual celebrations',
        roles: ['admin', 'principal']
      },
      {
        id: 'sports-management',
        title: 'Sports & Athletics',
        shortTitle: 'Sports Desk',
        url: '/admin/sports',
        icon: Trophy,
        description: 'Athletic rosters, inter-college tournaments and sports inventory',
        roles: ['admin', 'principal', 'teacher']
      },
      {
        id: 'alumni-management',
        title: 'Alumni Network',
        shortTitle: 'Alumni Network',
        url: '/admin/alumni',
        icon: GraduationCap,
        description: 'Graduate directory, hospital placements and alumni engagement',
        roles: ['admin', 'principal']
      },
      {
        id: 'certificate-generation',
        title: 'Official Certificates',
        shortTitle: 'Certificates Desk',
        url: '/admin/certificates',
        icon: FileCheck,
        description: 'Digital Bonafide, Transfer, Conduct, and Course Completion certificates',
        roles: ['admin', 'principal']
      },
      {
        id: 'achievements-desk',
        title: 'Achievements & Honors',
        shortTitle: 'Achievements',
        url: '/admin/achievements',
        icon: Award,
        description: 'Student academic, clinical and co-curricular awards and accolades',
        roles: ['admin', 'principal', 'teacher']
      },
      {
        id: 'student-concerns',
        title: 'Student Concerns Desk',
        shortTitle: 'Concerns Desk',
        url: '/admin/report-concern',
        icon: AlertTriangle,
        description: 'Student concern submissions, counseling follow-ups and resolution tracking',
        roles: ['admin', 'principal', 'teacher']
      }
    ]
  },

  // -------------------------------------------------------------
  // 7. GOVERNANCE, COMPLIANCE & SETTINGS
  // -------------------------------------------------------------
  {
    id: 'governance',
    name: 'Governance & Compliance',
    description: 'Accreditation, system configuration, audit logs and reporting',
    icon: Settings,
    items: [
      {
        id: 'naac-suite',
        title: 'NAAC Accreditation Suite',
        shortTitle: 'NAAC Suite',
        url: '/admin/naac',
        icon: Award,
        description: 'Criteria 1-7 documentation, quantitative data and SSR submission dossiers',
        roles: ['admin', 'principal', 'naac_coordinator']
      },
      {
        id: 'institutional-settings',
        title: 'Institutional Settings',
        shortTitle: 'System Settings',
        url: '/admin/settings',
        icon: Settings,
        description: 'College identity, academic calendar, branding and portal security',
        roles: ['admin']
      },
      {
        id: 'gateway-integrations',
        title: 'Gateway & Integrations',
        shortTitle: 'Integrations',
        url: '/admin/integrations',
        icon: Sliders,
        description: 'Payment gateway, transactional SMS, Resend email and third-party APIs',
        roles: ['admin']
      },
      {
        id: 'data-centre',
        title: 'Data Centre & Export Hub',
        shortTitle: 'Data Centre',
        url: '/admin/data-centre',
        icon: Database,
        description: 'Universal cross-table entity search and CSV data extraction',
        roles: ['admin', 'principal']
      },
      {
        id: 'announcements-broadcast',
        title: 'Announcements & Broadcasts',
        shortTitle: 'Announcements',
        url: '/admin/announcements',
        icon: Radio,
        description: 'Emergency circulars, student notice boards and portal push broadcasts',
        roles: ['admin', 'principal']
      },
      {
        id: 'reports-center',
        title: 'Institutional Reports Center',
        shortTitle: 'Reports Center',
        url: '/admin/reports',
        icon: FileText,
        description: 'Academic audit dossiers, enrollment analytics and statutory compliance',
        roles: ['admin', 'principal']
      },
      {
        id: 'system-analytics',
        title: 'System Analytics & Gauges',
        shortTitle: 'Analytics',
        url: '/admin/analytics',
        icon: BarChart3,
        description: 'Telemetry trends, student attendance rates and performance gauges',
        roles: ['admin', 'principal']
      },
      {
        id: 'audit-log-viewer',
        title: 'Audit Log Viewer',
        shortTitle: 'Audit Logs',
        url: '/admin/audit-log',
        icon: History,
        description: 'Cryptographic audit trail of user actions, edits and system access',
        roles: ['admin', 'principal']
      }
    ]
  }
];

// Flat list of all sidebar items
export const ALL_ADMIN_SIDEBAR_ITEMS: AdminSidebarItem[] = ADMIN_SIDEBAR_CATEGORIES.flatMap(
  category => category.items
);

// Helper to determine if a route is active
export function isRouteActive(currentPath: string, targetUrl: string): boolean {
  if (targetUrl === '/admin') {
    return currentPath === '/admin' || currentPath === '/admin/';
  }
  const cleanTarget = targetUrl.split('?')[0];
  return currentPath === cleanTarget || currentPath.startsWith(cleanTarget + '/');
}

