import { supabase } from '@/lib/supabase';
import { compressImageFile } from '@/lib/imageCompression';
import { handleSupabaseError, AppError } from './api/errors';

export type StorageBucket = 'attachments' | 'documents' | 'avatars';

export interface BucketConfig {
  maxBytes: number;
  maxMB: number;
  allowedTypes: string[];
  allowedExtensions: string[];
}

export const ATTACHMENT_ALLOWED_TYPES = [
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/gif',
  'text/plain',
];

export const ATTACHMENT_ALLOWED_EXTENSIONS = [
  '.pdf',
  '.doc',
  '.docx',
  '.ppt',
  '.pptx',
  '.xls',
  '.xlsx',
  '.jpg',
  '.jpeg',
  '.png',
  '.gif',
  '.txt',
];

export const BUCKET_CONFIGS: Record<StorageBucket, BucketConfig> = {
  attachments: {
    maxBytes: 20 * 1024 * 1024,
    maxMB: 20,
    allowedTypes: ATTACHMENT_ALLOWED_TYPES,
    allowedExtensions: ATTACHMENT_ALLOWED_EXTENSIONS,
  },
  documents: {
    maxBytes: 50 * 1024 * 1024,
    maxMB: 50,
    allowedTypes: [
      'application/pdf',
      'application/vnd.ms-excel',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.ms-powerpoint',
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      'image/png',
      'image/jpeg',
      'text/plain',
    ],
    allowedExtensions: ['.pdf', '.xls', '.xlsx', '.doc', '.docx', '.ppt', '.pptx', '.png', '.jpeg', '.jpg', '.txt'],
  },
  avatars: {
    maxBytes: 10 * 1024 * 1024,
    maxMB: 10,
    allowedTypes: [
      'image/png',
      'image/jpeg',
      'image/jpg',
      'image/webp',
      'image/gif',
    ],
    allowedExtensions: ['.png', '.jpeg', '.jpg', '.webp', '.gif'],
  },
};

function getFileExtension(fileName: string): string {
  const clean = String(fileName || '').trim().toLowerCase();
  const idx = clean.lastIndexOf('.');
  return idx >= 0 ? clean.slice(idx) : '';
}

