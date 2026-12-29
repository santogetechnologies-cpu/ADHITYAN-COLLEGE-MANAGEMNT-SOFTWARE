import React, { useState, useEffect } from 'react';
import { useAuth } from '@/context/AuthContext';
import { useCollege } from '@/context/CollegeContext';
import { superAdminService } from '@/services/superAdminService';
import { permissionEnforcementService } from '@/services/permissionEnforcementService';
import { supabase } from '@/lib/supabase';
import { askConfirm } from '@/lib/dialogs';
import { MasterSystemConfigState, RoleCustomConfig, WidgetPlacement, NavItemConfig as RoleNavItem, RolePageConfig, ModuleDefinition, FeatureDefinition } from '@/types/superAdmin.types';
import { SuperAdminCommandHeader } from './header/SuperAdminCommandHeader';
import { PortalSvgBackground } from '@/components/ui/PortalSvgBackground';
import { RoleControlCenterView } from './views/RoleControlCenterView';
import { ModuleManagementView } from './views/ModuleManagementView';
import { WorkflowEngineView } from './views/WorkflowEngineView';
import { CollegeConfigView } from './views/CollegeConfigView';
import { UserAccountControlView } from './views/UserAccountControlView';
import { SecurityEnforcementView } from './views/SecurityEnforcementView';
import { AuditMonitoringView } from './views/AuditMonitoringView';
import { RollbackVersionDialog } from './dialogs/RollbackVersionDialog';
import {
  Users,
  Boxes,
  GitBranch,
  Building2,
  UserCog,
  ShieldCheck,
  FileText,
  Loader2,
  ChevronRight
} from 'lucide-react';
import { toast } from 'sonner';

export type SuperAdminDomainTab =
  | 'roles'
  | 'modules'
  | 'workflows'
  | 'college'
  | 'users'
  | 'security'
  | 'audit';

