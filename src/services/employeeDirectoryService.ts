import { supabase } from '@/lib/supabase';
import { db } from '@/services/supabase/database';
import type { Profile, StaffServiceRecord } from '@/types/database.types';

export const EMPLOYEE_ROLES = [
  'admin',
  'principal',
  'hod',
  'teacher',
  'finance_manager',
  'financier',
  'accountant',
  'hr_manager',
  'store_manager',
  'storekeeper',
  'librarian',
  'receptionist',
  'placement_officer',
  'hostel_warden',
  'transport_driver',
  'driver',
  'coe',
  'naac_coordinator',
  'staff',
] as const;

export interface EmployeeDirectoryEntry {
  id: string;
  employeeId: string;
  name: string;
  email: string;
  role: string;
  department?: string;
  phone?: string;
  status?: string;
  displayLabel: string;
}

const ROLE_PREFIX_MAP: Record<string, string> = {
  admin: 'ADM',
  principal: 'PRN',
  hod: 'HOD',
  teacher: 'FAC',
  finance_manager: 'FIN',
  financier: 'FIN',
  accountant: 'ACC',
  hr_manager: 'HRM',
  store_manager: 'STR',
  storekeeper: 'STR',
  librarian: 'LIB',
  receptionist: 'RCP',
  placement_officer: 'PLC',
  hostel_warden: 'HST',
  transport_driver: 'DRV',
  driver: 'DRV',
  coe: 'COE',
  naac_coordinator: 'NAC',
  staff: 'EMP',
};

/**
 * Resolve a guaranteed unique Employee ID for any employee profile + optional HR service record.
 */
export function resolveEmployeeId(
  profile: Partial<Profile> & { id: string; login_id?: string },
  serviceRecord?: Partial<StaffServiceRecord> | null
): string {
  const fromService = serviceRecord?.employee_code?.trim();
  if (fromService) return fromService;

  const fromStaffId =
    profile.staff_id?.trim() ||
    (typeof profile.preferences?.employee_id === 'string' ? profile.preferences.employee_id.trim() : '') ||
    (typeof profile.preferences?.staff_id === 'string' ? profile.preferences.staff_id.trim() : '');
  if (fromStaffId) return fromStaffId;

  const fromLoginId =
    profile.login_id?.trim() ||
    (typeof profile.preferences?.login_id === 'string' ? profile.preferences.login_id.trim() : '');
  if (fromLoginId) return fromLoginId;

  const prefix = ROLE_PREFIX_MAP[String(profile.role || '').toLowerCase()] || 'EMP';
  const suffix = String(profile.id || '')
    .replace(/[^a-zA-Z0-9]/g, '')
    .slice(0, 6)
    .toUpperCase();
  return `${prefix}-${suffix || '000001'}`;
}

export function formatEmployeeLabel(employeeId: string, name: string, extra?: string): string {
  const cleanName = name?.trim() || 'Employee';
  const cleanId = employeeId?.trim() || 'EMP';
  return extra ? `${cleanId} — ${cleanName} (${extra})` : `${cleanId} — ${cleanName}`;
}

/**
 * Fetch deduplicated, active employee records dynamically from Supabase (`profiles` + `staff_service_records`).
 */
export async function fetchEmployeeDirectory(options?: {
  roles?: string[];
  department?: string;
}): Promise<EmployeeDirectoryEntry[]> {
  const allowedRoles = new Set(
    (options?.roles && options.roles.length > 0 ? options.roles : [...EMPLOYEE_ROLES]).map((r) =>
      r.toLowerCase()
    )
  );

  const [profilesRes, serviceRecords] = await Promise.all([
    supabase
      .from('profiles')
      .select('*')
      .order('name', { ascending: true })
      .then((res) => (res.error ? null : res.data))
      .catch(() => null),
    db.getStaffServiceRecords().catch(() => [] as StaffServiceRecord[]),
  ]);

  const rawProfiles: any[] =
    Array.isArray(profilesRes) && profilesRes.length > 0
      ? profilesRes
      : await db.getAllProfiles().catch(() => []);

  const serviceByUserId = new Map<string, StaffServiceRecord>();
  for (const rec of serviceRecords || []) {
    if (rec?.user_id && !serviceByUserId.has(rec.user_id)) {
      serviceByUserId.set(rec.user_id, rec);
    }
  }

  const seenIds = new Set<string>();
  const employees: EmployeeDirectoryEntry[] = [];

  for (const p of rawProfiles) {
    if (!p?.id || seenIds.has(p.id)) continue;
    const role = String(p.role || '').toLowerCase();
    if (!allowedRoles.has(role)) continue;
    if (p.status === 'inactive' || p.preferences?.status === 'inactive') continue;
    if (
      options?.department &&
      p.department &&
      p.department.toLowerCase() !== options.department.toLowerCase()
    ) {
      continue;
    }

    seenIds.add(p.id);
    const serviceRecord = serviceByUserId.get(p.id);
    const employeeId = resolveEmployeeId(p, serviceRecord);
    const name = p.name || p.email || 'Employee';

    employees.push({
      id: p.id,
      employeeId,
      name,
      email: p.email || '',
      role,
      department: p.department || serviceRecord?.department || undefined,
      phone: p.phone || undefined,
      status: p.status || 'active',
      displayLabel: formatEmployeeLabel(employeeId, name),
    });
  }

  return employees.sort((a, b) => a.name.localeCompare(b.name));
}
