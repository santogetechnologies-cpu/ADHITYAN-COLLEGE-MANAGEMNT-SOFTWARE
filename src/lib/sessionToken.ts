import { supabase } from '@/lib/supabase';
import { clearAuthTokenStorage } from '@/lib/sessionCleanup';

export const SESSION_EXPIRED_STORAGE_KEY = 'adhityan_session_expired_notice';
export const SESSION_EXPIRED_MESSAGE = 'Your session has expired or been revoked. Please sign in again.';

export function consumeSessionExpiredNotice(): string | null {
  if (typeof window === 'undefined' || !window.sessionStorage) return null;
  try {
    const msg = window.sessionStorage.getItem(SESSION_EXPIRED_STORAGE_KEY);
    if (msg) {
      window.sessionStorage.removeItem(SESSION_EXPIRED_STORAGE_KEY);
      return msg;
    }
  } catch {
    // Ignore storage access errors
  }
  return null;
}

let sessionExpiredDispatched = false;

function notifySessionExpired(): void {
  if (typeof window === 'undefined') return;
  if (sessionExpiredDispatched) return;
  sessionExpiredDispatched = true;
  try {
    window.sessionStorage?.setItem(SESSION_EXPIRED_STORAGE_KEY, SESSION_EXPIRED_MESSAGE);
  } catch {
    // Ignore storage access errors
  }
  window.dispatchEvent(
    new CustomEvent('auth-session-expired', { detail: { message: SESSION_EXPIRED_MESSAGE } })
  );
}

export function resetSessionExpiredFlag(): void {
  sessionExpiredDispatched = false;
}

let inFlightRefresh: Promise<string | null> | null = null;
let lastRefreshFailedAt = 0;
let lastForcedFailedAt = 0;
const FAILURE_COOLDOWN_MS = 10_000;
const FORCE_REFRESH_COOLDOWN_MS = 3_000;

let authInitPromise: Promise<void> | null = null;
let resolveAuthInit: (() => void) | null = null;

/** Marks that AuthContext has begun restoring the initial session on page load/refresh. */
export function beginAuthInit(): void {
  if (!authInitPromise) {
    authInitPromise = new Promise<void>((resolve) => {
      resolveAuthInit = resolve;
    });
  }
}

/** Marks that initial session restoration has completed (restored or confirmed signed out). */
export function finishAuthInit(): void {
  if (resolveAuthInit) {
    resolveAuthInit();
    resolveAuthInit = null;
  }
  authInitPromise = null;
}

/** Waits briefly for initial session restoration when AuthContext is actively booting. */
export async function waitForAuthReady(timeoutMs = 4_000): Promise<void> {
  if (!authInitPromise) return;
  await Promise.race([
    authInitPromise,
    new Promise<void>((resolve) => setTimeout(resolve, timeoutMs)),
  ]);
}

const PROACTIVE_REFRESH_BUFFER_MS = 5 * 60_000; // Refresh 5 minutes before expiry

function isConcurrentRotationError(error: any): boolean {
  const msg = String(error?.message || error?.error_description || '').toLowerCase();
  return msg.includes('already used') || msg.includes('refresh_token_not_found');
}

function isTerminalRefreshError(error: any): boolean {
  const msg = String(error?.message || error?.error_description || '').toLowerCase();
  const code = String(error?.code || '').toLowerCase();
  const status = Number(error?.status || 0);
  // Concurrent refresh-token rotation ("already used") is a race between tabs/auto-refresh,
  // not a revoked session. Handle it via rotated-token recovery rather than forced logout.
  if (msg.includes('already used')) {
    return false;
  }
  if (
    code.includes('invalid_grant') ||
    code.includes('refresh_token') ||
    code.includes('session_not_found')
  ) {
    return true;
  }
  if (status === 400 || status === 401 || status === 403) {
    return (
      msg.includes('invalid_grant') ||
      msg.includes('invalid refresh token') ||
      msg.includes('refresh_token_not_found') ||
      msg.includes('token has expired') ||
      msg.includes('revoked') ||
      msg.includes('session not found') ||
      msg.includes('auth session missing')
    );
  }
  return (
    msg.includes('invalid_grant') ||
    msg.includes('refresh_token_not_found') ||
    msg.includes('token has expired or been revoked')
  );
}

async function readRotatedToken(previousToken?: string | null): Promise<string | null> {
  const { data: { session: latest } } = await supabase.auth.getSession();
  const latestExpMs = resolveExpiresAtMs(latest?.access_token || '', latest?.expires_at);
  const isRotatedToken =
    Boolean(latest?.access_token) &&
    (!previousToken || latest!.access_token !== previousToken);
  if (
    isRotatedToken &&
    latest?.access_token &&
    (latestExpMs <= 0 || latestExpMs > Date.now() + 5_000)
  ) {
    return latest.access_token;
  }
  return null;
}

/**
 * Forces a single-flight Supabase session refresh, deduplicating concurrent refresh calls.
 * Re-reads storage if another tab or auto-refresh timer already rotated the refresh token,
 * and only clears local auth state when the session is genuinely expired and unrecoverable.
 */
