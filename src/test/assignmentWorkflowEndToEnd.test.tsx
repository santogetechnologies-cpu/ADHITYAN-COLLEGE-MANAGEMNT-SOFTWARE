import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';
import { MemoryRouter } from 'react-router-dom';

if (typeof globalThis.ResizeObserver === 'undefined') {
  globalThis.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}

// Mock mocks before imports
const mockToast = vi.fn();
const mockNavigate = vi.fn();
const mockUpload = vi.fn();
const mockCreateSignedUrl = vi.fn();
const mockRemove = vi.fn();
const mockCreateAssignment = vi.fn();
const mockGetAssignments = vi.fn();
const mockGetAssignmentSubmissions = vi.fn();
const mockSubmitAssignment = vi.fn();
const mockGetTeacherAssignedClassesAndSubjects = vi.fn();
const mockGetAllProfiles = vi.fn();
const mockCreateNotification = vi.fn();
const mockGetTimetables = vi.fn();

let mockCurrentUser: any = {
  id: 'teacher-1',
  name: 'Prof. Kumar',
  role: 'teacher',
  department: 'B.VOC Cardiac Care Technology',
  class_name: 'B.VOC Cardiac Care Technology (Semester 2)',
};

vi.mock('@/hooks/use-toast', () => ({
  useToast: () => ({ toast: mockToast }),
}));

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom');
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

vi.mock('@/context/AuthContext', () => ({
  useAuth: () => ({ user: mockCurrentUser }),
}));

vi.mock('@/components/Navigation', () => ({
  Navigation: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

vi.mock('@/hooks/useRealtimeSubscription', () => ({
  useRealtimeSubscription: vi.fn(),
}));

vi.mock('@/lib/imageCompression', () => ({
  compressImageFile: vi.fn(async (file: File) => file),
}));

vi.mock('@/services/departmentSubjectsService', () => ({
  departmentSubjectsService: {
    getAll: vi.fn(async () => ({})),
    getAllSemesterSubjects: vi.fn(async () => ({})),
    getSubjectsForCourse: vi.fn(async () => ['Anaesthesia Technology', 'First Aid']),
  },
}));

vi.mock('@/lib/supabase', () => ({
  supabase: {
    storage: {
      from: () => ({
        upload: (...args: any[]) => mockUpload(...args),
        createSignedUrl: (...args: any[]) => mockCreateSignedUrl(...args),
        remove: (...args: any[]) => mockRemove(...args),
        getPublicUrl: (path: string) => ({ data: { publicUrl: `https://example.supabase.co/storage/v1/object/public/avatars/${path}` } }),
      }),
    },
    from: (table: string) => {
      if (table === 'departments') {
        return {
          select: () => ({
            order: async () => ({ data: [{ id: 'dept-1', name: 'B.VOC Cardiac Care Technology', duration: 3 }], error: null }),
          }),
        };
      }
      if (table === 'students') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: {
                  department: 'B.VOC Cardiac Care Technology',
                  class_name: 'B.VOC Cardiac Care Technology (Semester 2)',
                  current_semester: 2,
                },
                error: null,
              }),
            }),
          }),
        };
      }
      return {
        select: () => ({
          eq: async () => ({ data: [], error: null }),
        }),
      };
    },
  },
}));

vi.mock('@/services/supabase/database', () => ({
  db: {
    createAssignment: (...args: any[]) => mockCreateAssignment(...args),
    getAssignments: (...args: any[]) => mockGetAssignments(...args),
    getAssignmentSubmissions: (...args: any[]) => mockGetAssignmentSubmissions(...args),
    submitAssignment: (...args: any[]) => mockSubmitAssignment(...args),
    getTeacherAssignedClassesAndSubjects: (...args: any[]) => mockGetTeacherAssignedClassesAndSubjects(...args),
    getAllProfiles: (...args: any[]) => mockGetAllProfiles(...args),
    createNotification: (...args: any[]) => mockCreateNotification(...args),
    getTimetables: (...args: any[]) => mockGetTimetables(...args),
    gradeAssignmentSubmission: vi.fn(async () => true),
  },
}));

import { storageService } from '@/services/storageService';
import CreateAssignment from '@/pages/teachers/CreateAssignment';
import { AssignmentsHomework } from '@/components/assignments/AssignmentsHomework';

