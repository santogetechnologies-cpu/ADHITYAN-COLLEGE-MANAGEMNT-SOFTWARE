/**
 * Normalizes announcement target_audience values to canonical DB/RLS values
 * ('All' | 'Students' | 'Faculty' | 'Parents').
 */
export function normalizeBroadcastAudience(
  raw?: string | null
): 'All' | 'Students' | 'Faculty' | 'Parents' {
  const clean = String(raw || '').trim().toLowerCase();
  if (clean === 'students' || clean === 'student') return 'Students';
  if (clean === 'parents' || clean === 'parent') return 'Parents';
  if (clean === 'faculty' || clean === 'teachers' || clean === 'teacher' || clean === 'staff') {
    return 'Faculty';
  }
  return 'All';
}

/**
 * Strict audience check for portal display (defense-in-depth alongside Supabase RLS).
 * - 'Students' -> only 'student'
 * - 'Faculty' / 'Teachers' -> only 'teacher' | 'hod'
 * - 'Parents' -> only 'parent'
 * - 'All' -> all authenticated portals
 */
export function matchesBroadcastAudience(
  targetAudience?: string | null,
  viewerRole?: string | null
): boolean {
  const role = String(viewerRole || '').trim().toLowerCase();
  if (role === 'admin' || role === 'principal' || role === 'super_admin') {
    return true;
  }

  const audience = normalizeBroadcastAudience(targetAudience);
  if (audience === 'All') return true;
  if (audience === 'Students') return role === 'student';
  if (audience === 'Parents') return role === 'parent';
  if (audience === 'Faculty') return role === 'teacher' || role === 'hod';
  return false;
}

/** Human-readable audience label for Principal Announcement History & portal badges. */
export function formatBroadcastAudienceLabel(targetAudience?: string | null): string {
  const normalized = normalizeBroadcastAudience(targetAudience);
  if (normalized === 'Faculty') return 'Teachers / Faculty';
  return normalized;
}
