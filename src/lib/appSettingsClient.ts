import { supabase } from '@/lib/supabase';
import { apiUrl } from '@/lib/apiBase';

const sb = supabase as any;
let cachedRoleUserId: string | null = null;
let cachedRoleValue: string | null = null;

async function getCurrentRole(): Promise<string | null> {
  try {
    const { data: authData } = await supabase.auth.getUser();
    const uid = authData?.user?.id || null;
    if (!uid) return null;
    if (cachedRoleUserId === uid && cachedRoleValue !== null) {
      return cachedRoleValue;
    }
    const { data: profile } = await sb
      .from('profiles')
      .select('role')
      .eq('id', uid)
      .maybeSingle();
    cachedRoleUserId = uid;
    cachedRoleValue = profile?.role ? String(profile.role) : '';
    return cachedRoleValue;
  } catch {
    return null;
  }
}

/**
 * Publishes an app_settings entry only when the signed-in user has admin privileges,
 * preventing 403 Forbidden console/network errors for hr_manager and finance_manager.
 */
export async function publishAppSettingIfAdmin(
  key: string,
  value: unknown,
  summary: string
): Promise<boolean> {
  const role = await getCurrentRole();
  if (role !== 'admin' && role !== 'super_admin') {
    return false;
  }
  const { error } = await sb.rpc('app_settings_publish', {
    p_key: key,
    p_value: value,
    p_summary: summary,
  });
  if (error && !String(error.message || '').toUpperCase().includes('FORBIDDEN')) {
    throw new Error(error.message || `Failed to save ${key}.`);
  }
  return !error;
}

/**
 * Persists an HR/Payroll app_settings document to Supabase via the authorized
 * backend API (or admin RPC fallback). Throws a clear error if persistence fails
 * so callers never silently fall back to browser-only storage.
 */
export async function saveHrAppSetting(
  key: string,
  value: unknown,
  summary: string,
  options?: { markReadForSelf?: boolean }
): Promise<void> {
  const { data: sessionData } = await supabase.auth.getSession();
  const token = sessionData?.session?.access_token;
  if (!token) {
    throw new Error('Your session has expired or is missing. Please sign in again to save changes.');
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
  const pubKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;
  if (pubKey) headers.apikey = pubKey;

  const res = await fetch(apiUrl('/api/admin/users'), {
    method: 'POST',
    headers,
    body: JSON.stringify({
      action: 'save_hr_setting',
      key,
      value,
      summary,
      ...(options?.markReadForSelf ? { markReadForSelf: true } : {}),
    }),
  });

  if (res.ok) return;

  const errJson = await res.json().catch(() => ({}));
  const errMsg = String(errJson?.error || `HTTP ${res.status}`);

  // If the deployed Edge Function does not yet expose save_hr_setting, allow admin/super_admin RPC fallback
  if (res.status === 400 && errMsg.toLowerCase().includes('unknown action')) {
    const published = await publishAppSettingIfAdmin(key, value, summary);
    if (published) return;
  }

  throw new Error(`Could not save ${key} to Supabase: ${errMsg}`);
}
