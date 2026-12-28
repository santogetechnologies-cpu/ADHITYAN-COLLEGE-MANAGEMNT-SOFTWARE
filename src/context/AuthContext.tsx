import React, { createContext, useContext, useState, useEffect, useRef, useMemo, ReactNode } from 'react';
import { supabase } from '@/lib/supabase';
import { Session, User as SupabaseAuthUser } from '@supabase/supabase-js';
import { extractSemesterNumber } from '@/lib/promotionHelpers';
import { queryClient } from '@/lib/queryClient';
import { beginAuthInit, finishAuthInit, getFreshAccessToken, resetSessionExpiredFlag } from '@/lib/sessionToken';

export type UserRole =
  | 'admin'
  | 'principal'
  | 'student'
  | 'parent'
  | 'teacher'
  | 'financier'
  | 'accountant'
  | 'storekeeper'
  | 'driver'
  | 'naac_coordinator'
  | 'receptionist'
  | 'store_manager'
  | 'finance_manager'
  | 'transport_driver'
  | 'hr_manager'
  | 'coe'
  | 'hod'
  | 'librarian'
  | 'hostel_warden'
  | 'placement_officer';

export interface User {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  college_id?: string;
  avatar?: string;
  phone?: string;
  department?: string;
  class_name?: string;
  current_semester?: number;
  current_year?: number;
  student_record_id?: string;
  entry_academic_year?: string;
  status?: string;
  is_graduated?: boolean;
  is_discontinued?: boolean;
  roll_number?: string;
  student_id?: string;
  preferences?: any;
  bio?: string;
  assigned_classes?: string[];
  login_id?: string;
  is_first_login?: boolean;
  requires_password_change?: boolean;
}

interface AuthContextType {
  user: User | null;
  session: Session | null;
  login: (email: string, password: string) => Promise<User | null>;
  signUp: (email: string, password: string, name: string, role: UserRole) => Promise<{ success: boolean; error?: string }>;
  logout: () => Promise<void>;
  resetPassword: (email: string) => Promise<{ success: boolean; error?: string }>;
  verifyResetOtp: (email: string, token: string) => Promise<{ success: boolean; error?: string }>;
  updatePassword: (password: string) => Promise<{ success: boolean; error?: string }>;
  acknowledgePasswordChange: () => Promise<{ success: boolean; error?: string }>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<{ success: boolean; error?: string }>;
  updateUserProfile: (updates: Partial<User>) => Promise<boolean>;
  isLoading: boolean;
}

const AUTH_CONTEXT_KEY = '__adhityan_auth_context__';
const AuthContext: React.Context<AuthContextType | undefined> =
  ((globalThis as any)[AUTH_CONTEXT_KEY] as React.Context<AuthContextType | undefined>) ||
  ((globalThis as any)[AUTH_CONTEXT_KEY] = createContext<AuthContextType | undefined>(undefined));

