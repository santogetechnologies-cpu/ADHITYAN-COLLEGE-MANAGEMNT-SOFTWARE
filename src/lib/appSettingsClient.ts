import { supabase } from '@/lib/supabase';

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
