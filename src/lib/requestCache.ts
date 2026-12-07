/**
 * Lightweight in-memory request deduplication & short-TTL cache.
 * Coalesces concurrent identical Supabase reads into a single network round-trip
 * and serves fresh data within the TTL window during rapid route navigation.
 */

interface CacheEntry<T> {
  expiresAt: number;
  value: T;
}

const valueCache = new Map<string, CacheEntry<unknown>>();
const inFlight = new Map<string, Promise<unknown>>();

export async function cachedRequest<T>(
  key: string,
  ttlMs: number,
  fetcher: () => Promise<T>
): Promise<T> {
  const now = Date.now();
  const hit = valueCache.get(key);
  if (hit && hit.expiresAt > now) {
    return hit.value as T;
  }

  const pending = inFlight.get(key);
  if (pending) {
    return pending as Promise<T>;
  }

  const promise = fetcher()
    .then((res) => {
      valueCache.set(key, { value: res, expiresAt: Date.now() + ttlMs });
      return res;
    })
    .finally(() => {
      inFlight.delete(key);
    });

  inFlight.set(key, promise);
  return promise;
}

export function invalidateRequestCache(prefix?: string): void {
  if (!prefix) {
    valueCache.clear();
    return;
  }
  for (const key of valueCache.keys()) {
    if (key.startsWith(prefix)) {
      valueCache.delete(key);
    }
  }
}
