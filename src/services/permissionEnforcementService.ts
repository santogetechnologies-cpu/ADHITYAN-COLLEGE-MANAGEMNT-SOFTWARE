import { UserRole } from '@/context/AuthContext';
import { superAdminService } from './superAdminService';
import { MasterSystemConfigState, ModuleDefinition } from '@/types/superAdmin.types';

export interface RouteAuthorizationResult {
  allowed: boolean;
  reason?: string;
  redirectTo?: string;
  blockingModule?: string;
}

export interface CrudAuthorizationResult {
  allowed: boolean;
  reason?: string;
}

class PermissionEnforcementService {
  private activeConfig: MasterSystemConfigState | null = null;
  private inFlightRefresh: Promise<MasterSystemConfigState> | null = null;

  constructor() {
    this.refreshConfig();
    if (typeof window !== 'undefined') {
      window.addEventListener('system_config_published', () => void this.refreshConfig(true));
      window.addEventListener('role_config_updated', () => void this.refreshConfig(true));
      // Respect cache TTL on tab refocus to avoid redundant bursts of config parsing and re-renders.
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') void this.refreshConfig(false);
      });
      window.setInterval(() => {
        if (document.visibilityState === 'visible') void this.refreshConfig(false);
      }, 60_000);
    }
  }

  async refreshConfig(force = false): Promise<MasterSystemConfigState> {
    if (this.inFlightRefresh && !force) {
      return this.inFlightRefresh;
    }
    const promise = superAdminService
      .getMasterConfiguration({ force })
      .then((cfg) => {
        this.activeConfig = cfg;
        return cfg;
      })
      .finally(() => {
        if (this.inFlightRefresh === promise) {
          this.inFlightRefresh = null;
        }
      });
    this.inFlightRefresh = promise;
    return promise;
  }

  getConfig(): MasterSystemConfigState | null {
    return this.activeConfig;
  }

  // Route & Page Level Enforcement
  checkRouteAccess(role: UserRole, pathname: string): RouteAuthorizationResult {
    // 1. Platform Super Admin and College Admin have baseline master access to their zones
    if (!this.activeConfig) {
      return { allowed: true };
    }

    if (this.activeConfig.globalSettings?.maintenanceMode && role !== 'admin') {
      return {
        allowed: false,
        reason: 'The institution portal is currently in Maintenance Mode. Only System Administrators may access it.',
        redirectTo: '/',
      };
    }

    // 2. Identify target module from pathname
    const moduleMap: Record<string, string> = {
      '/exam-management': 'examinations',
      '/admin/exams': 'examinations',
      '/library-management': 'library',
      '/admin/library': 'library',
      '/admission-management': 'admissions',
      '/admin/admissions': 'admissions',
      '/alumni-management': 'alumni',
      '/admin/alumni': 'alumni',
      '/medical-management': 'medical',
      '/admin/medical': 'medical',
      '/certificate-generation': 'certificates',
      '/admin/certificates': 'certificates',
      '/sports-management': 'sports',
      '/admin/sports': 'sports',
      '/disciplinary-management': 'disciplinary',
      '/admin/disciplinary': 'disciplinary',
      '/store': 'store',
      '/admin/store': 'store',
      '/admin/campus-store': 'store',
      '/admin/finance': 'finance',
      '/finance': 'finance',
      '/dashboard/hr_manager': 'faculty',
      '/hr': 'payroll',
      '/admin/hr': 'payroll',
      '/admin/teachers': 'faculty',
      '/admin/staff': 'faculty',
      '/admin/users': 'faculty',
      '/admin/audit-log': 'compliance',
      '/admin/settings': 'compliance',
      '/teachers/create-assignment': 'academics',
      '/teachers/message-parents': 'communication',
      '/teachers/generate-report': 'academics',
      '/teachers/daily-update': 'academics',
      '/admin/daily-update': 'academics',
      '/admin/create-assignment': 'academics',
      '/admin/message-parents': 'communication',
      '/admin/timetable': 'timetable',
      '/admin/naac': 'naac',
      '/admin/departments': 'academics',
      '/admin/student-lifecycle': 'students',
      '/admin/student-leave': 'students',
      '/admin/events': 'events',
      '/admin/announcements': 'communication',
      '/track-bus': 'transport',
      '/admin/transport': 'transport',
      '/admin/track-bus': 'transport',
    };

    const matchedPrefix = Object.keys(moduleMap).find(prefix => pathname.startsWith(prefix));
    const moduleId = matchedPrefix ? moduleMap[matchedPrefix] : null;

    // 3. Module Status Check
    if (moduleId && this.activeConfig.modules) {
      const mod = this.activeConfig.modules.find(m => m.id === moduleId);
      if (mod && mod.enabled === false) {
        return {
          allowed: false,
          reason: `Institutional module "${mod.name}" is currently disabled by Super Admin.`,
          blockingModule: mod.id,
          redirectTo: `/dashboard/${role}`
        };
      }
    }

    // 4. Role-Specific Page Access Check
    const roleCfg = this.activeConfig.roles[role];
    if (roleCfg) {
      if (roleCfg.status !== 'active' && role !== 'admin') {
        return {
          allowed: false,
          reason: `Your institutional role (${role}) is currently restricted by Super Admin.`,
          redirectTo: '/'
        };
      }

      // Check explicitly disabled page routes for this role
      const rolePages = this.activeConfig.pages?.[role]?.pages;
      if (Array.isArray(rolePages)) {
        const disabledPage = rolePages.find((p) => p.enabled === false && pathname.startsWith(p.path));
        if (disabledPage && role !== 'admin') {
          return {
            allowed: false,
            reason: `Page "${disabledPage.label || disabledPage.path}" is disabled for role "${role}".`,
            redirectTo: roleCfg.home || `/dashboard/${role}`
          };
        }
      }

      // Check allowedModules for the role
      if (moduleId && roleCfg.allowedModules && roleCfg.allowedModules.length > 0) {
        const isTeacherMessagingAllowedRoute =
          role === 'teacher' &&
          moduleId === 'communication' &&
          pathname.startsWith('/teachers/message-parents') &&
          Boolean(roleCfg.allowedRoutes?.some((r) => pathname.startsWith(r)));
        if (!roleCfg.allowedModules.includes(moduleId) && !isTeacherMessagingAllowedRoute && role !== 'admin') {
          return {
            allowed: false,
            reason: `Role "${role}" does not have access permissions for module "${moduleId}".`,
            redirectTo: roleCfg.home || `/dashboard/${role}`
          };
        }
      }
    }

    return { allowed: true };
  }

  // CRUD Operation Authorization Check
  checkCrudAccess(
    role: UserRole, 
    entity: string, 
    action: 'view' | 'create' | 'edit' | 'delete' | 'approve' | 'export' | 'import'
  ): CrudAuthorizationResult {
    if (role === 'admin') {
      return { allowed: true };
    }

    if (!this.activeConfig) {
      return { allowed: true };
    }

    const roleCfg = this.activeConfig.roles[role];
    if (!roleCfg) {
      return { allowed: false, reason: `Unrecognized role: ${role}` };
    }

    const requiredPerm = `${entity}:${action}`;
    const wildcardPerm = `${entity}:manage`;

    // Map common domain aliases so Super Admin role presets work seamlessly with CRUD enforcement
    const aliases: Record<string, string[]> = {
      'attendance:create': ['mark_attendance', 'attendance:write'],
      'attendance:edit': ['mark_attendance', 'attendance:write'],
      'attendance:view': ['view_assigned_students', 'attendance:read'],
      'academics:create': ['create_assignment', 'assignments:write'],
      'academics:edit': ['post_daily_lesson', 'assignments:write'],
      'staff:view': ['manage_staff_records', 'faculty:read'],
      'staff:create': ['manage_staff_records', 'faculty:create'],
      'staff:edit': ['manage_staff_records', 'faculty:edit'],
      'faculty:view': ['manage_staff_records'],
      'faculty:create': ['manage_staff_records'],
      'faculty:edit': ['manage_staff_records'],
      'leaves:view': ['review_leaves', 'leave:read'],
      'leaves:approve': ['review_leaves', 'leave:approve'],
      'leaves:edit': ['review_leaves', 'leave:write'],
      'payroll:view': ['view_payroll', 'payroll:read'],
      'admissions:create': ['intake_admissions', 'admissions:write'],
      'admissions:view': ['intake_admissions', 'admissions:read'],
      'visitors:create': ['log_visitors'],
      'appointments:create': ['schedule_appointments'],
      'library:create': ['catalog_books', 'issue_return_books'],
      'library:edit': ['catalog_books', 'issue_return_books'],
      'library:view': ['catalog_books', 'issue_return_books', 'manage_digital_resources'],
    };
    const matchedAliases = aliases[requiredPerm] || [];

    if (
      roleCfg.permissions && (
        roleCfg.permissions.includes(requiredPerm) ||
        roleCfg.permissions.includes(wildcardPerm) ||
        roleCfg.permissions.includes('*') ||
        matchedAliases.some(a => roleCfg.permissions.includes(a))
      )
    ) {
      return { allowed: true };
    }

    return {
      allowed: false,
      reason: `Unauthorized: Role "${role}" lacks permission "${requiredPerm}" for entity "${entity}".`
    };
  }
}

export const permissionEnforcementService = new PermissionEnforcementService();
