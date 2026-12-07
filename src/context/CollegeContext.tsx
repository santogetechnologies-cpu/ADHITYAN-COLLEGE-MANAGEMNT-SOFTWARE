import React, { createContext, useContext, useState, useEffect, useCallback, useMemo, ReactNode } from 'react';
import { College, INSTITUTION_ID } from '@/types/institution.types';
import { MasterSystemConfigState } from '@/types/superAdmin.types';
import { buildInitialMasterConfigState } from '@/services/superAdminDefaults';
import { superAdminService } from '@/services/superAdminService';
import { collegeDataService } from '@/services/collegeDataService';
import { supabase } from '@/lib/supabase';
import { setInstitutionName } from '@/lib/institution';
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
const CollegeContext = createContext<CollegeContextType | undefined>(undefined);

export function CollegeProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [currentCollege, setCurrentCollege] = useState<College>(PLACEHOLDER);
  const [collegeConfig, setCollegeConfig] = useState<MasterSystemConfigState>(buildInitialMasterConfigState());
  const [isLoading, setIsLoading] = useState(true);

  const loadData = useCallback(async (force = false) => {
    if (!user) { setIsLoading(false); return; }
    if (!force) setIsLoading(true);
    try {
      collegeDataService.setCollegeContext(INSTITUTION_ID);
      const [settingsRes, configRes] = await Promise.all([
        (supabase as any).from('institutional_settings').select('institution_name, institution_code, contact_email, contact_phone, address').limit(1).maybeSingle(),
        superAdminService.getMasterConfiguration({ includeDrafts: false, force }).catch(() => null),
      ]);
      const data = settingsRes?.data;
      if (data) {
        const name = (data.institution_name || '').trim() || PLACEHOLDER.name;
        setCurrentCollege({ ...PLACEHOLDER, name, code: data.institution_code || PLACEHOLDER.code, contact_email: data.contact_email || '', contact_phone: data.contact_phone || undefined, address: data.address || undefined });
        setInstitutionName(name);
      }
      if (configRes) {
        setCollegeConfig(configRes);
      }
    } catch (err) {
      console.error('Failed to load institution profile:', err);
    } finally {
      setIsLoading(false);
    }
  }, [user?.id]);

  useEffect(() => { void loadData(); }, [loadData]);

  const handleRemoteSync = useCallback(() => {
    void loadData(true);
    void permissionEnforcementService.refreshConfig(true);
  }, [loadData]);

  useRealtimeSubscription({ table: 'app_settings', onChange: handleRemoteSync, onReconnect: handleRemoteSync });

  useEffect(() => {
    const onPublished = () => handleRemoteSync();
    window.addEventListener('system_config_published', onPublished);
    return () => window.removeEventListener('system_config_published', onPublished);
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
