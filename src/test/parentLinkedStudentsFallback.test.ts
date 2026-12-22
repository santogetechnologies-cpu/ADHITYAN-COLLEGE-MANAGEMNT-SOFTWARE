import { describe, it, expect, vi, beforeEach } from 'vitest';
import { db } from '@/services/supabase/database';
import { supabase } from '@/lib/supabase';

describe('Parent Portal getParentStudentLinks RLS Fallback', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('resolves linked students from students table when admin-api is unavailable and profiles RLS returns empty', async () => {
    vi.spyOn(supabase.auth, 'getSession').mockResolvedValue({
      data: {
        session: {
          access_token: 'parent-jwt-123',
          expires_at: Math.floor(Date.now() / 1000) + 3600,
        },
      },
      error: null,
    } as any);

    // Simulate admin-api failure (e.g. network error or non-OK response)
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 500, json: async () => ({}) }));

    vi.spyOn(supabase, 'from').mockImplementation((table: string) => {
      if (table === 'parent_student_links') {
        return {
          select: () => ({
            eq: () => ({
              order: async () => ({
                data: [
                  {
                    id: 'link-1',
                    parent_id: 'parent-1',
                    student_id: 'stu-uid-1',
                    relationship: 'Father',
                    verified: true,
                  },
                ],
                error: null,
              }),
            }),
          }),
        } as any;
      }
      if (table === 'profiles') {
        // Simulate RLS blocking parent from reading student profiles
        return {
          select: () => ({
            in: async () => ({ data: [], error: null }),
          }),
        } as any;
      }
      if (table === 'students') {
        // RLS allows parent to read linked rows in public.students
        return {
          select: () => ({
            in: async () => ({
              data: [
                {
                  id: 'stu-rec-1',
                  user_id: 'stu-uid-1',
                  student_id: '0013',
                  roll_number: '0013',
                  name: 'Abinaya',
                  email: 'abinaya@gmail.com',
                  phone: '6854785956',
                  department: 'B.VOC Radiology & Medical Imaging Technology',
                  class_name: 'B.VOC Radiology & Medical Imaging Technology (Semester 6)',
                  current_semester: 6,
                  status: 'active',
                },
              ],
              error: null,
            }),
          }),
        } as any;
      }
      return {
        select: () => ({ in: async () => ({ data: [], error: null }) }),
      } as any;
    });

    const result = await db.getParentStudentLinks('parent-1');
    expect(result).toHaveLength(1);
    expect(result[0].student?.name).toBe('Abinaya');
    expect(result[0].student?.student_id).toBe('0013');
    expect(result[0].student?.current_semester).toBe(6);

    vi.unstubAllGlobals();
  });

  it('marks result unconfirmed when links exist but student details are temporarily unreadable, and confirmed when DB genuinely has 0 links', async () => {
    vi.spyOn(supabase.auth, 'getSession').mockResolvedValue({
      data: {
        session: {
          access_token: 'parent-jwt-123',
          expires_at: Math.floor(Date.now() / 1000) + 3600,
        },
      },
      error: null,
    } as any);

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 500, json: async () => ({}) }));

    vi.spyOn(supabase, 'from').mockImplementation((table: string) => {
      if (table === 'parent_student_links') {
        return {
          select: () => ({
            eq: () => ({
              order: async () => ({
                data: [{ id: 'link-1', parent_id: 'parent-1', student_id: 'stu-uid-1', relationship: 'Father', verified: true }],
                error: null,
              }),
            }),
          }),
        } as any;
      }
      return {
        select: () => ({
          in: async () => ({ data: [], error: null }),
        }),
      } as any;
    });

    const unconfirmed = await db.getParentStudentLinksChecked('parent-1');
    expect(unconfirmed.confirmed).toBe(false);
    expect(unconfirmed.links).toEqual([]);
    expect(unconfirmed.error).toBeTruthy();

    // Now simulate genuinely zero links in DB
    vi.spyOn(supabase, 'from').mockImplementation((table: string) => {
      if (table === 'parent_student_links') {
        return {
          select: () => ({
            eq: () => ({
              order: async () => ({ data: [], error: null }),
            }),
          }),
        } as any;
      }
      return {
        select: () => ({ in: async () => ({ data: [], error: null }) }),
      } as any;
    });

    const emptyConfirmed = await db.getParentStudentLinksChecked('parent-no-kids');
    expect(emptyConfirmed.confirmed).toBe(true);
    expect(emptyConfirmed.links).toEqual([]);

    vi.unstubAllGlobals();
  });
});
