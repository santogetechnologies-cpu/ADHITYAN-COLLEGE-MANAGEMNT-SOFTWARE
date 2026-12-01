import type { DailyTeachingUpdate } from '@/types/database.types';

export interface ParsedCohort {
  department: string;
  semester: number | null;
  year: number | null;
}

const normalize = (val?: string | null): string =>
  (val || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/**
 * Extracts department/course name, semester number, and year number from a cohort string
 * such as "B.Sc Nursing (Semester 3)", "B.Sc Nursing - Year 2 (Semester 3)", or "BPT".
 */
export function parseCohortLabel(label?: string | null): ParsedCohort {
  const raw = (label || '').trim();
  if (!raw) return { department: '', semester: null, year: null };

  const semMatch = raw.match(/(?:semester|sem)\s*[-:#]?\s*(\d+)/i);
  const yearMatch = raw.match(/(?:year|yr)\s*[-:#]?\s*(\d+)/i);

  const semester = semMatch ? Number(semMatch[1]) : null;
  const year = yearMatch
    ? Number(yearMatch[1])
    : semester && Number.isFinite(semester)
      ? Math.ceil(semester / 2)
      : null;

  const department = raw
    .replace(/\(.*?\)/g, ' ')
    .replace(/[-–]\s*(?:year|yr|semester|sem)\s*\d+/gi, ' ')
    .replace(/\b(?:semester|sem|year|yr)\s*\d+\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return { department, semester, year };
}

/**
 * Formats a canonical cohort label for daily_teaching_updates.class_name.
 */
export function formatCohortLabel(
  department: string,
  courseClass?: string,
  year?: number | null,
  semester?: string | number | null
): string {
  const base = (courseClass || department || '').trim();
  const semNum = semester ? String(semester).replace(/\D/g, '') : '';
  const hasSem = /\b(?:semester|sem)\s*\d+/i.test(base);
  const hasYear = /\b(?:year|yr)\s*\d+/i.test(base);

  if (hasSem) return base;
  const parts: string[] = [base];
  if (year && !hasYear) parts.push(`Year ${year}`);
  if (semNum) parts.push(`(Semester ${semNum})`);
  return parts.filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
}

export interface StudentCohortProfile {
  department?: string | null;
  class_name?: string | null;
  current_semester?: number | null;
  year?: number | string | null;
}

/**
 * Returns true if a daily teaching update is relevant to the given student's
 * department, class, year, and semester.
 */
export function matchesStudentTeachingUpdate(
  update: Pick<DailyTeachingUpdate, 'class_name' | 'subject'>,
  student: StudentCohortProfile
): boolean {
  const updRaw = normalize(update.class_name);
  const stuClassRaw = normalize(student.class_name);
  const stuDeptRaw = normalize(student.department);

  if (!updRaw) return false;
  if (stuClassRaw && updRaw === stuClassRaw) return true;

  const upd = parseCohortLabel(update.class_name);
  const stuClass = parseCohortLabel(student.class_name);

  const updDept = normalize(upd.department);
  const targetDept = stuDeptRaw || normalize(stuClass.department);

  const deptMatches =
    Boolean(updDept && targetDept) &&
    (updDept === targetDept || updDept.includes(targetDept) || targetDept.includes(updDept));

  if (!deptMatches) {
    // Fallback: direct substring match between update.class_name and student.class_name
    if (!stuClassRaw) return false;
    const stuBase = normalize(stuClass.department);
    if (!stuBase || (!updRaw.includes(stuBase) && !stuClassRaw.includes(updDept))) {
      return false;
    }
  }

  const stuSem =
    typeof student.current_semester === 'number' && student.current_semester > 0
      ? student.current_semester
      : stuClass.semester;

  if (upd.semester !== null && stuSem !== null && upd.semester !== stuSem) {
    return false;
  }

  const stuYearNum =
    typeof student.year === 'number'
      ? student.year
      : typeof student.year === 'string' && /\d+/.test(student.year)
        ? Number(student.year.replace(/\D/g, ''))
        : stuClass.year;

  if (upd.year !== null && stuYearNum !== null && upd.year !== stuYearNum) {
    return false;
  }

  return true;
}

/**
 * Returns true if a daily teaching update is relevant to a teacher
 * (either created by them, or targeting their assigned classes/subjects/department).
 */
export function matchesTeacherRelevantUpdate(
  update: DailyTeachingUpdate,
  teacherId: string | undefined,
  assignedClasses: string[],
  assignedSubjects: string[],
  teacherDepartment?: string | null
): boolean {
  if (teacherId && update.teacher_id === teacherId) return true;

  const updNorm = normalize(update.class_name);
  const updParsed = parseCohortLabel(update.class_name);
  const updDeptNorm = normalize(updParsed.department);
  const updSubjNorm = normalize(update.subject);

  const classMatch = assignedClasses.some((cls) => {
    const clsNorm = normalize(cls);
    const clsParsed = parseCohortLabel(cls);
    if (clsNorm === updNorm) return true;
    const deptOk =
      Boolean(updDeptNorm && normalize(clsParsed.department)) &&
      (updDeptNorm === normalize(clsParsed.department) ||
        updDeptNorm.includes(normalize(clsParsed.department)) ||
        normalize(clsParsed.department).includes(updDeptNorm));
    if (!deptOk) return false;
    if (updParsed.semester !== null && clsParsed.semester !== null) {
      return updParsed.semester === clsParsed.semester;
    }
    return true;
  });

  if (classMatch) return true;

  const subjMatch = assignedSubjects.some((s) => normalize(s) === updSubjNorm);
  if (subjMatch) {
    if (!teacherDepartment || !updDeptNorm) return true;
    const tDept = normalize(teacherDepartment);
    if (updDeptNorm === tDept || updDeptNorm.includes(tDept) || tDept.includes(updDeptNorm)) {
      return true;
    }
  }

  return false;
}

