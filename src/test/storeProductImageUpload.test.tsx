import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import {
  StoreProductImageUpload,
  validateStoreProductImage,
  uploadStoreProductImage,
} from '@/components/store/StoreProductImageUpload';
import { storageService } from '@/services/storageService';

describe('Store Product Image Upload', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    if (!URL.createObjectURL) {
      (URL as any).createObjectURL = vi.fn(() => 'blob:preview-123');
    } else {
      vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:preview-123');
    }
    if (!URL.revokeObjectURL) {
      (URL as any).revokeObjectURL = vi.fn();
    } else {
      vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    }
  });

  it('validates JPG, JPEG, PNG, WEBP and rejects unsupported formats or oversized files', () => {
    const png = new File(['abc'], 'coat.png', { type: 'image/png' });
    const webp = new File(['abc'], 'kit.webp', { type: 'image/webp' });
    const pdf = new File(['abc'], 'doc.pdf', { type: 'application/pdf' });
    const big = new File([new Uint8Array(6 * 1024 * 1024)], 'huge.jpg', { type: 'image/jpeg' });

    expect(validateStoreProductImage(png).valid).toBe(true);
    expect(validateStoreProductImage(webp).valid).toBe(true);
    expect(validateStoreProductImage(pdf).valid).toBe(false);
    expect(validateStoreProductImage(big).valid).toBe(false);
  });

  it('uploads validated product image to existing avatars bucket and returns public URL', async () => {
    const uploadSpy = vi.spyOn(storageService, 'uploadFile').mockResolvedValue({
      path: 'user-1/store-products/123_apron.png',
      storageRef: 'avatars/user-1/store-products/123_apron.png',
      publicUrl: 'https://cdn.example.com/avatars/user-1/store-products/123_apron.png',
    });

    const file = new File(['img-bytes'], 'apron.png', { type: 'image/png' });
    const url = await uploadStoreProductImage(file, 'user-1');
    expect(uploadSpy).toHaveBeenCalledWith('avatars', file, 'user-1/store-products', { maxSizeMB: 5 });
    expect(url).toBe('https://cdn.example.com/avatars/user-1/store-products/123_apron.png');
  });

  it('shows preview, replace, and remove controls for existing and newly selected images', () => {
    const onFileSelect = vi.fn();
    const onRemoveImage = vi.fn();
    render(
      <StoreProductImageUpload
        existingImageUrl="https://cdn.example.com/avatars/old.jpg"
        selectedFile={null}
        onFileSelect={onFileSelect}
        onRemoveImage={onRemoveImage}
      />
    );

    expect(screen.getByAltText('Product preview')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Replace/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Remove/i }));
    expect(onFileSelect).toHaveBeenCalledWith(null);
    expect(onRemoveImage).toHaveBeenCalledTimes(1);
  });
});
