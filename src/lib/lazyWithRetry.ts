import { lazy, type ComponentType, type LazyExoticComponent } from 'react';

const CHUNK_RELOAD_KEY = 'adhityan-chunk-reload-ts';
const CHUNK_RELOAD_COOLDOWN_MS = 15_000;

function isChunkLoadError(err: unknown): boolean {
  const msg = String((err as any)?.message || err || '');
  return /Failed to fetch dynamically imported module|Importing a module script failed|Failed to load module script|Expected a JavaScript-or-Wasm module script|MIME type of "text\/html"|Loading chunk|ChunkLoadError|error loading dynamically imported module/i.test(
    msg
  );
}

/**
 * Wraps React.lazy with a transient-failure retry and a single guarded reload
 * when a newly deployed build invalidates old hashed JS chunks.
 */
export function lazyWithRetry<T extends ComponentType<any>>(
  factory: () => Promise<{ default: T }>
): LazyExoticComponent<T> {
  return lazy(async () => {
    try {
      return await factory();
    } catch (firstErr) {
      if (!isChunkLoadError(firstErr)) {
        throw firstErr;
      }

      // Retry once after a brief delay for transient network blips
      await new Promise((resolve) => setTimeout(resolve, 400));
      try {
        return await factory();
      } catch (retryErr) {
        if (typeof window !== 'undefined' && isChunkLoadError(retryErr)) {
          try {
            const lastReload = Number(window.sessionStorage.getItem(CHUNK_RELOAD_KEY) || '0');
            if (Date.now() - lastReload > CHUNK_RELOAD_COOLDOWN_MS) {
              window.sessionStorage.setItem(CHUNK_RELOAD_KEY, String(Date.now()));
              window.location.reload();
              // Keep promise pending briefly while browser navigates
              return await new Promise<never>(() => {});
            }
          } catch {
            // sessionStorage unavailable; fall through to ErrorBoundary
          }
        }
        throw retryErr;
      }
    }
  });
}
