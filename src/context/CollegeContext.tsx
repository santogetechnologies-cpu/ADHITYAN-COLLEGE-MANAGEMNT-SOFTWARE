import React, { createContext, useContext, useState, useEffect, useCallback, useMemo, ReactNode } from 'react';
import { College, INSTITUTION_ID } from '@/types/institution.types';
import { MasterSystemConfigState } from '@/types/superAdmin.types';
import { buildInitialMasterConfigState } from '@/services/superAdminDefaults';
import { superAdminService } from '@/services/superAdminService';
import { collegeDataService } from '@/services/collegeDataService';
import { supabase } from '@/lib/supabase';
import { setInstitutionName, refreshInstitutionName } from '@/lib/institution';
import { useAuth } from './AuthContext';
import { useRealtimeSubscription } from '@/hooks/useRealtimeSubscription';
import { permissionEnforcementService } from '@/services/permissionEnforcementService';

/**
 * One institution per deployment. This context only exposes that institution's profile (from Settings) and the
 * published ERP configuration; there is no tenant switching.
 */
interface CollegeContextType {
  currentCollege: College;
  collegeConfig: MasterSystemConfigState;
  isModuleEnabled: (moduleId: string) => boolean;
  isFeatureEnabled: (featureId: string) => boolean;
  hasPermission: (action: string, resource: string) => boolean;
  reloadCollegeData: () => Promise<void>;
  isLoading: boolean;
}

const PLACEHOLDER: College = { id: INSTITUTION_ID, name: 'Your Institution', code: 'INST', institution_type: 'Paramedical', contact_email: '' };
// Persist context identity across Vite HMR reloads so mounted providers and consumers always match.
const COLLEGE_CONTEXT_KEY = '__adhityan_college_context__';
const g = globalThis as unknown as Record<string, React.Context<CollegeContextType | undefined> | undefined>;
const CollegeContext: React.Context<CollegeContextType | undefined> =
  g[COLLEGE_CONTEXT_KEY] ?? (g[COLLEGE_CONTEXT_KEY] = createContext<CollegeContextType | undefined>(undefined));

