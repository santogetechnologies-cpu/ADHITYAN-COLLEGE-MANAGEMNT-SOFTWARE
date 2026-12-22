import { describe, it, expect, beforeEach } from 'vitest';
import { permissionEnforcementService } from '@/services/permissionEnforcementService';
import { buildInitialMasterConfigState } from '@/services/superAdminDefaults';
import { superAdminService, MANDATORY_CORE_MODULE_IDS } from '@/services/superAdminService';

describe('Control Centre Enforcement', () => {
  beforeEach(() => {
    const cfg = buildInitialMasterConfigState();
    (permissionEnforcementService as any).activeConfig = cfg;
  });

  it('blocks non-admin routes when maintenanceMode is enabled', () => {
    const cfg = (permissionEnforcementService as any).activeConfig;
    cfg.globalSettings.maintenanceMode = true;

    const studentRes = permissionEnforcementService.checkRouteAccess('student', '/dashboard/student');
    expect(studentRes.allowed).toBe(false);
    expect(studentRes.reason).toContain('Maintenance Mode');
  });

  it('blocks disabled modules and allows active modules', () => {
    const cfg = (permissionEnforcementService as any).activeConfig;
    const libMod = cfg.modules.find((m: any) => m.id === 'library');
    expect(libMod).toBeTruthy();
    libMod.enabled = false;

    const blocked = permissionEnforcementService.checkRouteAccess('librarian', '/library-management');
    expect(blocked.allowed).toBe(false);
    expect(blocked.blockingModule).toBe('library');

    libMod.enabled = true;
    if (cfg.roles.librarian && !cfg.roles.librarian.allowedModules.includes('library')) {
      cfg.roles.librarian.allowedModules.push('library');
    }
    const allowed = permissionEnforcementService.checkRouteAccess('librarian', '/library-management');
    expect(allowed.allowed).toBe(true);
  });

  it('blocks restricted roles and disabled role pages', () => {
    const cfg = (permissionEnforcementService as any).activeConfig;
    cfg.roles.teacher.status = 'restricted';

    const restricted = permissionEnforcementService.checkRouteAccess('teacher', '/dashboard/teacher');
    expect(restricted.allowed).toBe(false);

    cfg.roles.teacher.status = 'active';
    cfg.pages.teacher = {
      role: 'teacher',
      updatedAt: new Date().toISOString(),
      pages: [{ path: '/teachers/create-assignment', label: 'Create Assignment', enabled: false }],
    };

    const pageBlocked = permissionEnforcementService.checkRouteAccess('teacher', '/teachers/create-assignment');
    expect(pageBlocked.allowed).toBe(false);
  });

  it('enforces CRUD permissions from role matrix', () => {
    const cfg = (permissionEnforcementService as any).activeConfig;
    cfg.roles.student.permissions = ['academics:view'];

    expect(permissionEnforcementService.checkCrudAccess('student', 'academics', 'view').allowed).toBe(true);
    expect(permissionEnforcementService.checkCrudAccess('student', 'fees', 'create').allowed).toBe(false);
    expect(permissionEnforcementService.checkCrudAccess('admin', 'fees', 'create').allowed).toBe(true);
  });

  it('validates mandatory core modules and module dependency integrity', () => {
    const cfg = buildInitialMasterConfigState();
    expect(superAdminService.validateConfiguration(cfg).isValid).toBe(true);
    expect(MANDATORY_CORE_MODULE_IDS).toContain('students');

    // Disabling a mandatory core module must report clear dependent explanation
    const brokenCore = buildInitialMasterConfigState();
    brokenCore.modules = brokenCore.modules.map((m) => (m.id === 'students' ? { ...m, enabled: false } : m));
    const coreCheck = superAdminService.validateConfiguration(brokenCore);
    expect(coreCheck.isValid).toBe(false);
    expect(coreCheck.errors.some((e) => e.includes('students'))).toBe(true);

    // Disabling a dependency of an enabled non-core module must be flagged
    const brokenDep = buildInitialMasterConfigState();
    brokenDep.modules = brokenDep.modules.map((m) =>
      m.id === 'admissions' ? { ...m, enabled: true, dependencies: ['library'] } : m.id === 'library' ? { ...m, enabled: false } : m
    );
    const depCheck = superAdminService.validateConfiguration(brokenDep);
    expect(depCheck.isValid).toBe(false);
    expect(depCheck.errors.some((e) => e.includes('requires'))).toBe(true);
  });

  it('allows teacher access to Message Guardians while keeping other communication routes restricted', () => {
    const cfg = (permissionEnforcementService as any).activeConfig;
    // Default config includes communication in teacher allowedModules
    expect(cfg.roles.teacher.allowedModules).toContain('communication');
    expect(permissionEnforcementService.checkRouteAccess('teacher', '/teachers/message-parents').allowed).toBe(true);

    // Legacy published snapshot without 'communication' still allows explicitly routed /teachers/message-parents
    cfg.roles.teacher.allowedModules = ['academics', 'attendance', 'assignments', 'marks', 'concerns'];
    expect(permissionEnforcementService.checkRouteAccess('teacher', '/teachers/message-parents').allowed).toBe(true);

    // Other communication/admin routes remain blocked for teacher
    expect(permissionEnforcementService.checkRouteAccess('teacher', '/admin/message-parents').allowed).toBe(false);
    expect(permissionEnforcementService.checkRouteAccess('teacher', '/admin/announcements').allowed).toBe(false);

    // Explicitly removing from allowedRoutes blocks access
    cfg.roles.teacher.allowedRoutes = ['/dashboard/teacher'];
    expect(permissionEnforcementService.checkRouteAccess('teacher', '/teachers/message-parents').allowed).toBe(false);

    // Disabling the page in role pages blocks access even when route is listed
    cfg.roles.teacher.allowedRoutes = ['/dashboard/teacher', '/teachers/message-parents'];
    cfg.pages.teacher = {
      role: 'teacher',
      updatedAt: new Date().toISOString(),
      pages: [{ path: '/teachers/message-parents', label: 'Message Guardians', enabled: false }],
    };
    expect(permissionEnforcementService.checkRouteAccess('teacher', '/teachers/message-parents').allowed).toBe(false);

    // Other roles remain blocked from teacher messaging
    expect(permissionEnforcementService.checkRouteAccess('student', '/teachers/message-parents').allowed).toBe(false);
  });
});
