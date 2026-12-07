import { describe, it, expect } from 'vitest';
import { compressImageFile, isCompressibleImageFile } from '@/lib/imageCompression';

describe('imageCompression', () => {
  it('identifies compressible raster image types and skips non-raster files', () => {
    expect(isCompressibleImageFile({ type: 'image/jpeg', name: 'photo.jpg' })).toBe(true);
    expect(isCompressibleImageFile({ type: 'image/png', name: 'scan.png' })).toBe(true);
    expect(isCompressibleImageFile({ type: 'image/webp', name: 'banner.webp' })).toBe(true);

    expect(isCompressibleImageFile({ type: 'image/svg+xml', name: 'logo.svg' })).toBe(false);
    expect(isCompressibleImageFile({ type: 'image/gif', name: 'anim.gif' })).toBe(false);
    expect(isCompressibleImageFile({ type: 'application/pdf', name: 'doc.pdf' })).toBe(false);
  });

  it('returns non-image and small files unchanged without throwing', async () => {
    const pdf = new File(['%PDF-1.4 sample'], 'certificate.pdf', { type: 'application/pdf' });
    const outPdf = await compressImageFile(pdf);
    expect(outPdf).toBe(pdf);

    const tinyPng = new File([new Uint8Array(1024)], 'tiny.png', { type: 'image/png' });
    const outTiny = await compressImageFile(tinyPng);
    expect(outTiny).toBe(tinyPng);
  });
});