export const storageService = {
  validateFile(bucket: StorageBucket, file: File, maxMBOverride?: number): { valid: boolean; error?: string } {
    const config = BUCKET_CONFIGS[bucket];
    if (!config) {
      return { valid: false, error: `Invalid storage bucket "${bucket}"` };
    }

    const effectiveMaxMB = maxMBOverride && maxMBOverride > 0 ? maxMBOverride : config.maxMB;
    const effectiveMaxBytes = effectiveMaxMB * 1024 * 1024;
    if (file.size > effectiveMaxBytes) {
      return {
        valid: false,
        error: `File "${file.name}" exceeds the ${effectiveMaxMB}MB limit (${(file.size / (1024 * 1024)).toFixed(1)}MB).`,
      };
    }

    const ext = getFileExtension(file.name);
    const mime = String(file.type || '').trim().toLowerCase();
    const hasAllowedExt = !ext ? false : config.allowedExtensions.includes(ext);
    const isGenericMime = !mime || mime === 'application/octet-stream';
    const hasAllowedMime = mime ? config.allowedTypes.includes(mime) : false;

    if (!hasAllowedExt && !hasAllowedMime) {
      return {
        valid: false,
        error: `File "${file.name}" (${mime || ext || 'unknown'}) is not supported for ${bucket}. Allowed: ${config.allowedExtensions.join(', ')}`,
      };
    }

    // Reject files whose MIME is explicitly known and disallowed (e.g., executable spoofed as .pdf? No, if MIME is non-generic and not allowed)
    if (!isGenericMime && !hasAllowedMime) {
      return {
        valid: false,
        error: `File type "${mime}" for "${file.name}" is not allowed for ${bucket}. Allowed: ${config.allowedExtensions.join(', ')}`,
      };
    }

    if (ext && !config.allowedExtensions.includes(ext)) {
      return {
        valid: false,
        error: `File extension "${ext}" for "${file.name}" is not supported for ${bucket}. Allowed: ${config.allowedExtensions.join(', ')}`,
      };
    }

    return { valid: true };
  },

  async uploadFile(
    bucket: StorageBucket,
    file: File,
    folder: string = 'general',
    options?: { maxSizeMB?: number; onProgress?: (percent: number) => void }
  ): Promise<{ path: string; storageRef: string; publicUrl: string; signedUrl?: string }> {
    options?.onProgress?.(10);
    const uploadTarget = await compressImageFile(file, {
      maxDimension: bucket === 'avatars' ? 512 : 1920,
      quality: bucket === 'avatars' ? 0.85 : 0.86,
    });

    const validation = this.validateFile(bucket, uploadTarget, options?.maxSizeMB);
    if (!validation.valid) {
      throw new AppError({ message: validation.error || `File "${file.name}" failed validation` });
    }

    try {
      options?.onProgress?.(35);
      const sanitizedName = uploadTarget.name.replace(/[^a-zA-Z0-9._-]/g, '_');
      const timestamp = Date.now();
      const cleanFolder = String(folder || 'general').replace(/^\/+|\/+$/g, '');
      const filePath = cleanFolder ? `${cleanFolder}/${timestamp}_${sanitizedName}` : `${timestamp}_${sanitizedName}`;

      const { data, error } = await supabase.storage
        .from(bucket)
        .upload(filePath, uploadTarget, {
          cacheControl: '3600',
          upsert: false,
          contentType: uploadTarget.type || undefined,
        });

      if (error) throw error;
      if (!data?.path) {
        throw new Error('Supabase Storage did not return an uploaded file path.');
      }

      options?.onProgress?.(80);
      const storageRef = `${bucket}/${data.path}`;

      if (bucket === 'avatars') {
        const { data: publicData } = supabase.storage
          .from(bucket)
          .getPublicUrl(data.path);
        options?.onProgress?.(100);
        return {
          path: data.path,
          storageRef,
          publicUrl: publicData.publicUrl,
        };
      }

      // Private buckets (attachments, documents) always use fresh signed URLs for previewing
      const { data: signedData, error: signedErr } = await supabase.storage
        .from(bucket)
        .createSignedUrl(data.path, 3600);

      options?.onProgress?.(100);
      if (signedErr || !signedData?.signedUrl) {
        return {
          path: data.path,
          storageRef,
          publicUrl: storageRef,
        };
      }

      return {
        path: data.path,
        storageRef,
        publicUrl: signedData.signedUrl,
        signedUrl: signedData.signedUrl,
      };
    } catch (error) {
      throw handleSupabaseError(error, `Failed to upload "${file.name}" to ${bucket}`);
    }
  },

  async resolveAttachmentUrl(rawUrl: string, expiresIn = 3600): Promise<string> {
    const clean = String(rawUrl || '').trim();
    if (!clean) return clean;
    if (clean.startsWith('data:')) return clean;
    try {
      const storageUrlMatch = clean.match(/\/storage\/v1\/object\/(?:public|sign|authenticated)\/(attachments|documents|admission-documents|naac-evidence|staff_documents|student_documents)\/([^?]+)/i);
      if (storageUrlMatch) {
        const bucket = storageUrlMatch[1];
        const objPath = decodeURIComponent(storageUrlMatch[2]);
        const { data, error } = await supabase.storage.from(bucket).createSignedUrl(objPath, expiresIn);
        if (!error && data?.signedUrl) return data.signedUrl;
      }
      if (!/^https?:\/\//i.test(clean) && /^(attachments|documents)\//i.test(clean)) {
        const slashIdx = clean.indexOf('/');
        const bucket = clean.slice(0, slashIdx);
        const objPath = clean.slice(slashIdx + 1);
        const { data, error } = await supabase.storage.from(bucket).createSignedUrl(objPath, expiresIn);
        if (!error && data?.signedUrl) return data.signedUrl;
      }
      // Bare relative path (e.g. "teacher-1/assignments/1700_file.pdf" or "assignments/1700_file.pdf")
      if (!/^https?:\/\//i.test(clean) && clean.includes('/') && !/\s/.test(clean)) {
        const { data, error } = await supabase.storage.from('attachments').createSignedUrl(clean, expiresIn);
        if (!error && data?.signedUrl) return data.signedUrl;
      }
    } catch {
      // fallback to original URL
    }
    return clean;
  },

  getAttachmentMetadata(rawRef: string): { fileName: string; fileType: string; extension: string; isPreviewable: boolean } {
    const clean = String(rawRef || '').trim();
    if (!clean) return { fileName: 'Attachment', fileType: 'FILE', extension: '', isPreviewable: false };
    if (clean.startsWith('data:')) {
      const mimeMatch = clean.match(/^data:([^;]+);/i);
      const mime = (mimeMatch?.[1] || '').toLowerCase();
      const typeLabel = mime.includes('pdf') ? 'PDF' : mime.startsWith('image/') ? (mime.split('/')[1]?.toUpperCase() || 'PNG') : 'FILE';
      return { fileName: `Uploaded ${typeLabel}`, fileType: typeLabel, extension: '', isPreviewable: mime.includes('pdf') || mime.startsWith('image/') };
    }

    const withoutQuery = clean.split('?')[0];
    let rawName = withoutQuery.split('/').pop() || withoutQuery;
    try {
      rawName = decodeURIComponent(rawName);
    } catch {
      // Keep rawName if malformed URI
    }
    // Strip leading "<13-digit-timestamp>_" added by uploadFile
    const displayName = rawName.replace(/^\d{10,14}_/, '') || rawName;
    const ext = getFileExtension(displayName).replace(/^\./, '').toUpperCase();
    const extLower = ext.toLowerCase();
    const fileType = ext || 'LINK';
    const isPreviewable = !extLower || ['pdf', 'jpg', 'jpeg', 'png', 'gif', 'webp', 'txt'].includes(extLower);
    return { fileName: displayName, fileType, extension: extLower, isPreviewable };
  },

  async downloadAttachment(rawRef: string, preferredFileName?: string): Promise<void> {
    const clean = String(rawRef || '').trim();
    if (!clean) throw new Error('Attachment URL is missing.');
    const resolved = await this.resolveAttachmentUrl(clean, 3600);
    if (!resolved || (!/^https?:\/\//i.test(resolved) && !resolved.startsWith('data:'))) {
      throw new Error('Unable to generate a secure download link for this file. Please check your permissions or try again.');
    }
    const meta = this.getAttachmentMetadata(clean);
    const fileName = preferredFileName || meta.fileName || 'attachment';

    const triggerLink = (href: string, downloadName: string) => {
      const link = document.createElement('a');
      link.href = href;
      link.download = downloadName;
      link.rel = 'noopener noreferrer';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    };

    if (resolved.startsWith('data:')) {
      triggerLink(resolved, fileName);
      return;
    }

    let res: Response;
    try {
      res = await fetch(resolved);
    } catch {
      // Cross-origin fallback for external third-party URLs only
      if (!resolved.includes('/storage/v1/object/')) {
        window.open(resolved, '_blank', 'noopener,noreferrer');
        return;
      }
      throw new Error('Network error while downloading the file from secure storage.');
    }
    if (!res.ok) {
      throw new Error(`Failed to download file (${res.status} ${res.statusText || 'Unauthorized'}).`);
    }
    const blob = await res.blob();
    const blobUrl = URL.createObjectURL(blob);
    triggerLink(blobUrl, fileName);
    setTimeout(() => URL.revokeObjectURL(blobUrl), 10_000);
  },

  async getSignedUrl(bucket: StorageBucket, path: string, expiresIn = 3600): Promise<string> {
    try {
      const { data, error } = await supabase.storage
        .from(bucket)
        .createSignedUrl(path, expiresIn);

      if (error) throw error;
      return data.signedUrl;
    } catch (error) {
      throw handleSupabaseError(error, 'Failed to generate signed download URL');
    }
  },

  async deleteFile(bucket: StorageBucket, path: string): Promise<void> {
    try {
      const { error } = await supabase.storage
        .from(bucket)
        .remove([path]);

      if (error) throw error;
    } catch (error) {
      throw handleSupabaseError(error, 'Failed to delete file from storage');
    }
  },

  getPublicUrl(bucket: StorageBucket, path: string): string {
    const { data } = supabase.storage.from(bucket).getPublicUrl(path);
    return data.publicUrl;
  },
};

export default storageService;