function mapAuthToUser(authUser: SupabaseAuthUser, profileData?: any, studentData?: any): User {
  const meta = authUser.user_metadata || {};
  const email = (authUser.email || '').toLowerCase();

  // SECURITY: the role is authoritative ONLY from public.profiles (RLS-protected, guarded by the
  // protect_profile_sensitive_columns trigger). user_metadata, profiles.preferences and e-mail
  // prefixes are user-controllable, so they must never grant a role. No profile => least privilege.
  const resolvedRole = (profileData?.role || 'student') as UserRole;
  const resolvedName = profileData?.name || meta.name || meta.full_name || email.split('@')[0].replace(/[._]/g, ' ');
  const resolvedAvatar = profileData?.avatar_url || meta.avatar || meta.avatar_url || '';
  const resolvedStudentId =
    studentData?.student_id ||
    studentData?.roll_number ||
    profileData?.student_id ||
    profileData?.roll_number ||
    meta.student_id ||
    meta.roll_number ||
    undefined;

  const resolvedClassName =
    resolvedRole === 'student'
      ? studentData?.class_name || profileData?.class_name
      : profileData?.class_name;
  const resolvedDepartment =
    resolvedRole === 'student'
      ? studentData?.department || profileData?.department
      : profileData?.department;
  const resolvedSemester =
    resolvedRole === 'student'
      ? Number(
          studentData?.current_semester ??
            profileData?.preferences?.current_semester ??
            profileData?.preferences?.semester ??
            extractSemesterNumber(resolvedClassName, 1)
        ) || 1
      : undefined;
  const resolvedStatus = String(
    (resolvedRole === 'student' ? studentData?.status : undefined) ||
      profileData?.status ||
      profileData?.preferences?.status ||
      'active'
  ).toLowerCase();
  const isGraduated = resolvedRole === 'student' && resolvedStatus === 'graduated';
  const isDiscontinued =
    resolvedRole === 'student' &&
    ['discontinued', 'withdrawn', 'inactive', 'suspended'].includes(resolvedStatus);

  let assignedClasses: string[] = [];
  if (Array.isArray(profileData?.preferences?.assigned_classes)) {
    assignedClasses = profileData.preferences.assigned_classes;
  } else if (Array.isArray(meta?.assigned_classes)) {
    assignedClasses = meta.assigned_classes;
  } else if (resolvedClassName) {
    assignedClasses = resolvedClassName.split(',').map((s: string) => s.trim()).filter(Boolean);
  }

  return {
    id: authUser.id,
    email: authUser.email || '',
    name: resolvedName,
    role: resolvedRole,
    college_id: profileData?.college_id || meta.college_id || '11111111-1111-1111-1111-111111111111',
    avatar: resolvedAvatar,
    phone: profileData?.phone,
    department: resolvedDepartment,
    class_name: resolvedClassName,
    current_semester: resolvedSemester,
    current_year: resolvedSemester ? Math.ceil(resolvedSemester / 2) : undefined,
    student_record_id: studentData?.id || undefined,
    entry_academic_year: studentData?.entry_academic_year || undefined,
    status: resolvedStatus,
    is_graduated: isGraduated,
    is_discontinued: isDiscontinued,
    roll_number: profileData?.roll_number || resolvedStudentId,
    student_id: resolvedStudentId,
    preferences: profileData?.preferences,
    bio: profileData?.bio || '',
    assigned_classes: assignedClasses,
    login_id: profileData?.login_id || undefined,
    is_first_login: profileData?.is_first_login === true,
    requires_password_change: profileData?.requires_password_change === true,
  };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const inFlightProfileRef = useRef<{ uid: string; promise: Promise<User> } | null>(null);
  const lastLoadedProfileUidRef = useRef<string | null>(null);

  const fetchProfileAndSetUser = async (authUser: SupabaseAuthUser, force = false): Promise<User> => {
    if (!force && inFlightProfileRef.current?.uid === authUser.id) {
      return inFlightProfileRef.current.promise;
    }

    const promise = (async () => {
      try {
        const [{ data: profile }, { data: byUid }] = await Promise.all([
          supabase
            .from('profiles')
            .select('*')
            .eq('id', authUser.id)
            .maybeSingle(),
          supabase
            .from('students')
            .select('id, current_semester, class_name, department, student_id, roll_number, status, entry_academic_year')
            .eq('user_id', authUser.id)
            .maybeSingle(),
        ]);

        let studentData: any = null;
        if (!profile || profile.role === 'student') {
          if (byUid) {
            studentData = byUid;
          } else if (authUser.email) {
            const { data: byEmail } = await supabase
              .from('students')
              .select('id, current_semester, class_name, department, student_id, roll_number, status, entry_academic_year')
              .ilike('email', authUser.email)
              .maybeSingle();
            if (byEmail) studentData = byEmail;
          }
        }

        const resolved = mapAuthToUser(authUser, profile, studentData);
        lastLoadedProfileUidRef.current = authUser.id;
        setUser(resolved);
        return resolved;
      } catch {
        const fallback = mapAuthToUser(authUser);
        setUser(fallback);
        return fallback;
      } finally {
        if (inFlightProfileRef.current?.uid === authUser.id) {
          inFlightProfileRef.current = null;
        }
      }
    })();

    inFlightProfileRef.current = { uid: authUser.id, promise };
    return promise;
  };

  useEffect(() => {
    let isMounted = true;
    beginAuthInit();

    async function initAuth() {
      try {
        const { data: { session: initialSession }, error } = await supabase.auth.getSession();
        if (error) {
          console.warn('[Auth] Session initialization warning:', error.message);
        }

        if (initialSession?.user && isMounted) {
          const expiresAtMs = (initialSession.expires_at ?? 0) * 1000;
          if (expiresAtMs > 0 && expiresAtMs <= Date.now() + 30_000) {
            const refreshedToken = await getFreshAccessToken({ skipAuthWait: true });
            const { data: { session: latestSession } } = await supabase.auth.getSession();
            if (latestSession?.user && isMounted) {
              setSession(latestSession);
              await fetchProfileAndSetUser(latestSession.user);
              return;
            }
            if (!refreshedToken && expiresAtMs <= Date.now()) {
              if (isMounted) {
                setSession(null);
                setUser(null);
              }
              return;
            }
          }
          setSession(initialSession);
          await fetchProfileAndSetUser(initialSession.user);
        }
      } catch (err) {
        console.error('[Auth] Failed to restore session:', err);
      } finally {
        finishAuthInit();
        if (isMounted) {
          setIsLoading(false);
        }
      }
    }

    initAuth();

    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      async (event, currentSession) => {
        if (!isMounted) return;

        if (event === 'SIGNED_OUT') {
          queryClient.clear();
          sessionStorage.clear();
          const { clearUserLocalStorage } = await import('@/lib/sessionCleanup');
          clearUserLocalStorage();
          lastLoadedProfileUidRef.current = null;
          inFlightProfileRef.current = null;
          setSession(null);
          setUser(null);
          setIsLoading(false);
          return;
        }

        if (!currentSession?.user) {
          if (event === 'INITIAL_SESSION') {
            return;
          }
          return;
        }

        resetSessionExpiredFlag();
        setSession((prev) =>
          prev?.access_token === currentSession.access_token ? prev : currentSession
        );
        if (currentSession?.user) {
          // Avoid duplicate profile fetch/re-render when INITIAL_SESSION or TOKEN_REFRESHED fires for the same loaded user.
          if (
            (event === 'INITIAL_SESSION' || event === 'TOKEN_REFRESHED') &&
            lastLoadedProfileUidRef.current === currentSession.user.id
          ) {
            setIsLoading(false);
            return;
          }
          await fetchProfileAndSetUser(currentSession.user, event === 'USER_UPDATED');
        } else {
          setUser(null);
        }
        setIsLoading(false);
      }
    );

    const handleSessionExpired = () => {
      queryClient.clear();
      import('@/lib/sessionCleanup').then(({ clearUserLocalStorage, clearAuthTokenStorage }) => {
        clearUserLocalStorage();
        clearAuthTokenStorage();
      }).catch(() => {});
      lastLoadedProfileUidRef.current = null;
      inFlightProfileRef.current = null;
      setSession(null);
      setUser(null);
      setIsLoading(false);
    };

    const handleSemesterUpdated = () => {
      supabase.auth.getSession().then(({ data }) => {
        if (isMounted && data?.session?.user) {
          void fetchProfileAndSetUser(data.session.user, true);
        }
      });
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('student-semester-updated', handleSemesterUpdated);
      window.addEventListener('auth-session-expired', handleSessionExpired);
    }

    return () => {
      isMounted = false;
      subscription.unsubscribe();
      if (typeof window !== 'undefined') {
        window.removeEventListener('student-semester-updated', handleSemesterUpdated);
        window.removeEventListener('auth-session-expired', handleSessionExpired);
      }
    };
  }, []);

  const login = async (email: string, password: string): Promise<User | null> => {
    setIsLoading(true);
    try {
      // Purge query client cache and session storage prior to setting new user session
      queryClient.clear();
      sessionStorage.clear();

      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      });

      if (error) {
        console.error('[Auth] Login error:', error.message);
        setIsLoading(false);
        return null;
      }

      if (data.user) {
        const authenticatedUser = await fetchProfileAndSetUser(data.user);
        setIsLoading(false);
        return authenticatedUser;
      }

      setIsLoading(false);
      return null;
    } catch (err) {
      console.error('[Auth] Login exception:', err);
      setIsLoading(false);
      return null;
    }
  };

  const signUp = async (
    _email: string,
    _password: string,
    _name: string,
    _role: UserRole
  ): Promise<{ success: boolean; error?: string }> => {
    return {
      success: false,
      error: 'Self-registration is restricted. Accounts must be provisioned exclusively by Institutional Administration.'
    };
  };

  const logout = async () => {
    setIsLoading(true);
    try {
      await supabase.auth.signOut();
    } catch (err) {
      console.error('[Auth] Logout error:', err);
    } finally {
      queryClient.clear();
      sessionStorage.clear();
      const { clearUserLocalStorage } = await import('@/lib/sessionCleanup');
      clearUserLocalStorage();
      setUser(null);
      setSession(null);
      setIsLoading(false);
    }
  };

  const resetPassword = async (email: string): Promise<{ success: boolean; error?: string }> => {
    try {
      const cleanEmail = email.trim().toLowerCase();
      const { data, error } = await supabase.functions.invoke('auth-forgot-password-otp', {
        body: {
          email: cleanEmail,
          redirectTo: `${window.location.origin}/`,
        },
      });
      if (error) {
        let serverMsg = error.message || 'Unable to send verification OTP.';
        try {
          if ((error as any)?.context && typeof (error as any).context.json === 'function') {
            const payload = await (error as any).context.json();
            if (payload?.error) serverMsg = String(payload.error);
          }
        } catch {
          // ignore parse failure
        }
        return { success: false, error: serverMsg };
      }
      if (data && data.success === false) {
        return { success: false, error: data.error || 'Unable to send verification OTP.' };
      }
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Failed to send reset code.' };
    }
  };

  const verifyResetOtp = async (email: string, token: string): Promise<{ success: boolean; error?: string }> => {
    try {
      const { data, error } = await supabase.auth.verifyOtp({
        email: email.trim().toLowerCase(),
        token: token.trim(),
        type: 'recovery',
      });
      if (error) throw error;
      if (!data?.session && !data?.user) {
        return { success: false, error: 'Verification failed. No active recovery session returned.' };
      }
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Invalid or expired verification code.' };
    }
  };

  const updatePassword = async (password: string): Promise<{ success: boolean; error?: string }> => {
    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Failed to update password.' };
    }
  };

  const acknowledgePasswordChange = async (): Promise<{ success: boolean; error?: string }> => {
    try {
      const { data: rpcData, error: rpcError } = await (supabase as any).rpc('acknowledge_password_change');
      if (rpcError) {
        return { success: false, error: rpcError.message || 'Could not clear password change requirement.' };
      }
      if (rpcData && typeof rpcData === 'object' && rpcData.success === false) {
        return { success: false, error: rpcData.error || 'Could not clear password change requirement.' };
      }

      if (user?.id) {
        const { data: verifiedProfile, error: verifyErr } = await supabase
          .from('profiles')
          .select('requires_password_change, is_first_login')
          .eq('id', user.id)
          .maybeSingle();

        if (!verifyErr && verifiedProfile?.requires_password_change === true) {
          return {
            success: false,
            error: 'Password change flag could not be cleared in the database. Please try again.',
          };
        }
      }

      setUser((prev) =>
        prev
          ? {
              ...prev,
              requires_password_change: false,
              is_first_login: false,
            }
          : null
      );
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Could not acknowledge password change.' };
    }
  };

  const changePassword = async (
    currentPassword: string,
    newPassword: string
  ): Promise<{ success: boolean; error?: string }> => {
    if (!user?.email) {
      return { success: false, error: 'You must be signed in to change your password.' };
    }
    if (!currentPassword) {
      return { success: false, error: 'Please enter your current password.' };
    }
    try {
      const { data: verifyData, error: verifyError } = await supabase.auth.signInWithPassword({
        email: user.email.trim().toLowerCase(),
        password: currentPassword,
      });
      if (verifyError || !verifyData?.user || verifyData.user.id !== user.id) {
        return { success: false, error: 'Current password is incorrect.' };
      }

      const { error: updateError } = await supabase.auth.updateUser({ password: newPassword });
      if (updateError) throw updateError;
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Failed to change password.' };
    }
  };

  const updateUserProfile = async (updates: Partial<User>): Promise<boolean> => {
    if (!user) return false;
    try {
      const { role: _role, id: _id, email: _email, ...allowedUpdates } = updates;
      const mergedPreferences =
        allowedUpdates.preferences !== undefined
          ? { ...(user.preferences || {}), ...allowedUpdates.preferences }
          : undefined;

      const dbPayload: Record<string, any> = { updated_at: new Date().toISOString() };
      if (allowedUpdates.name !== undefined) dbPayload.name = allowedUpdates.name;
      if (allowedUpdates.avatar !== undefined) dbPayload.avatar_url = allowedUpdates.avatar;
      if (allowedUpdates.phone !== undefined) dbPayload.phone = allowedUpdates.phone;
      if (allowedUpdates.bio !== undefined) dbPayload.bio = allowedUpdates.bio;
      if (mergedPreferences !== undefined) dbPayload.preferences = mergedPreferences;

      const { error: profileError } = await supabase
        .from('profiles')
        .update(dbPayload)
        .eq('id', user.id);

      if (profileError) {
        console.error('[Auth] updateUserProfile DB error:', profileError.message);
        return false;
      }

      if (allowedUpdates.name !== undefined || allowedUpdates.avatar !== undefined) {
        await supabase.auth.updateUser({
          data: {
            ...(allowedUpdates.name !== undefined ? { name: allowedUpdates.name } : {}),
            ...(allowedUpdates.avatar !== undefined ? { avatar: allowedUpdates.avatar } : {}),
          },
        }).catch(() => {});
      }

      setUser(prev =>
        prev
          ? {
              ...prev,
              ...allowedUpdates,
              ...(mergedPreferences !== undefined ? { preferences: mergedPreferences } : {}),
            }
          : null
      );
      return true;
    } catch (err) {
      console.error('[Auth] updateUserProfile error:', err);
      return false;
    }
  };

  const contextValue = useMemo<AuthContextType>(
    () => ({
      user,
      session,
      login,
      signUp,
      logout,
      resetPassword,
      verifyResetOtp,
      updatePassword,
      acknowledgePasswordChange,
      changePassword,
      updateUserProfile,
      isLoading,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [user, session, isLoading]
  );

  return (
    <AuthContext.Provider value={contextValue}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
