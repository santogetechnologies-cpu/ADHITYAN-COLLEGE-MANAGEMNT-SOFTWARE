import { describe, it, expect } from 'vitest';
import { ERP_20_ROLES, ERP_MODULES, INITIAL_MANUAL_QA_CASES } from '@/data/qaCatalog';
import { ALL_ADMIN_SIDEBAR_ITEMS } from '@/config/adminSidebarNavigation';

describe('ERP 20-Role & Module QA Coverage', () => {
  it('defines all 20 canonical ERP roles with unique role keys and portal routes', () => {
    expect(ERP_20_ROLES).toHaveLength(20);
    const uniqueRoles = new Set(ERP_20_ROLES.map((r) => r.role));
    expect(uniqueRoles.size).toBe(20);
    for (const r of ERP_20_ROLES) {
      expect(r.portalRoute.startsWith('/')).toBe(true);
      expect(r.keyModules.length).toBeGreaterThan(0);
    }
  });

  it('includes QA Testing Centre in the Admin sidebar navigation', () => {
    const qaItem = ALL_ADMIN_SIDEBAR_ITEMS.find((i) => i.url === '/admin/qa-centre');
    expect(qaItem).toBeDefined();
    expect(qaItem?.roles).toContain('admin');
    expect(qaItem?.roles).toContain('principal');
  });

  it('covers every major ERP module and never auto-passes manual QA cases', () => {
    expect(ERP_MODULES.length).toBeGreaterThanOrEqual(15);
    expect(INITIAL_MANUAL_QA_CASES.length).toBeGreaterThan(0);
    for (const c of INITIAL_MANUAL_QA_CASES) {
      expect(c.executionType).toBe('Manual');
      expect(c.status).toBe('Untested');
    }
  });
});