export function CollegeProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [currentCollege, setCurrentCollege] = useState<College>(PLACEHOLDER);
  const [collegeConfig, setCollegeConfig] = useState<MasterSystemConfigState>(buildInitialMasterConfigState());
  const [isLoading, setIsLoading] = useState(true);

  const loadData = useCallback(async (force = false) => {
    if (!force) setIsLoading(true);
    try {
      collegeDataService.setCollegeContext(INSTITUTION_ID);
      if (!user) {
        const [publicName, configRes] = await Promise.all([
          refreshInstitutionName().catch(() => ''),
          superAdminService.getMasterConfiguration({ includeDrafts: false, force }).catch(() => null),
        ]);
        const resolvedName = (publicName && publicName !== PLACEHOLDER.name ? publicName : '') ||
          (configRes?.globalSettings?.institutionName || '').trim();
        if (resolvedName && resolvedName !== PLACEHOLDER.name) {
          setCurrentCollege((prev) => ({
            ...prev,
            name: resolvedName,
            code: configRes?.globalSettings?.institutionCode || prev.code,
          }));
          setInstitutionName(resolvedName);
        }
        if (configRes) {
          setCollegeConfig((prev) =>
            prev.activeReleaseVersion === configRes.activeReleaseVersion &&
            prev.lastUpdated === configRes.lastUpdated
              ? prev
              : configRes
          );
        }
        return;
      }

      const [settingsRes, configRes] = await Promise.all([
        (supabase as any).from('institutional_settings').select('institution_name, institution_code, contact_email, contact_phone, address').limit(1).maybeSingle(),
        superAdminService.getMasterConfiguration({ includeDrafts: false, force }).catch(() => null),
      ]);
      const data = settingsRes?.data;
      if (data) {
        const name = (data.institution_name || '').trim() || PLACEHOLDER.name;
        const code = data.institution_code || PLACEHOLDER.code;
        const contact_email = data.contact_email || '';
        const contact_phone = data.contact_phone || undefined;
        const address = data.address || undefined;
        setCurrentCollege((prev) =>
          prev.name === name &&
          prev.code === code &&
          prev.contact_email === contact_email &&
          prev.contact_phone === contact_phone &&
          prev.address === address
            ? prev
            : { ...PLACEHOLDER, name, code, contact_email, contact_phone, address }
        );
        setInstitutionName(name);
      } else if (configRes?.globalSettings?.institutionName) {
        const fallbackConfigName = configRes.globalSettings.institutionName.trim();
        if (fallbackConfigName) {
          setCurrentCollege((prev) =>
            prev.name === fallbackConfigName &&
            prev.code === (configRes.globalSettings.institutionCode || prev.code)
              ? prev
              : { ...prev, name: fallbackConfigName, code: configRes.globalSettings.institutionCode || prev.code }
          );
          setInstitutionName(fallbackConfigName);
        }
      }
      if (configRes) {
        setCollegeConfig((prev) =>
          prev.activeReleaseVersion === configRes.activeReleaseVersion &&
          prev.lastUpdated === configRes.lastUpdated
            ? prev
            : configRes
        );
      }
    } catch (err) {
      console.error('Failed to load institution profile:', err);
    } finally {
      setIsLoading(false);
    }
  }, [user?.id]);

  useEffect(() => { void loadData(); }, [loadData]);

  const handleRemoteSync = useCallback(() => {
    // loadData(true) already fetches getMasterConfiguration with force; let permissionEnforcementService reuse TTL cache.
    void loadData(true);
    void refreshInstitutionName();
    void permissionEnforcementService.refreshConfig(false);
  }, [loadData]);

  useRealtimeSubscription({ table: 'app_settings', onChange: handleRemoteSync, onReconnect: handleRemoteSync });
  useRealtimeSubscription({ table: 'institutional_settings', onChange: handleRemoteSync, onReconnect: handleRemoteSync });

  useEffect(() => {
    const onPublished = () => handleRemoteSync();
    window.addEventListener('system_config_published', onPublished);
    window.addEventListener('institutional_settings_updated', onPublished);
    return () => {
      window.removeEventListener('system_config_published', onPublished);
      window.removeEventListener('institutional_settings_updated', onPublished);
    };
  }, [handleRemoteSync]);

  const isModuleEnabled = useCallback((moduleId: string): boolean => {
    const m = collegeConfig.modules.find(x => x.id === moduleId);
    return m ? !!m.enabled : true;
  }, [collegeConfig.modules]);

  const isFeatureEnabled = useCallback((featureId: string): boolean => {
    const f = collegeConfig.features.find(x => x.id === featureId);
    return f ? !!f.enabled : true;
  }, [collegeConfig.features]);

  const hasPermission = useCallback((action: string, resource: string): boolean => {
    const role = user?.role || 'student';
    if (role === 'admin') return true;
    const roleCfg = collegeConfig.roles?.[role];
    if (roleCfg) {
      if (roleCfg.status !== 'active') return false;
      if (Array.isArray(roleCfg.permissions) && roleCfg.permissions.length > 0) {
        return (
          roleCfg.permissions.includes('*') ||
          roleCfg.permissions.includes(`${resource}:manage`) ||
          roleCfg.permissions.includes(`${resource}:${action}`)
        );
      }
    }
    const rule = collegeConfig.permissions.find(p => p.role === role && p.resource === resource);
    return !rule || rule.actions.includes(action as any) || rule.actions.includes('manage');
  }, [user?.role, collegeConfig.roles, collegeConfig.permissions]);

  const contextValue = useMemo<CollegeContextType>(
    () => ({
      currentCollege,
      collegeConfig,
      isModuleEnabled,
      isFeatureEnabled,
      hasPermission,
      reloadCollegeData: loadData,
      isLoading,
    }),
    [currentCollege, collegeConfig, isModuleEnabled, isFeatureEnabled, hasPermission, loadData, isLoading]
  );

  return (
    <CollegeContext.Provider value={contextValue}>
      {children}
    </CollegeContext.Provider>
  );
}

export function useCollege() {
  const context = useContext(CollegeContext);
  if (!context) throw new Error('useCollege must be used within a CollegeProvider');
  return context;
}
