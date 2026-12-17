import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { DailyTeachingUpdate } from '@/components/teachers/DailyTeachingUpdate';
import { departmentSubjectsService } from '@/services/departmentSubjectsService';
import { db } from '@/services/supabase/database';
import { supabase } from '@/services/supabase/client';

const mockUser = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Dr. Teacher',
  role: 'teacher',
  department: 'B.VOC Cardiac Care Technology',
};

vi.mock('@/context/AuthContext', () => ({
  useAuth: () => ({ user: mockUser }),
}));

vi.mock('@/hooks/useRealtimeSubscription', () => ({
  useRealtimeSubscription: vi.fn(),
}));

describe('Teacher Daily Updates, Student Subject Filtering & Staff Leave Workflow', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('hides Recent Published Updates below DailyTeachingUpdate form and shows updates only in History', async () => {
    vi.spyOn(db, 'getTeacherAssignedClassesAndSubjects').mockResolvedValue({
      assignedClasses: ['B.VOC Cardiac Care Technology (Semester 1)'],
      assignedSubjects: ['Cardiac Anatomy'],
      classSubjectPairs: [{ className: 'B.VOC Cardiac Care Technology (Semester 1)', subject: 'Cardiac Anatomy' }],
      assignedSlots: [],
      hasAssignments: true,
    });
    vi.spyOn(db, 'getDailyTeachingUpdates').mockResolvedValue([
      {
        id: 'upd-1',
        teacher_id: mockUser.id,
        teacher_name: mockUser.name,
        subject: 'Cardiac Anatomy',
        class_name: 'B.VOC Cardiac Care Technology (Semester 1)',
        date: '2026-12-17',
        topics_covered: ['Heart Chambers'],
        important_topics: [],
        pyq: [],
      } as any,
    ]);

    render(
      <MemoryRouter>
        <DailyTeachingUpdate embedded={true} />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Daily Teaching Update')).toBeInTheDocument();
    });

    expect(screen.queryByText('Recent Published Updates')).not.toBeInTheDocument();
    expect(screen.queryByText('Heart Chambers')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /History/i }));

    await waitFor(() => {
      expect(screen.getByText('All Published Teaching Updates')).toBeInTheDocument();
      expect(screen.getByText('Heart Chambers')).toBeInTheDocument();
    });
  });

  it('returns only subjects assigned to the student department and semester', async () => {
    vi.spyOn(departmentSubjectsService, 'getAllSemesterSubjects').mockResolvedValue({
      'dept-cardiac': {
        'Semester 1': ['Cardiac Anatomy', 'Basic Physiology'],
        'Semester 2': ['Echocardiography'],
      },
      'dept-mlt': {
        'Semester 1': ['Clinical Pathology'],
      },
    });
    vi.spyOn(departmentSubjectsService, 'getAll').mockResolvedValue({
      'B.VOC Cardiac Care Technology': ['Cardiac Anatomy', 'Basic Physiology', 'Echocardiography'],
      'B.VOC Medical Lab Technology': ['Clinical Pathology'],
    });

    vi.spyOn(supabase as any, 'from').mockImplementation((table: string) => ({
      select: async () => {
        if (table === 'departments') {
          return {
            data: [
              { id: 'dept-cardiac', name: 'B.VOC Cardiac Care Technology', code: 'CCT' },
              { id: 'dept-mlt', name: 'B.VOC Medical Lab Technology', code: 'MLT' },
            ],
            error: null,
          };
        }
        return { data: [], error: null };
      },
    }));

    const sem1Subjects = await departmentSubjectsService.getSubjectsForCourse(
      'B.VOC Cardiac Care Technology',
      'Semester 1'
    );
    expect(sem1Subjects).toEqual(['Cardiac Anatomy', 'Basic Physiology']);
    expect(sem1Subjects).not.toContain('Echocardiography');
    expect(sem1Subjects).not.toContain('Clinical Pathology');
  });

  it('exports createStaffLeaveApplication, prevents duplicate overlapping leaves, and inserts valid requests', async () => {
    expect(typeof db.createStaffLeaveApplication).toBe('function');

    const existingRows = [
      { id: 'lv-1', start_date: '2026-12-20', end_date: '2026-12-22', status: 'Pending_HOD' },
    ];
    const insertMock = vi.fn().mockImplementation((payload: any) => ({
      select: () => ({
        single: async () => ({ data: { id: 'lv-2', ...payload }, error: null }),
      }),
    }));

    vi.spyOn(supabase as any, 'from').mockImplementation(() => ({
      select: () => ({
        eq: async () => ({ data: existingRows, error: null }),
      }),
      insert: insertMock,
    }));

    await expect(
      db.createStaffLeaveApplication({
        user_id: mockUser.id,
        staff_name: mockUser.name,
        department: mockUser.department,
        leave_type: 'Casual Leave (CL)',
        start_date: '2026-12-21',
        end_date: '2026-12-21',
        reason: 'Family function',
      })
    ).rejects.toThrow(/already covers these dates/i);

    const created = await db.createStaffLeaveApplication({
      user_id: mockUser.id,
      staff_name: mockUser.name,
      department: mockUser.department,
      leave_type: 'Casual Leave (CL)',
      start_date: '2026-12-24',
      end_date: '2026-12-25',
      reason: 'Medical checkup',
    });

    expect(created.id).toBe('lv-2');
    expect(created.status).toBe('Pending_HOD');
    expect(created.total_days).toBe(2);
    expect(insertMock).toHaveBeenCalledTimes(1);
  });
});
