import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { ImagePlus, RefreshCw, Trash2, Upload } from 'lucide-react';
import { storageService } from '@/services/storageService';

export const ALLOWED_PRODUCT_IMAGE_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
export const ALLOWED_PRODUCT_IMAGE_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp'];
export const MAX_PRODUCT_IMAGE_SIZE_MB = 5;
export const MAX_PRODUCT_IMAGE_SIZE_BYTES = MAX_PRODUCT_IMAGE_SIZE_MB * 1024 * 1024;

export function validateStoreProductImage(file: File): { valid: boolean; error?: string } {
  const name = String(file.name || '').toLowerCase();
  const extIdx = name.lastIndexOf('.');
  const ext = extIdx >= 0 ? name.slice(extIdx) : '';
  const mime = String(file.type || '').toLowerCase();

  const typeValid =
    (mime && ALLOWED_PRODUCT_IMAGE_TYPES.includes(mime)) ||
    (!mime && ALLOWED_PRODUCT_IMAGE_EXTENSIONS.includes(ext));
  const extValid = !ext || ALLOWED_PRODUCT_IMAGE_EXTENSIONS.includes(ext);

  if (!typeValid || !extValid) {
    return {
      valid: false,
      error: 'Only JPG, JPEG, PNG, and WEBP image files are supported.',
    };
  }
  if (file.size <= 0) {
    return { valid: false, error: 'Selected image file is empty.' };
  }
  if (file.size > MAX_PRODUCT_IMAGE_SIZE_BYTES) {
    return {
      valid: false,
      error: `Image size must be ${MAX_PRODUCT_IMAGE_SIZE_MB} MB or less.`,
    };
  }
  return { valid: true };
}

export async function uploadStoreProductImage(file: File, userId?: string): Promise<string> {
  const validation = validateStoreProductImage(file);
  if (!validation.valid) {
    throw new Error(validation.error || 'Invalid product image.');
  }
  const folder = userId ? `${userId}/store-products` : 'store-products';
  const uploaded = await storageService.uploadFile('avatars', file, folder, {
    maxSizeMB: MAX_PRODUCT_IMAGE_SIZE_MB,
  });
  return uploaded.publicUrl;
}

interface StoreProductImageUploadProps {
  existingImageUrl?: string | null;
  selectedFile: File | null;
  onFileSelect: (file: File | null) => void;
  onRemoveImage: () => void;
  onValidationError?: (message: string) => void;
}

export function StoreProductImageUpload({
  existingImageUrl,
  selectedFile,
  onFileSelect,
  onRemoveImage,
  onValidationError,
}: StoreProductImageUploadProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [objectUrl, setObjectUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedFile) {
      setObjectUrl(null);
      return;
    }
    const url = URL.createObjectURL(selectedFile);
    setObjectUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [selectedFile]);

  const cleanExisting =
    existingImageUrl && !existingImageUrl.includes('placeholder.svg') ? existingImageUrl : null;
  const previewSrc = objectUrl || cleanExisting;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const validation = validateStoreProductImage(file);
    if (!validation.valid) {
      onValidationError?.(validation.error || 'Invalid image file.');
      return;
    }
    onFileSelect(file);
  };

  return (
    <div className="space-y-2">
      <Label className="text-xs font-semibold">Product Image (JPG, JPEG, PNG, WEBP • Max {MAX_PRODUCT_IMAGE_SIZE_MB} MB)</Label>
      <input
        ref={inputRef}
        type="file"
        accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
        onChange={handleFileChange}
        className="hidden"
        aria-label="Upload product image"
      />

      {previewSrc ? (
        <div className="flex items-center gap-3 p-2.5 rounded-xl border bg-slate-50/70">
          <img
            src={previewSrc}
            alt="Product preview"
            className="w-16 h-16 rounded-lg object-cover border bg-white shrink-0"
          />
          <div className="flex-1 min-w-0 space-y-1.5">
            <p className="text-[11px] font-medium text-slate-700 truncate">
              {selectedFile ? selectedFile.name : 'Current product image'}
            </p>
            <div className="flex flex-wrap gap-1.5">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 text-[11px]"
                onClick={() => inputRef.current?.click()}
              >
                <RefreshCw className="w-3 h-3 mr-1" /> Replace
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 text-[11px] text-rose-600 hover:text-rose-700"
                onClick={() => {
                  onFileSelect(null);
                  onRemoveImage();
                }}
              >
                <Trash2 className="w-3 h-3 mr-1" /> Remove
              </Button>
            </div>
          </div>
        </div>
      ) : (
        <div className="flex items-center justify-between gap-3 p-3 rounded-xl border border-dashed border-slate-300 bg-slate-50/40">
          <div className="flex items-center gap-2.5 text-slate-500">
            <ImagePlus className="w-5 h-5 shrink-0" />
            <span className="text-[11px]">No image selected. Upload a clear product photo.</span>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 text-xs shrink-0"
            onClick={() => inputRef.current?.click()}
          >
            <Upload className="w-3.5 h-3.5 mr-1.5" /> Upload Image
          </Button>
        </div>
      )}
    </div>
  );
}
