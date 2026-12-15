import { supabase } from '@/lib/supabase';

let inFlightRefresh: Promise<string | null> | null = null;
let lastRefreshFailedAt = 0;
const FAILURE_COOLDOWN_MS = 10_000;

/**
 * Forces a single-flight Supabase session refresh, deduplicating concurrent refresh calls.
 * Re-reads storage if another tab already rotated the refresh token, and only clears
 * local auth state when the session is genuinely expired and unrecoverable.
 */
async function refreshAccessTokenSingleFlight(fallbackToken?: string | null, fallbackExpiresAtMs = 0): Promise<string | null> {
  if (Date.now() - lastRefreshFailedAt < FAILURE_COOLDOWN_MS) {
    return fallbackToken && fallbackExpiresAtMs > Date.now() + 3_000 ? fallbackToken : null;
  }

  if (!inFlightRefresh) {
    inFlightRefresh = (async () => {
      try {
        const { data, error } = await supabase.auth.refreshSession();
        if (!error && data.session?.access_token) {
          return data.session.access_token;
        }

        // Another tab or auto-refresh listener may have already rotated the refresh token
        const { data: { session: latest } } = await supabase.auth.getSession();
        const latestExpMs = (latest?.expires_at ?? 0) * 1000;
        if (latest?.access_token && (latestExpMs <= 0 || latestExpMs > Date.now() + 5_000)) {
          return latest.access_token;
        }

        lastRefreshFailedAt = Date.now();
        if (fallbackToken && fallbackExpiresAtMs > Date.now() + 3_000) {
          return fallbackToken;
        }

        if (fallbackExpiresAtMs > 0 && fallbackExpiresAtMs <= Date.now()) {
          await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
        }
        return null;
      } catch {
        lastRefreshFailedAt = Date.now();
        return fallbackToken && fallbackExpiresAtMs > Date.now() + 3_000 ? fallbackToken : null;
      } finally {
        inFlightRefresh = null;
      }
    })();
  }

  return inFlightRefresh;
}

function resolveExpiresAtMs(accessToken: string, sessionExpiresAt?: number | null): number {
  if (typeof sessionExpiresAt === 'number' && sessionExpiresAt > 0) {
    return sessionExpiresAt * 1000;
  }
  try {
    const parts = accessToken.split('.');
    if (parts.length === 3) {
      const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
      const payload = JSON.parse(atob(base64));
      if (typeof payload?.exp === 'number' && payload.exp > 0) {
        return payload.exp * 1000;
      }
    }
  } catch {
    // Ignore malformed JWT decode
  }
  return 0;
}

/**
 * Returns a valid, non-expired Supabase access token using a single-flight
 * refresh lock. Prevents simultaneous token?grant_type=refresh_token storms and
 * preserves valid sessions during concurrent tab refreshes.
 */
export async function getFreshAccessToken(): Promise<string | null> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session?.access_token) return null;

  const expiresAtMs = resolveExpiresAtMs(session.access_token, session.expires_at);
  if (expiresAtMs > Date.now() + 30_000) {
    return session.access_token;
  }

  return refreshAccessTokenSingleFlight(session.access_token, expiresAtMs);
}

/** Forces a session refresh (for example after an unexpected 401 response). */
export async function forceRefreshAccessToken(): Promise<string | null> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session?.access_token) {
    return refreshAccessTokenSingleFlight(null, 0);
  }
  const expiresAtMs = resolveExpiresAtMs(session.access_token, session.expires_at);
  return refreshAccessTokenSingleFlight(null, expiresAtMs);
}