describe('Teacher Assignment Creation -> Upload -> Student Viewing End-to-End', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCurrentUser = {
      id: 'teacher-1',
      name: 'Prof. Kumar',
      role: 'teacher',
      department: 'B.VOC Cardiac Care Technology',
      class_name: 'B.VOC Cardiac Care Technology (Semester 2)',
    };
    mockGetTeacherAssignedClassesAndSubjects.mockResolvedValue({
      assignedClasses: ['B.VOC Cardiac Care Technology (Semester 2)'],
      assignedSubjects: ['Anaesthesia Technology'],
      classSubjectPairs: [
        { className: 'B.VOC Cardiac Care Technology (Semester 2)', subject: 'Anaesthesia Technology' },
      ],
    });
    mockGetAllProfiles.mockResolvedValue([]);
    mockCreateNotification.mockResolvedValue(true);
    mockGetTimetables.mockResolvedValue([]);
    mockGetAssignmentSubmissions.mockResolvedValue([]);
    mockUpload.mockImplementation(async (path: string) => ({
      data: { path },
      error: null,
    }));
    mockCreateSignedUrl.mockImplementation(async (path: string) => ({
      data: { signedUrl: `https://example.supabase.co/storage/v1/object/sign/attachments/${path}?token=fresh-signed` },
      error: null,
    }));
    vi.stubGlobal('open', vi.fn());
  });

  it('Scenario 2 & 3: validates and uploads PDF, DOCX, PPTX, XLSX, and image files, and rejects invalid files with real error', async () => {
    const validFiles = [
      new File(['%PDF-1.4'], 'syllabus.pdf', { type: 'application/pdf' }),
      new File(['docx'], 'notes.docx', { type: '' }), // empty MIME from OS
      new File(['pptx'], 'slides.pptx', { type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' }),
      new File(['xlsx'], 'sheet.xlsx', { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
      new File(['png'], 'diagram.png', { type: 'image/png' }),
      new File(['txt'], 'readme.txt', { type: 'text/plain' }),
    ];

    for (const f of validFiles) {
      expect(storageService.validateFile('attachments', f)).toEqual({ valid: true });
      const res = await storageService.uploadFile('attachments', f, 'teacher-1/assignments');
      expect(res.storageRef).toMatch(/^attachments\/teacher-1\/assignments\/\d+_/);
    }

    const badExe = new File(['mz'], 'malware.exe', { type: 'application/x-msdownload' });
    const badRes = storageService.validateFile('attachments', badExe);
    expect(badRes.valid).toBe(false);
    expect(badRes.error).toContain('malware.exe');

    const tooBig = new File([new Uint8Array(21 * 1024 * 1024)], 'huge.pdf', { type: 'application/pdf' });
    const sizeRes = storageService.validateFile('attachments', tooBig, 20);
    expect(sizeRes.valid).toBe(false);
    expect(sizeRes.error).toContain('20MB');
  });

  it('Scenario 1 & 10: teacher creates assignment without attachment and handles DB insert failure properly', async () => {
    mockCreateAssignment.mockResolvedValueOnce({
      id: 'asg-1',
      title: 'No Attachment Homework',
      subject: 'Anaesthesia Technology',
      classes: ['B.VOC Cardiac Care Technology (Semester 2)'],
      attachments: [],
    });

    render(
      <MemoryRouter>
        <CreateAssignment />
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByLabelText(/Assignment Title/i)).toBeInTheDocument());
    fireEvent.change(screen.getByLabelText(/Assignment Title/i), { target: { value: 'No Attachment Homework' } });
    fireEvent.change(screen.getByLabelText(/Description/i), { target: { value: 'Read chapter 1' } });
    fireEvent.click(screen.getByRole('button', { name: /Create Assignment/i }));

    await waitFor(() => {
      expect(mockCreateAssignment).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'No Attachment Homework',
          teacher_id: 'teacher-1',
          classes: ['B.VOC Cardiac Care Technology (Semester 2)'],
          attachments: [],
        })
      );
      expect(mockToast).toHaveBeenCalledWith(
        expect.objectContaining({ title: 'Assignment Created' })
      );
    });

    // Scenario 10: DB insert failure must NOT show Assignment Created
    mockToast.mockClear();
    mockCreateAssignment.mockRejectedValueOnce(new Error('RLS policy violation on assignments'));
    fireEvent.click(screen.getByRole('button', { name: /Create Assignment/i }));

    await waitFor(() => {
      expect(mockToast).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Creation Failed',
          description: 'RLS policy violation on assignments',
          variant: 'destructive',
        })
      );
      expect(mockToast).not.toHaveBeenCalledWith(
        expect.objectContaining({ title: 'Assignment Created' })
      );
    });
  });

  it('Scenario 4, 5, 6 & 9: student in assigned class sees assignment + attachments, refreshes expired signed URLs, and other class cannot see it', async () => {
    mockCurrentUser = {
      id: 'student-1',
      name: 'Anjana S',
      role: 'student',
      department: 'B.VOC Cardiac Care Technology',
      class_name: 'B.VOC Cardiac Care Technology (Semester 2)',
      current_semester: 2,
    };

    const classAssignment = {
      id: 'asg-pdf-1',
      title: 'Intro to Anaesthesia',
      subject: 'Anaesthesia Technology',
      description: 'Study the attached PDF',
      type: 'homework',
      due_date: new Date(Date.now() + 86400000 * 3).toISOString(),
      classes: ['B.VOC Cardiac Care Technology (Semester 2)'],
      teacher_id: 'teacher-1',
      attachments: [
        'attachments/teacher-1/assignments/1700000000000_Machine_Guide.pdf',
        'https://example.supabase.co/storage/v1/object/sign/attachments/teacher-1/assignments/1700000000001_Notes.docx?token=expired-7d',
      ],
    };

    mockGetAssignments.mockImplementation(async (filter: any) => {
      const cls = filter?.className || '';
      if (cls === 'B.VOC Cardiac Care Technology (Semester 2)') {
        return [classAssignment];
      }
      return [];
    });

    const { unmount } = render(
      <MemoryRouter>
        <AssignmentsHomework />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Intro to Anaesthesia')).toBeInTheDocument();
      expect(screen.getByText("Teacher's Attached Files")).toBeInTheDocument();
      expect(screen.getByText('Machine_Guide.pdf')).toBeInTheDocument();
      expect(screen.getByText('Notes.docx')).toBeInTheDocument();
    });

    // Scenario 5 & 9: Student opens teacher's file -> generates fresh signed URL (even for expired signed URL)
    const viewButtons = screen.getAllByRole('button', { name: /View/i });
    fireEvent.click(viewButtons[0]);
    await waitFor(() => {
      expect(mockCreateSignedUrl).toHaveBeenCalledWith(
        'teacher-1/assignments/1700000000000_Machine_Guide.pdf',
        3600
      );
      expect(window.open).toHaveBeenCalledWith(
        expect.stringContaining('token=fresh-signed'),
        '_blank',
        'noopener,noreferrer'
      );
    });

    // Student clicks Download -> generates fresh signed URL & downloads blob with original filename
    const mockFetchBlob = vi.fn(async () => ({
      ok: true,
      blob: async () => new Blob(['%PDF-1.4'], { type: 'application/pdf' }),
    }));
    vi.stubGlobal('fetch', mockFetchBlob);
    if (!URL.createObjectURL) (URL as any).createObjectURL = vi.fn(() => 'blob:mock-url');
    if (!URL.revokeObjectURL) (URL as any).revokeObjectURL = vi.fn();

    const downloadButtons = screen.getAllByRole('button', { name: /Download/i });
    fireEvent.click(downloadButtons[0]);
    await waitFor(() => {
      expect(mockFetchBlob).toHaveBeenCalledWith(
        expect.stringContaining('Machine_Guide.pdf?token=fresh-signed')
      );
    });

    // Download failure shows meaningful error toast
    mockFetchBlob.mockResolvedValueOnce({
      ok: false,
      status: 403,
      statusText: 'Forbidden',
    } as any);
    fireEvent.click(downloadButtons[1]);
    await waitFor(() => {
      expect(mockToast).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Download Failed',
          description: expect.stringContaining('403'),
          variant: 'destructive',
        })
      );
    });
    vi.unstubAllGlobals();
    vi.stubGlobal('open', vi.fn());

    unmount();

    // Scenario 6: Student from different class cannot see the assignment
    mockCurrentUser = {
      id: 'student-2',
      name: 'Other Student',
      role: 'student',
      department: 'B.VOC Dialysis Technology',
      class_name: 'B.VOC Dialysis Technology (Semester 4)',
      current_semester: 4,
    };

    render(
      <MemoryRouter>
        <AssignmentsHomework />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.queryByText('Intro to Anaesthesia')).not.toBeInTheDocument();
    });
  });

  it('Scenario 7 & 8: student submits an answer file to storage and teacher can view it via fresh signed URL', async () => {
    mockCurrentUser = {
      id: 'student-1',
      name: 'Anjana S',
      role: 'student',
      department: 'B.VOC Cardiac Care Technology',
      class_name: 'B.VOC Cardiac Care Technology (Semester 2)',
      current_semester: 2,
    };

    const asg = {
      id: 'asg-sub-1',
      title: 'Anaesthesia Machine Report',
      subject: 'Anaesthesia Technology',
      description: 'Submit your PDF report',
      type: 'assignment',
      due_date: new Date(Date.now() + 86400000 * 2).toISOString(),
      classes: ['B.VOC Cardiac Care Technology (Semester 2)'],
      teacher_id: 'teacher-1',
      attachments: [],
    };

    mockGetAssignments.mockResolvedValue([asg]);
    mockSubmitAssignment.mockImplementation(async (sub: any) => ({
      id: 'sub-1',
      submitted_at: new Date().toISOString(),
      ...sub,
    }));

    const { unmount } = render(
      <MemoryRouter>
        <AssignmentsHomework />
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByText('Anaesthesia Machine Report')).toBeInTheDocument());
    expect(screen.getByText('No files attached')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Submit Work/i }));
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    const answerFile = new File(['%PDF'], 'answer_sheet.pdf', { type: 'application/pdf' });
    fireEvent.change(fileInput, { target: { files: [answerFile] } });

    fireEvent.click(screen.getByRole('button', { name: /Confirm & Hand In/i }));

    await waitFor(() => {
      expect(mockUpload).toHaveBeenCalledWith(
        expect.stringMatching(/^student-1\/submissions\/\d+_answer_sheet\.pdf$/),
        answerFile,
        expect.any(Object)
      );
      expect(mockSubmitAssignment).toHaveBeenCalledWith(
        expect.objectContaining({
          assignment_id: 'asg-sub-1',
          student_id: 'student-1',
          attachment_url: expect.stringMatching(/^attachments\/student-1\/submissions\/\d+_answer_sheet\.pdf$/),
        })
      );
    });

    unmount();

    // Scenario 8: Teacher views student's submitted file via fresh signed URL
    mockCurrentUser = {
      id: 'teacher-1',
      name: 'Prof. Kumar',
      role: 'teacher',
      department: 'B.VOC Cardiac Care Technology',
    };
    mockGetAssignmentSubmissions.mockResolvedValue([
      {
        id: 'sub-1',
        assignment_id: 'asg-sub-1',
        student_id: 'student-1',
        student_name: 'Anjana S',
        status: 'submitted',
        submitted_at: new Date().toISOString(),
        attachment_url: 'attachments/student-1/submissions/1700000000000_answer_sheet.pdf',
      },
    ]);

    render(
      <MemoryRouter>
        <CreateAssignment />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole('button', { name: /History/i }));
    await waitFor(() => expect(screen.getByText('Anaesthesia Machine Report')).toBeInTheDocument());
    await waitFor(() => expect(screen.getByRole('button', { name: /View File/i })).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: /View File/i }));

    await waitFor(() => {
      expect(mockCreateSignedUrl).toHaveBeenCalledWith(
        'student-1/submissions/1700000000000_answer_sheet.pdf',
        3600
      );
    });
  });

  it('Scenario 10 (upload failure): failed Supabase upload shows actual error and does not mark file as saved', async () => {
    mockUpload.mockResolvedValueOnce({
      data: null,
      error: { message: 'new row violates row-level security policy' },
    });

    render(
      <MemoryRouter>
        <CreateAssignment />
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByLabelText(/Assignment Title/i)).toBeInTheDocument());
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    const pdf = new File(['%PDF'], 'lecture.pdf', { type: 'application/pdf' });
    fireEvent.change(fileInput, { target: { files: [pdf] } });

    await waitFor(() => {
      expect(mockToast).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Upload Failed',
          variant: 'destructive',
        })
      );
      expect(screen.getByText('Failed')).toBeInTheDocument();
      expect(screen.queryByText('Saved')).not.toBeInTheDocument();
    });
  });
});
