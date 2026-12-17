import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { TeacherExamsTab } from '@/components/teachers/TeacherExamsTab';

const mockSaveResults = vi.fn().mockResolvedValue({ saved: 1 });
const mockUser = { id: 't-1', name: 'Dr. Faculty', role: 'teacher' as const };

vi.mock('@/context/AuthContext', () => ({
  useAuth: () => ({ user: mockUser }),
}));

vi.mock('@/services/departmentSubjectsService', () => ({
  departmentSubjectsService: {
    getSubjectsForCourse: vi.fn().mockResolvedValue([]),
  },
}));

vi.mock('@/hooks/useRealtimeSubscription', () => ({
  useRealtimeSubscription: vi.fn(),
}));

vi.mock('@/services/examService', () => ({
  examService: {
    saveResults: (...args: any[]) => mockSaveResults(...args),
  },
}));

vi.mock('@/services/supabase/database', () => ({
  db: {
    getTeacherAssignedClassesAndSubjects: vi.fn().mockResolvedValue({
      assignedClasses: ['B.Sc. Cardiac Technology (Semester 1)'],
      assignedSubjects: ['Cardiovascular Anatomy'],
      classSubjectPairs: [
        { className: 'B.Sc. Cardiac Technology (Semester 1)', subject: 'Cardiovascular Anatomy' },
      ],
    }),
    getExams: vi.fn().mockResolvedValue([
      { id: 'ex-1', name: 'End Semester Exam', title: 'End Semester Exam' },
    ]),
    getExamSchedules: vi.fn().mockResolvedValue([
      {
        id: 'sch-1',
        exam_id: 'ex-1',
        class_name: 'B.Sc. Cardiac Technology (Semester 1)',
        subject: 'Cardiovascular Anatomy',
        max_marks: 100,
        passing_marks: 40,
      },
    ]),
    getStudentsByClass: vi.fn().mockResolvedValue([
      { id: 'stu-1', name: 'Aarav Kumar', roll_number: 'CT01' },
    ]),
    getExamResults: vi.fn().mockResolvedValue([]),
  },
}));

describe('TeacherExamsTab — Admin Exam Subject Mapping & Mark Entry', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('displays Admin-scheduled exam subjects in Teacher portal, resolves maxMarks, hides spinners, and saves marks', async () => {
    render(<TeacherExamsTab />);

    await waitFor(() => {
      expect(screen.getByText('Aarav Kumar')).toBeInTheDocument();
      expect(screen.getByText('100')).toBeInTheDocument();
    });

    const marksInput = screen.getByPlaceholderText('0 - 100') as HTMLInputElement;
    expect(marksInput.className).toContain('[appearance:textfield]');

    fireEvent.change(marksInput, { target: { value: '88' } });
    fireEvent.click(screen.getByRole('button', { name: /Save marks/i }));

    await waitFor(() => {
      expect(mockSaveResults).toHaveBeenCalledWith([
        {
          exam_id: 'ex-1',
          student_id: 'stu-1',
          subject: 'Cardiovascular Anatomy',
          marks_obtained: 88,
          total_marks: 100,
        },
      ]);
    });
  });
});
