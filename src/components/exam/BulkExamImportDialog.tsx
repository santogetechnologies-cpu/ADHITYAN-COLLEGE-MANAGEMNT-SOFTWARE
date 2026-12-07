import React, { useRef, useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';
import { CollegeCourse, getCourseSemesters } from '@/constants/courses';
import { examService, type ExamItem, type ExamScheduleItem } from '@/services/examService';
import { ImportSchemaGuide, ImportColumnSpec } from '@/components/shared/ImportSchemaGuide';
import { findMissingRequiredColumns } from '@/lib/importValidation';
import {
  CheckCircle2,
  FileSpreadsheet,
  Loader2,
  Trash2,
  Upload,
  XCircle,
} from 'lucide-react';

const EXAM_IMPORT_COLUMNS: ImportColumnSpec[] = [
  { name: 'Exam Name', format: 'Examination Title', required: true },
  { name: 'Course', format: 'Course Name or Code', required: true },
  { name: 'Semester', format: 'e.g. Semester 1', required: true },
  { name: 'Subject', format: 'Subject / Paper Name', required: true },
  { name: 'Date', format: 'YYYY-MM-DD or DD/MM/YYYY', required: true },
  { name: 'Subject Code', format: 'e.g. ANAT-101', required: false },
  { name: 'Start Time', format: 'HH:MM or 9:00 AM', required: false },
  { name: 'End Time', format: 'HH:MM or 12:00 PM', required: false },
  { name: 'Room', format: 'Hall / Classroom', required: false },
  { name: 'Max Marks', format: 'Integer (default 100)', required: false },
  { name: 'Passing Marks', format: 'Integer (default 40%)', required: false },
  { name: 'Credits', format: 'Numeric Credits', required: false },
];

interface BulkExamImportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  availableCourses: CollegeCourse[];
  existingExams: ExamItem[];
  existingSchedules: ExamScheduleItem[];
  onSuccess: () => void | Promise<void>;
}

interface ParsedExamRow {
  rowIndex: number;
  examName: string;
  course: string;
  semester: string;
  subject: string;
  subjectCode: string;
  examDate: string;
  startTime: string;
  endTime: string;
  room: string;
  maxMarks: number;
  passingMarks: number;
  credits: number | null;
  status: 'valid' | 'invalid';
  errors: string[];
  importOutcome?: 'pending' | 'success' | 'failed';
  importMessage?: string;
}

function parseCSVMatrix(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(cell.trim());
      if (row.some((c) => c !== '')) rows.push(row);
      row = [];
      cell = '';
      i++;
    } else if (ch === '\n' || ch === '\r') {
      row.push(cell.trim());
      if (row.some((c) => c !== '')) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  row.push(cell.trim());
  if (row.some((c) => c !== '')) rows.push(row);
  return rows;
}

function normalizeDate(raw: string): string | null {
  const clean = (raw || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) return clean;
  const dmy = clean.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmy) {
    const dd = dmy[1].padStart(2, '0');
    const mm = dmy[2].padStart(2, '0');
    return `${dmy[3]}-${mm}-${dd}`;
  }
  return null;
}

function normalizeTime24(raw: string): string | null {
  const clean = (raw || '').trim().toUpperCase();
  if (!clean) return null;
  // 12-hour AM/PM
  const m12 = clean.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/);
  if (m12) {
    let h = parseInt(m12[1], 10);
    const min = parseInt(m12[2], 10);
    if (h < 1 || h > 12 || min < 0 || min > 59) return null;
    if (m12[3] === 'AM' && h === 12) h = 0;
    if (m12[3] === 'PM' && h !== 12) h += 12;
    return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
  }
  // 24-hour HH:MM(:SS)
  const m24 = clean.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (m24) {
    const h = parseInt(m24[1], 10);
    const min = parseInt(m24[2], 10);
    if (h < 0 || h > 23 || min < 0 || min > 59) return null;
    return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
  }
  return null;
}

