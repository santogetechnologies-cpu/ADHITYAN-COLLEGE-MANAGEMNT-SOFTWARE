import { supabase } from '@/lib/supabase';
import { compressImageFile } from '@/lib/imageCompression';

const sb: any = supabase;
const BUCKET = 'naac-evidence';
const EXT_CONFIG_KEY = 'naac_extended_config';
const fail = (e: any): never => { throw new Error(e?.message || 'Request failed'); };

export interface NaacMetric {
  id: string;
  criterion_number: number;
  metric_code: string;
  title: string;
  status: 'Pending' | 'In progress' | 'Completed';
  academic_year: string | null;
  quantitative_value: number | null;
  description: string | null;
  remarks: string | null;
  updated_at: string;
}

export type NaacVerificationStatus = 'Draft' | 'Pending' | 'Verified' | 'Rejected';

export interface NaacMetricExtendedMeta {
  verificationStatus: NaacVerificationStatus;
  assignedStaffId?: string;
  assignedStaffName?: string;
  department?: string;
  requirements?: string;
}

export interface NaacDocumentExtendedMeta {
  department?: string;
  academicYear?: string;
  description?: string;
}

export interface NaacFrameworkSettings {
  establishmentYear: string;
  aisheCode: string;
  recognitionDetails: string;
  accreditationCycle: string;
  assessmentPeriod: string;
  academicYears: string[];
  applicableCriteria: number[];
  coordinatorId?: string;
  coordinatorName: string;
  evidenceCategories: string[];
  requireVerificationBeforeReport: boolean;
  emailNotifications: boolean;
  smsNotifications: boolean;
  reminderFrequency: string;
  autoBackup: boolean;
  documentRetention: string;
  facultyAccess: boolean;
  studentAccess: boolean;
  publicAccess: boolean;
}

export interface NaacExtendedConfig {
  metricMeta: Record<string, NaacMetricExtendedMeta>;
  documentMeta: Record<string, NaacDocumentExtendedMeta>;
  settings: NaacFrameworkSettings;
}

export const DEFAULT_NAAC_FRAMEWORK_SETTINGS: NaacFrameworkSettings = {
  establishmentYear: '2020',
  aisheCode: '',
  recognitionDetails: 'Affiliated & Recognized Independent Paramedical Institution',
  accreditationCycle: '1st',
  assessmentPeriod: '2022-2027',
  academicYears: ['2022-23', '2023-24', '2024-25', '2025-26', '2026-27'],
  applicableCriteria: [1, 2, 3, 4, 5, 6, 7],
  coordinatorId: '',
  coordinatorName: 'Internal Quality Assurance Cell (IQAC)',
  evidenceCategories: [
    'Policy Document',
    'Data Sheet',
    'Supporting Document',
    'Photograph',
    'Certificate',
    'Report',
    'Presentation',
    'Other',
  ],
  requireVerificationBeforeReport: true,
  emailNotifications: true,
  smsNotifications: false,
  reminderFrequency: 'weekly',
  autoBackup: true,
  documentRetention: '7',
  facultyAccess: true,
  studentAccess: false,
  publicAccess: false,
};

