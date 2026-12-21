import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';
import { MemoryRouter } from 'react-router-dom';

let dbRequiresPasswordChange = false;
let mockAuthUser: any = null;
const mockUpdateUser = vi.fn();
const mockRpc = vi.fn();
const mockSignInWithPassword = vi.fn();
const mockSignOut = vi.fn();
const mockGetSession = vi.fn();

vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: (...args: any[]) => mockGetSession(...args),
      signInWithPassword: (...args: any[]) => mockSignInWithPassword(...args),
      signOut: (...args: any[]) => mockSignOut(...args),
      updateUser: (...args: any[]) => mockUpdateUser(...args),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: vi.fn() } } }),
    },
    from: (table: string) => {
      if (table === 'profiles') {
        return {
          select: () => ({
            eq: (_col: string, _id: string) => ({
              maybeSingle: async () => ({
                data: mockAuthUser
                  ? {
                      id: mockAuthUser.id,
                      email: mockAuthUser.email,
                      name: 'HOD User',
                      role: 'hod',
                      status: 'active',
                      requires_password_change: dbRequiresPasswordChange,
                      is_first_login: false,
                    }
                  : null,
                error: null,
              }),
            }),
          }),
        };
      }
      return {
        select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }),
      };
    },
    rpc: (...args: any[]) => mockRpc(...args),
  },
}));

vi.mock('@/context/CollegeContext', () => ({
  useCollege: () => ({}),
}));

vi.mock('@/services/permissionEnforcementService', () => ({
  permissionEnforcementService: {
    checkRouteAccess: () => ({ allowed: true }),
  },
}));

import { AuthProvider, useAuth } from '@/context/AuthContext';
import { ProtectedRoute } from '@/components/guards/ProtectedRoute';

function TestHarness() {
  const { user, login, logout } = useAuth();
  return (
    <div>
      {!user && (
        <button onClick={() => void login('hod@college.edu', 'TempPass@123')}>
          Log In HOD
        </button>
      )}
      {user && (
        <button onClick={() => void logout()}>
          Log Out HOD
        </button>
      )}
      <ProtectedRoute allowedRoles={['hod']}>
        <div>HOD Dashboard Content</div>
      </ProtectedRoute>
    </div>
  );
}

describe('Force Password Change Flow after Admin Reset', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    dbRequiresPasswordChange = true;
    mockAuthUser = { id: 'hod-1', email: 'hod@college.edu', user_metadata: { role: 'hod' } };

    mockGetSession.mockResolvedValue({ data: { session: null }, error: null });
    mockSignInWithPassword.mockImplementation(async () => ({
      data: { user: mockAuthUser, session: { access_token: 'jwt-1', user: mockAuthUser } },
      error: null,
    }));
    mockSignOut.mockResolvedValue({ error: null });
    mockUpdateUser.mockResolvedValue({ data: { user: mockAuthUser }, error: null });
    mockRpc.mockImplementation(async (fnName: string) => {
      if (fnName === 'acknowledge_password_change') {
        dbRequiresPasswordChange = false;
        return { data: { success: true }, error: null };
      }
      return { data: null, error: null };
    });
  });

  it('shows Choose a new password once after reset, blocks on failed ack, then opens dashboard on subsequent logins', async () => {
    render(
      <MemoryRouter initialEntries={['/dashboard/hod']}>
        <AuthProvider>
          <TestHarness />
        </AuthProvider>
      </MemoryRouter>
    );

    // 1. User logs in after Admin reset -> sees Choose a new password popup
    await waitFor(() => expect(screen.getByRole('button', { name: 'Log In HOD' })).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'Log In HOD' }));

    await waitFor(() => {
      expect(screen.getByText('Choose a new password')).toBeInTheDocument();
    });
    expect(screen.queryByText('HOD Dashboard Content')).not.toBeInTheDocument();

    // 2. If RPC returns { success: false } in data, popup stays open with error
    mockRpc.mockResolvedValueOnce({
      data: { success: false, error: 'Sign in first.' },
      error: null,
    });
    const inputs = document.querySelectorAll('input[type="password"]');
    fireEvent.change(inputs[0], { target: { value: 'NewSecurePass@1' } });
    fireEvent.change(inputs[1], { target: { value: 'NewSecurePass@1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save password' }));

    await waitFor(() => {
      expect(screen.getByText('Sign in first.')).toBeInTheDocument();
    });
    expect(dbRequiresPasswordChange).toBe(true);
    expect(screen.queryByText('HOD Dashboard Content')).not.toBeInTheDocument();

    // 3. Successful save clears DB flag and opens dashboard immediately
    fireEvent.click(screen.getByRole('button', { name: 'Save password' }));

    await waitFor(() => {
      expect(screen.getByText('HOD Dashboard Content')).toBeInTheDocument();
    });
    expect(dbRequiresPasswordChange).toBe(false);
    expect(screen.queryByText('Choose a new password')).not.toBeInTheDocument();

    // 4. Logout and log in again -> Dashboard opens directly without popup
    fireEvent.click(screen.getByRole('button', { name: 'Log Out HOD' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Log In HOD' })).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: 'Log In HOD' }));
    await waitFor(() => {
      expect(screen.getByText('HOD Dashboard Content')).toBeInTheDocument();
    });
    expect(screen.queryByText('Choose a new password')).not.toBeInTheDocument();

    // 5. Admin resets password again -> popup appears again on next login
    dbRequiresPasswordChange = true;
    fireEvent.click(screen.getByRole('button', { name: 'Log Out HOD' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Log In HOD' })).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'Log In HOD' }));

    await waitFor(() => {
      expect(screen.getByText('Choose a new password')).toBeInTheDocument();
    });
  });

  it('does not clear mandatory flag if updateUser fails', async () => {
    mockUpdateUser.mockResolvedValueOnce({
      data: { user: null },
      error: { message: 'Password should be different from the old password.' },
    });

    render(
      <MemoryRouter initialEntries={['/dashboard/hod']}>
        <AuthProvider>
          <TestHarness />
        </AuthProvider>
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByRole('button', { name: 'Log In HOD' })).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'Log In HOD' }));
    await waitFor(() => expect(screen.getByText('Choose a new password')).toBeInTheDocument());

    const inputs = document.querySelectorAll('input[type="password"]');
    fireEvent.change(inputs[0], { target: { value: 'SameOldPass@1' } });
    fireEvent.change(inputs[1], { target: { value: 'SameOldPass@1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save password' }));

    await waitFor(() => {
      expect(screen.getByText('Password should be different from the old password.')).toBeInTheDocument();
    });
    expect(mockRpc).not.toHaveBeenCalled();
    expect(dbRequiresPasswordChange).toBe(true);
  });
});
