export interface ImageCompressionOptions {
  /** Maximum width or height in pixels (aspect ratio preserved). Default: 1920 */
  maxDimension?: number;
  /** Output quality (0 to 1) for JPEG/WebP. Default: 0.85 */
  quality?: number;
  /** Skip compression if file is already smaller than this in bytes. Default: 25 KB */
  minSizeBytes?: number;
  /** Only keep compressed output if size <= original * minSavingsRatio. Default: 0.95 */
  minSavingsRatio?: number;
}

const COMPRESSIBLE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

const COMPRESSIBLE_EXTS = new Set(['jpg', 'jpeg', 'png', 'webp']);

export function isCompressibleImageFile(file: { type?: string; name?: string } | null | undefined): boolean {
  if (!file) return false;
  const mime = (file.type || '').toLowerCase();
  if (COMPRESSIBLE_MIME_TYPES.has(mime)) return true;
  const ext = (file.name || '').split('.').pop()?.toLowerCase() || '';
  return COMPRESSIBLE_EXTS.has(ext);
}

function resolveMimeType(fileName: string, mimeType?: string): 'image/jpeg' | 'image/png' | 'image/webp' {
  const lower = (mimeType || '').toLowerCase();
  if (lower === 'image/png') return 'image/png';
  if (lower === 'image/webp') return 'image/webp';
  if (lower === 'image/jpeg' || lower === 'image/jpg') return 'image/jpeg';
  const ext = fileName.split('.').pop()?.toLowerCase();
  if (ext === 'png') return 'image/png';
  if (ext === 'webp') return 'image/webp';
  return 'image/jpeg';
}

function loadBitmapOrImage(blob: Blob): Promise<{ width: number; height: number; draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void; cleanup: () => void }> {
  if (typeof createImageBitmap === 'function') {
    return createImageBitmap(blob).then((bitmap) => ({
      width: bitmap.width,
      height: bitmap.height,
      draw: (ctx, w, h) => ctx.drawImage(bitmap, 0, 0, w, h),
      cleanup: () => bitmap.close(),
    }));
  }
  return new Promise((resolve, reject) => {
    if (typeof Image === 'undefined' || typeof URL === 'undefined') {
      reject(new Error('Image decoding not supported in this environment'));
      return;
    }
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      resolve({
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
        draw: (ctx, w, h) => ctx.drawImage(img, 0, 0, w, h),
        cleanup: () => URL.revokeObjectURL(url),
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Failed to decode image'));
    };
    img.src = url;
  });
}

function canvasToBlob(canvas: HTMLCanvasElement, mimeType: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((b) => resolve(b), mimeType, quality);
  });
}

/**
 * Compresses a Blob image in-browser without changing its filename or MIME type.
 * Returns the original blob if compression does not achieve at least 5% savings or fails.
 */
export async function compressImageBlob(
  blob: Blob,
  fileName: string,
  mimeType?: string,
  options: ImageCompressionOptions = {}
): Promise<Blob> {
  const {
    maxDimension = 1920,
    quality = 0.85,
    minSizeBytes = 25 * 1024,
    minSavingsRatio = 0.95,
  } = options;

  if (typeof document === 'undefined') return blob;
  if (!isCompressibleImageFile({ type: mimeType || blob.type, name: fileName })) return blob;
  if (blob.size <= minSizeBytes) return blob;

  const targetMime = resolveMimeType(fileName, mimeType || blob.type);

  try {
    const decoded = await loadBitmapOrImage(blob);
    try {
      const { width, height } = decoded;
      if (!width || !height) return blob;

      const scale = Math.min(1, maxDimension / Math.max(width, height));
      const targetW = Math.max(1, Math.round(width * scale));
      const targetH = Math.max(1, Math.round(height * scale));

      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;

      const ctx = canvas.getContext('2d');
      if (!ctx) return blob;

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      decoded.draw(ctx, targetW, targetH);

      const compressed = await canvasToBlob(canvas, targetMime, quality);
      if (!compressed || compressed.size <= 0) return blob;
      if (compressed.size >= blob.size * minSavingsRatio) return blob;

      return compressed;
    } finally {
      decoded.cleanup();
    }
  } catch {
    return blob;
  }
}

/**
 * Compresses a raster image File (JPEG/PNG/WebP) in-browser while preserving
 * filename, MIME type, and visual quality. Non-image files are returned untouched.
 */
export async function compressImageFile(
  file: File,
  options: ImageCompressionOptions = {}
): Promise<File> {
  if (!isCompressibleImageFile(file)) return file;
  const compressedBlob = await compressImageBlob(file, file.name, file.type, options);
  if (compressedBlob === file) return file;

  return new File([compressedBlob], file.name, {
    type: compressedBlob.type || file.type,
    lastModified: file.lastModified || Date.now(),
  });
}
