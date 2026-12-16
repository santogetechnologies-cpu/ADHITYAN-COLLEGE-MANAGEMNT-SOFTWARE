import { describe, it, expect, beforeEach } from 'vitest';
import { clearUserLocalStorage } from '@/lib/sessionCleanup';

describe('clearUserLocalStorage', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('clears user-scoped keys on logout while preserving auth and UI preferences', () => {
    localStorage.setItem('teacher_recent_reports', '[{"id":"1"}]');
    localStorage.setItem('teacher_msg_draft', '{"subject":"Hi"}');
    localStorage.setItem('teacher_ai_chat_u1', '[{"role":"user"}]');
    localStorage.setItem('adhityan_hr_staff_attendance_v1', '{}');
    localStorage.setItem('adhityan_corporate_payroll_transfers_v1', '[]');
    localStorage.setItem('parent_avatar_p1', 'data:image/png;base64,abc');

    localStorage.setItem('adhityan-edu-auth-token', '{"access_token":"jwt"}');
    localStorage.setItem('sb-ogbbyqxulhegwvrtinib-auth-token', '{}');
    localStorage.setItem('adhityan_admin_sidebar_collapsed', 'true');
    localStorage.setItem('adhityan_visual_customization_student', '{}');

    clearUserLocalStorage();

    expect(localStorage.getItem('teacher_recent_reports')).toBeNull();
    expect(localStorage.getItem('teacher_msg_draft')).toBeNull();
    expect(localStorage.getItem('teacher_ai_chat_u1')).toBeNull();
    expect(localStorage.getItem('adhityan_hr_staff_attendance_v1')).toBeNull();
    expect(localStorage.getItem('adhityan_corporate_payroll_transfers_v1')).toBeNull();
    expect(localStorage.getItem('parent_avatar_p1')).toBeNull();

    expect(localStorage.getItem('adhityan-edu-auth-token')).toBe('{"access_token":"jwt"}');
    expect(localStorage.getItem('sb-ogbbyqxulhegwvrtinib-auth-token')).toBe('{}');
    expect(localStorage.getItem('adhityan_admin_sidebar_collapsed')).toBe('true');
    expect(localStorage.getItem('adhityan_visual_customization_student')).toBe('{}');
  });
});
