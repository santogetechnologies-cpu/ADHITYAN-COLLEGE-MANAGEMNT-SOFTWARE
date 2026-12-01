import React, { createContext, useContext, useState, useEffect, useCallback, useMemo, ReactNode } from 'react';
import { db } from '@/services/supabase/database';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/context/AuthContext';
import {
  naacService,
  DEFAULT_NAAC_FRAMEWORK_SETTINGS,
  type NaacMetric,
  type NaacExtendedConfig,
  type NaacMetricExtendedMeta,
  type NaacDocumentExtendedMeta,
  type NaacFrameworkSettings,
} from '@/services/naacService';
import { fetchEmployeeDirectory } from '@/services/employeeDirectoryService';
import { validateNAACData, type NAACValidationIssue } from '@/lib/naacValidation';

export interface NAACDocument {
  id: string;
  title: string;
  filename: string;
  criterionNumber: number;
  metricCode: string;
  evidenceType: string;
  uploadDate: string;
  fileType: string;
  fileSize: string;
  tags: string[];
  fileUrl?: string | null;
}

export interface CriterionProgress {
  criterionNumber: number;
  completionPercentage: number;
  totalMetrics: number;
  completedMetrics: number;
  lastUpdated: string;
}

export interface NAACData {
  documents: NAACDocument[];
  metrics: NaacMetric[];
  criterionProgress: CriterionProgress[];
  institutionName: string;
  academicYear: string;
  departments: Array<{ id: string; name: string; code?: string | null }>;
  staff: Array<{ id: string; employeeId?: string; name: string; role: string; department_id?: string | null; email?: string | null }>;
  currentUser: {
    role: string;
    name: string;
    permissions: string[];
  };
}

interface NAACContextType {
  naacData: NAACData;
  extendedConfig: NaacExtendedConfig;
  validationIssues: NAACValidationIssue[];
  reload: () => Promise<void>;
  saveMetricMeta: (metricId: string, patch: Partial<NaacMetricExtendedMeta>) => Promise<void>;
  saveDocumentMeta: (docId: string, patch: Partial<NaacDocumentExtendedMeta>) => Promise<void>;
  saveFrameworkSettings: (patch: Partial<NaacFrameworkSettings>) => Promise<void>;
  isLoading: boolean;
  loadError: string | null;
  canEdit: boolean;
  canUpload: boolean;
}

const NAACContext = createContext<NAACContextType | undefined>(undefined);

const initialProgress: CriterionProgress[] = [
  { criterionNumber: 1, completionPercentage: 0, totalMetrics: 10, completedMetrics: 0, lastUpdated: '' },
  { criterionNumber: 2, completionPercentage: 0, totalMetrics: 10, completedMetrics: 0, lastUpdated: '' },
  { criterionNumber: 3, completionPercentage: 0, totalMetrics: 10, completedMetrics: 0, lastUpdated: '' },
  { criterionNumber: 4, completionPercentage: 0, totalMetrics: 10, completedMetrics: 0, lastUpdated: '' },
  { criterionNumber: 5, completionPercentage: 0, totalMetrics: 10, completedMetrics: 0, lastUpdated: '' },
  { criterionNumber: 6, completionPercentage: 0, totalMetrics: 10, completedMetrics: 0, lastUpdated: '' },
  { criterionNumber: 7, completionPercentage: 0, totalMetrics: 10, completedMetrics: 0, lastUpdated: '' }
];

const initialDocuments: NAACDocument[] = [];

