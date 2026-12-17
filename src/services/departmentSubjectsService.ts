import { supabase } from '@/lib/supabase';

const APP_SETTINGS_KEY = 'department_subjects';
const SEM_SETTINGS_KEY = 'department_semester_subjects';
const sb: any = supabase;

export type DepartmentSubjectsMap = Record<string, string[]>;
export type SemesterSubjectsMap = Record<string, Record<string, string[]>>;

const normalizeSem = (sem?: string) => {
  const raw = (sem || '').trim();
  if (!raw) return '';
  const m = raw.match(/(?:sem(?:ester)?\s*)(\d+)/i) || raw.match(/(\d+)/);
  return m ? `Semester ${m[1]}` : raw;
};

const extractSemFromClassString = (input?: string) => {
  if (!input) return '';
  const m = input.match(/sem(?:ester)?\s*(\d+)/i);
  return m ? `Semester ${m[1]}` : '';
};

const normalizeText = (val?: string) =>
  (val || '')
    .toLowerCase()
    .replace(/[()[\]\-_]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const stripCohortSuffix = (val?: string) =>
  (val || '')
    .replace(/\s*-\s*year\s*\d+.*$/i, '')
    .replace(/\s*\(\s*semester\s*\d+\s*\).*$/i, '')
    .replace(/\s*\(\s*section\s*[^)]+\s*\).*$/i, '')
    .trim();

const dedupeCaseInsensitive = (items: string[]): string[] => {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of items) {
    const clean = String(raw || '').trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
  }
  return out;
};

