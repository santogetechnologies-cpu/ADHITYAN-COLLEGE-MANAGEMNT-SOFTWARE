import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { buildPromotedClassName, extractSemesterNumber } from '@/lib/promotionHelpers';
import { PromotionSection } from '@/components/lifecycle/PromotionSection';
import { campusOpsService } from '@/services/campusOpsService';
import { adminUserService } from '@/services/adminUserService';
import { db } from '@/services/supabase/database';
import { supabase } from '@/lib/supabase';
import { invalidateRequestCache, cachedRequest } from '@/lib/requestCache';

const mockToast = vi.fn();
vi.mock('@/hooks/use-toast', () => ({
  useToast: () => ({ toast: mockToast }),
}));

describe('Student Semester Promotion Cross-App Propagation', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.clearAllMocks();
  });

  it('computes promoted and restored class_name accurately across years and semesters', () => {
    expect(
      buildPromotedClassName(
        'B.VOC Medical Lab Technology (MLT) - Year 1 (Semester 1)',
        'B.VOC Medical Lab Technology (MLT)',
        2
      )
    ).toBe('B.VOC Medical Lab Technology (MLT) - Year 1 (Semester 2)');

    expect(
      buildPromotedClassName(
        'B.VOC Medical Lab Technology (MLT) - Year 1 (Semester 2)',
        'B.VOC Medical Lab Technology (MLT)',
        3
      )
    ).toBe('B.VOC Medical Lab Technology (MLT) - Year 2 (Semester 3)');

    expect(
      buildPromotedClassName('Custom Allied Dept - Year 1 (Semester 1)', 'Custom Allied Dept', 2)
    ).toBe('Custom Allied Dept - Year 1 (Semester 2)');

    expect(extractSemesterNumber('B.VOC Medical Lab Technology (MLT) - Year 2 (Semester 3)')).toBe(3);
  });

  it('promotes students in PromotionSection and synchronizes class_name, profiles, and metadata', async () => {
    const promoteSpy = vi.spyOn(campusOpsService, 'promote').mockResolvedValue({
      success: true,
      batch_id: 'batch-1',
      moved: 1,
      skipped: 0,
    });
    const syncSpy = vi.spyOn(campusOpsService, 'syncStudentSemesters').mockResolvedValue(undefined);
    vi.spyOn(db, 'createNotification').mockResolvedValue(null as any);
    const onRefresh = vi.fn().mockResolvedValue(undefined);

    render(
      <PromotionSection
        students={[
          {
            id: 'stu-row-1',
            user_id: 'auth-stu-1',
            student_id: 'MLT-2026-01',
            roll_number: 'MLT-2026-01',
            name: 'Aarav Sharma',
            email: 'aarav@adhityan.edu.in',
            department: 'B.VOC Medical Lab Technology (MLT)',
            class_name: 'B.VOC Medical Lab Technology (MLT) - Year 1 (Semester 1)',
            current_semester: 1,
            entry_academic_year: '2026-27',
            status: 'active',
          },
        ]}
        courses={[
          {
            id: 'bvoc-mlt',
            name: 'B.VOC Medical Lab Technology (MLT)',
            shortName: 'MLT',
            code: 'BVOC-MLT',
            durationYears: 3,
            department: 'B.VOC Medical Lab Technology (MLT)',
          } as any,
        ]}
        loading={false}
        onRefresh={onRefresh}
      />
    );

    expect(screen.getByText('Aarav Sharma')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Promote Selected/i }));

    const confirmBtn = await screen.findByRole('button', { name: /Confirm Promotion/i });
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(promoteSpy).toHaveBeenCalledWith(['stu-row-1'], 'promote', 6, expect.any(String));
      expect(syncSpy).toHaveBeenCalledWith([
        {
          studentId: 'stu-row-1',
          userId: 'auth-stu-1',
          email: 'aarav@adhityan.edu.in',
          semester: 2,
          className: 'B.VOC Medical Lab Technology (MLT) - Year 1 (Semester 2)',
          department: 'B.VOC Medical Lab Technology (MLT)',
        },
      ]);
      expect(onRefresh).toHaveBeenCalled();
    });
  }, 15000);

  it('overlays canonical students.current_semester and class_name in Student List and Class Roster', async () => {
    const mockFrom = vi.spyOn(supabase, 'from').mockImplementation((table: string) => {
      if (table === 'profiles') {
        const rows = [
          {
            id: 'auth-stu-1',
            email: 'aarav@adhityan.edu.in',
            name: 'Aarav Sharma',
            role: 'student',
            student_id: 'MLT-2026-01',
            roll_number: 'MLT-2026-01',
            department: 'B.VOC Medical Lab Technology (MLT)',
            class_name: 'B.VOC Medical Lab Technology (MLT) - Year 1 (Semester 1)', // stale profile value
            status: 'active',
            preferences: {},
          },
        ];
        const resolved = Promise.resolve({ data: rows, error: null });
        const chain: any = {
          order: () => chain,
          eq: () => chain,
          then: resolved.then.bind(resolved),
          catch: resolved.catch.bind(resolved),
        };
        return {
          select: () => chain,
        } as any;
      }
      if (table === 'students') {
        return {
          select: () =>
            Promise.resolve({
              data: [
                {
                  user_id: 'auth-stu-1',
                  email: 'aarav@adhityan.edu.in',
                  current_semester: 2,
                  class_name: 'B.VOC Medical Lab Technology (MLT) - Year 1 (Semester 2)',
                  department: 'B.VOC Medical Lab Technology (MLT)',
                  status: 'active',
                },
              ],
              error: null,
            }),
        } as any;
      }
      return { select: () => Promise.resolve({ data: [], error: null }) } as any;
    });

    const users = await adminUserService.listUsers('student');
    expect(users[0].current_semester).toBe(2);
    expect(users[0].class_name).toBe('B.VOC Medical Lab Technology (MLT) - Year 1 (Semester 2)');

    // Old Semester 1 roster must NOT include the promoted student; Semester 2 roster MUST include them
    const sem1Roster = await db.getStudentsByClass('B.VOC Medical Lab Technology (MLT) - Year 1 (Semester 1)');
    const sem2Roster = await db.getStudentsByClass('B.VOC Medical Lab Technology (MLT) - Year 1 (Semester 2)');
    expect(sem1Roster).toHaveLength(0);
    expect(sem2Roster).toHaveLength(1);
    expect((sem2Roster[0] as any).current_semester).toBe(2);

    mockFrom.mockRestore();
  });

  it('syncStudentSemesters updates Year + Semester in profiles and invalidates db:all-students cache', async () => {
    const loader = vi.fn().mockResolvedValue(['stale']);
    await cachedRequest('db:all-students', 20_000, loader);
    expect(loader).toHaveBeenCalledTimes(1);

    const profileUpdates: any[] = [];
    const studentUpdates: any[] = [];
    vi.spyOn(supabase.auth, 'getSession').mockResolvedValue({ data: { session: null }, error: null } as any);
    const mockFrom = vi.spyOn(supabase, 'from').mockImplementation((table: string) => {
      if (table === 'students') {
        return {
          update: (patch: any) => {
            studentUpdates.push(patch);
            return { eq: () => Promise.resolve({ error: null }) };
          },
        } as any;
      }
      if (table === 'profiles') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: () => Promise.resolve({ data: { id: 'auth-stu-1', preferences: {} }, error: null }),
            }),
          }),
          update: (patch: any) => {
            profileUpdates.push(patch);
            return { eq: () => Promise.resolve({ error: null }) };
          },
        } as any;
      }
      return { select: () => Promise.resolve({ data: [], error: null }) } as any;
    });

    await campusOpsService.syncStudentSemesters([
      {
        studentId: 'stu-row-1',
        userId: 'auth-stu-1',
        semester: 3,
        className: 'B.VOC Medical Lab Technology (MLT) - Year 2 (Semester 3)',
        department: 'B.VOC Medical Lab Technology (MLT)',
      },
    ]);

    expect(studentUpdates[0]).toEqual(
      expect.objectContaining({
        current_semester: 3,
        class_name: 'B.VOC Medical Lab Technology (MLT) - Year 2 (Semester 3)',
      })
    );
    expect(profileUpdates[0]).toEqual(
      expect.objectContaining({
        class_name: 'B.VOC Medical Lab Technology (MLT) - Year 2 (Semester 3)',
        preferences: expect.objectContaining({
          current_semester: 3,
          semester: 3,
          current_year: 2,
          year: 2,
          year_label: 'Year 2',
        }),
      })
    );

    // Cache must be invalidated so next db:all-students call fetches fresh data
    await cachedRequest('db:all-students', 20_000, loader);
    expect(loader).toHaveBeenCalledTimes(2);

    invalidateRequestCache('db:all-students');
    mockFrom.mockRestore();
  });
});
