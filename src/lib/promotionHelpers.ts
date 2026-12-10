import { getAllAcademicClasses } from '@/config/academicClassRegistry';

export interface PromotionEligibilityResult {
  canPromote: boolean;
  canGraduate: boolean;
  nextSemester: number | null;
  statusLabel: string;
}

/**
 * Extracts a numeric semester from a class_name string (e.g. "B.VOC MLT - Year 1 (Semester 2)" -> 2).
 */
export function extractSemesterNumber(className?: string | null, fallback = 1): number {
  const match = String(className || '').match(/\b(?:semester|sem)\s*[-:]?\s*(\d+)/i);
  if (match) {
    const parsed = parseInt(match[1], 10);
    if (!Number.isNaN(parsed) && parsed > 0) return parsed;
  }
  return fallback;
}

/**
 * Strips Year/Semester suffixes to produce a normalized course key for comparison.
 */
export function normalizeAcademicCourseKey(value?: string | null): string {
  return String(value || '')
    .replace(/\s*-\s*year\s*\d+.*$/i, '')
    .replace(/\s*\(\s*(?:sem(?:ester)?\s*\d+|section\s*[a-z0-9]+|\d+(?:st|nd|rd|th)\s+year)\s*\)\s*$/i, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

/**
 * Produces a canonical "<normalized_course>::sem-<N>" key (or "<normalized_course>" if no semester)
 * so "B.VOC MLT (Semester 2)" and "B.VOC MLT - Year 1 (Semester 2)" match identically.
 */
export function normalizeAcademicClassKey(className?: string | null): string {
  const raw = String(className || '').trim();
  if (!raw) return '';
  const courseKey = normalizeAcademicCourseKey(raw);
  const semMatch = raw.match(/\b(?:semester|sem)\s*[-:]?\s*(\d+)/i);
  if (semMatch) {
    return `${courseKey}::sem-${parseInt(semMatch[1], 10)}`;
  }
  const yrMatch = raw.match(/\b(?:year|yr)\s*[-:]?\s*(\d+)/i);
  if (yrMatch) {
    return `${courseKey}::yr-${parseInt(yrMatch[1], 10)}`;
  }
  return courseKey;
}

/**
 * Checks whether two class_name strings represent the same academic class (course + semester).
 */
export function areClassNamesEquivalent(a?: string | null, b?: string | null): boolean {
  const rawA = String(a || '').trim();
  const rawB = String(b || '').trim();
  if (!rawA || !rawB) return false;
  if (rawA.toLowerCase() === rawB.toLowerCase()) return true;
  const keyA = normalizeAcademicClassKey(rawA);
  const keyB = normalizeAcademicClassKey(rawB);
  return Boolean(keyA) && keyA === keyB;
}

/**
 * Computes the updated class_name for a student promoted (or restored) to targetSemester,
 * preserving their course/department while updating Year and Semester consistently.
 */
export function buildPromotedClassName(
  currentClassName: string | null | undefined,
  department: string | null | undefined,
  targetSemester: number
): string {
  const safeSem = Math.max(1, Number(targetSemester) || 1);
  const safeYear = Math.ceil(safeSem / 2);
  const rawClass = String(currentClassName || '').trim();
  const rawDept = String(department || '').trim();

  // 1. Preserve "<Course> (Semester N)" format when already used (matches TimetableManagement)
  if (rawClass && !/\bYear\s*\d+/i.test(rawClass)) {
    if (/\bSemester\s*\d+/i.test(rawClass)) {
      return rawClass.replace(/\bSemester\s*\d+/i, `Semester ${safeSem}`);
    }
    if (/\bSem\s*\d+/i.test(rawClass)) {
      return rawClass.replace(/\bSem\s*\d+/i, `Sem ${safeSem}`);
    }
  }

  // 2. If currentClassName explicitly uses "- Year Y (Semester S)", keep that format updated
  if (rawClass && /\bYear\s*\d+/i.test(rawClass)) {
    let updated = rawClass.replace(/\bYear\s*\d+/i, `Year ${safeYear}`);
    if (/\bSemester\s*\d+/i.test(updated)) {
      updated = updated.replace(/\bSemester\s*\d+/i, `Semester ${safeSem}`);
    } else if (/\bSem\s*\d+/i.test(updated)) {
      updated = updated.replace(/\bSem\s*\d+/i, `Sem ${safeSem}`);
    }
    return updated;
  }

  // 3. Default to "<Department> (Semester <S>)" matching TimetableManagement & UserManagement
  if (rawDept) {
    return `${rawDept} (Semester ${safeSem})`;
  }
  return `Semester ${safeSem}`;
}

/**
 * Evaluates semester-wise promotion eligibility.
 * - No Pass/Fail, attendance, or arrear conditions block semester promotion.
 * - Graduation is permitted ONLY when the student is in the final semester.
 */
export function evaluatePromotionEligibility(
  currentSemester: number,
  maxSemester: number
): PromotionEligibilityResult {
  const safeCurrent = Math.max(1, Number(currentSemester) || 1);
  const safeMax = Math.max(1, Number(maxSemester) || 6);

  if (safeCurrent >= safeMax) {
    return {
      canPromote: false,
      canGraduate: true,
      nextSemester: null,
      statusLabel: `Final Semester (${safeCurrent}/${safeMax}) — Ready to Graduate`,
    };
  }

  const nextSemester = safeCurrent + 1;
  return {
    canPromote: true,
    canGraduate: false,
    nextSemester,
    statusLabel: `Eligible: Semester ${safeCurrent} → Semester ${nextSemester}`,
  };
}
