import { supabase } from '@/lib/supabase';

const APP_SETTINGS_KEY = 'department_subjects';
const SEM_SETTINGS_KEY = 'department_semester_subjects';
const sb: any = supabase;

export type DepartmentSubjectsMap = Record<string, string[]>;
export type SemesterSubjectsMap = Record<string, Record<string, string[]>>;

const normalizeSem = (sem?: string) => {
  const raw = (sem || '').trim();
  if (!raw) return '';
  const m = raw.match(/\d+/);
  return m ? `Semester ${m[0]}` : raw;
};

export const departmentSubjectsService = {
  async getAll(): Promise<DepartmentSubjectsMap> {
    try {
      const { data, error } = await sb
        .from('app_settings')
        .select('value')
        .eq('key', APP_SETTINGS_KEY)
        .maybeSingle();
      if (error || !data?.value || typeof data.value !== 'object') return {};
      const out: DepartmentSubjectsMap = {};
      for (const [k, v] of Object.entries(data.value as Record<string, unknown>)) {
        if (Array.isArray(v)) {
          out[k] = v.map((s) => String(s).trim()).filter(Boolean);
        }
      }
      return out;
    } catch {
      return {};
    }
  },

  async saveAll(map: DepartmentSubjectsMap): Promise<void> {
    const clean: DepartmentSubjectsMap = {};
    for (const [k, list] of Object.entries(map)) {
      clean[k] = Array.from(new Set(list.map((s) => s.trim()).filter(Boolean)));
    }
    const { error } = await sb.rpc('app_settings_publish', {
      p_key: APP_SETTINGS_KEY,
      p_value: clean,
      p_summary: 'Department subject assignments updated',
    });
    if (error) {
      const draft = await sb.rpc('app_settings_draft_save', {
        p_key: APP_SETTINGS_KEY,
        p_value: clean,
      });
      if (draft.error) throw new Error(draft.error.message || error.message);
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('department_subjects_updated', { detail: clean }));
    }
  },

  async getAllSemesterSubjects(): Promise<SemesterSubjectsMap> {
    try {
      const { data, error } = await sb
        .from('app_settings')
        .select('value')
        .eq('key', SEM_SETTINGS_KEY)
        .maybeSingle();
      if (error || !data?.value || typeof data.value !== 'object') return {};
      const out: SemesterSubjectsMap = {};
      for (const [deptId, semObj] of Object.entries(data.value as Record<string, unknown>)) {
        if (semObj && typeof semObj === 'object' && !Array.isArray(semObj)) {
          out[deptId] = {};
          for (const [semKey, list] of Object.entries(semObj as Record<string, unknown>)) {
            if (Array.isArray(list)) {
              out[deptId][normalizeSem(semKey)] = Array.from(
                new Set(list.map((s) => String(s).trim()).filter(Boolean))
              );
            }
          }
        }
      }
      return out;
    } catch {
      return {};
    }
  },

  async saveAllSemesterSubjects(semMap: SemesterSubjectsMap): Promise<void> {
    const cleanSem: SemesterSubjectsMap = {};
    const flattened: DepartmentSubjectsMap = {};

    for (const [deptId, semObj] of Object.entries(semMap)) {
      cleanSem[deptId] = {};
      const allForDept = new Set<string>();
      for (const [semKey, list] of Object.entries(semObj || {})) {
        const normKey = normalizeSem(semKey);
        const deduped = Array.from(new Set((list || []).map((s) => s.trim()).filter(Boolean)));
        cleanSem[deptId][normKey] = deduped;
        deduped.forEach((s) => allForDept.add(s));
      }
      flattened[deptId] = Array.from(allForDept);
    }

    const { error } = await sb.rpc('app_settings_publish', {
      p_key: SEM_SETTINGS_KEY,
      p_value: cleanSem,
      p_summary: 'Semester-specific department subject assignments updated',
    });
    if (error) {
      const draft = await sb.rpc('app_settings_draft_save', {
        p_key: SEM_SETTINGS_KEY,
        p_value: cleanSem,
      });
      if (draft.error) throw new Error(draft.error.message || error.message);
    }

    // Keep flattened department_subjects synced for broad compatibility
    await this.saveAll(flattened);
  },

  async getSubjectsForCourse(courseOrDeptName?: string, semester?: string): Promise<string[]> {
    const target = (courseOrDeptName || '').trim().toLowerCase();
    const normSem = normalizeSem(semester);

    const [semMap, map, deptsRes] = await Promise.all([
      this.getAllSemesterSubjects(),
      this.getAll(),
      sb.from('departments').select('id, name, code'),
    ]);
    const depts: Array<{ id: string; name: string; code?: string }> =
      !deptsRes.error && Array.isArray(deptsRes.data) ? deptsRes.data : [];

    if (!target) {
      return Array.from(new Set(Object.values(map).flat())).filter(Boolean);
    }

    const matched = depts.find(
      (d) =>
        d.id === courseOrDeptName ||
        d.name.trim().toLowerCase() === target ||
        (d.code && d.code.trim().toLowerCase() === target) ||
        target.includes(d.name.trim().toLowerCase()) ||
        d.name.trim().toLowerCase().includes(target)
    );

    if (matched) {
      const deptSemMap = semMap[matched.id];
      const hasAnySemesterSpecific =
        deptSemMap && Object.values(deptSemMap).some((arr) => Array.isArray(arr) && arr.length > 0);

      if (normSem && hasAnySemesterSpecific) {
        return deptSemMap[normSem] || [];
      }
      if (Array.isArray(map[matched.id])) {
        return map[matched.id];
      }
    }

    if (Array.isArray(map[courseOrDeptName || ''])) {
      return map[courseOrDeptName || ''];
    }
    return [];
  },
};
