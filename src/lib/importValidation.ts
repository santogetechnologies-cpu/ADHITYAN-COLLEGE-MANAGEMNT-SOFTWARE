export interface RequiredColumnSpec {
  label: string;
  aliases: string[];
}

export function normalizeImportHeader(header: string): string {
  return String(header || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

/**
 * Returns the display labels of any mandatory columns whose aliases
 * are all absent from the uploaded file's header list.
 */
export function findMissingRequiredColumns(
  rawHeaders: string[],
  requirements: RequiredColumnSpec[]
): string[] {
  const normalized = new Set(rawHeaders.map(normalizeImportHeader));
  return requirements
    .filter((req) => !req.aliases.some((alias) => normalized.has(normalizeImportHeader(alias))))
    .map((req) => req.label);
}

/**
 * Detects duplicate values within a single CSV upload for given key/label pairs.
 * Returns a map from 0-based row index to human-readable duplicate error messages.
 */
export function findDuplicateRowErrors<T extends Record<string, unknown>>(
  rows: T[],
  fields: Array<{ key: keyof T; label: string }>
): Map<number, string[]> {
  const errorsByRow = new Map<number, string[]>();
  const seenByField = new Map<keyof T, Map<string, number>>();

  fields.forEach((f) => seenByField.set(f.key, new Map()));

  rows.forEach((row, idx) => {
    fields.forEach(({ key, label }) => {
      const raw = String(row[key] ?? '').trim().toLowerCase();
      if (!raw) return;
      const seen = seenByField.get(key)!;
      const firstIdx = seen.get(raw);
      if (firstIdx !== undefined) {
        const list = errorsByRow.get(idx) || [];
        list.push(`Duplicate ${label} "${String(row[key]).trim()}" (already in row ${firstIdx + 1}).`);
        errorsByRow.set(idx, list);
      } else {
        seen.set(raw, idx);
      }
    });
  });

  return errorsByRow;
}
