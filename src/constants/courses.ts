import { normalizeAcademicCourseKey } from '@/lib/promotionHelpers';

export interface CollegeCourse {
  id: string;
  code: string;
  name: string;
  durationYears: number;
  type: 'Degree' | 'Diploma';
  department: string;
  tuitionFee: number;
  description: string;
}

export const OFFICIAL_COURSES: CollegeCourse[] = [];

export const OFFICIAL_COURSE_NAMES: string[] = OFFICIAL_COURSES.map(c => c.name);

/**
 * Returns the duration in years for a given course name.
 * 3-Year B.VOC courses -> 3 years
 * 1-Year Diploma courses -> 1 year
 */
export function getCourseDurationYears(courseName?: string): number {
  if (!courseName) return 3;
  const normalized = courseName.trim().toLowerCase();
  const matched = OFFICIAL_COURSES.find(c => 
    c.name.toLowerCase() === normalized ||
    normalized.includes(c.name.toLowerCase()) ||
    c.name.toLowerCase().includes(normalized)
  );
  if (matched) return matched.durationYears;
  if (normalized.includes('1 year') || normalized.includes('diploma')) return 1;
  return 3;
}

/**
 * Returns total semesters for a course:
 * 3-Year courses -> 6 semesters
 * 1-Year courses -> 2 semesters
 */
export function getCourseTotalSemesters(courseName?: string): number {
  return getCourseDurationYears(courseName) * 2;
}

/**
 * Returns an array of semester names dynamically according to course duration.
 * E.g., ['Semester 1', 'Semester 2', ..., 'Semester 6'] for 3-Year B.VOC,
 * or ['Semester 1', 'Semester 2'] for 1-Year Diploma.
 */
export function getCourseSemesters(courseName?: string): string[] {
  const total = getCourseTotalSemesters(courseName);
  return Array.from({ length: total }, (_, i) => `Semester ${i + 1}`);
}

/**
 * Dynamically retrieves courses from collegeDataService (backed by remote Supabase courses table)
 */
export async function getCollegeCourses(collegeId?: string): Promise<CollegeCourse[]> {
  try {
    const { collegeDataService } = await import('@/services/collegeDataService');
    const list = await collegeDataService.getCourses(collegeId);
    return list.map(c => ({
      id: c.id,
      code: c.code,
      name: c.name,
      durationYears: c.duration_years || 3,
      type: c.type === 'Diploma' ? 'Diploma' : 'Degree',
      department: c.department || c.name,
      tuitionFee: c.tuition_fee || 60000,
      description: c.description || ''
    }));
  } catch {
    return [];
  }
}

/**
 * Parses a canonical class string such as "B.Sc Cardiac Technology (Semester 1)" into course and semester.
 */
export function parseCourseAndSemester(className?: string | null): { course: string; semester: string } {
  const raw = (className || '').trim();
  if (!raw) return { course: '', semester: '' };
  const match = raw.match(/^(.*?)\s*\(([^)]+)\)\s*$/);
  if (match) {
    const cleanCourse = match[1].replace(/\s*-\s*Year\s*\d+\s*$/i, '').trim();
    return { course: cleanCourse, semester: match[2].trim() };
  }
  if (/^sem(ester)?\s*\d+/i.test(raw) || /^\d+(st|nd|rd|th)\s+year$/i.test(raw)) {
    return { course: '', semester: raw };
  }
  return { course: raw.replace(/\s*-\s*Year\s*\d+\s*$/i, '').trim(), semester: '' };
}

/**
 * Strictly checks whether a paper/exam class assignment matches a student's specific course and semester.
 */
export function matchesCourseAndSemester(
  targetClassName: string | null | undefined,
  studentCourse: string | null | undefined,
  studentSemester: string | null | undefined,
  fallbackCourse?: string | null,
  fallbackSemester?: string | null
): boolean {
  const parsed = parseCourseAndSemester(targetClassName);
  const effectiveCourse = (parsed.course || fallbackCourse || '').trim().toLowerCase();
  const effectiveSemester = (parsed.semester || fallbackSemester || '').trim().toLowerCase();

  const parsedStu = parseCourseAndSemester(studentSemester);
  const sCourse = (studentCourse || parsedStu.course || '').trim().toLowerCase();
  const sSem = (parsedStu.semester || studentSemester || '').trim().toLowerCase();

  if (effectiveCourse && effectiveCourse !== 'all') {
    const effKey = normalizeAcademicCourseKey(effectiveCourse);
    const stuKey = normalizeAcademicCourseKey(sCourse);
    if (!stuKey || (effKey !== stuKey && effectiveCourse !== sCourse)) {
      return false;
    }
  }

  if (effectiveSemester && effectiveSemester !== 'all') {
    if (!sSem) return false;
    const normEff = effectiveSemester.replace(/^semester\s*/i, '').replace(/^sem\s*/i, '').trim();
    const normStu = sSem.replace(/^semester\s*/i, '').replace(/^sem\s*/i, '').trim();
    if (effectiveSemester !== sSem && normEff !== normStu) {
      return false;
    }
  }

  return true;
}


