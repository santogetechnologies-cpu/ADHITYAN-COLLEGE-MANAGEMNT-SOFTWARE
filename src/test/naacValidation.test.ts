import { describe, it, expect } from 'vitest';
import { validateNAACData } from '@/lib/naacValidation';
import type { NaacMetric } from '@/services/naacService';
import type { NAACDocument } from '@/context/NAACContext';

const baseMetric: NaacMetric = {
  id: 'm-1',
  criterion_number: 1,
  metric_code: '1.1.1',
  title: 'Curricular planning and implementation',
  status: 'Completed',
  academic_year: '2025-26',
  quantitative_value: 92,
  description: 'Curriculum aligned with outcome-based education.',
  remarks: null,
  updated_at: '2026-01-10T00:00:00Z',
};

const baseDoc: NAACDocument = {
  id: 'd-1',
  title: 'OBE Policy Document',
  filename: 'obe-policy.pdf',
  criterionNumber: 1,
  metricCode: '1.1.1',
  evidenceType: 'Policy Document',
  uploadDate: '2026-01-10',
  fileType: 'PDF',
  fileSize: '420 KB',
  tags: ['obe'],
  fileUrl: 'criterion-1/obe-policy.pdf',
};

describe('NAAC Data Validation Engine', () => {
  it('returns zero issues when metric has academic year, data, Completed status, and linked evidence', () => {
    const issues = validateNAACData([baseMetric], [baseDoc]);
    expect(issues).toHaveLength(0);
  });

  it('flags missing academic year, missing evidence, and incomplete status', () => {
    const incompleteMetric: NaacMetric = {
      ...baseMetric,
      id: 'm-2',
      metric_code: '1.2.1',
      status: 'Pending',
      academic_year: null,
      quantitative_value: null,
      description: null,
    };
    const issues = validateNAACData([incompleteMetric], []);
    const categories = issues.map((i) => i.category);
    expect(categories).toContain('incomplete_metric');
    expect(categories).toContain('missing_data');
    expect(categories).toContain('missing_evidence');
  });

  it('detects duplicate evidence files and orphaned metric codes', () => {
    const dupDoc: NAACDocument = { ...baseDoc, id: 'd-2', title: 'OBE Policy Duplicate' };
    const orphanDoc: NAACDocument = { ...baseDoc, id: 'd-3', metricCode: '1.9.9', filename: 'orphan.pdf' };
    const issues = validateNAACData([baseMetric], [baseDoc, dupDoc, orphanDoc]);
    expect(issues.some((i) => i.category === 'duplicate_evidence')).toBe(true);
    expect(issues.some((i) => i.category === 'orphaned_evidence')).toBe(true);
  });
});
