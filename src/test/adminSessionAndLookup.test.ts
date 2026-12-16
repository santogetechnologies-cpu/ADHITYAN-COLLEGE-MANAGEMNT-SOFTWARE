import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockGetSession = vi.fn();
const mockRefreshSession = vi.fn();
const mockSignOut = vi.fn();

vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: (...args: any[]) => mockGetSession(...args),
      refreshSession: (...args: any[]) => mockRefreshSession(...args),
      signOut: (...args: any[]) => mockSignOut(...args),
    },
  },
}));

describe('sessionToken & callAdminApi resilience', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    mockSignOut.mockResolvedValue({ error: null });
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
});
