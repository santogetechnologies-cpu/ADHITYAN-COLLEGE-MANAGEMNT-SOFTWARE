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

const mockTimetables = [
  {
    id: 'tt-1',
    class_name: 'B.VOC Cardiac Care Technology (Semester 1)',
    course_name: 'B.VOC Cardiac Care Technology',
    year_semester: 'Semester 1',
    day_of_week: 'Monday',
    start_time: '09:00:00',
    end_time: '09:50:00',
    subject: 'Electrocardiography',
    teacher_name: 'Dr. Priya',
    room: 'Lecture Hall 101',
  },
  {
    id: 'tt-1-dup',
    class_name: 'B.VOC Cardiac Care Technology (Semester 1)',
    course_name: 'B.VOC Cardiac Care Technology',
    year_semester: 'Semester 1',
    day_of_week: 'Monday',
    start_time: '09:00:00',
    end_time: '09:50:00',
    subject: 'Electrocardiography',
    teacher_name: 'Dr. Priya',
    room: 'Lecture Hall 101',
  },
  {
    id: 'tt-2',
    class_name: 'B.VOC Cardiac Care Technology (Semester 2)',
    course_name: 'B.VOC Cardiac Care Technology',
    year_semester: 'Semester 2',
    day_of_week: 'Monday',
    start_time: '10:00:00',
    end_time: '10:50:00',
    subject: 'Cardiac Anatomy',
    teacher_name: 'Dr. Priya',
    room: 'Lecture Hall 101',
  },
  {
    id: 'tt-3',
    class_name: 'B.VOC Medical Lab Technology (Semester 1)',
    course_name: null,
    year_semester: 'Semester 1',
    day_of_week: 'Tuesday',
    start_time: '09:00:00',
    end_time: '09:50:00',
    subject: 'Pathology',
    teacher_name: 'Dr. Arjun',
    room: 'MLT Lab',
  },
];

vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: vi.fn((table: string) => ({
      select: vi.fn(() => ({
        order: vi.fn(async () => ({
          data: table === 'timetables' ? mockTimetables : mockAssignments,
          error: null,
        })),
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

  it('filters student timetables strictly by course/class and semester without leaking null-course_name slots', async () => {
    const res = await db.getTimetables({
      courseName: 'B.VOC Cardiac Care Technology',
      className: 'B.VOC Cardiac Care Technology',
      yearSemester: 'Semester 1',
      semester: 1,
    });
    expect(res.map((t) => t.id)).toEqual(['tt-1']);
  });
});
