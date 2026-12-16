import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockAssignments = [
  {
    id: 'a-1',
    title: 'Cardiac Care ECG Lab',
    subject: 'Electrocardiography',
    type: 'assignment',
    due_date: '2026-12-20T10:00:00Z',
    classes: ['B.VOC Cardiac Care Technology (Semester 1)'],
    teacher_id: 'teacher-1',
    teacher_name: 'Dr. Priya',
  },
  {
    id: 'a-2',
    title: 'Cardiac Care Sem 2 Case',
    subject: 'Cardiac Anatomy',
    type: 'assignment',
    due_date: '2026-12-21T10:00:00Z',
    classes: ['B.VOC Cardiac Care Technology (Semester 2)'],
    teacher_id: 'teacher-1',
    teacher_name: 'Dr. Priya',
  },
  {
    id: 'a-3',
    title: 'MLT Pathology Report',
    subject: 'Pathology',
    type: 'assignment',
    due_date: '2026-12-22T10:00:00Z',
    classes: ['B.VOC Medical Lab Technology (Semester 1)'],
    teacher_id: 'teacher-2',
    teacher_name: 'Dr. Arjun',
  },
  {
    id: 'a-4',
    title: 'Unassigned Empty Classes',
    subject: 'General',
    type: 'assignment',
    due_date: '2026-12-23T10:00:00Z',
    classes: [],
    teacher_id: 'teacher-2',
    teacher_name: 'Dr. Arjun',
  },
];

vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: vi.fn(() => ({
      select: vi.fn(() => ({
        order: vi.fn(async () => ({ data: mockAssignments, error: null })),
      })),
    })),
    auth: {
      getSession: vi.fn(async () => ({ data: { session: null } })),
      getUser: vi.fn(async () => ({ data: { user: null } })),
    },
  },
  getAdminClient: vi.fn(async () => null),
}));

import { db } from '@/services/supabase/database';

describe('Assignment visibility filtering (db.getAssignments)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('shows students only assignments matching their exact class/semester and allowed subjects, excluding empty-class leaks', async () => {
    const res = await db.getAssignments({
      className: 'B.VOC Cardiac Care Technology (Semester 1)',
      department: 'B.VOC Cardiac Care Technology',
      semester: 1,
      allowedSubjects: ['Electrocardiography'],
    });
    expect(res.map((a) => a.id)).toEqual(['a-1']);
  });

  it('excludes assignments for the same class when the subject is not in allowedSubjects or selected subject', async () => {
    const res = await db.getAssignments({
      className: 'B.VOC Cardiac Care Technology (Semester 1)',
      department: 'B.VOC Cardiac Care Technology',
      semester: 1,
      subject: 'Biochemistry',
    });
    expect(res).toEqual([]);
  });

  it('filters by teacherId so teachers only receive assignments they created', async () => {
    const res = await db.getAssignments({ teacherId: 'teacher-1' });
    expect(res.map((a) => a.id)).toEqual(['a-1', 'a-2']);
  });
});
