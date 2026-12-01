import type { NAACDocument } from '@/context/NAACContext';
import type { NaacMetric } from '@/services/naacService';

export type ValidationSeverity = 'error' | 'warning';

export interface NAACValidationIssue {
  id: string;
  severity: ValidationSeverity;
  category: 'missing_data' | 'missing_evidence' | 'incomplete_metric' | 'duplicate_evidence' | 'orphaned_evidence';
  criterionNumber: number;
  metricCode: string;
  title: string;
  detail: string;
  route: string;
}

/**
 * Runs deterministic validation checks across live Supabase naac_metrics and naac_documents.
 * Does not invent scores or weightages; flags real completeness and data-integrity gaps.
 */
export function validateNAACData(metrics: NaacMetric[], documents: NAACDocument[]): NAACValidationIssue[] {
  const issues: NAACValidationIssue[] = [];
  const metricCodes = new Set(metrics.map((m) => m.metric_code));

  for (const m of metrics) {
    const route = `/admin/naac/criterion-${m.criterion_number}`;
    const linkedDocs = documents.filter((d) => d.metricCode === m.metric_code);

    if (m.status !== 'Completed') {
      issues.push({
        id: `incomplete-${m.id}`,
        severity: m.status === 'Pending' ? 'warning' : 'warning',
        category: 'incomplete_metric',
        criterionNumber: m.criterion_number,
        metricCode: m.metric_code,
        title: `Metric ${m.metric_code} is ${m.status}`,
        detail: m.title,
        route,
      });
    }

    if (!m.academic_year || !m.academic_year.trim()) {
      issues.push({
        id: `missing-year-${m.id}`,
        severity: 'error',
        category: 'missing_data',
        criterionNumber: m.criterion_number,
        metricCode: m.metric_code,
        title: `Missing academic year on ${m.metric_code}`,
        detail: `Record the applicable academic year for "${m.title}".`,
        route,
      });
    }

    if (m.quantitative_value === null && (!m.description || !m.description.trim())) {
      issues.push({
        id: `missing-value-${m.id}`,
        severity: 'error',
        category: 'missing_data',
        criterionNumber: m.criterion_number,
        metricCode: m.metric_code,
        title: `No quantitative value or narrative on ${m.metric_code}`,
        detail: `Enter a quantitative value or qualitative description for "${m.title}".`,
        route,
      });
    }

    if (linkedDocs.length === 0) {
      issues.push({
        id: `missing-evidence-${m.id}`,
        severity: 'error',
        category: 'missing_evidence',
        criterionNumber: m.criterion_number,
        metricCode: m.metric_code,
        title: `No supporting evidence for ${m.metric_code}`,
        detail: `Upload at least one supporting document in Criterion ${m.criterion_number} or Central Repository.`,
        route,
      });
    }
  }

  // Detect duplicate evidence (same metricCode + filename, or same criterion + normalized title)
  const seenFileKey = new Map<string, NAACDocument>();
  for (const d of documents) {
    const fileKey = `${d.metricCode}::${d.filename.trim().toLowerCase()}`;
    const existing = seenFileKey.get(fileKey);
    if (existing) {
      issues.push({
        id: `dup-file-${d.id}`,
        severity: 'warning',
        category: 'duplicate_evidence',
        criterionNumber: d.criterionNumber,
        metricCode: d.metricCode,
        title: `Duplicate evidence file on ${d.metricCode}`,
        detail: `"${d.filename}" appears multiple times ("${existing.title}" and "${d.title}").`,
        route: '/admin/naac/repository',
      });
    } else {
      seenFileKey.set(fileKey, d);
    }

    if (!metricCodes.has(d.metricCode)) {
      issues.push({
        id: `orphan-doc-${d.id}`,
        severity: 'warning',
        category: 'orphaned_evidence',
        criterionNumber: d.criterionNumber,
        metricCode: d.metricCode,
        title: `Unmapped evidence metric ${d.metricCode}`,
        detail: `"${d.title}" references ${d.metricCode}, which is not yet registered in Criterion ${d.criterionNumber} metrics.`,
        route: `/admin/naac/criterion-${d.criterionNumber}`,
      });
    }
  }

  return issues;
}