async function refreshAccessTokenSingleFlight(
  fallbackToken?: string | null,
  fallbackExpiresAtMs = 0,
  bypassCooldown = false,
  previousToken?: string | null
): Promise<string | null> {
  if (!bypassCooldown && Date.now() - lastRefreshFailedAt < FAILURE_COOLDOWN_MS) {
    return fallbackToken && fallbackExpiresAtMs > Date.now() + 3_000 ? fallbackToken : null;
  }
  if (bypassCooldown && Date.now() - lastForcedFailedAt < FORCE_REFRESH_COOLDOWN_MS) {
    return fallbackToken && fallbackExpiresAtMs > Date.now() + 3_000 ? fallbackToken : null;
  }

  if (!inFlightRefresh) {
    inFlightRefresh = (async () => {
      const performRefresh = async (checkPreRotated: boolean): Promise<string | null> => {
        try {
          if (checkPreRotated) {
            // Inside a cross-tab lock, check first if another tab already rotated the token.
            const preRotated = await readRotatedToken(previousToken);
            if (preRotated) {
              lastRefreshFailedAt = 0;
              lastForcedFailedAt = 0;
              sessionExpiredDispatched = false;
              return preRotated;
            }
          }

          const { data, error } = await supabase.auth.refreshSession();
          if (!error && data.session?.access_token) {
            lastRefreshFailedAt = 0;
            lastForcedFailedAt = 0;
            sessionExpiredDispatched = false;
            return data.session.access_token;
          }

          // Another tab or auto-refresh listener may have already rotated the refresh token.
          // For "already used" races, poll storage briefly with backoff before giving up.
          const delays = isConcurrentRotationError(error) ? [100, 200, 300, 400, 500] : [0];
          for (const delayMs of delays) {
            if (delayMs > 0) {
              await new Promise((r) => setTimeout(r, delayMs));
            }
            const recovered = await readRotatedToken(previousToken);
            if (recovered) {
              lastRefreshFailedAt = 0;
              lastForcedFailedAt = 0;
              sessionExpiredDispatched = false;
              return recovered;
            }
          }

          // Before declaring the session dead, verify whether storage still holds a valid non-expired token
          // (e.g. concurrent rotation completed in another tab or clock skew).
          if (isConcurrentRotationError(error)) {
            const { data: { session: existing } } = await supabase.auth.getSession();
            const existingExpMs = resolveExpiresAtMs(existing?.access_token || '', existing?.expires_at);
            if (existing?.access_token && existingExpMs > Date.now() + 10_000) {
              lastRefreshFailedAt = 0;
              lastForcedFailedAt = 0;
              sessionExpiredDispatched = false;
              return existing.access_token;
            }
          }

          lastRefreshFailedAt = Date.now();
          if (bypassCooldown) {
            lastForcedFailedAt = Date.now();
          }
          if (fallbackToken && fallbackExpiresAtMs > Date.now() + 3_000) {
            return fallbackToken;
          }

          if (isTerminalRefreshError(error)) {
            // One final check: never clear storage if a rotated valid token landed meanwhile.
            const lastChance = await readRotatedToken(previousToken);
            if (lastChance) {
              lastRefreshFailedAt = 0;
              lastForcedFailedAt = 0;
              sessionExpiredDispatched = false;
              return lastChance;
            }
            clearAuthTokenStorage();
            await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
            notifySessionExpired();
          }
          return null;
        } catch {
          lastRefreshFailedAt = Date.now();
          if (bypassCooldown) {
            lastForcedFailedAt = Date.now();
          }
          return fallbackToken && fallbackExpiresAtMs > Date.now() + 3_000 ? fallbackToken : null;
        }
      };

      try {
        // Coordinate refresh across open browser tabs via Web Locks when available.
        const navLocks =
          typeof navigator !== 'undefined' ? (navigator as any).locks : undefined;
        if (navLocks && typeof navLocks.request === 'function') {
          return await navLocks.request('adhityan-supabase-auth-refresh', () => performRefresh(true));
        }
        return await performRefresh(false);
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
  if (!accessToken) return 0;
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
 * refresh lock. Waits for initial AuthContext restoration on page refresh and
 * prevents simultaneous token?grant_type=refresh_token storms.
 */
export async function getFreshAccessToken(options?: { skipAuthWait?: boolean }): Promise<string | null> {
  if (!options?.skipAuthWait) {
    await waitForAuthReady();
  }
  const { data: { session } } = await supabase.auth.getSession();
  if (!session?.access_token) return null;

  sessionExpiredDispatched = false;
  const expiresAtMs = resolveExpiresAtMs(session.access_token, session.expires_at);
  if (expiresAtMs > Date.now() + PROACTIVE_REFRESH_BUFFER_MS) {
    return session.access_token;
  }

  return refreshAccessTokenSingleFlight(session.access_token, expiresAtMs, false, session.access_token);
}

/** Forces a session refresh (for example after an unexpected 401 response). */
export async function forceRefreshAccessToken(options?: { skipAuthWait?: boolean }): Promise<string | null> {
  if (!options?.skipAuthWait) {
    await waitForAuthReady();
  }
  const { data: { session } } = await supabase.auth.getSession();
  if (!session?.access_token && !session?.refresh_token) {
    // No active session exists — do not call refreshSession() or dispatch a false "Session Expired" event.
    return null;
  }
  const expiresAtMs = resolveExpiresAtMs(session.access_token || '', session.expires_at);
  return refreshAccessTokenSingleFlight(null, expiresAtMs, true, session.access_token || null);
}
