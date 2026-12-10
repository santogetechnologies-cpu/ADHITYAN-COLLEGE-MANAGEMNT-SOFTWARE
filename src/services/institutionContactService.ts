import { supabase } from '@/lib/supabase';
import { normalizeAcademicCourseKey } from '@/lib/promotionHelpers';

export interface InstitutionOfficeContact {
  officeName: string;
  mobile: string;
  email: string;
}

export interface CustomInstitutionOffice extends InstitutionOfficeContact {
  id: string;
}

export interface DepartmentOfficeContact extends InstitutionOfficeContact {
  departmentName: string;
}

export interface InstitutionContactsConfig {
  principalOffice: InstitutionOfficeContact;
  receptionistDesk: InstitutionOfficeContact;
  /** Keyed by normalized department/course name */
  departmentOffices: Record<string, DepartmentOfficeContact>;
  otherOffices: CustomInstitutionOffice[];
  updatedAt?: string;
}

const SETTING_KEY = 'institution_contacts';
const CACHE_TTL_MS = 15_000;

export const EMPTY_INSTITUTION_CONTACTS: InstitutionContactsConfig = {
  principalOffice: { officeName: '', mobile: '', email: '' },
  receptionistDesk: { officeName: '', mobile: '', email: '' },
  departmentOffices: {},
  otherOffices: [],
};

export function normalizeDepartmentContactKey(deptOrClass?: string | null): string {
  const key = normalizeAcademicCourseKey(deptOrClass);
  if (key) return key;
  return String(deptOrClass || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

export function formatTelHref(mobile?: string | null): string | null {
  const clean = String(mobile || '').trim();
  if (!clean) return null;
  const normalized = clean.replace(/[^\d+]/g, '');
  return normalized ? `tel:${normalized}` : null;
}

export function formatMailtoHref(email?: string | null): string | null {
  const clean = String(email || '').trim();
  if (!clean || !clean.includes('@')) return null;
  return `mailto:${clean}`;
}

export function hasContactDetails(entry?: Partial<InstitutionOfficeContact> | null): boolean {
  if (!entry) return false;
  return Boolean(
    String(entry.mobile || '').trim() ||
    String(entry.email || '').trim() ||
    String(entry.officeName || '').trim()
  );
}

export function resolveDepartmentContact(
  config: InstitutionContactsConfig | null | undefined,
  departmentOrClass?: string | null
): DepartmentOfficeContact | null {
  if (!config?.departmentOffices || !departmentOrClass) return null;
  const key = normalizeDepartmentContactKey(departmentOrClass);
  if (!key) return null;
  const direct = config.departmentOffices[key];
  if (direct && hasContactDetails(direct)) return direct;
  const fuzzy = Object.entries(config.departmentOffices).find(
    ([k, v]) => (k.includes(key) || key.includes(k)) && hasContactDetails(v)
  );
  return fuzzy ? fuzzy[1] : null;
}

function sanitizeOffice(raw?: Partial<InstitutionOfficeContact> | null): InstitutionOfficeContact {
  return {
    officeName: String(raw?.officeName || '').trim(),
    mobile: String(raw?.mobile || '').trim(),
    email: String(raw?.email || '').trim(),
  };
}

class InstitutionContactService {
  private cache: InstitutionContactsConfig | null = null;
  private loadedAt = 0;

  invalidateCache() {
    this.cache = null;
    this.loadedAt = 0;
  }

  async getContacts(force = false): Promise<InstitutionContactsConfig> {
    if (!force && this.cache && Date.now() - this.loadedAt < CACHE_TTL_MS) {
      return this.cache;
    }
    try {
      const { data, error } = await supabase
        .from('app_settings' as any)
        .select('value')
        .eq('key', SETTING_KEY)
        .maybeSingle();

      if (error) throw error;
      const val = (data as any)?.value;
      if (val && typeof val === 'object') {
        const deptOffices: Record<string, DepartmentOfficeContact> = {};
        for (const [k, v] of Object.entries(val.departmentOffices || {})) {
          const norm = normalizeDepartmentContactKey(k);
          if (!norm || !v || typeof v !== 'object') continue;
          const entry = v as any;
          deptOffices[norm] = {
            departmentName: String(entry.departmentName || k).trim(),
            ...sanitizeOffice(entry),
          };
        }
        const otherOffices: CustomInstitutionOffice[] = Array.isArray(val.otherOffices)
          ? val.otherOffices
              .filter((o: any) => o && typeof o === 'object')
              .map((o: any, idx: number) => ({
                id: String(o.id || `office-${idx + 1}`),
                ...sanitizeOffice(o),
              }))
          : [];

        this.cache = {
          principalOffice: sanitizeOffice(val.principalOffice),
          receptionistDesk: sanitizeOffice(val.receptionistDesk),
          departmentOffices: deptOffices,
          otherOffices,
          updatedAt: val.updatedAt,
        };
        this.loadedAt = Date.now();
        return this.cache;
      }
    } catch (err) {
      console.warn('Could not load institution contacts:', err);
    }

    if (!this.cache) {
      this.cache = {
        principalOffice: { officeName: '', mobile: '', email: '' },
        receptionistDesk: { officeName: '', mobile: '', email: '' },
        departmentOffices: {},
        otherOffices: [],
      };
      this.loadedAt = Date.now();
    }
    return this.cache;
  }

  async saveContacts(config: InstitutionContactsConfig): Promise<{ success: boolean; error?: string }> {
    const cleanDepts: Record<string, DepartmentOfficeContact> = {};
    for (const [rawKey, entry] of Object.entries(config.departmentOffices || {})) {
      const normKey = normalizeDepartmentContactKey(entry.departmentName || rawKey);
      if (!normKey) continue;
      const cleaned = sanitizeOffice(entry);
      if (!hasContactDetails(cleaned)) continue;
      cleanDepts[normKey] = {
        departmentName: String(entry.departmentName || rawKey).trim(),
        ...cleaned,
      };
    }

    const cleanOthers: CustomInstitutionOffice[] = (config.otherOffices || [])
      .map((o, idx) => ({
        id: String(o.id || `office-${Date.now()}-${idx}`),
        ...sanitizeOffice(o),
      }))
      .filter((o) => hasContactDetails(o));

    const payload: InstitutionContactsConfig = {
      principalOffice: sanitizeOffice(config.principalOffice),
      receptionistDesk: sanitizeOffice(config.receptionistDesk),
      departmentOffices: cleanDepts,
      otherOffices: cleanOthers,
      updatedAt: new Date().toISOString(),
    };

    try {
      const { error } = await supabase.rpc('app_settings_publish' as any, {
        p_key: SETTING_KEY,
        p_value: payload as any,
        p_summary: 'Updated centralized Institution Contact Management directory',
      });
      if (error) {
        return { success: false, error: error.message };
      }

      this.cache = payload;
      this.loadedAt = Date.now();

      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('institution_contacts_updated'));
      }

      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Failed to save institution contacts' };
    }
  }
}

export const institutionContactService = new InstitutionContactService();
