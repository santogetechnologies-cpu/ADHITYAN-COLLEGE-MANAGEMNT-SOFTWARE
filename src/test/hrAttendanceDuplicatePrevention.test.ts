import { describe, it, expect, vi, beforeEach } from 'vitest';
import { hrAttendanceLeaveService, type StaffAttendanceRecord } from '@/services/hrAttendanceLeaveService';
import { supabase } from '@/lib/supabase';

describe('HR Staff Attendance Duplicate Prevention', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(supabase.auth, 'getSession').mockResolvedValue({
      data: { session: { access_token: 'tok-123' } },
    } as any);
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ success: true }),
      text: async () => JSON.stringify({ success: true }),
    } as any);
  });

  it('blocks duplicate single-row attendance on the same date when allowUpdate is false', async () => {
    const existing: StaffAttendanceRecord = {
      userId: 'u-1',
      employeeCode: 'EMP-001',
      employeeName: 'Dr. Ravi',
      department: 'Cardiac',
      designation: 'Professor',
      role: 'teacher',
      date: '2026-12-17',
      monthIso: '2026-12',
      status: 'Present',
      verified: true,
    };

    vi.spyOn(hrAttendanceLeaveService, 'getMonthlyAttendance').mockResolvedValue([existing]);

    await expect(
      hrAttendanceLeaveService.upsertSingleAttendance(
        { ...existing, userId: undefined, status: 'Absent' },
        false
      )
    ).rejects.toThrow(/already marked/i);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('allows authorized correction when allowUpdate is true without creating duplicates', async () => {
    const existing: StaffAttendanceRecord = {
      userId: 'u-1',
      employeeCode: 'EMP-001',
      employeeName: 'Dr. Ravi',
      department: 'Cardiac',
      designation: 'Professor',
      role: 'teacher',
      date: '2026-12-17',
      monthIso: '2026-12',
      status: 'Present',
      verified: true,
    };

    vi.spyOn(hrAttendanceLeaveService, 'getMonthlyAttendance').mockResolvedValue([existing]);

    const next = await hrAttendanceLeaveService.upsertSingleAttendance(
      { ...existing, status: 'Half Day' },
      true
    );

    expect(next).toHaveLength(1);
    expect(next[0].status).toBe('Half Day');
    expect(global.fetch).toHaveBeenCalledTimes(1);
    const body = JSON.parse((global.fetch as any).mock.calls[0][1].body);
    expect(body.allowUpdate).toBe(true);
  });

  it('rejects saveDailyAttendance when all staff on the date are already marked', async () => {
    const existing: StaffAttendanceRecord = {
      userId: 'u-1',
      employeeCode: 'EMP-001',
      employeeName: 'Dr. Ravi',
      department: 'Cardiac',
      designation: 'Professor',
      role: 'teacher',
      date: '2026-12-17',
      monthIso: '2026-12',
      status: 'Present',
      verified: true,
    };

    vi.spyOn(hrAttendanceLeaveService, 'getMonthlyAttendance').mockResolvedValue([existing]);

    await expect(
      hrAttendanceLeaveService.saveDailyAttendance('2026-12', '2026-12-17', [existing], false)
    ).rejects.toThrow(/already marked/i);
    expect(global.fetch).not.toHaveBeenCalled();
  });
});
