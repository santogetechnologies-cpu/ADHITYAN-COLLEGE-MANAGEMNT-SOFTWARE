import { supabase } from '@/lib/supabase';

let inFlightRefresh: Promise<string | null> | null = null;
let lastRefreshFailedAt = 0;
const FAILURE_COOLDOWN_MS = 10_000;

/**
 * Returns a valid, non-expired Supabase access token using a single-flight
 * refresh lock. Prevents simultaneous token?grant_type=refresh_token storms and
 * cleans up unrecoverable expired sessions so API/Realtime callers do not loop 401s.
 */
export async function getFreshAccessToken(): Promise<string | null> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session?.access_token) return null;

  const expiresAtMs = (session.expires_at ?? 0) * 1000;
  if (expiresAtMs <= 0 || expiresAtMs > Date.now() + 30_000) {
    return session.access_token;
  }

  if (Date.now() - lastRefreshFailedAt < FAILURE_COOLDOWN_MS) {
    return null;
  }

  if (!inFlightRefresh) {
    inFlightRefresh = (async () => {
      try {
        const { data, error } = await supabase.auth.refreshSession();
        if (error || !data.session?.access_token) {
          lastRefreshFailedAt = Date.now();
          await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
          return null;
        }
        return data.session.access_token;
      } catch {
        lastRefreshFailedAt = Date.now();
        return null;
      } finally {
        inFlightRefresh = null;
      }
    })();
  }

  return inFlightRefresh;
}