export function RebuiltSuperAdminControlCenter() {
  const { user } = useAuth();
  const { currentCollege, reloadCollegeData } = useCollege();

  const [activeTab, setActiveTab] = useState<SuperAdminDomainTab>('roles');
  const activeCollege = currentCollege;
  const [masterConfig, setMasterConfig] = useState<MasterSystemConfigState | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [hasPendingDraft, setHasPendingDraft] = useState(false);
  const [roleUserStats, setRoleUserStats] = useState<Record<string, { total: number; active: number; inactive: number }>>({});
  const [isRollbackOpen, setIsRollbackOpen] = useState(false);

  useEffect(() => {
    initializeControlCenter();
  }, [currentCollege?.id]);

  const initializeControlCenter = async () => {
    setIsLoading(true);
    try {
      const [config, pendingDraft, profilesRes] = await Promise.all([
        superAdminService.getMasterConfiguration({ includeDrafts: true, force: true }),
        superAdminService.hasPendingDraft(),
        (supabase as any).from('profiles').select('role, status').limit(2000),
      ]);
      setMasterConfig(config);
      setHasPendingDraft(pendingDraft);

      const stats: Record<string, { total: number; active: number; inactive: number }> = {};
      for (const row of profilesRes?.data || []) {
        const r = String(row.role || 'student');
        if (!stats[r]) stats[r] = { total: 0, active: 0, inactive: 0 };
        stats[r].total += 1;
        if (String(row.status || 'active').toLowerCase() === 'inactive') stats[r].inactive += 1;
        else stats[r].active += 1;
      }
      setRoleUserStats(stats);
    } catch (err: any) {
      toast.error('Failed to initialize Super Admin Control Center');
    } finally {
      setIsLoading(false);
    }
  };

  // State mutators with unsaved changes tracking
  const handleUpdateRoleConfig = (roleKey: string, updatedRole: RoleCustomConfig) => {
    if (!masterConfig) return;
    setMasterConfig({
      ...masterConfig,
      roles: {
        ...masterConfig.roles,
        [roleKey]: updatedRole
      }
    });
    setHasUnsavedChanges(true);
  };

  const handleUpdateRoleNav = (roleKey: string, navItems: RoleNavItem[]) => {
    if (!masterConfig) return;
    setMasterConfig({
      ...masterConfig,
      navigation: {
        ...masterConfig.navigation,
        [roleKey]: {
          role: roleKey,
          items: navItems,
          groups: ['Core', 'Specialized'],
          updatedAt: new Date().toISOString()
        }
      }
    });
    setHasUnsavedChanges(true);
  };

  const handleUpdateRoleDashboard = (roleKey: string, widgets: WidgetPlacement[]) => {
    if (!masterConfig) return;
    setMasterConfig({
      ...masterConfig,
      dashboards: {
        ...masterConfig.dashboards,
        [roleKey]: {
          role: roleKey,
          columns: 4,
          gap: 'md',
          widgets,
          updatedAt: new Date().toISOString()
        }
      }
    });
    setHasUnsavedChanges(true);
  };

  const handleUpdateRolePage = (roleKey: string, pageConfig: RolePageConfig) => {
    if (!masterConfig) return;
    setMasterConfig({
      ...masterConfig,
      pages: {
        ...masterConfig.pages,
        [roleKey]: pageConfig
      }
    });
    setHasUnsavedChanges(true);
  };

  const handleUpdateModules = (modules: ModuleDefinition[]) => {
    if (!masterConfig) return;
    setMasterConfig({
      ...masterConfig,
      modules
    });
    setHasUnsavedChanges(true);
  };

  const handleUpdateFeatures = (features: FeatureDefinition[]) => {
    if (!masterConfig) return;
    setMasterConfig({
      ...masterConfig,
      features
    });
    setHasUnsavedChanges(true);
  };

  // Save Draft (Step 10: Persist after refresh)
  const handleSaveDraft = async () => {
    if (!masterConfig) return;
    setIsSaving(true);
    try {
      const ok = await superAdminService.saveMasterConfiguration(masterConfig);
      if (!ok) {
        toast.error('Failed to save configuration draft to Supabase.');
        return;
      }
      setHasUnsavedChanges(false);
      setHasPendingDraft(true);
      toast.success('Configuration draft saved to Supabase. Click "Publish Changes" to enforce live across all portals.');
    } catch (err: any) {
      toast.error(`Failed to save draft: ${err.message || 'Error'}`);
    } finally {
      setIsSaving(false);
    }
  };

  // Publish Live (Step 10: Versioning, snapshot to audit_logs, event broadcast)
  const handlePublishLive = async () => {
    if (!masterConfig) return;
    const confirmed = await askConfirm(
      'Publishing will immediately enforce all role, module, feature, and permission rules across every portal and Supabase RLS policy.',
      { title: 'Publish Access Changes Live?', confirmLabel: 'Publish Changes' }
    );
    if (!confirmed) return;

    setIsSaving(true);
    try {
      if (hasUnsavedChanges) {
        const draftOk = await superAdminService.saveMasterConfiguration(masterConfig);
        if (!draftOk) {
          toast.error('Could not save draft changes before publishing.');
          return;
        }
      }

      const result = await superAdminService.publishRelease(
        'Institutional Access Release',
        `Published by ${user?.email || 'admin'}: ${Object.keys(masterConfig.roles).length} roles, ${masterConfig.modules?.length || 0} modules, ${masterConfig.features?.length || 0} features.`,
        user?.email || 'admin@adhityan.edu.in'
      );

      if (result.success) {
        const liveVersion = result.release?.release_version || masterConfig.activeReleaseVersion || 'v1.1.0';
        const verifiedLive = await superAdminService.getMasterConfiguration({ includeDrafts: false, force: true });
        setMasterConfig({ ...verifiedLive, activeReleaseVersion: liveVersion });
        setHasUnsavedChanges(false);
        setHasPendingDraft(false);
        await Promise.all([
          reloadCollegeData(),
          permissionEnforcementService.refreshConfig(true),
        ]);
        window.dispatchEvent(new CustomEvent('system_config_published', { detail: { version: liveVersion } }));
        toast.success(`Published live as ${liveVersion}! All portals and RLS rules updated immediately.`);
      } else {
        toast.error(`Publish failed: ${result.error || 'Unknown error'}`);
      }
    } catch (err: any) {
      toast.error(`Publish failed: ${err.message || 'Unknown error'}`);
    } finally {
      setIsSaving(false);
    }
  };

  // Rollback to Snapshot
  const handleRollbackSelected = async (snapshotData: any, versionTag: string) => {
    if (!masterConfig) return;
    setIsSaving(true);
    try {
      const merged: MasterSystemConfigState = {
        ...masterConfig,
        ...snapshotData,
        activeReleaseVersion: versionTag
      };
      const ok = await superAdminService.saveMasterConfiguration(merged);
      if (!ok) {
        toast.error('Rollback failed: could not persist restored configuration.');
        return;
      }
      const pub = await superAdminService.publishRelease(
        `Rollback to ${versionTag}`,
        `Restored and published configuration from ${versionTag}.`,
        user?.email || 'admin@adhityan.edu.in'
      );
      if (!pub.success) {
        toast.error(`Rollback saved as draft, but live publish failed: ${pub.error || 'Error'}`);
        return;
      }
      setMasterConfig({ ...merged, activeReleaseVersion: pub.release?.release_version || versionTag });
      setHasUnsavedChanges(false);
      window.dispatchEvent(new CustomEvent('system_config_published', { detail: { version: pub.release?.release_version || versionTag } }));
      toast.success(`Rolled back and published configuration live from ${versionTag}.`);
    } finally {
      setIsSaving(false);
    }
  };

  if (isLoading || !masterConfig) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#fffaf0] px-4">
        <div className="flex flex-col items-center gap-3 rounded-2xl bg-white border border-[#FFC15C]/40 px-8 py-7 shadow-sm">
          <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-[#5B1A03] to-[#EE7022] flex items-center justify-center shadow-xs">
            <Loader2 className="w-5 h-5 animate-spin text-[#FFF4D2]" />
          </div>
          <p className="text-sm font-semibold text-[#5B1A03]">Loading Command Center</p>
          <p className="text-xs text-[#5B1A03]/70">Synchronizing roles, modules &amp; governance policies...</p>
        </div>
      </div>
    );
  }

  const totalAccounts = Object.values(roleUserStats).reduce((sum, s) => sum + s.total, 0);
  const activeAccounts = Object.values(roleUserStats).reduce((sum, s) => sum + s.active, 0);
  const inactiveAccounts = Object.values(roleUserStats).reduce((sum, s) => sum + s.inactive, 0);

  const navDomainItems = [
    { id: 'roles' as const, label: 'Roles', fullLabel: 'Role Control Center', icon: Users, count: Object.keys(masterConfig.roles).length },
    { id: 'modules' as const, label: 'Modules', fullLabel: 'Module Management', icon: Boxes, count: masterConfig.modules?.length || 0 },
    { id: 'workflows' as const, label: 'Workflows', fullLabel: 'Workflows & Approvals', icon: GitBranch },
    { id: 'college' as const, label: 'College', fullLabel: 'College Configuration', icon: Building2 },
    { id: 'users' as const, label: 'Users', fullLabel: 'User & Account Control', icon: UserCog, count: totalAccounts },
    { id: 'security' as const, label: 'Security', fullLabel: 'Security & Enforcement', icon: ShieldCheck },
    { id: 'audit' as const, label: 'Audit Logs', fullLabel: 'Audit Logs & Monitoring', icon: FileText },
  ];

  const activeDomainMeta = navDomainItems.find((i) => i.id === activeTab) || navDomainItems[0];

  return (
    <div className="relative min-h-screen bg-[#fffaf2] flex flex-col overflow-x-clip">
      <PortalSvgBackground variant="super_admin" />
      {/* 1. Espresso-Orange Executive Command Header (no Back to Dashboard button) */}
      <SuperAdminCommandHeader
        activeCollege={activeCollege}
        activeVersion={masterConfig.activeReleaseVersion || 'v1.0.0'}
        hasUnsavedChanges={hasUnsavedChanges}
        hasPendingDraft={hasPendingDraft}
        isSaving={isSaving}
        onSaveDraft={handleSaveDraft}
        onPublishLive={handlePublishLive}
        onOpenRollbackDialog={() => setIsRollbackOpen(true)}
      />

      {/* 2. Unique Full-Width Command Hub: Live Summary Ribbon + 7-Domain Horizontal Switcher */}
      <div className="relative z-10 w-full px-3 sm:px-6 lg:px-8 pt-4 sm:pt-5 space-y-4">
        {/* Live At-a-Glance Summary Strip (pure Supabase data) */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[
            { label: 'Configured Roles', value: Object.keys(masterConfig.roles).length, sub: 'RBAC access profiles', accent: 'border-l-[#5B1A03]' },
            { label: 'System Modules', value: masterConfig.modules?.length || 0, sub: `${masterConfig.features?.length || 0} feature toggles`, accent: 'border-l-[#EE7022]' },
            { label: 'Total Accounts', value: totalAccounts, sub: `${activeAccounts} active`, accent: 'border-l-[#FFC15C]' },
            { label: 'Inactive Accounts', value: inactiveAccounts, sub: 'Disabled / suspended', accent: 'border-l-[#5B1A03]/60' },
          ].map((stat) => (
            <div
              key={stat.label}
              className={`bg-white rounded-xl border border-slate-200/90 border-l-4 ${stat.accent} px-4 py-3 shadow-2xs transition-all duration-200 hover:-translate-y-0.5 hover:shadow-sm`}
            >
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 truncate">
                {stat.label}
              </p>
              <div className="mt-1 flex items-baseline justify-between gap-2">
                <span className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
                  {stat.value}
                </span>
                <span className="text-[11px] font-medium text-slate-500 truncate">
                  {stat.sub}
                </span>
              </div>
            </div>
          ))}
        </div>

        {/* Clean Uniform Horizontal Navigation Bar */}
        <nav
          aria-label="Management Domains"
          className="bg-white rounded-2xl border border-slate-200/90 p-1.5 shadow-[0_2px_8px_rgba(15,23,42,0.04)] overflow-x-auto"
        >
          <div className="flex items-center gap-1 lg:grid lg:grid-cols-7 min-w-max lg:min-w-0">
            {navDomainItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`h-11 px-3.5 rounded-xl flex items-center justify-center gap-2 text-xs font-semibold whitespace-nowrap transition-all duration-200 ${isActive
                    ? 'bg-gradient-to-r from-[#5B1A03] to-[#EE7022] text-[#FFF4D2] shadow-sm'
                    : 'text-[#5B1A03]/75 hover:bg-[#FFF4D2] hover:text-[#5B1A03]'
                    }`}
                >
                  <Icon
                    className={`w-4 h-4 shrink-0 ${isActive ? 'text-[#FFC15C]' : 'text-[#5B1A03]/60'
                      }`}
                  />
                  <span>{item.label}</span>
                  {item.count !== undefined && (
                    <span
                      className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full leading-none shrink-0 ${isActive
                        ? 'bg-white/20 text-white'
                        : 'bg-slate-100 text-slate-600'
                        }`}
                    >
                      {item.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </nav>

        {/* Active Domain Context Bar + Full-Width Workspace */}
        <main className="w-full min-w-0 pb-8 space-y-3">
          <div className="flex items-center gap-2 px-1 text-xs font-semibold text-slate-500">
            <span className="w-2 h-2 rounded-full bg-[#EE7022]" />
            <span>Active Domain:</span>
            <span className="text-slate-900 font-bold">{activeDomainMeta.fullLabel}</span>
          </div>

          <div className="w-full min-w-0">
            {activeTab === 'roles' && (
              <RoleControlCenterView
                masterConfig={masterConfig}
                roleUserStats={roleUserStats}
                onUpdateRoleConfig={handleUpdateRoleConfig}
                onUpdateRoleNav={handleUpdateRoleNav}
                onUpdateRoleDashboard={handleUpdateRoleDashboard}
                onUpdateRolePage={handleUpdateRolePage}
              />
            )}

            {activeTab === 'modules' && (
              <ModuleManagementView
                masterConfig={masterConfig}
                actorEmail={user?.email}
                onUpdateModules={handleUpdateModules}
                onUpdateFeatures={handleUpdateFeatures}
              />
            )}

            {activeTab === 'workflows' && (
              <WorkflowEngineView />
            )}

            {activeTab === 'college' && (
              <CollegeConfigView
                activeCollege={activeCollege}
              />
            )}

            {activeTab === 'users' && (
              <UserAccountControlView />
            )}

            {activeTab === 'security' && (
              <SecurityEnforcementView />
            )}

            {activeTab === 'audit' && (
              <AuditMonitoringView />
            )}
          </div>
        </main>
      </div>

      {/* 3. Snapshot Rollback Modal */}
      <RollbackVersionDialog
        open={isRollbackOpen}
        onOpenChange={setIsRollbackOpen}
        onRollbackSelected={handleRollbackSelected}
      />

    </div>
  );
}

export default RebuiltSuperAdminControlCenter;
