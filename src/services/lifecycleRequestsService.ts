import { supabase } from '@/lib/supabase';
import { compressImageFile } from '@/lib/imageCompression';

const sb: any = supabase;
const CONFIG_KEY = 'student_lifecycle_requests';

export type LifecycleRequestStatus = 'Pending' | 'Approved' | 'Rejected';
export type LifecycleRequestKind = 'discontinue' | 'transfer';

export interface LifecycleDocumentRef {
  name: string;
  path?: string;
  size: string;
  uploadedAt: string;
}

export interface LifecycleRequest {
  id: string;
  studentId: string;
  studentCode: string;
  studentName: string;
  currentDepartment: string;
  currentClass: string;
  kind: LifecycleRequestKind;
  reasonCategory: string;
  reason: string;
  remarks?: string;
  effectiveDate: string;
  targetDepartment?: string;
  targetClass?: string;
  targetSemester?: number | null;
  status: LifecycleRequestStatus;
  documents: LifecycleDocumentRef[];
  tcNumber?: string;
  tcIssuedAt?: string;
  requestedBy: string;
  reviewedBy?: string;
  reviewedAt?: string;
  createdAt: string;
}

export const lifecycleRequestsService = {
  async list(): Promise<LifecycleRequest[]> {
    try {
      const { data, error } = await sb
        .from('app_settings')
        .select('value')
        .eq('key', CONFIG_KEY)
        .maybeSingle();
      if (error || !data?.value || !Array.isArray(data.value)) return [];
      return data.value as LifecycleRequest[];
    } catch {
      return [];
    }
  },

  async saveAll(items: LifecycleRequest[]): Promise<void> {
    const { error } = await sb.rpc('app_settings_publish', {
      p_key: CONFIG_KEY,
      p_value: items,
      p_summary: 'Student discontinuation & transfer requests updated',
    });
    if (error) {
      const draft = await sb.rpc('app_settings_draft_save', {
        p_key: CONFIG_KEY,
        p_value: items,
      });
      if (draft.error) throw new Error(draft.error.message || error.message);
    }
  },

  async uploadSupportingDoc(studentId: string, file: File): Promise<LifecycleDocumentRef> {
    const uploadTarget = await compressImageFile(file, { maxDimension: 1920, quality: 0.86 });
    const size =
      uploadTarget.size >= 1048576
        ? `${(uploadTarget.size / 1048576).toFixed(1)} MB`
        : `${Math.max(1, Math.round(uploadTarget.size / 1024))} KB`;
    const safe = uploadTarget.name.replace(/[^\w.\-]+/g, '_');
    const path = `lifecycle/${studentId}/${Date.now()}_${safe}`;

    for (const bucket of ['naac-evidence', 'documents']) {
      const up = await supabase.storage.from(bucket).upload(path, uploadTarget, {
        upsert: false,
        contentType: uploadTarget.type || undefined,
      });
      if (!up.error) {
        return {
          name: uploadTarget.name,
          path: `${bucket}:${path}`,
          size,
          uploadedAt: new Date().toISOString().slice(0, 10),
        };
      }
    }

    // Fallback metadata reference if storage buckets are restricted
    return {
      name: uploadTarget.name,
      size,
      uploadedAt: new Date().toISOString().slice(0, 10),
    };
  },

  async getSignedUrl(storedPath?: string): Promise<string | null> {
    if (!storedPath || !storedPath.includes(':')) return null;
    const [bucket, ...rest] = storedPath.split(':');
    const path = rest.join(':');
    const { data, error } = await supabase.storage.from(bucket).createSignedUrl(path, 120);
    if (error || !data?.signedUrl) return null;
    return data.signedUrl;
  },
};
