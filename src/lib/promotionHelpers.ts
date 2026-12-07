export interface PromotionEligibilityResult {
  canPromote: boolean;
  canGraduate: boolean;
  nextSemester: number | null;
  statusLabel: string;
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
