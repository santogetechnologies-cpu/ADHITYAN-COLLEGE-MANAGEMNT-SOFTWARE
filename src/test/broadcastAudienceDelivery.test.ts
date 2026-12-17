import { describe, it, expect, vi, beforeEach } from 'vitest';
import { matchesBroadcastAudience, normalizeBroadcastAudience, formatBroadcastAudienceLabel } from '@/lib/broadcastAudience';
import { db } from '@/services/supabase/database';
import { supabase } from '@/services/supabase/client';

describe('Principal Announcement Audience-Based Delivery', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('normalizes audience values cleanly', () => {
    expect(normalizeBroadcastAudience('Students')).toBe('Students');
    expect(normalizeBroadcastAudience('Teachers')).toBe('Faculty');
    expect(normalizeBroadcastAudience('Faculty')).toBe('Faculty');
    expect(normalizeBroadcastAudience('Parents')).toBe('Parents');
    expect(normalizeBroadcastAudience('All')).toBe('All');
  });

  it('delivers Students-only announcements strictly to Student Portal', () => {
    expect(matchesBroadcastAudience('Students', 'student')).toBe(true);
    expect(matchesBroadcastAudience('Students', 'teacher')).toBe(false);
    expect(matchesBroadcastAudience('Students', 'hod')).toBe(false);
    expect(matchesBroadcastAudience('Students', 'parent')).toBe(false);
  });

  it('delivers Teachers/Faculty-only announcements strictly to Teacher Portal', () => {
    expect(matchesBroadcastAudience('Faculty', 'teacher')).toBe(true);
    expect(matchesBroadcastAudience('Teachers', 'teacher')).toBe(true);
    expect(matchesBroadcastAudience('Faculty', 'hod')).toBe(true);
    expect(matchesBroadcastAudience('Faculty', 'student')).toBe(false);
    expect(matchesBroadcastAudience('Faculty', 'parent')).toBe(false);
    expect(formatBroadcastAudienceLabel('Faculty')).toBe('Teachers / Faculty');
  });

  it('delivers Parents-only announcements strictly to Parent Portal', () => {
    expect(matchesBroadcastAudience('Parents', 'parent')).toBe(true);
    expect(matchesBroadcastAudience('Parents', 'student')).toBe(false);
    expect(matchesBroadcastAudience('Parents', 'teacher')).toBe(false);
  });

  it('delivers All announcements to Students, Teachers, Parents, and Principal/Admin', () => {
    expect(matchesBroadcastAudience('All', 'student')).toBe(true);
    expect(matchesBroadcastAudience('All', 'teacher')).toBe(true);
    expect(matchesBroadcastAudience('All', 'parent')).toBe(true);
    expect(matchesBroadcastAudience('All', 'principal')).toBe(true);
    expect(matchesBroadcastAudience('All', 'admin')).toBe(true);
  });

  it('filters db.getInstitutionalBroadcasts strictly by viewerRole', async () => {
    const sampleRows = [
      { id: '1', title: 'Exam Notice', target_audience: 'Students' },
      { id: '2', title: 'Faculty Meeting', target_audience: 'Faculty' },
      { id: '3', title: 'PTA Meet', target_audience: 'Parents' },
      { id: '4', title: 'Holiday', target_audience: 'All' },
    ];

    vi.spyOn(supabase as any, 'from').mockImplementation(() => ({
      select: () => ({
        order: async () => ({ data: sampleRows, error: null }),
      }),
    }));

    const studentList = await db.getInstitutionalBroadcasts('student');
    expect(studentList.map((b) => b.id)).toEqual(['1', '4']);

    const teacherList = await db.getInstitutionalBroadcasts('teacher');
    expect(teacherList.map((b) => b.id)).toEqual(['2', '4']);

    const parentList = await db.getInstitutionalBroadcasts('parent');
    expect(parentList.map((b) => b.id)).toEqual(['3', '4']);

    const principalList = await db.getInstitutionalBroadcasts('principal');
    expect(principalList.map((b) => b.id)).toEqual(['1', '2', '3', '4']);
  });
});
