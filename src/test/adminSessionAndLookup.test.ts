import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockGetSession = vi.fn();
const mockRefreshSession = vi.fn();
const mockSignOut = vi.fn();
const mockFunctionsInvoke = vi.fn();

vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: (...args: any[]) => mockGetSession(...args),
      refreshSession: (...args: any[]) => mockRefreshSession(...args),
      signOut: (...args: any[]) => mockSignOut(...args),
    },
    functions: {
      invoke: (...args: any[]) => mockFunctionsInvoke(...args),
    },
  },
}));

describe('sessionToken & callAdminApi resilience', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    mockGetSession.mockReset();
    mockRefreshSession.mockReset();
    mockSignOut.mockReset();
    mockSignOut.mockResolvedValue({ error: null });
    mockFunctionsInvoke.mockReset();
  });

  it('returns active session token without unnecessary refresh', async () => {
    const futureSec = Math.floor(Date.now() / 1000) + 3600;
    mockGetSession.mockResolvedValue({
      data: { session: { access_token: 'valid-jwt-123', expires_at: futureSec } },
    });

    const { getFreshAccessToken } = await import('@/lib/sessionToken');
    const token = await getFreshAccessToken();
    expect(token).toBe('valid-jwt-123');
    expect(mockRefreshSession).not.toHaveBeenCalled();
  });

  it('recovers rotated session from storage if refreshSession fails concurrently', async () => {
    const nearExpirySec = Math.floor(Date.now() / 1000) + 10;
    const futureSec = Math.floor(Date.now() / 1000) + 3600;
    mockGetSession
      .mockResolvedValueOnce({
        data: { session: { access_token: 'expiring-jwt', expires_at: nearExpirySec } },
      })
      .mockResolvedValueOnce({
        data: { session: { access_token: 'rotated-jwt-by-other-tab', expires_at: futureSec } },
      });
    mockRefreshSession.mockResolvedValue({
      data: { session: null },
      error: { message: 'Invalid Refresh Token: Already Used' },
    });

    const { getFreshAccessToken } = await import('@/lib/sessionToken');
    const token = await getFreshAccessToken();
    expect(token).toBe('rotated-jwt-by-other-tab');
    expect(mockSignOut).not.toHaveBeenCalled();
  });

  it('does not sign out locally on transient network error during refresh and recovers via forceRefreshAccessToken', async () => {
    const expiredSec = Math.floor(Date.now() / 1000) - 5;
    const futureSec = Math.floor(Date.now() / 1000) + 3600;
    mockGetSession
      .mockResolvedValueOnce({ data: { session: { access_token: 'expired-jwt', expires_at: expiredSec } } })
      .mockResolvedValueOnce({ data: { session: { access_token: 'expired-jwt', expires_at: expiredSec } } })
      .mockResolvedValueOnce({ data: { session: { access_token: 'expired-jwt', expires_at: expiredSec } } });
    mockRefreshSession
      .mockRejectedValueOnce(new Error('Network request failed'))
      .mockResolvedValueOnce({
        data: { session: { access_token: 'recovered-jwt', expires_at: futureSec } },
        error: null,
      });

    const { getFreshAccessToken, forceRefreshAccessToken } = await import('@/lib/sessionToken');
    const first = await getFreshAccessToken();
    expect(first).toBeNull();
    expect(mockSignOut).not.toHaveBeenCalled();

    const recovered = await forceRefreshAccessToken();
    expect(recovered).toBe('recovered-jwt');
    expect(mockSignOut).not.toHaveBeenCalled();
  });

  it('retries callAdminBackendAction once on 401 with refreshed token and skips repeated calls for dead tokens', async () => {
    const futureSec = Math.floor(Date.now() / 1000) + 3600;
    let currentToken: string | null = 'stale-jwt';

    const mockFetch = vi.fn(async (_url: string, init?: RequestInit) => {
      const auth = (init?.headers as Record<string, string>)?.Authorization || '';
      if (auth === 'Bearer fresh-jwt') {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            success: true,
            attendance: [{ id: 'att-1', student_id: 'stu-1', date: '2026-01-10', status: 'present' }],
          }),
        };
      }
      return { ok: false, status: 401 };
    });

    vi.stubGlobal('fetch', mockFetch);
    vi.doMock('@/services/supabase/client', () => ({
      supabase: {
        auth: {
          getSession: (...args: any[]) => mockGetSession(...args),
          refreshSession: (...args: any[]) => mockRefreshSession(...args),
          signOut: (...args: any[]) => mockSignOut(...args),
        },
        from: () => ({
          select: () => ({
            eq: () => ({
              order: async () => ({ data: [], error: null }),
            }),
          }),
        }),
      },
    }));

    mockGetSession.mockImplementation(async () => ({
      data: {
        session: currentToken ? { access_token: currentToken, expires_at: futureSec } : null,
      },
    }));
    mockSignOut.mockImplementation(async () => {
      currentToken = null;
      return { error: null };
    });

    mockRefreshSession
      .mockImplementationOnce(async () => {
        currentToken = 'fresh-jwt';
        return {
          data: { session: { access_token: 'fresh-jwt', expires_at: futureSec } },
          error: null,
        };
      })
      .mockImplementationOnce(async () => ({
        data: { session: null },
        error: { message: 'session not found', status: 401 },
      }));

    const { db } = await import('@/services/supabase/database');

    // First call: 401 with stale-jwt -> refreshes to fresh-jwt -> 200 OK
    const rows = await db.getStudentAttendance('stu-1');
    expect(rows).toHaveLength(1);
    expect(rows[0].id).toBe('att-1');
    expect(mockFetch).toHaveBeenCalledTimes(2);

    // Second call: 401 with dead-jwt -> refresh fails with terminal error -> signs out locally & caches dead-jwt
    currentToken = 'dead-jwt';
    await db.getStudentAttendance('stu-1');
    expect(mockFetch).toHaveBeenCalledTimes(3);

    // Third call with same dead-jwt (if session were still present): does not fire another 401 fetch
    currentToken = 'dead-jwt';
    await db.getStudentAttendance('stu-1');
    expect(mockFetch).toHaveBeenCalledTimes(3);

    vi.unstubAllGlobals();
  });

  it('forwards fresh Bearer token in adminUserService.createUser and retries on 401 via forceRefreshAccessToken', async () => {
    const expiredSec = Math.floor(Date.now() / 1000) - 60;
    const futureSec = Math.floor(Date.now() / 1000) + 3600;
    let currentToken = 'stale-admin-jwt';

    mockGetSession.mockImplementation(async () => ({
      data: { session: { access_token: currentToken, expires_at: expiredSec } },
    }));
    mockRefreshSession.mockImplementation(async () => {
      currentToken = 'fresh-admin-jwt';
      return {
        data: { session: { access_token: 'fresh-admin-jwt', expires_at: futureSec } },
        error: null,
      };
    });

    mockFunctionsInvoke.mockResolvedValueOnce({
      data: null,
      error: { message: 'Unauthorized', context: { status: 401 } },
    });

    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        success: true,
        user: { id: 'u-1', email: 'newuser@college.edu', name: 'New User', role: 'teacher' },
      }),
    });
    vi.stubGlobal('fetch', mockFetch);

    // Simulate non-localhost production host so admin-create-user is called first, then admin-api fallback
    const origHostname = window.location.hostname;
    Object.defineProperty(window, 'location', {
      value: { ...window.location, hostname: 'adhityan-college-managemnt-software.vercel.app' },
      configurable: true,
    });

    try {
      const { adminUserService } = await import('@/services/adminUserService');
      const created = await adminUserService.createUser({
        email: 'newuser@college.edu',
        password: 'Password@123',
        name: 'New User',
        role: 'teacher',
        login_id: 'TCH-099',
      });

      expect(created.email).toBe('newuser@college.edu');
      expect(mockRefreshSession).toHaveBeenCalled();
      expect(mockFunctionsInvoke).toHaveBeenCalledWith(
        'admin-create-user',
        expect.objectContaining({
          headers: { Authorization: 'Bearer fresh-admin-jwt' },
        })
      );
    } finally {
      Object.defineProperty(window, 'location', {
        value: { ...window.location, hostname: origHostname },
        configurable: true,
      });
      vi.unstubAllGlobals();
    }
  });

  it('clears dead session, removes localStorage token, and dispatches auth-session-expired on 400 revoked refresh token even when local expires_at is in the future', async () => {
    const futureSec = Math.floor(Date.now() / 1000) + 3600;
    window.localStorage.setItem('adhityan-edu-auth-token', JSON.stringify({ access_token: 'revoked-jwt' }));
    const expiredEvents: string[] = [];
    const onExpired = (e: Event) => expiredEvents.push((e as CustomEvent)?.detail?.message || '');
    window.addEventListener('auth-session-expired', onExpired);

    mockGetSession.mockResolvedValue({
      data: { session: { access_token: 'revoked-jwt', expires_at: futureSec } },
    });
    mockRefreshSession.mockResolvedValue({
      data: { session: null },
      error: { message: 'Invalid Refresh Token: Refresh Token Not Found', status: 400, code: 'refresh_token_not_found' },
    });

    const { forceRefreshAccessToken, consumeSessionExpiredNotice } = await import('@/lib/sessionToken');
    const result = await forceRefreshAccessToken();

    expect(result).toBeNull();
    expect(mockSignOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(window.localStorage.getItem('adhityan-edu-auth-token')).toBeNull();
    expect(expiredEvents.length).toBe(1);
    expect(consumeSessionExpiredNotice()).toMatch(/expired|revoked/i);

    window.removeEventListener('auth-session-expired', onExpired);
  });
});
