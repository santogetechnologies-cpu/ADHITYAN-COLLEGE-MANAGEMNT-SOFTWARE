import { describe, expect, it } from 'vitest';
import {
  findDuplicateRowErrors,
  findMissingRequiredColumns,
  normalizeImportHeader,
} from '@/lib/importValidation';

describe('importValidation', () => {
  it('normalizes headers consistently', () => {
    expect(normalizeImportHeader('Student Name')).toBe('student_name');
    expect(normalizeImportHeader('  Exam Date (YYYY-MM-DD) ')).toBe('exam_date_yyyy_mm_dd');
  });

  it('detects missing mandatory columns using aliases', () => {
    const missing = findMissingRequiredColumns(
      ['Student Name', 'Email'],
      [
        { label: 'Student Name', aliases: ['student_name', 'name'] },
        { label: 'Student ID', aliases: ['student_id', 'roll_number'] },
        { label: 'Student Email', aliases: ['student_email', 'email'] },
      ]
    );
    expect(missing).toEqual(['Student ID']);
  });

  it('returns empty array when all mandatory columns are present', () => {
    const missing = findMissingRequiredColumns(
      ['Exam Name', 'Programme', 'Sem', 'Paper', 'Exam Date'],
      [
        { label: 'Exam Name', aliases: ['exam name', 'exam'] },
        { label: 'Course', aliases: ['course', 'programme'] },
        { label: 'Semester', aliases: ['semester', 'sem'] },
        { label: 'Subject', aliases: ['subject', 'paper'] },
        { label: 'Date', aliases: ['date', 'exam date'] },
      ]
    );
    expect(missing).toEqual([]);
  });

  it('detects duplicate field values across rows', () => {
    const rows = [
      { studentId: 'STU-001', studentEmail: 'a@example.edu' },
      { studentId: 'STU-002', studentEmail: 'b@example.edu' },
      { studentId: 'stu-001', studentEmail: 'c@example.edu' },
      { studentId: 'STU-004', studentEmail: 'B@example.edu' },
    ];
    const dups = findDuplicateRowErrors(rows, [
      { key: 'studentId', label: 'Student ID' },
      { key: 'studentEmail', label: 'Student Email' },
    ]);
    expect(dups.get(2)?.[0]).toContain('Duplicate Student ID');
    expect(dups.get(3)?.[0]).toContain('Duplicate Student Email');
    expect(dups.has(0)).toBe(false);
    expect(dups.has(1)).toBe(false);
  });
});
