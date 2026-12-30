import { lazy, type ComponentType, type LazyExoticComponent } from 'react';

const CHUNK_RELOAD_KEY = 'adhityan-chunk-reload-ts';
const CHUNK_RELOAD_COOLDOWN_MS = 15_000;

export function isChunkLoadError(err: unknown): boolean {
  const msg = String((err as any)?.message || err || '');
  return /Failed to fetch dynamically imported module|Importing a module script failed|Failed to load module script|Expected a JavaScript-or-Wasm module script|MIME type of "text\/html"|Loading chunk|ChunkLoadError|error loading dynamically imported module|Cannot read properties of undefined \(reading 'default'\)|status of 404/i.test(
    msg
  );
}

/**
 * Triggers a single guarded page reload to fetch the latest index.html and JS chunk hashes
 * after a new Vercel/production deployment invalidates old hashed assets.
 */
export function triggerChunkReloadOnce(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const lastReload = Number(window.sessionStorage.getItem(CHUNK_RELOAD_KEY) || '0');
    if (Date.now() - lastReload > CHUNK_RELOAD_COOLDOWN_MS) {
      window.sessionStorage.setItem(CHUNK_RELOAD_KEY, String(Date.now()));
      window.location.reload();
      return true;
    }
  } catch {
    // sessionStorage unavailable
  }
  return false;
}

/**
 * Wraps React.lazy with a transient-failure retry, module-shape validation,
 * and a guarded reload when a newly deployed build invalidates old hashed JS chunks.
 */
export function lazyWithRetry<T extends ComponentType<any>>(
  factory: () => Promise<{ default: T }>
): LazyExoticComponent<T> {
  return lazy(async () => {
    try {
      const mod = await factory();
      if (!mod || !mod.default) {
        throw new Error("ChunkLoadError: Cannot read properties of undefined (reading 'default')");
      }
      return mod;
    } catch (firstErr) {
      if (!isChunkLoadError(firstErr)) {
        throw firstErr;
      }

      // Retry once after a brief delay for transient network blips
      await new Promise((resolve) => setTimeout(resolve, 400));
      try {
        const mod = await factory();
        if (!mod || !mod.default) {
          throw new Error("ChunkLoadError: Cannot read properties of undefined (reading 'default')");
        }
        return mod;
      } catch (retryErr) {
        if (isChunkLoadError(retryErr) && triggerChunkReloadOnce()) {
          // Keep promise pending briefly while browser navigates to fresh index.html
          return await new Promise<never>(() => {});
        }
        throw retryErr;
      }
    }
  });
}