function normalizeSemester(raw: string): string {
  const clean = (raw || '').trim();
  const numMatch = clean.match(/(\d+)/);
  if (numMatch) return `Semester ${numMatch[1]}`;
  return clean;
}

export function BulkExamImportDialog({
  open,
  onOpenChange,
  availableCourses,
  existingExams,
  existingSchedules,
  onSuccess,
}: BulkExamImportDialogProps) {
  const { toast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [rows, setRows] = useState<ParsedExamRow[]>([]);
  const [missingColumns, setMissingColumns] = useState<string[]>([]);
  const [importing, setImporting] = useState(false);
  const [importCompleted, setImportCompleted] = useState(false);

  const resetState = () => {
    setRows([]);
    setMissingColumns([]);
    setImporting(false);
    setImportCompleted(false);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';

    // Guard against binary .xlsx files when Excel CSV is expected
    const lowerName = file.name.toLowerCase();
    if (lowerName.endsWith('.xlsx')) {
      toast({
        title: 'Save Excel as CSV',
        description: 'Please save/export your Excel sheet as "CSV (Comma delimited) (.csv)" and upload it.',
        variant: 'destructive',
      });
      return;
    }

    const reader = new FileReader();
    reader.onload = (ev) => {
      const text = String(ev.target?.result || '');
      const matrix = parseCSVMatrix(text);
      if (matrix.length < 2) {
        toast({ title: 'Empty file', description: 'The uploaded file has no data rows.', variant: 'destructive' });
        return;
      }

      const headers = matrix[0].map((h) => h.toLowerCase().trim());
      const colIdx = (names: string[]) => headers.findIndex((h) => names.includes(h));

      const iExam = colIdx(['exam name', 'exam', 'examination', 'exam_name']);
      const iCourse = colIdx(['course', 'programme', 'program', 'department']);
      const iSem = colIdx(['semester', 'sem']);
      const iSubj = colIdx(['subject', 'paper', 'subject name']);
      const iCode = colIdx(['subject code', 'code', 'subject_code']);
      const iDate = colIdx(['date', 'exam date', 'exam_date']);
      const iStart = colIdx(['start time', 'start', 'start_time']);
      const iEnd = colIdx(['end time', 'end', 'end_time']);
      const iRoom = colIdx(['room', 'hall', 'classroom']);
      const iMax = colIdx(['max marks', 'max_marks', 'total marks']);
      const iPass = colIdx(['passing marks', 'passing_marks', 'pass marks']);
      const iCred = colIdx(['credits', 'credit']);

      const missing = findMissingRequiredColumns(matrix[0], [
        { label: 'Exam Name', aliases: ['exam name', 'exam', 'examination', 'exam_name'] },
        { label: 'Course', aliases: ['course', 'programme', 'program', 'department'] },
        { label: 'Semester', aliases: ['semester', 'sem'] },
        { label: 'Subject', aliases: ['subject', 'paper', 'subject name'] },
        { label: 'Date', aliases: ['date', 'exam date', 'exam_date'] },
      ]);
      setMissingColumns(missing);
      if (missing.length > 0) {
        setRows([]);
        toast({
          title: 'Missing required columns',
          description: `Missing mandatory column(s): ${missing.join(', ')}`,
          variant: 'destructive',
        });
        return;
      }

      if (iExam === -1 || iCourse === -1 || iSem === -1 || iSubj === -1 || iDate === -1) {
        toast({
          title: 'Missing required columns',
          description: 'Required columns: Exam Name, Course, Semester, Subject, Date.',
          variant: 'destructive',
        });
        return;
      }

      const validated: ParsedExamRow[] = [];
      const seenKeys = new Set<string>();

      for (let r = 1; r < matrix.length; r++) {
        const line = matrix[r];
        const examName = (line[iExam] || '').trim();
        const rawCourse = (line[iCourse] || '').trim();
        const rawSem = (line[iSem] || '').trim();
        const subject = (line[iSubj] || '').trim();
        const subjectCode = iCode >= 0 ? (line[iCode] || '').trim() : '';
        const rawDate = (line[iDate] || '').trim();
        const rawStart = iStart >= 0 ? (line[iStart] || '09:00') : '09:00';
        const rawEnd = iEnd >= 0 ? (line[iEnd] || '12:00') : '12:00';
        const room = iRoom >= 0 ? (line[iRoom] || '').trim() || 'TBA' : 'TBA';
        const maxMarks = iMax >= 0 && line[iMax] ? Number(line[iMax]) : 100;
        const passingMarks = iPass >= 0 && line[iPass] ? Number(line[iPass]) : Math.ceil((maxMarks || 100) * 0.4);
        const credits = iCred >= 0 && line[iCred] ? Number(line[iCred]) : null;

        const errors: string[] = [];

        if (!examName) errors.push('Exam Name is required.');
        if (!subject) errors.push('Subject is required.');

        // Course lookup
        const matchedCourse = availableCourses.find(
          (c) =>
            c.name.toLowerCase() === rawCourse.toLowerCase() ||
            c.code.toLowerCase() === rawCourse.toLowerCase()
        );
        const courseName = matchedCourse?.name || rawCourse;
        if (!matchedCourse) {
          errors.push(`Unknown course "${rawCourse || 'empty'}".`);
        }

        // Semester validation for that course
        const semester = normalizeSemester(rawSem);
        if (!semester) {
          errors.push('Semester is required.');
        } else if (matchedCourse) {
          const validSems = matchedCourse.durationYears
            ? Array.from({ length: matchedCourse.durationYears * 2 }, (_, i) => `Semester ${i + 1}`)
            : getCourseSemesters(matchedCourse.name);
          if (!validSems.includes(semester)) {
            errors.push(`"${semester}" is invalid for ${matchedCourse.name}.`);
          }
        }

        const examDate = normalizeDate(rawDate) || '';
        if (!examDate) errors.push(`Invalid date "${rawDate}". Use YYYY-MM-DD.`);

        const startTime = normalizeTime24(rawStart) || '';
        const endTime = normalizeTime24(rawEnd) || '';
        if (!startTime || !endTime) {
          errors.push('Invalid Start/End time.');
        } else if (endTime <= startTime) {
          errors.push('End time must be after Start time.');
        }

        if (!Number.isFinite(maxMarks) || maxMarks <= 0) {
          errors.push('Max marks must be > 0.');
        } else if (!Number.isFinite(passingMarks) || passingMarks < 0 || passingMarks > maxMarks) {
          errors.push('Passing marks must be between 0 and Max marks.');
        }

        const targetClassName = `${courseName} (${semester})`;

        // Duplicate check inside CSV
        const dedupKey = `${examName.toLowerCase()}|${targetClassName.toLowerCase()}|${subject.toLowerCase()}|${examDate}`;
        if (seenKeys.has(dedupKey)) {
          errors.push('Duplicate row in file.');
        } else {
          seenKeys.add(dedupKey);
        }

        // Duplicate / clash check against existing database schedules
        if (examDate && startTime && endTime && matchedCourse && semester) {
          const existingExam = existingExams.find((ex) => ex.title.toLowerCase() === examName.toLowerCase());
          const overlaps = (s: ExamScheduleItem) =>
            (s.start_time || '').slice(0, 5) < endTime && startTime < (s.end_time || '').slice(0, 5);

          const dupPaper = existingSchedules.find(
            (s) =>
              (!existingExam || s.exam_id === existingExam.id) &&
              (s.class_name || '').toLowerCase() === targetClassName.toLowerCase() &&
              s.subject.toLowerCase() === subject.toLowerCase() &&
              s.exam_date === examDate
          );
          if (dupPaper) {
            errors.push(`Already scheduled in "${examName}" for ${targetClassName}.`);
          }

          const classClash = existingSchedules.find(
            (s) =>
              s.exam_date === examDate &&
              (s.class_name || '').toLowerCase() === targetClassName.toLowerCase() &&
              overlaps(s)
          );
          if (classClash) {
            errors.push(`Class clash on ${examDate} (${classClash.subject}).`);
          }

          if (room && room.toUpperCase() !== 'TBA') {
            const roomClash = existingSchedules.find(
              (s) =>
                s.exam_date === examDate &&
                (s.room || '').toLowerCase() === room.toLowerCase() &&
                overlaps(s)
            );
            if (roomClash) {
              errors.push(`Room "${room}" clash on ${examDate}.`);
            }
          }
        }

        validated.push({
          rowIndex: r + 1,
          examName,
          course: courseName,
          semester,
          subject,
          subjectCode,
          examDate,
          startTime,
          endTime,
          room,
          maxMarks,
          passingMarks,
          credits: credits && Number.isFinite(credits) ? credits : null,
          status: errors.length > 0 ? 'invalid' : 'valid',
          errors,
          importOutcome: 'pending',
        });
      }

      setRows(validated);
      setImportCompleted(false);
    };
    reader.readAsText(file);
  };

  const handleImport = async () => {
    const validRows = rows.filter((r) => r.status === 'valid');
    if (validRows.length === 0) return;

    setImporting(true);
    const examCache = new Map<string, string>();
    existingExams.forEach((e) => examCache.set(e.title.toLowerCase(), e.id));

    let successCount = 0;
    let failureCount = 0;
    const updatedRows = [...rows];

    for (let i = 0; i < updatedRows.length; i++) {
      const row = updatedRows[i];
      if (row.status !== 'valid') continue;

      try {
        let examId = examCache.get(row.examName.toLowerCase());
        if (!examId) {
          const sameExamDates = validRows
            .filter((vr) => vr.examName.toLowerCase() === row.examName.toLowerCase())
            .map((vr) => vr.examDate)
            .sort();
          const startDate = sameExamDates[0] || row.examDate;
          const endDate = sameExamDates[sameExamDates.length - 1] || row.examDate;
          const yr = startDate.slice(0, 4);
          const nextYr = String((parseInt(yr, 10) || 2026) + 1).slice(-2);

          const createdExam = await examService.createExam({
            name: row.examName,
            term: 'Regular',
            academic_year: `${yr}-${nextYr}`,
            start_date: startDate,
            end_date: endDate,
          });
          examId = createdExam.id;
          examCache.set(row.examName.toLowerCase(), examId);
        }

        await examService.createSchedule({
          exam_id: examId,
          class_name: `${row.course} (${row.semester})`,
          subject: row.subject,
          subject_code: row.subjectCode || undefined,
          room: row.room || 'TBA',
          exam_date: row.examDate,
          start_time: row.startTime,
          end_time: row.endTime,
          max_marks: row.maxMarks,
          passing_marks: row.passingMarks,
          credits: row.credits,
        });

        updatedRows[i] = { ...row, importOutcome: 'success', importMessage: 'Imported' };
        successCount++;
      } catch (err: any) {
        updatedRows[i] = {
          ...row,
          importOutcome: 'failed',
          importMessage: err?.message || 'Failed to save schedule',
        };
        failureCount++;
      }
    }

    setRows(updatedRows);
    setImporting(false);
    setImportCompleted(true);

    if (successCount > 0) {
      await onSuccess();
    }

    toast({
      title: 'Bulk Exam Import Finished',
      description: `${successCount} paper(s) imported successfully${failureCount > 0 ? `, ${failureCount} failed` : ''}.`,
      variant: failureCount > 0 && successCount === 0 ? 'destructive' : 'default',
    });
  };

  const validCount = rows.filter((r) => r.status === 'valid').length;
  const invalidCount = rows.filter((r) => r.status === 'invalid').length;

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!importing) {
          if (!o) resetState();
          onOpenChange(o);
        }
      }}
    >
      <DialogContent className="sm:max-w-4xl max-h-[88vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileSpreadsheet className="w-5 h-5 text-primary" />
            Bulk Exam Import
          </DialogTitle>
          <DialogDescription>
            Import multiple exam papers from CSV. Each paper is validated and assigned strictly to its Course &amp; Semester.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs text-muted-foreground">
              Upload a CSV file matching the required schema below. Validated records will be imported into Supabase.
            </div>
            <div className="flex items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,text/csv,.txt"
                onChange={handleFileChange}
                className="hidden"
              />
              <Button size="sm" onClick={() => fileInputRef.current?.click()} disabled={importing} className="h-8 text-xs">
                <Upload className="w-3.5 h-3.5 mr-1.5" />
                Upload CSV File
              </Button>
            </div>
          </div>

          <ImportSchemaGuide
            title="Exam Schedule Import — Required CSV Columns"
            columns={EXAM_IMPORT_COLUMNS}
            missingColumns={missingColumns}
          />

          {rows.length > 0 && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2">
                  <Badge variant="outline" className="bg-emerald-50 text-emerald-700 border-emerald-200">
                    <CheckCircle2 className="w-3 h-3 mr-1" /> {validCount} Valid
                  </Badge>
                  {invalidCount > 0 && (
                    <Badge variant="outline" className="bg-rose-50 text-rose-700 border-rose-200">
                      <XCircle className="w-3 h-3 mr-1" /> {invalidCount} Invalid
                    </Badge>
                  )}
                </div>
                <Button variant="ghost" size="sm" onClick={resetState} disabled={importing} className="h-7 text-xs text-muted-foreground">
                  <Trash2 className="w-3 h-3 mr-1" /> Clear
                </Button>
              </div>

              <div className="border rounded-xl overflow-x-auto max-h-72 overflow-y-auto">
                <table className="w-full text-xs text-left border-collapse">
                  <thead className="bg-muted/60 border-b text-[11px] uppercase text-muted-foreground sticky top-0">
                    <tr>
                      <th className="p-2.5">Row</th>
                      <th className="p-2.5">Exam Name</th>
                      <th className="p-2.5">Course &amp; Semester</th>
                      <th className="p-2.5">Subject</th>
                      <th className="p-2.5">Date &amp; Time</th>
                      <th className="p-2.5">Status / Errors</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {rows.map((r) => (
                      <tr key={r.rowIndex} className={r.status === 'invalid' ? 'bg-rose-50/40 dark:bg-rose-950/10' : ''}>
                        <td className="p-2.5 font-mono text-muted-foreground">#{r.rowIndex}</td>
                        <td className="p-2.5 font-medium">{r.examName || '—'}</td>
                        <td className="p-2.5">
                          <div className="font-medium">{r.course || '—'}</div>
                          <div className="text-[11px] text-muted-foreground">{r.semester || '—'}</div>
                        </td>
                        <td className="p-2.5 font-semibold">{r.subject || '—'}</td>
                        <td className="p-2.5 whitespace-nowrap">
                          <div>{r.examDate || '—'}</div>
                          <div className="text-[11px] text-muted-foreground">{r.startTime} – {r.endTime}</div>
                        </td>
                        <td className="p-2.5">
                          {r.status === 'invalid' ? (
                            <span className="text-rose-700 font-medium">{r.errors.join(' ')}</span>
                          ) : r.importOutcome === 'success' ? (
                            <Badge className="bg-emerald-600 text-white text-[10px]">Imported</Badge>
                          ) : r.importOutcome === 'failed' ? (
                            <span className="text-rose-700 font-medium">{r.importMessage}</span>
                          ) : (
                            <Badge variant="outline" className="text-[10px] text-emerald-700 border-emerald-200 bg-emerald-50">
                              Ready
                            </Badge>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={importing}>
            {importCompleted ? 'Close' : 'Cancel'}
          </Button>
          {!importCompleted && (
            <Button onClick={handleImport} disabled={importing || validCount === 0}>
              {importing && <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />}
              Import {validCount > 0 ? `${validCount} Valid Paper${validCount > 1 ? 's' : ''}` : 'Papers'}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