export const naacService = {
  async metrics(): Promise<NaacMetric[]> {
    const { data, error } = await sb.from('naac_metrics').select('*').order('metric_code');
    if (error) fail(error);
    return data || [];
  },

  async addMetric(m: {
    criterion_number: number;
    metric_code: string;
    title: string;
    description?: string | null;
    academic_year?: string | null;
    quantitative_value?: number | null;
    remarks?: string | null;
    status?: NaacMetric['status'];
  }): Promise<NaacMetric> {
    const { data, error } = await sb.from('naac_metrics').insert(m).select().single();
    if (error) fail(error.code === '23505' ? { message: `Metric ${m.metric_code} already exists.` } : error);
    return data;
  },

  async updateMetric(
    id: string,
    patch: Partial<Pick<NaacMetric, 'status' | 'academic_year' | 'quantitative_value' | 'description' | 'remarks' | 'title'>>
  ): Promise<void> {
    const { error } = await sb
      .from('naac_metrics')
      .update({ ...patch, updated_at: new Date().toISOString() })
      .eq('id', id);
    if (error) fail(error);
  },

  async deleteMetric(id: string): Promise<void> {
    const { error } = await sb.from('naac_metrics').delete().eq('id', id);
    if (error) fail(error);
  },

  /** Uploads the real file to the private bucket and records it. Prevents duplicates & rolls back on error. */
  async addEvidence(
    file: File,
    meta: {
      title: string;
      criterion: number;
      metricCode: string;
      evidenceType: string;
      tags: string[];
      userId?: string;
      allowDuplicate?: boolean;
    }
  ): Promise<string | undefined> {
    if (file.size > 50 * 1024 * 1024) throw new Error('File is larger than 50 MB.');

    if (!meta.allowDuplicate) {
      const { data: existing } = await sb
        .from('naac_documents')
        .select('id, filename, title')
        .eq('metric_code', meta.metricCode)
        .eq('filename', file.name)
        .limit(1);
      if (Array.isArray(existing) && existing.length > 0) {
        throw new Error(`Duplicate file "${file.name}" already exists for metric ${meta.metricCode}.`);
      }
    }

    const uploadTarget = await compressImageFile(file, { maxDimension: 1920, quality: 0.86 });
    const safe = uploadTarget.name.replace(/[^\w.\-]+/g, '_');
    const path = `criterion-${meta.criterion}/${Date.now()}_${safe}`;
    const up = await supabase.storage.from(BUCKET).upload(path, uploadTarget, {
      upsert: false,
      contentType: uploadTarget.type || undefined,
    });
    if (up.error) fail(up.error);

    const { data: inserted, error } = await sb
      .from('naac_documents')
      .insert({
        title: meta.title,
        filename: uploadTarget.name,
        file_url: path,
        criterion_number: meta.criterion,
        metric_code: meta.metricCode,
        evidence_type: meta.evidenceType,
        file_type: uploadTarget.name.split('.').pop()?.toUpperCase() || 'FILE',
        file_size:
          uploadTarget.size >= 1048576
            ? `${(uploadTarget.size / 1048576).toFixed(1)} MB`
            : `${Math.max(1, Math.round(uploadTarget.size / 1024))} KB`,
        tags: meta.tags,
        uploaded_by: meta.userId ?? null,
      })
      .select('id')
      .single();

    if (error) {
      await supabase.storage.from(BUCKET).remove([path]);
      fail(error);
    }
    return inserted?.id;
  },

  async updateEvidence(
    id: string,
    patch: {
      title?: string;
      criterion_number?: number;
      metric_code?: string;
      evidence_type?: string;
      tags?: string[];
    }
  ): Promise<void> {
    const { error } = await sb.from('naac_documents').update(patch).eq('id', id);
    if (error) fail(error);
  },

  async replaceEvidence(
    id: string,
    oldPath: string | null | undefined,
    criterion: number,
    newFile: File
  ): Promise<void> {
    const uploadTarget = await compressImageFile(newFile, { maxDimension: 1920, quality: 0.86 });
    if (uploadTarget.size > 50 * 1024 * 1024) throw new Error('File is larger than 50 MB.');
    const safe = uploadTarget.name.replace(/[^\w.\-]+/g, '_');
    const newPath = `criterion-${criterion}/${Date.now()}_${safe}`;
    const up = await supabase.storage.from(BUCKET).upload(newPath, uploadTarget, {
      upsert: false,
      contentType: uploadTarget.type || undefined,
    });
    if (up.error) fail(up.error);

    const { error } = await sb
      .from('naac_documents')
      .update({
        filename: uploadTarget.name,
        file_url: newPath,
        file_type: uploadTarget.name.split('.').pop()?.toUpperCase() || 'FILE',
        file_size:
          uploadTarget.size >= 1048576
            ? `${(uploadTarget.size / 1048576).toFixed(1)} MB`
            : `${Math.max(1, Math.round(uploadTarget.size / 1024))} KB`,
      })
      .eq('id', id);

    if (error) {
      await supabase.storage.from(BUCKET).remove([newPath]);
      fail(error);
    }
    if (oldPath) {
      await supabase.storage.from(BUCKET).remove([oldPath]).catch(() => undefined);
    }
  },

  async signedUrl(path: string, download?: string): Promise<string> {
    const { data, error } = await supabase.storage
      .from(BUCKET)
      .createSignedUrl(path, 120, download ? { download } : undefined);
    if (error || !data?.signedUrl) fail(error || { message: 'File is not available.' });
    return data!.signedUrl;
  },

  async deleteEvidence(id: string, path?: string | null): Promise<void> {
    const { error } = await sb.from('naac_documents').delete().eq('id', id);
    if (error) fail(error);
    if (path) await supabase.storage.from(BUCKET).remove([path]);
  },

  async getExtendedConfig(): Promise<NaacExtendedConfig> {
    try {
      const { data, error } = await sb
        .from('app_settings')
        .select('value')
        .eq('key', EXT_CONFIG_KEY)
        .maybeSingle();
      if (error || !data?.value || typeof data.value !== 'object') {
        return {
          metricMeta: {},
          documentMeta: {},
          settings: { ...DEFAULT_NAAC_FRAMEWORK_SETTINGS },
        };
      }
      const val = data.value as Partial<NaacExtendedConfig>;
      return {
        metricMeta: val.metricMeta || {},
        documentMeta: val.documentMeta || {},
        settings: { ...DEFAULT_NAAC_FRAMEWORK_SETTINGS, ...(val.settings || {}) },
      };
    } catch {
      return {
        metricMeta: {},
        documentMeta: {},
        settings: { ...DEFAULT_NAAC_FRAMEWORK_SETTINGS },
      };
    }
  },

  async saveExtendedConfig(config: NaacExtendedConfig): Promise<void> {
    const { error } = await sb.rpc('app_settings_publish', {
      p_key: EXT_CONFIG_KEY,
      p_value: config,
      p_summary: 'NAAC configuration and metadata updated',
    });
    if (error) {
      const draft = await sb.rpc('app_settings_draft_save', {
        p_key: EXT_CONFIG_KEY,
        p_value: config,
      });
      if (draft.error) throw new Error(draft.error.message || error.message);
    }
  },
};
