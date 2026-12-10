import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockState = {
  existingSessions: [] as any[],
  existingRecords: [] as any[],
  existingStudentAtt: [] as any[],
  insertedSessions: [] as any[],
  updatedSessions: [] as any[],
  insertedRecords: [] as any[],
  updatedRecords: [] as any[],
  deletedRecordCalls: 0,
  deletedSessionIds: [] as string[],
  forceRlsErrorOnInsert: false,
  forceRecordRlsErrorOnInsert: false,
};

vi.mock('@/services/supabase/client', () => {
  const buildChain = (table: string) => {
    const filters: Record<string, any> = {};
    let mode: 'select' | 'insert' | 'update' | 'delete' = 'select';
    let payload: any = null;

    const execute = async () => {
      if (table === 'class_attendance_sessions') {
        if (mode === 'select') {
          const rows = mockState.existingSessions.filter((s) =>
            Object.entries(filters).every(([k, v]) => s[k] === v)
          );
          return { data: rows, error: null };
        }
        if (mode === 'insert') {
          if (mockState.forceRlsErrorOnInsert) {
            return {
              data: null,
              error: { code: '42501', message: 'new row violates row-level security policy for table "class_attendance_sessions"' },
            };
          }
          const row = { id: 'sess-new-1', created_at: new Date().toISOString(), ...payload };
          mockState.insertedSessions.push(row);
          mockState.existingSessions.push(row);
          return { data: row, error: null };
        }
        if (mode === 'update') {
          mockState.updatedSessions.push({ id: filters.id, payload });
          const row = { id: filters.id, ...payload };
          return { data: row, error: null };
        }
        if (mode === 'delete') {
          if (filters.id) {
            mockState.deletedSessionIds.push(filters.id);
            mockState.existingSessions = mockState.existingSessions.filter((s) => s.id !== filters.id);
          }
          return { data: null, error: null };
        }
      }

      if (table === 'student_attendance_records') {
        if (mode === 'select') {
          const rows = mockState.existingRecords.filter((r) => r.session_id === filters.session_id);
          return { data: rows, error: null };
        }
        if (mode === 'delete') {
          mockState.deletedRecordCalls += 1;
          return { data: null, error: { code: '42501', message: 'permission denied' } };
        }
        if (mode === 'insert') {
          if (mockState.forceRecordRlsErrorOnInsert) {
            return {
              data: null,
              error: { code: '42501', message: 'new row violates row-level security policy for table "student_attendance_records"' },
            };
          }
          const rows = Array.isArray(payload) ? payload : [payload];
          mockState.insertedRecords.push(...rows);
          return { data: rows, error: null };
        }
        if (mode === 'update') {
          mockState.updatedRecords.push({ id: filters.id, payload });
          return { data: [{ id: filters.id, ...payload }], error: null };
        }
      }

      if (table === 'student_attendance') {
        if (mode === 'select') {
          return { data: mockState.existingStudentAtt, error: null };
        }
        return { data: [], error: null };
      }

      if (table === 'notifications') {
        return { data: [], error: null };
      }

      return { data: [], error: null };
    };

    const chain: any = {
      select: () => chain,
      eq: (col: string, val: any) => {
        filters[col] = val;
        return chain;
      },
      in: () => chain,
      insert: (data: any) => {
        mode = 'insert';
        payload = data;
        return chain;
      },
      update: (data: any) => {
        mode = 'update';
        payload = data;
        return chain;
      },
      delete: () => {
        mode = 'delete';
        return chain;
      },
      single: () => execute(),
      maybeSingle: async () => {
        const res = await execute();
        return { data: Array.isArray(res.data) ? res.data[0] || null : res.data, error: res.error };
      },
      then: (resolve: any, reject: any) => execute().then(resolve, reject),
    };
    return chain;
  };

  return {
    supabase: {
      from: (table: string) => buildChain(table),
    },
    getAdminClient: async () => null,
  };
});

import { db } from '@/services/supabase/database';