function findMatchedDepartment(
  depts: Array<{ id: string; name: string; code?: string }>,
  courseOrDeptName?: string
) {
  const raw = (courseOrDeptName || '').trim();
  if (!raw) return undefined;
  const baseCourse = stripCohortSuffix(raw);
  const target = raw.toLowerCase();
  const baseLow = baseCourse.toLowerCase();
  const normTarget = normalizeText(baseCourse || raw);

  // 1. Exact ID / Name / Code match
  const exact = depts.find((d) => {
    const dName = (d.name || '').trim().toLowerCase();
    const dCode = (d.code || '').trim().toLowerCase();
    return d.id === raw || dName === target || dName === baseLow || (Boolean(dCode) && (dCode === target || dCode === baseLow));
  });
  if (exact) return exact;

  // 2. Exact normalized match
  const exactNorm = depts.find((d) => {
    const normDName = normalizeText(d.name);
    const normDCode = normalizeText(d.code);
    return (Boolean(normDName) && normTarget === normDName) || (Boolean(normDCode) && normTarget === normDCode);
  });
  if (exactNorm) return exactNorm;

  // 3. Longest/best normalized containment match
  return depts.find((d) => {
    const normDName = normalizeText(d.name);
    const normDCode = normalizeText(d.code);
    return (
      (Boolean(normDName) && Boolean(normTarget) && (normTarget.includes(normDName) || normDName.includes(normTarget))) ||
      (Boolean(normDCode) && Boolean(normTarget) && normTarget.includes(normDCode))
    );
  });
}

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
          out[k] = dedupeCaseInsensitive(v.map((s) => String(s)));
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
      clean[k] = dedupeCaseInsensitive(list);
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
              out[deptId][normalizeSem(semKey)] = dedupeCaseInsensitive(list.map((s) => String(s)));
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
      const allForDept: string[] = [];
      for (const [semKey, list] of Object.entries(semObj || {})) {
        const normKey = normalizeSem(semKey);
        const deduped = dedupeCaseInsensitive(list || []);
        cleanSem[deptId][normKey] = deduped;
        allForDept.push(...deduped);
      }
      flattened[deptId] = dedupeCaseInsensitive(allForDept);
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
    const rawCourse = (courseOrDeptName || '').trim();
    const normSem = normalizeSem(semester) || extractSemFromClassString(rawCourse);

    const [semMap, map, deptsRes, coursesRes] = await Promise.all([
      this.getAllSemesterSubjects(),
      this.getAll(),
      sb.from('departments').select('id, name, code'),
      sb.from('courses').select('id, name, code, department'),
    ]);
    const depts: Array<{ id: string; name: string; code?: string }> =
      !deptsRes?.error && Array.isArray(deptsRes?.data) ? deptsRes.data : [];
    const coursesList: Array<{ id: string; name: string; code?: string; department?: string }> =
      !coursesRes?.error && Array.isArray(coursesRes?.data) ? coursesRes.data : [];

    if (!rawCourse) {
      return dedupeCaseInsensitive(Object.values(map).flat());
    }

    const baseCourse = stripCohortSuffix(rawCourse);
    const baseLow = baseCourse.toLowerCase();
    const rawLow = rawCourse.toLowerCase();
    const normBase = normalizeText(baseCourse || rawCourse);

    const matchedCourse = coursesList.find((c) => {
      const cName = (c.name || '').trim().toLowerCase();
      const cCode = (c.code || '').trim().toLowerCase();
      return (
        c.id === rawCourse ||
        cName === rawLow ||
        cName === baseLow ||
        (Boolean(cCode) && (cCode === rawLow || cCode === baseLow)) ||
        normalizeText(c.name) === normBase
      );
    });

    const matchedDept =
      findMatchedDepartment(depts, rawCourse) ||
      (matchedCourse?.department ? findMatchedDepartment(depts, matchedCourse.department) : undefined);

    const collected: string[] = [];
    const checkedKeys = new Set<string>();
    let foundSemesterSpecific = false;

    const collectFromKey = (key?: string, semOnly = false) => {
      const k = (key || '').trim();
      if (!k || checkedKeys.has(k)) return;
      checkedKeys.add(k);

      const deptSemMap = semMap[k];
      const hasAnySemesterSpecific =
        deptSemMap && Object.values(deptSemMap).some((arr) => Array.isArray(arr) && arr.length > 0);

      if (normSem && hasAnySemesterSpecific) {
        foundSemesterSpecific = true;
        collected.push(...(deptSemMap[normSem] || []));
        return;
      }
      if (semOnly) return;
      if (hasAnySemesterSpecific && !normSem) {
        collected.push(...Object.values(deptSemMap).flat());
      }
      if (Array.isArray(map[k])) {
        collected.push(...map[k]);
      }
    };

    // Pass 1: Prefer exact semester-specific subject mapping so other semesters never leak
    const candidateKeys = [
      matchedDept?.id,
      matchedDept?.name,
      matchedCourse?.id,
      matchedCourse?.name,
      matchedCourse?.department,
      baseCourse,
      rawCourse,
    ];
    if (normSem) {
      for (const k of candidateKeys) {
        collectFromKey(k, true);
      }
      if (foundSemesterSpecific) {
        return dedupeCaseInsensitive(collected);
      }
      checkedKeys.clear();
    }

    for (const k of candidateKeys) {
      collectFromKey(k, false);
    }

    return dedupeCaseInsensitive(collected);
  },

  async addSubjectForCourse(
    courseOrDeptName: string,
    semester: string | undefined,
    subjectName: string
  ): Promise<{ added: boolean; duplicate: boolean; subjects: string[]; resolvedName: string }> {
    const trimmed = subjectName.trim();
    if (!trimmed) {
      throw new Error('Subject name cannot be empty.');
    }

    const rawCourse = (courseOrDeptName || '').trim();
    const normSem = normalizeSem(semester) || extractSemFromClassString(rawCourse);

    const [semMap, flatMap, deptsRes] = await Promise.all([
      this.getAllSemesterSubjects(),
      this.getAll(),
      sb.from('departments').select('id, name, code'),
    ]);

    const depts: Array<{ id: string; name: string; code?: string }> =
      !deptsRes?.error && Array.isArray(deptsRes?.data) ? deptsRes.data : [];

    const matched = findMatchedDepartment(depts, rawCourse);
    const bucketKey = matched?.id || stripCohortSuffix(rawCourse) || rawCourse;
    if (!bucketKey) {
      throw new Error('Please select a valid course or department before adding a subject.');
    }

    const existingList = normSem
      ? semMap[bucketKey]?.[normSem] || flatMap[bucketKey] || []
      : flatMap[bucketKey] || [];

    const existingMatch = existingList.find(
      (s) => s.trim().toLowerCase() === trimmed.toLowerCase()
    );
    if (existingMatch) {
      return {
        added: false,
        duplicate: true,
        subjects: existingList,
        resolvedName: existingMatch,
      };
    }

    if (normSem) {
      const nextSemMap: SemesterSubjectsMap = { ...semMap };
      const deptSem = { ...(nextSemMap[bucketKey] || {}) };
      const currentSemList = deptSem[normSem] || [];
      deptSem[normSem] = dedupeCaseInsensitive([...currentSemList, trimmed]);
      nextSemMap[bucketKey] = deptSem;
      await this.saveAllSemesterSubjects(nextSemMap);
      return {
        added: true,
        duplicate: false,
        subjects: deptSem[normSem],
        resolvedName: trimmed,
      };
    }

    const nextFlat: DepartmentSubjectsMap = { ...flatMap };
    nextFlat[bucketKey] = dedupeCaseInsensitive([...(nextFlat[bucketKey] || []), trimmed]);
    await this.saveAll(nextFlat);
    return {
      added: true,
      duplicate: false,
      subjects: nextFlat[bucketKey],
      resolvedName: trimmed,
    };
  },
};
