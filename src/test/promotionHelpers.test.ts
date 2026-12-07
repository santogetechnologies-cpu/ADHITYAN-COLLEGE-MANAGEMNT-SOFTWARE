import { describe, expect, it } from 'vitest';
import { evaluatePromotionEligibility } from '@/lib/promotionHelpers';

describe('promotionHelpers', () => {
    it('promotes non-final semester students without Pass/Fail conditions', () => {
        const res = evaluatePromotionEligibility(1, 6);
        expect(res.canPromote).toBe(true);
        expect(res.canGraduate).toBe(false);
        expect(res.nextSemester).toBe(2);
        expect(res.statusLabel).toBe('Eligible: Semester 1 → Semester 2');
    });

    it('allows graduation ONLY at the final semester and blocks further promotion', () => {
        const res = evaluatePromotionEligibility(6, 6);
        expect(res.canPromote).toBe(false);
        expect(res.canGraduate).toBe(true);
        expect(res.nextSemester).toBeNull();
        expect(res.statusLabel).toContain('Ready to Graduate');
    });

    it('supports 4-semester and 8-semester course durations dynamically', () => {
        expect(evaluatePromotionEligibility(3, 4).canPromote).toBe(true);
        expect(evaluatePromotionEligibility(4, 4).canGraduate).toBe(true);
        expect(evaluatePromotionEligibility(7, 8).canPromote).toBe(true);
        expect(evaluatePromotionEligibility(8, 8).canGraduate).toBe(true);
    });
});