describe('createClassAttendanceSession', () => {
  beforeEach(() => {
    mockState.existingSessions = [];
    mockState.existingRecords = [];
    mockState.existingStudentAtt = [];
    mockState.insertedSessions = [];
    mockState.updatedSessions = [];
    mockState.insertedRecords = [];
    mockState.updatedRecords = [];
    mockState.deletedRecordCalls = 0;
    mockState.deletedSessionIds = [];
    mockState.forceRlsErrorOnInsert = false;
    mockState.forceRecordRlsErrorOnInsert = false;
  });

  it('allows legitimate first-time attendance submission with full subject_code', async () => {
    const res = await db.createClassAttendanceSession(
      {
        teacher_id: 'teacher-1',
        teacher_name: 'Dr. Priya',
        class_name: 'B.Sc MLT - Year 1',
        subject_code: 'Anatomy & Physiology',
        subject_title: 'Anatomy & Physiology',
        session_date: '2026-12-07',
        period_number: 1,
        total_enrolled: 1,
        total_present: 1,
        total_absent: 0,
      },
      [{ student_id: 'stu-1', student_name: 'Arun', roll_number: 'MLT01', status: 'Present' }],
      { mode: 'create' }
    );

    expect(res.success).toBe(true);
    expect(mockState.insertedSessions).toHaveLength(1);
    expect(mockState.insertedSessions[0].subject_code).toBe('Anatomy & Physiology');
    expect(mockState.insertedRecords).toHaveLength(1);
  });

  it('prevents genuine duplicate submission in create mode', async () => {
    mockState.existingSessions.push({
      id: 'sess-existing-1',
      class_name: 'B.Sc MLT - Year 1',
      session_date: '2026-12-07',
      period_number: 1,
      subject_code: 'Anatomy & Physiology',
      subject_title: 'Anatomy & Physiology',
      batch: 'All',
    });

    const res = await db.createClassAttendanceSession(
      {
        teacher_id: 'teacher-1',
        class_name: 'B.Sc MLT - Year 1',
        subject_code: 'Anatomy & Physiology',
        subject_title: 'Anatomy & Physiology',
        session_date: '2026-12-07',
        period_number: 1,
      },
      [{ student_id: 'stu-1', student_name: 'Arun', roll_number: 'MLT01', status: 'Present' }],
      { mode: 'create' }
    );

    expect(res.success).toBe(false);
    expect(res.isDuplicate).toBe(true);
    expect(mockState.insertedSessions).toHaveLength(0);
  });

  it('updates existing session and records in place without DELETE or immutable teacher_id', async () => {
    mockState.existingSessions.push({
      id: 'sess-existing-1',
      teacher_id: 'teacher-1',
      class_name: 'B.Sc MLT - Year 1',
      session_date: '2026-12-07',
      period_number: 1,
      subject_code: 'Anatomy & Physiology',
      subject_title: 'Anatomy & Physiology',
      batch: 'All',
    });
    mockState.existingRecords.push({
      id: 'rec-1',
      session_id: 'sess-existing-1',
      student_id: 'stu-1',
      status: 'Present',
    });

    const res = await db.createClassAttendanceSession(
      {
        teacher_id: 'teacher-1',
        teacher_name: 'Dr. Priya',
        class_name: 'B.Sc MLT - Year 1',
        subject_code: 'Anatomy & Physiology',
        subject_title: 'Anatomy & Physiology',
        session_date: '2026-12-07',
        period_number: 1,
        total_enrolled: 1,
        total_present: 0,
        total_absent: 1,
      },
      [{ student_id: 'stu-1', student_name: 'Arun', roll_number: 'MLT01', status: 'Absent', remarks: 'Medical leave' }],
      { mode: 'update' }
    );

    expect(res.success).toBe(true);
    expect(mockState.deletedRecordCalls).toBe(0);
    expect(mockState.updatedSessions).toHaveLength(1);
    expect(mockState.updatedSessions[0].payload.teacher_id).toBeUndefined();
    expect(mockState.updatedRecords).toHaveLength(1);
    expect(mockState.updatedRecords[0].payload.status).toBe('Absent');
  });

  it('returns clear authorization error on 403/42501 RLS violation', async () => {
    mockState.forceRlsErrorOnInsert = true;

    const res = await db.createClassAttendanceSession(
      {
        teacher_id: 'teacher-1',
        class_name: 'B.Sc MLT - Year 1',
        subject_code: 'Unassigned Subject',
        subject_title: 'Unassigned Subject',
        session_date: '2026-12-07',
        period_number: 2,
      },
      [{ student_id: 'stu-1', student_name: 'Arun', roll_number: 'MLT01', status: 'Present' }],
      { mode: 'create' }
    );

    expect(res.success).toBe(false);
    expect(res.error).toContain('not authorized');
  });

  it('detects existing session in getClassAttendanceSession across equivalent class_name formats', async () => {
    mockState.existingSessions.push({
      id: 'sess-mlt-4',
      teacher_id: 'teacher-1',
      class_name: 'B.VOC Medical Lab Technology (MLT) (Semester 4)',
      session_date: '2026-12-09',
      period_number: 1,
      subject_code: 'MLT Subject  4',
      subject_title: 'MLT Subject  4',
    });

    const found = await db.getClassAttendanceSession(
      'B.VOC Medical Lab Technology (MLT) - Year 2 (Semester 4)',
      '2026-12-09',
      1
    );

    expect(found.session?.id).toBe('sess-mlt-4');
  });

  it('rolls back empty session and surfaces accurate student_attendance_records 42501 message', async () => {
    mockState.forceRecordRlsErrorOnInsert = true;

    const res = await db.createClassAttendanceSession(
      {
        teacher_id: 'teacher-1',
        class_name: 'B.VOC Medical Lab Technology (MLT) (Semester 4)',
        subject_code: 'MLT Subject  4',
        subject_title: 'MLT Subject  4',
        session_date: '2026-12-09',
        period_number: 1,
      },
      [{ student_id: 'stu-1', student_name: 'Anjana', roll_number: 'MLT01', status: 'Present' }],
      { mode: 'create' }
    );

    expect(res.success).toBe(false);
    expect(res.error).toContain('Student attendance record RLS rejected insert');
    expect(res.error).toContain('profiles.class_name');
    expect(mockState.deletedSessionIds).toEqual(['sess-new-1']);
    expect(mockState.existingSessions).toHaveLength(0);
  });
});