export function NAACProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [naacData, setNAACData] = useState<NAACData>({
    documents: initialDocuments,
    metrics: [],
    criterionProgress: initialProgress,
    institutionName: 'Adithyan College',
    academicYear: '2026-2027',
    departments: [],
    staff: [],
    currentUser: {
      role: user?.role || 'naac_coordinator',
      name: user?.name || user?.email || 'Institutional Staff',
      permissions: []
    }
  });
  const [extendedConfig, setExtendedConfig] = useState<NaacExtendedConfig>({
    metricMeta: {},
    documentMeta: {},
    settings: { ...DEFAULT_NAAC_FRAMEWORK_SETTINGS },
  });
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const canEdit = ['admin', 'principal', 'naac_coordinator'].includes(user?.role ?? '');
  const canUpload = ['admin', 'principal', 'naac_coordinator', 'hod', 'teacher'].includes(user?.role ?? '');

  const reload = useCallback(async () => {
    try {
      const [progressRes, docsRes, metrics, instSettings, depts, empDirectory, extCfg] = await Promise.all([
        db.getNAACCriterionProgress(),
        db.getNAACDocuments(),
        naacService.metrics(),
        db.getInstitutionalSettings().catch(() => null),
        db.getDepartments().catch(() => []),
        fetchEmployeeDirectory().catch(() => []),
        naacService.getExtendedConfig(),
      ]);
      setExtendedConfig(extCfg);

      const dynamicCriterionProgress: CriterionProgress[] = [1, 2, 3, 4, 5, 6, 7].map((cNum) => {
        const cMetrics = metrics.filter((m) => m.criterion_number === cNum);
        if (cMetrics.length > 0) {
          const completed = cMetrics.filter((m) => {
            const vStatus = extCfg.metricMeta[m.id]?.verificationStatus;
            return m.status === 'Completed' || vStatus === 'Verified';
          }).length;
          const lastUpdated = cMetrics
            .map((m) => m.updated_at || '')
            .sort()
            .pop()?.split('T')[0] || '';
          return {
            criterionNumber: cNum,
            totalMetrics: cMetrics.length,
            completedMetrics: completed,
            completionPercentage: Math.round((completed / cMetrics.length) * 100),
            lastUpdated,
          };
        }
        const remote = progressRes.find((p) => p.criterion_number === cNum);
        return remote
          ? {
              criterionNumber: remote.criterion_number,
              completionPercentage: remote.completion_percentage,
              totalMetrics: remote.total_metrics,
              completedMetrics: remote.completed_metrics,
              lastUpdated: remote.last_updated ? remote.last_updated.split('T')[0] : '',
            }
          : { criterionNumber: cNum, completionPercentage: 0, totalMetrics: 0, completedMetrics: 0, lastUpdated: '' };
      });

      setNAACData(prev => ({
        ...prev,
        metrics,
        institutionName: instSettings?.institution_name || prev.institutionName,
        academicYear: instSettings?.academic_year || prev.academicYear,
        departments: (depts || []).map((d: any) => ({ id: d.id, name: d.name, code: d.code })),
        staff: empDirectory.map((e) => ({
          id: e.id,
          employeeId: e.employeeId,
          name: e.name,
          role: e.role,
          department_id: e.department || null,
          email: e.email,
        })),
        currentUser: {
          role: user?.role || prev.currentUser.role,
          name: user?.name || user?.email || prev.currentUser.name,
          permissions: canEdit ? ['read', 'write', 'approve', 'delete'] : canUpload ? ['read', 'upload'] : ['read']
        },
        criterionProgress: dynamicCriterionProgress,
        documents: docsRes.map(d => ({
          id: d.id, title: d.title, filename: d.filename, criterionNumber: d.criterion_number, metricCode: d.metric_code,
          evidenceType: d.evidence_type, uploadDate: d.created_at ? d.created_at.split('T')[0] : '', fileType: d.file_type,
          fileSize: d.file_size || '', tags: d.tags || [], fileUrl: d.file_url ?? null
        }))
      }));
      setLoadError(null);
    } catch (err: any) {
      setLoadError(err?.message || 'Could not load accreditation data.');
    } finally {
      setIsLoading(false);
    }
  }, [user?.role, user?.name, user?.email, canEdit, canUpload]);

  const saveMetricMeta = useCallback(async (metricId: string, patch: Partial<NaacMetricExtendedMeta>) => {
    const next: NaacExtendedConfig = {
      ...extendedConfig,
      metricMeta: {
        ...extendedConfig.metricMeta,
        [metricId]: {
          verificationStatus: 'Draft',
          ...(extendedConfig.metricMeta[metricId] || {}),
          ...patch,
        },
      },
    };
    await naacService.saveExtendedConfig(next);
    setExtendedConfig(next);
  }, [extendedConfig]);

  const saveDocumentMeta = useCallback(async (docId: string, patch: Partial<NaacDocumentExtendedMeta>) => {
    const next: NaacExtendedConfig = {
      ...extendedConfig,
      documentMeta: {
        ...extendedConfig.documentMeta,
        [docId]: {
          ...(extendedConfig.documentMeta[docId] || {}),
          ...patch,
        },
      },
    };
    await naacService.saveExtendedConfig(next);
    setExtendedConfig(next);
  }, [extendedConfig]);

  const saveFrameworkSettings = useCallback(async (patch: Partial<NaacFrameworkSettings>) => {
    const next: NaacExtendedConfig = {
      ...extendedConfig,
      settings: {
        ...extendedConfig.settings,
        ...patch,
      },
    };
    await naacService.saveExtendedConfig(next);
    setExtendedConfig(next);
  }, [extendedConfig]);

  useEffect(() => { void reload(); }, [reload]);

  useEffect(() => {
    const channel = supabase
      .channel('naac-live-sync')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'naac_metrics' }, () => { void reload(); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'naac_documents' }, () => { void reload(); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'naac_criterion_progress' }, () => { void reload(); })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [reload]);

  const validationIssues = useMemo(
    () => validateNAACData(naacData.metrics, naacData.documents),
    [naacData.metrics, naacData.documents]
  );

  return (
    <NAACContext.Provider
      value={{
        naacData,
        extendedConfig,
        validationIssues,
        reload,
        saveMetricMeta,
        saveDocumentMeta,
        saveFrameworkSettings,
        isLoading,
        loadError,
        canEdit,
        canUpload,
      }}
    >
      {children}
    </NAACContext.Provider>
  );
}

export function useNAAC() {
  const context = useContext(NAACContext);
  if (context === undefined) {
    throw new Error('useNAAC must be used within a NAACProvider');
  }
  return context;
}
