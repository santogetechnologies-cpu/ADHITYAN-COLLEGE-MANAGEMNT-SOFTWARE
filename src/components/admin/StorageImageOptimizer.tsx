import { useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { supabase } from '@/lib/supabase';
import { apiUrl } from '@/lib/apiBase';
import { compressImageBlob } from '@/lib/imageCompression';
import { toast } from '@/hooks/use-toast';
import { Image as ImageIcon, Loader2, Sparkles, CheckCircle2, RefreshCw } from 'lucide-react';

interface StorageImageEntry {
  bucket: string;
  path: string;
  size: number;
  mimeType: string;
  signedUrl: string;
  status?: 'pending' | 'optimized' | 'skipped' | 'error';
  newSize?: number;
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 KB';
  if (bytes >= 1048576) return `${(bytes / 1048576).toFixed(2)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

async function blobToBase64(blob: Blob): Promise<string> {
  const buf = await blob.arrayBuffer();
  const bytes = new Uint8Array(buf);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export function StorageImageOptimizer() {
  const [images, setImages] = useState<StorageImageEntry[]>([]);
  const [scanning, setScanning] = useState(false);
  const [optimizing, setOptimizing] = useState(false);
  const [progress, setProgress] = useState(0);

  const callAdminStorageApi = async (action: string, payload: Record<string, unknown> = {}) => {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.access_token) throw new Error('Session expired. Please sign in again.');
    const res = await fetch(apiUrl('/api/admin/users'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
      body: JSON.stringify({ action, ...payload }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || json.success === false) {
      throw new Error(json.error || `Request failed (${res.status})`);
    }
    return json;
  };

  const scanImages = async () => {
    setScanning(true);
    try {
      const res = await callAdminStorageApi('list_storage_images');
      const list: StorageImageEntry[] = (res.images || []).map((img: StorageImageEntry) => ({
        ...img,
        status: 'pending',
      }));
      setImages(list);
      setProgress(0);
      toast({
        title: 'Storage Scan Complete',
        description: `Found ${list.length} raster image(s) across Supabase Storage buckets.`,
      });
    } catch (err: any) {
      toast({ title: 'Scan Failed', description: err?.message, variant: 'destructive' });
    } finally {
      setScanning(false);
    }
  };

  const optimizeAll = async () => {
    if (images.length === 0) return;
    setOptimizing(true);
    setProgress(0);
    let optimizedCount = 0;
    let totalSaved = 0;

    try {
      for (let i = 0; i < images.length; i++) {
        const img = images[i];
        try {
          const resp = await fetch(img.signedUrl);
          if (!resp.ok) throw new Error('Download failed');
          const origBlob = await resp.blob();
          const compressed = await compressImageBlob(origBlob, img.path, img.mimeType, {
            maxDimension: img.bucket === 'avatars' ? 512 : 1920,
            quality: img.bucket === 'avatars' ? 0.85 : 0.86,
          });

          if (compressed.size < origBlob.size * 0.95) {
            const base64 = await blobToBase64(compressed);
            await callAdminStorageApi('replace_storage_image', {
              bucket: img.bucket,
              path: img.path,
              base64,
              contentType: compressed.type || img.mimeType,
            });
            totalSaved += origBlob.size - compressed.size;
            optimizedCount++;
            setImages((prev) =>
              prev.map((item, idx) =>
                idx === i ? { ...item, status: 'optimized', newSize: compressed.size } : item
              )
            );
          } else {
            setImages((prev) =>
              prev.map((item, idx) => (idx === i ? { ...item, status: 'skipped', newSize: origBlob.size } : item))
            );
          }
        } catch {
          setImages((prev) =>
            prev.map((item, idx) => (idx === i ? { ...item, status: 'error' } : item))
          );
        }
        setProgress(Math.round(((i + 1) / images.length) * 100));
      }

      toast({
        title: 'Storage Optimization Complete',
        description: `Optimized ${optimizedCount} image(s) in-place, saving ${formatBytes(totalSaved)} without breaking existing URLs.`,
      });
    } finally {
      setOptimizing(false);
    }
  };

  const totalOriginalBytes = images.reduce((sum, img) => sum + (img.size || 0), 0);
  const totalSavedBytes = images.reduce(
    (sum, img) => sum + (img.status === 'optimized' && img.newSize ? Math.max(0, img.size - img.newSize) : 0),
    0
  );

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2">
              <ImageIcon className="w-5 h-5 text-primary" />
              Supabase Storage Image Optimizer
            </CardTitle>
            <CardDescription>
              All new image uploads are auto-compressed. Scan and optimize existing Storage images in-place while preserving exact paths and URLs.
            </CardDescription>
          </div>
          <div className="flex gap-2 shrink-0">
            <Button variant="outline" size="sm" onClick={scanImages} disabled={scanning || optimizing}>
              {scanning ? <Loader2 className="w-4 h-4 mr-1.5 animate-spin" /> : <RefreshCw className="w-4 h-4 mr-1.5" />}
              Scan Images
            </Button>
            <Button size="sm" onClick={optimizeAll} disabled={optimizing || scanning || images.length === 0}>
              {optimizing ? <Loader2 className="w-4 h-4 mr-1.5 animate-spin" /> : <Sparkles className="w-4 h-4 mr-1.5" />}
              Optimize All ({images.length})
            </Button>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {optimizing && (
          <div className="space-y-1.5">
            <div className="flex justify-between text-xs text-muted-foreground">
              <span>Optimizing images in-place…</span>
              <span>{progress}%</span>
            </div>
            <Progress value={progress} className="h-2" />
          </div>
        )}

        {images.length > 0 && (
          <div className="flex flex-wrap gap-3 text-xs">
            <Badge variant="outline">Scanned: {images.length} images</Badge>
            <Badge variant="outline">Original Total: {formatBytes(totalOriginalBytes)}</Badge>
            {totalSavedBytes > 0 && (
              <Badge className="bg-emerald-600 text-white">Saved: {formatBytes(totalSavedBytes)}</Badge>
            )}
          </div>
        )}

        {images.length === 0 ? (
          <p className="text-xs text-muted-foreground py-4 text-center border rounded-lg bg-muted/20">
            Click &ldquo;Scan Images&rdquo; to inspect existing JPEG, PNG, and WebP files across your Supabase Storage buckets.
          </p>
        ) : (
          <div className="max-h-72 overflow-y-auto divide-y border rounded-lg">
            {images.map((img) => (
              <div key={`${img.bucket}:${img.path}`} className="p-2.5 flex items-center justify-between gap-3 text-xs">
                <div className="min-w-0">
                  <div className="font-medium truncate">{img.path}</div>
                  <div className="text-[11px] text-muted-foreground">
                    Bucket: {img.bucket} · {formatBytes(img.size)}
                    {img.newSize && img.status === 'optimized' ? ` → ${formatBytes(img.newSize)}` : ''}
                  </div>
                </div>
                <Badge
                  variant={img.status === 'optimized' ? 'default' : img.status === 'error' ? 'destructive' : 'secondary'}
                  className="shrink-0 capitalize"
                >
                  {img.status === 'optimized' && <CheckCircle2 className="w-3 h-3 mr-1" />}
                  {img.status || 'pending'}
                </Badge>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
