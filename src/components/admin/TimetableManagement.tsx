import { useState, useEffect, useCallback, useRef } from 'react';
import { useRealtimeSubscription } from '@/hooks/useRealtimeSubscription';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogDescription } from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/context/AuthContext';
import {
  Calendar,
  Download,
  Upload,
  FileSpreadsheet,
  Plus,
  Loader2,
  GraduationCap,
  Sliders,
  Trash2,
  Lock,
  Search,
  Check,
  ChevronDown,
  Building2,
  Pencil,
  X,
} from 'lucide-react';
import { db } from '@/services/supabase/database';
import { classroomConfigService, type CollegeClassroom } from '@/services/classroomConfigService';
import { fetchEmployeeDirectory, formatEmployeeLabel, type EmployeeDirectoryEntry } from '@/services/employeeDirectoryService';
import { useCollegeCourses } from '@/hooks/useCollegeCourses';
import { departmentSubjectsService } from '@/services/departmentSubjectsService';
import { OFFICIAL_COURSES, getCourseSemesters } from '@/constants/courses';
import { ImportSchemaGuide, ImportColumnSpec } from '@/components/shared/ImportSchemaGuide';
import { findMissingRequiredColumns } from '@/lib/importValidation';

const TIMETABLE_IMPORT_COLUMNS: ImportColumnSpec[] = [
  { name: 'Period', format: 'e.g. Period 1', required: true },
  { name: 'Time', format: 'e.g. 09:00 AM - 09:50 AM', required: true },
  { name: 'Monday', format: 'Subject | Classroom | Teacher', required: true },
  { name: 'Tuesday', format: 'Subject | Classroom | Teacher', required: true },
  { name: 'Wednesday', format: 'Subject | Classroom | Teacher', required: true },
  { name: 'Thursday', format: 'Subject | Classroom | Teacher', required: true },
  { name: 'Friday', format: 'Subject | Classroom | Teacher', required: true },
  { name: 'Classroom', format: 'Room/Lab (row-list format)', required: false },
  { name: 'Teacher', format: 'Faculty Name (row-list format)', required: false },
];
import {
  CommonClassTiming,
  DAYS_OF_WEEK,
  DEFAULT_COMMON_CLASS_TIMINGS,
  TimingRowKind,
  WEEKDAYS_MONDAY_TO_FRIDAY,
  WeekdayMondayToFriday,
  formatTime12h,
  formatTimeRange12h,
  from12HourParts,
  timetableTimingService,
  to12HourParts,
} from '@/services/timetableTimingService';
import { BoxTimetableSlot, WeeklyTimetableBoxTable } from '@/components/shared/WeeklyTimetableBoxTable';

export const COLLEGE_COURSES = OFFICIAL_COURSES.map(c => c.name);

export const SESSION_TYPES = [
  { id: 'theory', label: 'Theory Lecture' },
  { id: 'practical', label: 'Laboratory Practical' },
  { id: 'clinical', label: 'Clinical Postings / Hospital Rotation' },
  { id: 'seminar', label: 'Seminar / Case Discussion' },
] as const;

const HOURS_12 = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12'];
const MINUTES_LIST = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0'));

interface TimeSlot extends BoxTimetableSlot {
  courseName: string;
  yearSemester: string;
  roomLab: string;
  sessionType: string;
  room: string;
}

interface EditableTimingRow {
  id: string;
  label: string;
  kind: TimingRowKind;
  oldStart: string;
  oldEnd: string;
  startHour: string;
  startMinute: string;
  startPeriod: 'AM' | 'PM';
  endHour: string;
  endMinute: string;
  endPeriod: 'AM' | 'PM';
}

function parseCSVRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(cell.trim());
      if (row.some(c => c !== '')) rows.push(row);
      row = [];
      cell = '';
      i++;
    } else if (ch === '\n' || ch === '\r') {
      row.push(cell.trim());
      if (row.some(c => c !== '')) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  row.push(cell.trim());
  if (row.some(c => c !== '')) rows.push(row);
  return rows;
}

function escapeCSVCell(val: string): string {
  const str = String(val ?? '');
  return `"${str.replace(/"/g, '""')}"`;
}

interface ParsedImportSession {
  day: string;
  timing: CommonClassTiming;
  subject: string;
  classroom: string;
  teacher: string;
  isUpdate: boolean;
}

function toEditableRow(t: CommonClassTiming): EditableTimingRow {
  const s = to12HourParts(t.startTime);
  const e = to12HourParts(t.endTime);
  return {
    id: t.id,
    label: t.label,
    kind: t.kind || 'period',
    oldStart: t.startTime,
    oldEnd: t.endTime,
    startHour: s.hour,
    startMinute: s.minute,
    startPeriod: s.period,
    endHour: e.hour,
    endMinute: e.minute,
    endPeriod: e.period,
  };
}

export default function TimetableManagement() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const { toast } = useToast();

  const [selectedCourse, setSelectedCourse] = useState<string>('');
  const { courses: dynamicCourses } = useCollegeCourses();
  const courseOptions = dynamicCourses.map((c) => c.name);
  const selectedCourseObj = dynamicCourses.find((c) => c.name === selectedCourse);
  const availableSemesters = selectedCourseObj?.duration_years
    ? Array.from({ length: selectedCourseObj.duration_years * 2 }, (_, i) => `Semester ${i + 1}`)
    : getCourseSemesters(selectedCourse);
  const [selectedYear, setSelectedYear] = useState<string>(availableSemesters[0] || 'Semester 1');

  const handleCourseChange = (course: string) => {
    setSelectedCourse(course);
    const matched = dynamicCourses.find((c) => c.name === course);
    const sems = matched?.duration_years
      ? Array.from({ length: matched.duration_years * 2 }, (_, i) => `Semester ${i + 1}`)
      : getCourseSemesters(course);
    if (!sems.includes(selectedYear)) {
      setSelectedYear(sems[0] || 'Semester 1');
    }
  };

  const [commonTimings, setCommonTimings] = useState<CommonClassTiming[]>(DEFAULT_COMMON_CLASS_TIMINGS);
  const [saturdaySourceDay, setSaturdaySourceDay] = useState<WeekdayMondayToFriday>('Monday');
  const [savingSaturdaySource, setSavingSaturdaySource] = useState(false);
  const [selectedDay, setSelectedDay] = useState<string>(() => {
    const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const todayName = days[new Date().getDay()];
    return (DAYS_OF_WEEK as readonly string[]).includes(todayName) ? todayName : 'Monday';
  });
  const [isTimingsDialogOpen, setIsTimingsDialogOpen] = useState(false);
  const [editableTimings, setEditableTimings] = useState<EditableTimingRow[]>([]);
  const [savingTimings, setSavingTimings] = useState(false);

  const [classrooms, setClassrooms] = useState<string[]>([]);
  const [isClassroomsDialogOpen, setIsClassroomsDialogOpen] = useState(false);
  const [editableClassrooms, setEditableClassrooms] = useState<CollegeClassroom[]>([]);
  const [newClassroomName, setNewClassroomName] = useState('');
  const [newClassroomRoomNumber, setNewClassroomRoomNumber] = useState('');
  const [editingClassroomId, setEditingClassroomId] = useState<string | null>(null);
  const [editingClassroomName, setEditingClassroomName] = useState('');
  const [editingClassroomRoomNumber, setEditingClassroomRoomNumber] = useState('');
  const [savingClassrooms, setSavingClassrooms] = useState(false);

  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  const [isAddDialogOpen, setIsAddDialogOpen] = useState(false);
  const [isImportDialogOpen, setIsImportDialogOpen] = useState(false);
  const [importedRows, setImportedRows] = useState<ParsedImportSession[]>([]);
  const [importMissingColumns, setImportMissingColumns] = useState<string[]>([]);
  const [importDuplicateWarnings, setImportDuplicateWarnings] = useState<string[]>([]);
  const [importing, setImporting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [selectedSlot, setSelectedSlot] = useState<TimeSlot | null>(null);
  const [loading, setLoading] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [timetableSlots, setTimetableSlots] = useState<TimeSlot[]>([]);

  useEffect(() => {
    if (courseOptions.length > 0 && !courseOptions.includes(selectedCourse)) {
      setSelectedCourse(courseOptions[0]);
      const sems = getCourseSemesters(courseOptions[0]);
      if (sems.length > 0) setSelectedYear(sems[0]);
    }
  }, [courseOptions, selectedCourse]);
  const [teachers, setTeachers] = useState<string[]>([]);
  const [teacherDirectory, setTeacherDirectory] = useState<EmployeeDirectoryEntry[]>([]);
  const [courseSubjects, setCourseSubjects] = useState<string[]>([]);
  const [subjectSearch, setSubjectSearch] = useState('');
  const [subjectDropdownOpen, setSubjectDropdownOpen] = useState(false);
  const [addingSubject, setAddingSubject] = useState(false);
  const subjectDropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (subjectDropdownRef.current && !subjectDropdownRef.current.contains(e.target as Node)) {
        setSubjectDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const [newSlot, setNewSlot] = useState({
    day: 'Monday',
    sessionType: 'theory',
    timingId: DEFAULT_COMMON_CLASS_TIMINGS[0].id,
    subject: '',
    teacher: '',
    roomLab: '',
    customRoom: '',
  });

  const loadClassrooms = useCallback(async (force = false) => {
    const names = await classroomConfigService.getClassroomNames(force);
    setClassrooms(names);
    setNewSlot((prev) => ({
      ...prev,
      roomLab: prev.roomLab && names.includes(prev.roomLab) ? prev.roomLab : (names[0] || ''),
    }));
  }, []);

  useEffect(() => {
    void loadClassrooms();
    const handler = () => { void loadClassrooms(true); };
    window.addEventListener('college_classrooms_updated', handler);
    return () => window.removeEventListener('college_classrooms_updated', handler);
  }, [loadClassrooms]);

  // Load institution-wide common class timings
  const loadCommonTimings = useCallback(async (force = false) => {
    const timings = await timetableTimingService.getClassTimings(force);
    setCommonTimings(timings);
    if (timings.length > 0) {
      setNewSlot(prev => ({
        ...prev,
        timingId: timings.some(t => t.id === prev.timingId) ? prev.timingId : timings[0].id,
      }));
    }
  }, []);

  useEffect(() => {
    loadCommonTimings();
    const handler = () => { void loadCommonTimings(true); };
    window.addEventListener('timetable_timings_updated', handler);
    return () => window.removeEventListener('timetable_timings_updated', handler);
  }, [loadCommonTimings]);

  const loadSaturdaySourceDay = useCallback(async (force = false) => {
    if (typeof timetableTimingService?.getSaturdaySourceDay !== 'function') return;
    const source = await timetableTimingService.getSaturdaySourceDay(force);
    setSaturdaySourceDay(source);
  }, []);

  useEffect(() => {
    void loadSaturdaySourceDay();
    const handler = () => { void loadSaturdaySourceDay(true); };
    window.addEventListener('timetable_saturday_source_updated', handler);
    return () => window.removeEventListener('timetable_saturday_source_updated', handler);
  }, [loadSaturdaySourceDay]);

  const handleSaturdaySourceChange = async (weekday: WeekdayMondayToFriday) => {
    const previous = saturdaySourceDay;
    setSaturdaySourceDay(weekday);
    if (typeof timetableTimingService?.saveSaturdaySourceDay !== 'function') return;
    setSavingSaturdaySource(true);
    try {
      const res = await timetableTimingService.saveSaturdaySourceDay(weekday);
      if (!res.success) {
        setSaturdaySourceDay(previous);
        toast({
          title: 'Failed to Update Saturday Schedule',
          description: res.error || 'Could not save Saturday weekday mapping.',
          variant: 'destructive',
        });
        return;
      }
      toast({
        title: 'Saturday Schedule Updated',
        description: `Saturday now reuses ${weekday}'s timetable without creating duplicate entries.`,
      });
    } finally {
      setSavingSaturdaySource(false);
    }
  };

  // Load Admin-assigned subjects for the selected course
  useEffect(() => {
    let active = true;
    const loadCourseSubjects = () => {
      if (!selectedCourse) {
        if (active) setCourseSubjects([]);
        return;
      }
      departmentSubjectsService
        .getSubjectsForCourse(selectedCourse, selectedYear)
        .then((list) => {
          if (!active) return;
          setCourseSubjects(list);
          setNewSlot((prev) => {
            if (!prev.subject) return prev;
            const match = list.find((s) => s.toLowerCase() === prev.subject.trim().toLowerCase());
            return match ? { ...prev, subject: match } : { ...prev, subject: '' };
          });
        })
        .catch(() => {
          if (active) setCourseSubjects([]);
        });
    };
    loadCourseSubjects();
    window.addEventListener('department_subjects_updated', loadCourseSubjects);
    return () => {
      active = false;
      window.removeEventListener('department_subjects_updated', loadCourseSubjects);
    };
  }, [selectedCourse, selectedYear]);

  const refreshCourseSubjects = useCallback(() => {
    if (!selectedCourse) return;
    void departmentSubjectsService
      .getSubjectsForCourse(selectedCourse, selectedYear)
      .then(setCourseSubjects)
      .catch(() => undefined);
  }, [selectedCourse, selectedYear]);

  useRealtimeSubscription({
    table: 'app_settings',
    onChange: refreshCourseSubjects,
    onReconnect: refreshCourseSubjects,
  });

  // Load faculty list with unique Employee IDs
  useEffect(() => {
    async function loadTeachers() {
      try {
        const directory = await fetchEmployeeDirectory({ roles: ['teacher', 'hod', 'principal'] });
        setTeacherDirectory(directory);
        const teacherNames = directory.map(d => d.name).filter(Boolean);
        if (teacherNames.length > 0) {
          setTeachers(teacherNames);
          setNewSlot(prev => ({ ...prev, teacher: prev.teacher || teacherNames[0] }));
        }
      } catch (err) {
        console.warn('Teacher load warning:', err);
      }
    }
    loadTeachers();
  }, []);

  const loadTimetable = useCallback(async () => {
    if (!selectedCourse) return;
    setLoading(true);
    try {
      const data = await db.getTimetables({ courseName: selectedCourse, yearSemester: selectedYear });
      if (data && data.length > 0) {
        const mapped: TimeSlot[] = data.map(d => ({
          id: d.id,
          courseName: d.course_name || selectedCourse,
          yearSemester: d.year_semester || selectedYear,
          roomLab: d.room_lab || d.room,
          classroom: d.room_lab || d.room,
          sessionType: d.session_type || 'theory',
          startTime: d.start_time.slice(0, 5),
          endTime: d.end_time.slice(0, 5),
          subject: d.subject,
          teacher: d.teacher_name,
          room: d.room_lab || d.room,
          day: d.day_of_week,
        }));
        setTimetableSlots(mapped);
      } else {
        setTimetableSlots([]);
      }
    } catch (err) {
      console.error('Failed to load timetables:', err);
    } finally {
      setLoading(false);
    }
  }, [selectedCourse, selectedYear]);

  useEffect(() => {
    loadTimetable();
  }, [loadTimetable]);

  useRealtimeSubscription({ table: 'timetables', onChange: loadTimetable, onReconnect: loadTimetable });
  useRealtimeSubscription({
    table: 'app_settings',
    onChange: () => {
      void loadCommonTimings(true);
      void loadClassrooms(true);
    },
    onReconnect: () => {
      void loadCommonTimings(true);
      void loadClassrooms(true);
    },
  });
  useRealtimeSubscription({
    table: 'exam_rooms',
    onChange: () => { void loadClassrooms(true); },
    onReconnect: () => { void loadClassrooms(true); },
  });

  // Open Admin-only Common Class Timings Editor
  const handleOpenTimingsDialog = () => {
    if (!isAdmin) return;
    setEditableTimings(commonTimings.map(toEditableRow));
    setIsTimingsDialogOpen(true);
  };

  const handleAddTimingRow = () => {
    const periodCount = editableTimings.filter(r => r.kind === 'period').length + 1;
    setEditableTimings(prev => [
      ...prev,
      {
        id: `p-${Date.now()}`,
        label: `Period ${periodCount}`,
        kind: 'period',
        oldStart: '',
        oldEnd: '',
        startHour: '9',
        startMinute: '00',
        startPeriod: 'AM',
        endHour: '10',
        endMinute: '00',
        endPeriod: 'AM',
      },
    ]);
  };

  const handleRemoveTimingRow = (id: string) => {
    setEditableTimings(prev => prev.filter(r => r.id !== id));
  };

  const handleSaveCommonTimings = async () => {
    if (!isAdmin) return;
    if (editableTimings.length === 0) {
      toast({ title: 'At least one period required', variant: 'destructive' });
      return;
    }

    const nextTimings: CommonClassTiming[] = [];
    const changedPairs: Array<{ oldStart: string; oldEnd: string; newStart: string; newEnd: string }> = [];

    for (const row of editableTimings) {
      const start24 = from12HourParts(row.startHour, row.startMinute, row.startPeriod);
      const end24 = from12HourParts(row.endHour, row.endMinute, row.endPeriod);
      const sNum = parseInt(start24.replace(':', ''), 10);
      const eNum = parseInt(end24.replace(':', ''), 10);

      if (sNum >= eNum) {
        toast({
          title: 'Invalid Time Range',
          description: `${row.label || 'Period'}: Start time (${formatTime12h(start24)}) must be earlier than end time (${formatTime12h(end24)}).`,
          variant: 'destructive',
        });
        return;
      }

      nextTimings.push({
        id: row.id,
        label: row.label.trim() || 'Period',
        kind: row.kind || 'period',
        startTime: start24,
        endTime: end24,
      });

      if (row.oldStart && row.oldEnd && (row.oldStart !== start24 || row.oldEnd !== end24)) {
        changedPairs.push({
          oldStart: row.oldStart,
          oldEnd: row.oldEnd,
          newStart: start24,
          newEnd: end24,
        });
      }
    }

    setSavingTimings(true);
    const res = await timetableTimingService.saveClassTimings(nextTimings, changedPairs);
    setSavingTimings(false);

    if (!res.success) {
      toast({
        title: 'Could Not Save Class Timings',
        description: res.error || 'Only Administrators can update common class timings.',
        variant: 'destructive',
      });
      return;
    }

    setCommonTimings(nextTimings.sort((a, b) => a.startTime.localeCompare(b.startTime)));
    setIsTimingsDialogOpen(false);
    await loadTimetable();
    toast({
      title: 'Common Class Timings Updated',
      description: 'The updated timings now apply automatically to all classes and users.',
    });
  };

  const handleOpenClassroomsDialog = async () => {
    if (!isAdmin) return;
    const configured = await classroomConfigService.getConfiguredClassrooms(true);
    setEditableClassrooms(configured);
    setNewClassroomName('');
    setNewClassroomRoomNumber('');
    setEditingClassroomId(null);
    setEditingClassroomName('');
    setEditingClassroomRoomNumber('');
    setIsClassroomsDialogOpen(true);
  };

  const handleAddClassroomRow = () => {
    const trimmedName = newClassroomName.trim();
    const trimmedRoomNo = newClassroomRoomNumber.trim();
    if (!trimmedName) return;
    if (editableClassrooms.some((r) => r.name.toLowerCase() === trimmedName.toLowerCase())) {
      toast({ title: 'Duplicate Classroom Name', description: `"${trimmedName}" already exists.`, variant: 'destructive' });
      return;
    }
    if (
      trimmedRoomNo &&
      editableClassrooms.some((r) => (r.roomNumber || '').trim().toLowerCase() === trimmedRoomNo.toLowerCase())
    ) {
      toast({ title: 'Duplicate Room Number', description: `Room number "${trimmedRoomNo}" already exists.`, variant: 'destructive' });
      return;
    }
    setEditableClassrooms((prev) => [
      ...prev,
      {
        id: `room-${Date.now()}`,
        name: trimmedName,
        roomNumber: trimmedRoomNo || undefined,
        active: true,
      },
    ]);
    setNewClassroomName('');
    setNewClassroomRoomNumber('');
  };

  const handleStartEditClassroom = (room: CollegeClassroom) => {
    setEditingClassroomId(room.id);
    setEditingClassroomName(room.name);
    setEditingClassroomRoomNumber(room.roomNumber || '');
  };

  const handleSaveEditClassroom = () => {
    if (!editingClassroomId) return;
    const trimmedName = editingClassroomName.trim();
    const trimmedRoomNo = editingClassroomRoomNumber.trim();
    if (!trimmedName) {
      toast({ title: 'Classroom Name Required', description: 'Please enter a classroom name.', variant: 'destructive' });
      return;
    }
    if (
      editableClassrooms.some(
        (r) => r.id !== editingClassroomId && r.name.toLowerCase() === trimmedName.toLowerCase()
      )
    ) {
      toast({ title: 'Duplicate Classroom Name', description: `"${trimmedName}" already exists.`, variant: 'destructive' });
      return;
    }
    if (
      trimmedRoomNo &&
      editableClassrooms.some(
        (r) =>
          r.id !== editingClassroomId &&
          (r.roomNumber || '').trim().toLowerCase() === trimmedRoomNo.toLowerCase()
      )
    ) {
      toast({ title: 'Duplicate Room Number', description: `Room number "${trimmedRoomNo}" already exists.`, variant: 'destructive' });
      return;
    }
    setEditableClassrooms((prev) =>
      prev.map((r) =>
        r.id === editingClassroomId
          ? { ...r, name: trimmedName, roomNumber: trimmedRoomNo || undefined }
          : r
      )
    );
    setEditingClassroomId(null);
    setEditingClassroomName('');
    setEditingClassroomRoomNumber('');
  };

  const handleCancelEditClassroom = () => {
    setEditingClassroomId(null);
    setEditingClassroomName('');
    setEditingClassroomRoomNumber('');
  };

  const handleRemoveClassroomRow = (id: string) => {
    if (editingClassroomId === id) {
      handleCancelEditClassroom();
    }
    setEditableClassrooms((prev) => prev.filter((r) => r.id !== id));
  };

  const handleSaveClassrooms = async () => {
    setSavingClassrooms(true);
    const res = await classroomConfigService.saveClassrooms(editableClassrooms);
    setSavingClassrooms(false);

    if (!res.success) {
      toast({
        title: 'Could Not Save Classrooms',
        description: res.error || 'Only Administrators can update college classrooms.',
        variant: 'destructive',
      });
      return;
    }

    await loadClassrooms(true);
    setIsClassroomsDialogOpen(false);
    toast({
      title: 'Classrooms Updated',
      description: 'Configured classrooms now appear in the Timetable Assignment dropdowns.',
    });
  };

  // Clash detection (messages formatted in 12-hour AM/PM)
  const checkConflict = async (
    day: string,
    startTime: string,
    endTime: string,
    teacher: string,
    roomLab: string,
    courseName: string,
    yearSemester: string,
    excludeId?: string
  ) => {
    try {
      const allSlots = await db.getTimetables();
      const startNum = parseInt(startTime.replace(':', ''), 10);
      const endNum = parseInt(endTime.replace(':', ''), 10);

      if (startNum >= endNum) {
        return 'Invalid Time Range: Start time must be earlier than End time.';
      }

      for (const slot of allSlots) {
        if (excludeId && slot.id === excludeId) continue;
        if (slot.day_of_week !== day) continue;

        const slotStartStr = slot.start_time.slice(0, 5);
        const slotEndStr = slot.end_time.slice(0, 5);
        const slotStart = parseInt(slotStartStr.replace(':', ''), 10);
        const slotEnd = parseInt(slotEndStr.replace(':', ''), 10);

        const hasOverlap = startNum < slotEnd && endNum > slotStart;
        if (!hasOverlap) continue;

        const slotRange12h = formatTimeRange12h(slotStartStr, slotEndStr);

        if (slot.teacher_name && slot.teacher_name.toLowerCase() === teacher.toLowerCase()) {
          return `Faculty Clash: "${teacher}" is already assigned to ${slot.course_name || slot.class_name} (${slot.year_semester || '1st Year'}) at ${slotRange12h} on ${day}.`;
        }

        const slotRoom = slot.room_lab || slot.room;
        if (slotRoom && slotRoom.toLowerCase() === roomLab.toLowerCase()) {
          return `Classroom Clash: "${roomLab}" is already occupied by ${slot.course_name || slot.class_name} (${slot.subject}) at ${slotRange12h} on ${day}.`;
        }

        const isSameCourse = (slot.course_name && slot.course_name === courseName) || (slot.class_name && slot.class_name.includes(courseName));
        const isSameYear = !slot.year_semester || slot.year_semester === yearSemester;
        if (isSameCourse && isSameYear) {
          return `Batch Conflict: ${courseName} (${yearSemester}) already has "${slot.subject}" scheduled at ${slotRange12h} on ${day}.`;
        }
      }
      return null;
    } catch {
      return null;
    }
  };

  const periodTimings = commonTimings.filter(t => t.kind === 'period');

  const handleAddPeriod = async () => {
    if (newSlot.day.trim().toLowerCase() === 'saturday') {
      toast({
        title: 'Saturday Reuses Weekday Timetable',
        description: 'Select Monday–Friday. Saturday automatically mirrors the configured weekday.',
        variant: 'destructive',
      });
      return;
    }

    const chosenTiming = periodTimings.find(t => t.id === newSlot.timingId) || periodTimings[0];
    if (!chosenTiming) {
      toast({ title: 'No Class Timing Selected', description: 'Please configure common class timings first.', variant: 'destructive' });
      return;
    }

    const finalRoom = (newSlot.customRoom.trim() || newSlot.roomLab).trim();
    const finalSubject = newSlot.subject.trim();
    if (!finalSubject) {
      toast({
        title: 'Subject Required',
        description: 'Please select an existing subject or add a new subject.',
        variant: 'destructive',
      });
      return;
    }

    const assignedTeacher = newSlot.teacher || teachers[0] || 'Faculty Instructor';

    try {
      // Ensure any newly typed subject is also persisted in Subject Management without duplicates
      const existingMatch = courseSubjects.find(
        (s) => s.trim().toLowerCase() === finalSubject.toLowerCase()
      );
      let resolvedSubject = existingMatch || finalSubject;
      if (!existingMatch) {
        const savedSubj = await departmentSubjectsService.addSubjectForCourse(
          selectedCourse,
          selectedYear,
          finalSubject
        );
        resolvedSubject = savedSubj.resolvedName;
        setCourseSubjects(savedSubj.subjects);
      }
      const conflictMsg = await checkConflict(
        newSlot.day,
        chosenTiming.startTime,
        chosenTiming.endTime,
        assignedTeacher,
        finalRoom,
        selectedCourse,
        selectedYear
      );
      if (conflictMsg) {
        toast({
          title: 'Schedule Conflict Detected',
          description: conflictMsg,
          variant: 'destructive',
        });
        return;
      }

      const matchedTeacher = teacherDirectory.find(
        (t) => t.name.trim().toLowerCase() === assignedTeacher.trim().toLowerCase()
      );
      const created = await db.addTimetableSlot({
        course_name: selectedCourse,
        year_semester: selectedYear,
        room_lab: finalRoom,
        session_type: newSlot.sessionType as any,
        class_name: `${selectedCourse} (${selectedYear})`,
        day_of_week: newSlot.day as any,
        start_time: `${chosenTiming.startTime}:00`,
        end_time: `${chosenTiming.endTime}:00`,
        subject: resolvedSubject,
        teacher_name: assignedTeacher,
        teacher_id: matchedTeacher?.id,
        room: finalRoom,
      });

      if (!created?.id) {
        throw new Error('Could not save timetable session to Supabase.');
      }

      const slotObj: TimeSlot = {
        id: created.id,
        courseName: selectedCourse,
        yearSemester: selectedYear,
        roomLab: finalRoom,
        classroom: finalRoom,
        sessionType: newSlot.sessionType,
        startTime: chosenTiming.startTime,
        endTime: chosenTiming.endTime,
        subject: resolvedSubject,
        teacher: assignedTeacher,
        room: finalRoom,
        day: newSlot.day,
      };

      setTimetableSlots(prev => [
        ...prev.filter(
          (s) =>
            s.id !== slotObj.id &&
            !(s.day.toLowerCase() === slotObj.day.toLowerCase() && s.startTime === slotObj.startTime)
        ),
        slotObj,
      ]);
      setIsAddDialogOpen(false);
      setNewSlot({
        day: 'Monday',
        sessionType: 'theory',
        timingId: commonTimings[0]?.id || '',
        subject: '',
        teacher: teachers[0] || '',
        roomLab: classrooms[0] || '',
        customRoom: '',
      });

      toast({
        title: 'Session Scheduled',
        description: `Added ${slotObj.subject} on ${newSlot.day} (${formatTimeRange12h(chosenTiming.startTime, chosenTiming.endTime)}).`,
      });
    } catch (err: any) {
      toast({
        title: 'Failed to Add Session',
        description: err.message,
        variant: 'destructive',
      });
    }
  };

  const handleEditSlot = (slot: BoxTimetableSlot) => {
    if (selectedDay.trim().toLowerCase() === 'saturday' || slot.day.trim().toLowerCase() === 'saturday') {
      toast({
        title: 'Saturday Timetable is Read-Only',
        description: `Edit ${saturdaySourceDay}'s timetable to update Saturday.`,
      });
      return;
    }
    const full = timetableSlots.find(s => s.id === slot.id);
    if (full) {
      setSelectedSlot({ ...full });
      setIsEditDialogOpen(true);
    }
  };

  const handleSaveSlot = async () => {
    if (!selectedSlot) return;

    try {
      const conflictMsg = await checkConflict(
        selectedSlot.day,
        selectedSlot.startTime,
        selectedSlot.endTime,
        selectedSlot.teacher,
        selectedSlot.roomLab,
        selectedSlot.courseName,
        selectedSlot.yearSemester,
        selectedSlot.id
      );
      if (conflictMsg) {
        toast({
          title: 'Schedule Conflict Detected',
          description: conflictMsg,
          variant: 'destructive',
        });
        return;
      }

      const matchedEditTeacher = teacherDirectory.find(
        (t) => t.name.trim().toLowerCase() === (selectedSlot.teacher || '').trim().toLowerCase()
      );
      await db.updateTimetableSlot(selectedSlot.id, {
        subject: selectedSlot.subject,
        teacher_name: selectedSlot.teacher,
        teacher_id: matchedEditTeacher?.id || null,
        room: selectedSlot.roomLab,
        room_lab: selectedSlot.roomLab,
        session_type: selectedSlot.sessionType as any,
        start_time: `${selectedSlot.startTime}:00`,
        end_time: `${selectedSlot.endTime}:00`,
      });

      setTimetableSlots(timetableSlots.map(s => (s.id === selectedSlot.id ? { ...selectedSlot, classroom: selectedSlot.roomLab } : s)));
      toast({
        title: 'Slot Updated',
        description: 'Timetable session details saved successfully in the database.',
      });
      setIsEditDialogOpen(false);
      setSelectedSlot(null);
    } catch (err: any) {
      toast({
        title: 'Failed to Update Session',
        description: err.message,
        variant: 'destructive',
      });
    }
  };

  const handleDeleteSlot = async (slotId: string) => {
    try {
      await db.deleteTimetableSlot(slotId);
      setTimetableSlots(timetableSlots.filter(s => s.id !== slotId));
      toast({
        title: 'Slot Deleted',
        description: 'Timetable session removed from schedule.',
      });
    } catch {
      setTimetableSlots(timetableSlots.filter(s => s.id !== slotId));
    }
  };

  const handlePublishTimetable = async () => {
    setPublishing(true);
    try {
      const profiles = await db.getAllProfiles();
      const recipients = profiles.filter(
        p =>
          (p.role === 'student' && p.department === selectedCourse) ||
          p.role === 'teacher' ||
          p.role === 'admin' ||
          p.role === 'principal'
      );

      for (const recipient of recipients.slice(0, 30)) {
        await db.createNotification({
          user_id: recipient.id,
          title: `Timetable Published: ${selectedCourse}`,
          message: `The weekly timetable schedule for ${selectedCourse} (${selectedYear}) has been published by Administration.`,
          type: 'info',
          priority: 'medium',
          is_read: false,
        });
      }

      toast({
        title: 'Timetable Published',
        description: `Official weekly schedule broadcasted to students and faculty of ${selectedCourse}.`,
      });
    } catch (err: any) {
      toast({
        title: 'Publish failed',
        description: err.message,
        variant: 'destructive',
      });
    } finally {
      setPublishing(false);
    }
  };

  const exportTimetable = () => {
    const headers = ['Period', 'Time', ...WEEKDAYS_MONDAY_TO_FRIDAY];
    const tableRows = commonTimings.map((row) => {
      const timeRange = formatTimeRange12h(row.startTime, row.endTime);
      if (row.kind === 'break' || row.kind === 'lunch') {
        return [
          escapeCSVCell(row.label),
          escapeCSVCell(timeRange),
          ...WEEKDAYS_MONDAY_TO_FRIDAY.map(() => escapeCSVCell(row.label)),
        ].join(',');
      }

      const dayCells = WEEKDAYS_MONDAY_TO_FRIDAY.map((day) => {
        const match = timetableSlots.find(
          (s) =>
            s.day.toLowerCase() === day.toLowerCase() &&
            s.startTime === row.startTime
        );
        if (!match) return escapeCSVCell('');
        return escapeCSVCell(`${match.subject} | ${match.roomLab} | ${match.teacher}`);
      });

      return [escapeCSVCell(row.label), escapeCSVCell(timeRange), ...dayCells].join(',');
    });

    const csvContent = [headers.map(escapeCSVCell).join(','), ...tableRows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${selectedCourse.replace(/[^a-zA-Z0-9]/g, '_')}_${selectedYear.replace(/[^a-zA-Z0-9]/g, '_')}_timetable.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast({
      title: 'Timetable Exported',
      description: `Downloaded ordered weekly timetable table CSV for ${selectedCourse} (${selectedYear}).`,
    });
  };

  const matchPeriodTiming = (labelOrTime: string): CommonClassTiming | undefined => {
    const clean = labelOrTime.trim().toLowerCase();
    if (!clean) return undefined;
    return periodTimings.find((t) => {
      const range12 = formatTimeRange12h(t.startTime, t.endTime).toLowerCase();
      const start12 = formatTime12h(t.startTime).toLowerCase();
      return (
        t.label.toLowerCase() === clean ||
        range12 === clean ||
        range12.startsWith(clean) ||
        start12 === clean ||
        t.startTime === clean
      );
    });
  };

  const handleImportFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (ev) => {
      const text = String(ev.target?.result || '');
      const matrix = parseCSVRows(text);
      if (matrix.length < 2) {
        toast({ title: 'Invalid File', description: 'CSV file is empty or missing rows.', variant: 'destructive' });
        return;
      }

      const headers = matrix[0].map((h) => h.toLowerCase().trim());
      const parsed: ParsedImportSession[] = [];
      const seenSlots = new Set<string>();
      const dupWarnings: string[] = [];

      // Format A: Weekly Grid Table (Period, Time, Monday, Tuesday, ...)
      const mondayIdx = headers.findIndex((h) => h === 'monday');
      if (mondayIdx !== -1) {
        const missing = findMissingRequiredColumns(matrix[0], [
          { label: 'Period', aliases: ['period'] },
          { label: 'Time', aliases: ['time'] },
          ...WEEKDAYS_MONDAY_TO_FRIDAY.map((d) => ({ label: d, aliases: [d.toLowerCase()] })),
        ]);
        setImportMissingColumns(missing);
        if (missing.length > 0) {
          setImportedRows([]);
          setImportDuplicateWarnings([]);
          toast({
            title: 'Missing Mandatory Columns',
            description: `Missing column(s): ${missing.join(', ')}`,
            variant: 'destructive',
          });
          return;
        }
        const dayColumns = WEEKDAYS_MONDAY_TO_FRIDAY.map((d) => ({
          day: d,
          idx: headers.findIndex((h) => h === d.toLowerCase()),
        })).filter((c) => c.idx !== -1);

        const periodCol = headers.findIndex((h) => h === 'period');
        const timeCol = headers.findIndex((h) => h === 'time');

        for (let r = 1; r < matrix.length; r++) {
          const row = matrix[r];
          const periodLabel = periodCol >= 0 ? row[periodCol] || '' : '';
          const timeLabel = timeCol >= 0 ? row[timeCol] || '' : '';
          const timing = matchPeriodTiming(periodLabel) || matchPeriodTiming(timeLabel);
          if (!timing) continue; // skips Break / Lunch Break rows

          for (const col of dayColumns) {
            const rawCell = (row[col.idx] || '').trim();
            if (!rawCell || rawCell.toLowerCase() === 'break' || rawCell.toLowerCase() === 'lunch break') continue;

            const parts = rawCell.split('|').map((p) => p.trim());
            const subject = parts[0] || '';
            if (!subject) continue;
            const classroom = parts[1] || classrooms[0] || '';
            const teacher = parts[2] || teachers[0] || 'Faculty Instructor';

            const exists = timetableSlots.some(
              (s) => s.day.toLowerCase() === col.day.toLowerCase() && s.startTime === timing.startTime
            );
            parsed.push({ day: col.day, timing, subject, classroom, teacher, isUpdate: exists });
          }
        }
      } else {
        // Format B: Row-wise CSV (Day, Time/Period, Subject, Classroom, Teacher)
        const missing = findMissingRequiredColumns(matrix[0], [
          { label: 'Day', aliases: ['day', 'day of week'] },
          { label: 'Time', aliases: ['time', 'period'] },
          { label: 'Subject', aliases: ['subject'] },
        ]);
        setImportMissingColumns(missing);
        if (missing.length > 0) {
          setImportedRows([]);
          setImportDuplicateWarnings([]);
          toast({
            title: 'Missing Mandatory Columns',
            description: `Missing column(s): ${missing.join(', ')}`,
            variant: 'destructive',
          });
          return;
        }
        const dayIdx = headers.findIndex((h) => h === 'day' || h === 'day of week');
        const timeIdx = headers.findIndex((h) => h === 'time' || h === 'period');
        const subjectIdx = headers.findIndex((h) => h === 'subject');
        const roomIdx = headers.findIndex((h) => h === 'classroom' || h === 'room' || h === 'room/lab');
        const teacherIdx = headers.findIndex((h) => h === 'teacher' || h === 'faculty');

        for (let r = 1; r < matrix.length; r++) {
          const row = matrix[r];
          const rawDay = (row[dayIdx] || '').trim();
          const matchedDay = WEEKDAYS_MONDAY_TO_FRIDAY.find((d) => d.toLowerCase() === rawDay.toLowerCase());
          const timing = matchPeriodTiming(row[timeIdx] || '');
          const subject = (row[subjectIdx] || '').trim();
          if (!matchedDay || !timing || !subject) continue;

          const classroom = (roomIdx >= 0 ? row[roomIdx] : '') || classrooms[0] || '';
          const teacher = (teacherIdx >= 0 ? row[teacherIdx] : '') || teachers[0] || 'Faculty Instructor';
          const exists = timetableSlots.some(
            (s) => s.day.toLowerCase() === matchedDay.toLowerCase() && s.startTime === timing.startTime
          );
          parsed.push({ day: matchedDay, timing, subject, classroom, teacher, isUpdate: exists });
        }
      }

      parsed.forEach((p) => {
        const key = `${p.day.toLowerCase()}__${p.timing.startTime}`;
        if (seenSlots.has(key)) {
          dupWarnings.push(`Duplicate slot for ${p.day} at ${p.timing.label} (${p.subject}).`);
        } else {
          seenSlots.add(key);
        }
      });
      setImportDuplicateWarnings(dupWarnings);

      if (parsed.length === 0) {
        toast({
          title: 'No Matching Sessions Found',
          description: 'Verify that Period/Time matches Admin timings and cells use "Subject | Classroom | Teacher".',
          variant: 'destructive',
        });
      }
      setImportedRows(parsed);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleConfirmImport = async () => {
    if (importedRows.length === 0) return;
    setImporting(true);
    let createdCount = 0;
    let updatedCount = 0;

    try {
      const existingAll = await db.getTimetables({ courseName: selectedCourse, yearSemester: selectedYear });

      for (const item of importedRows) {
        const existing = existingAll.find(
          (s) =>
            (s.day_of_week || '').toLowerCase() === item.day.toLowerCase() &&
            (s.start_time || '').slice(0, 5) === item.timing.startTime
        );

        const matchedImportTeacher = teacherDirectory.find(
          (t) => t.name.trim().toLowerCase() === (item.teacher || '').trim().toLowerCase()
        );
        if (existing) {
          await db.updateTimetableSlot(existing.id, {
            subject: item.subject,
            teacher_name: item.teacher,
            ...(matchedImportTeacher?.id ? { teacher_id: matchedImportTeacher.id } : {}),
            room: item.classroom,
            room_lab: item.classroom,
            start_time: `${item.timing.startTime}:00`,
            end_time: `${item.timing.endTime}:00`,
          });
          updatedCount++;
        } else {
          await db.addTimetableSlot({
            course_name: selectedCourse,
            year_semester: selectedYear,
            room_lab: item.classroom,
            session_type: 'theory',
            class_name: `${selectedCourse} (${selectedYear})`,
            day_of_week: item.day as any,
            start_time: `${item.timing.startTime}:00`,
            end_time: `${item.timing.endTime}:00`,
            subject: item.subject,
            teacher_name: item.teacher,
            teacher_id: matchedImportTeacher?.id,
            room: item.classroom,
          });
          createdCount++;
        }
      }

      await loadTimetable();
      setIsImportDialogOpen(false);
      setImportedRows([]);
      toast({
        title: 'Timetable Imported Successfully',
        description: `Created ${createdCount} new session(s) and updated ${updatedCount} existing session(s) for ${selectedCourse} (${selectedYear}).`,
      });
    } catch (err: any) {
      toast({
        title: 'Import Failed',
        description: err?.message || 'Could not import timetable entries.',
        variant: 'destructive',
      });
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto space-y-6 pb-10">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-4">
        <div>
          <div className="flex items-center space-x-2">
            <Calendar className="w-6 h-6 text-primary" />
            <h1 className="text-2xl font-bold tracking-tight">College Timetable Management</h1>
          </div>
          <p className="text-sm text-muted-foreground mt-1 flex items-center gap-2">
            <span>Recurring weekly schedule (Monday – Friday • Saturday reuses selected weekday) • Common class timings</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isAdmin && (
            <>
              <Button variant="outline" size="sm" onClick={handleOpenTimingsDialog} className="border-blue-300 text-blue-700 hover:bg-blue-50">
                <Sliders className="w-4 h-4 mr-2" />
                Manage Class Timings
              </Button>
              <Button variant="outline" size="sm" onClick={handleOpenClassroomsDialog} className="border-blue-300 text-blue-700 hover:bg-blue-50">
                <Building2 className="w-4 h-4 mr-2" />
                Set Classroom
              </Button>
            </>
          )}
          <Button variant="outline" size="sm" onClick={handlePublishTimetable} disabled={publishing}>
            {publishing ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <Calendar className="w-4 h-4 mr-2" />}
            Publish Schedule
          </Button>
          <Dialog open={isAddDialogOpen} onOpenChange={setIsAddDialogOpen}>
            <DialogTrigger asChild>
              <Button size="sm">
                <Plus className="w-4 h-4 mr-2" />
                Add Session
              </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-lg">
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <Calendar className="w-5 h-5 text-primary" />
                  Add Timetable Session
                </DialogTitle>
                <DialogDescription>
                  Assign subject, teacher, and classroom to a common class timing slot.
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-4 py-2">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label className="text-xs font-semibold">Course</Label>
                    <Select value={selectedCourse} onValueChange={handleCourseChange}>
                      <SelectTrigger className="mt-1 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {courseOptions.map(course => (
                          <SelectItem key={course} value={course} className="text-xs">
                            {course}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label className="text-xs font-semibold">Year / Semester</Label>
                    <Select value={selectedYear} onValueChange={setSelectedYear}>
                      <SelectTrigger className="mt-1 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {availableSemesters.map(yr => (
                          <SelectItem key={yr} value={yr} className="text-xs">
                            {yr}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label className="text-xs font-semibold">Day of Week (Repeats Weekly)</Label>
                    <Select value={newSlot.day} onValueChange={(v) => setNewSlot({ ...newSlot, day: v })}>
                      <SelectTrigger className="mt-1 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {WEEKDAYS_MONDAY_TO_FRIDAY.map(d => (
                          <SelectItem key={d} value={d} className="text-xs">{d}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label className="text-xs font-semibold">Session Type</Label>
                    <Select value={newSlot.sessionType} onValueChange={(v) => setNewSlot({ ...newSlot, sessionType: v })}>
                      <SelectTrigger className="mt-1 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {SESSION_TYPES.map(st => (
                          <SelectItem key={st.id} value={st.id} className="text-xs">
                            {st.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div>
                  <Label className="text-xs font-semibold flex items-center justify-between">
                    <span>Class Timing (Common Institutional Slot)</span>
                    {!isAdmin && (
                      <span className="text-[10px] text-muted-foreground inline-flex items-center gap-1">
                        <Lock className="w-3 h-3" /> Set by Admin
                      </span>
                    )}
                  </Label>
                  <Select value={newSlot.timingId} onValueChange={(v) => setNewSlot({ ...newSlot, timingId: v })}>
                    <SelectTrigger className="mt-1 text-xs">
                      <SelectValue placeholder="Select class timing" />
                    </SelectTrigger>
                    <SelectContent>
                      {periodTimings.map(t => (
                        <SelectItem key={t.id} value={t.id} className="text-xs">
                          {t.label}: {formatTimeRange12h(t.startTime, t.endTime)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="relative" ref={subjectDropdownRef}>
                  <Label className="text-xs font-semibold">Subject *</Label>
                  <button
                    type="button"
                    onClick={() => setSubjectDropdownOpen((prev) => !prev)}
                    aria-expanded={subjectDropdownOpen}
                    aria-haspopup="listbox"
                    className="mt-1 w-full h-9 px-3 rounded-md border border-input bg-background text-xs flex items-center justify-between gap-2 text-left hover:border-slate-400 focus:outline-none focus:ring-2 focus:ring-ring"
                  >
                    <span className={newSlot.subject ? 'text-foreground font-medium truncate' : 'text-muted-foreground truncate'}>
                      {newSlot.subject || 'Search or select subject...'}
                    </span>
                    <ChevronDown className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                  </button>

                  {subjectDropdownOpen && (
                    <div className="absolute left-0 right-0 mt-1 bg-white border border-slate-200 rounded-xl shadow-lg z-50 overflow-hidden">
                      <div className="p-2 border-b border-slate-100 flex items-center gap-2">
                        <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <Input
                          value={subjectSearch}
                          onChange={(e) => setSubjectSearch(e.target.value)}
                          placeholder="Search existing or type new subject..."
                          aria-label="Search or add subject"
                          className="h-7 text-xs border-0 shadow-none focus-visible:ring-0 px-1"
                          autoFocus
                        />
                      </div>

                      <div role="listbox" className="max-h-48 overflow-y-auto p-1 space-y-0.5">
                        {(() => {
                          const q = subjectSearch.trim().toLowerCase();
                          const filtered = q
                            ? courseSubjects.filter((s) => s.toLowerCase().includes(q))
                            : courseSubjects;
                          const exactMatch = courseSubjects.find(
                            (s) => s.trim().toLowerCase() === q
                          );

                          return (
                            <>
                              {filtered.map((subj) => {
                                const isSelected = newSlot.subject === subj;
                                return (
                                  <button
                                    key={subj}
                                    type="button"
                                    role="option"
                                    aria-selected={isSelected}
                                    onClick={() => {
                                      setNewSlot({ ...newSlot, subject: subj });
                                      setSubjectDropdownOpen(false);
                                      setSubjectSearch('');
                                    }}
                                    className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-xs text-left transition-colors ${
                                      isSelected
                                        ? 'bg-blue-50 text-blue-700 font-semibold'
                                        : 'text-slate-700 hover:bg-slate-100'
                                    }`}
                                  >
                                    <span className="truncate">{subj}</span>
                                    {isSelected && <Check className="w-3.5 h-3.5 text-blue-600 shrink-0" />}
                                  </button>
                                );
                              })}

                              {filtered.length === 0 && !q && (
                                <div className="px-3 py-3 text-center text-[11px] text-slate-500">
                                  No subjects saved yet for {selectedCourse} ({selectedYear}). Type above to add one.
                                </div>
                              )}

                              {q && exactMatch && (
                                <div className="px-2.5 py-1.5 text-[11px] text-amber-700 bg-amber-50 rounded-lg">
                                  &ldquo;{exactMatch}&rdquo; already exists (duplicates prevented).
                                </div>
                              )}

                              {q && !exactMatch && (
                                <button
                                  type="button"
                                  disabled={addingSubject}
                                  onClick={async () => {
                                    const trimmed = subjectSearch.trim();
                                    if (!trimmed) return;
                                    setAddingSubject(true);
                                    try {
                                      const res = await departmentSubjectsService.addSubjectForCourse(
                                        selectedCourse,
                                        selectedYear,
                                        trimmed
                                      );
                                      setCourseSubjects(res.subjects);
                                      setNewSlot({ ...newSlot, subject: res.resolvedName });
                                      setSubjectDropdownOpen(false);
                                      setSubjectSearch('');
                                      toast({
                                        title: res.duplicate ? 'Existing Subject Selected' : 'Subject Saved',
                                        description: res.duplicate
                                          ? `"${res.resolvedName}" already exists in Subject Management.`
                                          : `Added "${res.resolvedName}" to ${selectedCourse} (${selectedYear}).`,
                                      });
                                    } catch (err: any) {
                                      toast({
                                        title: 'Failed to Add Subject',
                                        description: err?.message || 'Unable to save new subject.',
                                        variant: 'destructive',
                                      });
                                    } finally {
                                      setAddingSubject(false);
                                    }
                                  }}
                                  className="w-full flex items-center gap-1.5 px-2.5 py-2 rounded-lg text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 transition-colors"
                                >
                                  {addingSubject ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                                  ) : (
                                    <Plus className="w-3.5 h-3.5 shrink-0" />
                                  )}
                                  <span className="truncate">Add &ldquo;{subjectSearch.trim()}&rdquo; as new subject</span>
                                </button>
                              )}
                            </>
                          );
                        })()}
                      </div>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label className="text-xs font-semibold">Teacher *</Label>
                    <Select value={newSlot.teacher} onValueChange={(v) => setNewSlot({ ...newSlot, teacher: v })}>
                      <SelectTrigger className="mt-1 text-xs">
                        <SelectValue placeholder="Assign teacher" />
                      </SelectTrigger>
                      <SelectContent>
                        {teacherDirectory.length === 0 ? (
                          <SelectItem value="unassigned" disabled className="text-xs text-muted-foreground">
                            No faculty registered yet in database
                          </SelectItem>
                        ) : (
                          teacherDirectory.map(t => (
                            <SelectItem key={t.id} value={t.name} className="text-xs">
                              {formatEmployeeLabel(t.employeeId, t.name)}
                            </SelectItem>
                          ))
                        )}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label className="text-xs font-semibold">Classroom *</Label>
                    <Select value={newSlot.roomLab} onValueChange={(v) => setNewSlot({ ...newSlot, roomLab: v })}>
                      <SelectTrigger className="mt-1 text-xs">
                        <SelectValue placeholder={classrooms.length === 0 ? 'No classrooms configured' : 'Select classroom'} />
                      </SelectTrigger>
                      <SelectContent>
                        {classrooms.length === 0 ? (
                          <SelectItem value="__no_classrooms__" disabled className="text-xs text-muted-foreground">
                            No classrooms configured by Admin
                          </SelectItem>
                        ) : (
                          classrooms.map(r => (
                            <SelectItem key={r} value={r} className="text-xs">{r}</SelectItem>
                          ))
                        )}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div>
                  <Label className="text-xs text-muted-foreground">Custom Classroom Identifier (Optional)</Label>
                  <Input
                    value={newSlot.customRoom}
                    onChange={(e) => setNewSlot({ ...newSlot, customRoom: e.target.value })}
                    placeholder="e.g. Lecture Hall 305 / Ward B3"
                    className="mt-1 text-xs"
                  />
                </div>

                <Button className="w-full mt-2" onClick={handleAddPeriod}>
                  Save Session to Weekly Timetable
                </Button>
              </div>
            </DialogContent>
          </Dialog>
          <Button variant="outline" size="sm" onClick={exportTimetable}>
            <Download className="w-4 h-4 mr-2" />
            Export CSV
          </Button>
          <Button variant="outline" size="sm" onClick={() => { setImportedRows([]); setIsImportDialogOpen(true); }}>
            <Upload className="w-4 h-4 mr-2" />
            Import File
          </Button>
        </div>
      </div>

      {/* Course & Year Filters */}
      <Card className="shadow-2xs border">
        <CardContent className="p-4">
          <div className="flex flex-col md:flex-row gap-4 items-stretch md:items-center justify-between">
            <div className="flex-1 space-y-1">
              <Label className="text-xs font-semibold text-muted-foreground">SELECT CLASS / COURSE PROGRAM</Label>
              <Select value={selectedCourse} onValueChange={handleCourseChange}>
                <SelectTrigger className="w-full font-medium text-sm">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {courseOptions.map(course => (
                    <SelectItem key={course} value={course} className="text-sm">
                      {course}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="w-full md:w-64 space-y-1">
              <Label className="text-xs font-semibold text-muted-foreground">YEAR / SEMESTER</Label>
              <Select value={selectedYear} onValueChange={setSelectedYear}>
                <SelectTrigger className="w-full font-medium text-sm">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {availableSemesters.map(yr => (
                    <SelectItem key={yr} value={yr} className="text-sm">
                      {yr}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="w-full md:w-56 space-y-1">
              <Label className="text-xs font-semibold text-muted-foreground">SATURDAY REUSES WEEKDAY</Label>
              <Select
                value={saturdaySourceDay}
                onValueChange={(v) => void handleSaturdaySourceChange(v as WeekdayMondayToFriday)}
                disabled={savingSaturdaySource}
              >
                <SelectTrigger className="w-full font-medium text-sm" aria-label="Saturday Timetable Weekday">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {WEEKDAYS_MONDAY_TO_FRIDAY.map(day => (
                    <SelectItem key={day} value={day} className="text-sm">
                      {day}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Weekly Box-Style Table (Monday to Friday + Saturday Weekday Reuse) */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <GraduationCap className="w-5 h-5 text-primary" />
            <h2 className="text-base font-bold text-foreground">
              {selectedCourse} — {selectedYear}
            </h2>
          </div>
          <span className="text-xs text-muted-foreground">
            {timetableSlots.length} Scheduled {timetableSlots.length === 1 ? 'Session' : 'Sessions'}
          </span>
        </div>

        {loading ? (
          <div className="flex justify-center items-center py-16 border rounded-xl bg-card">
            <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
          </div>
        ) : (
          <WeeklyTimetableBoxTable
            slots={timetableSlots}
            timings={commonTimings}
            selectedDay={selectedDay}
            onSelectedDayChange={setSelectedDay}
            saturdaySourceDay={saturdaySourceDay}
            editable={true}
            onEditSlot={handleEditSlot}
            onDeleteSlot={handleDeleteSlot}
            onAddSlotAt={(day, timing) => {
              if (selectedDay.trim().toLowerCase() === 'saturday' || day.trim().toLowerCase() === 'saturday') {
                return;
              }
              setNewSlot(prev => ({
                ...prev,
                day,
                timingId: timing.id,
              }));
              setIsAddDialogOpen(true);
            }}
          />
        )}
      </div>

      {/* ADMIN-ONLY DIALOG: MANAGE COMMON CLASS TIMINGS (12-HOUR AM/PM) */}
      {isAdmin && (
        <Dialog open={isTimingsDialogOpen} onOpenChange={setIsTimingsDialogOpen}>
          <DialogContent className="sm:max-w-2xl max-h-[85vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Sliders className="w-5 h-5 text-blue-600" />
                Manage Common Class Timings (Admin Only)
              </DialogTitle>
              <DialogDescription>
                Set period timings in 12-hour AM/PM format. Changes apply automatically across all classes and user portals.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-3 py-2">
              {editableTimings.map((row, idx) => (
                <div key={row.id} className="p-3 rounded-xl border bg-slate-50/70 dark:bg-slate-900/50 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Badge
                        variant="outline"
                        className={`text-[10px] uppercase font-bold ${
                          row.kind === 'lunch'
                            ? 'bg-amber-50 text-amber-700 border-amber-200'
                            : row.kind === 'break'
                            ? 'bg-blue-50 text-blue-700 border-blue-200'
                            : 'bg-white text-slate-700 border-slate-200'
                        }`}
                      >
                        {row.kind === 'lunch' ? 'Lunch' : row.kind === 'break' ? 'Break' : 'Period'}
                      </Badge>
                      <Input
                        value={row.label}
                        onChange={(e) =>
                          setEditableTimings(prev =>
                            prev.map((r, i) => (i === idx ? { ...r, label: e.target.value } : r))
                          )
                        }
                        placeholder={`Period ${idx + 1}`}
                        className="h-8 text-xs font-semibold max-w-[180px]"
                      />
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => handleRemoveTimingRow(row.id)}
                      className="h-7 w-7 p-0 text-slate-400 hover:text-destructive"
                      title="Remove Period"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    {/* Start Time 12h Picker */}
                    <div className="space-y-1">
                      <Label className="text-[11px] text-muted-foreground">Start Time (AM/PM)</Label>
                      <div className="flex items-center gap-1.5">
                        <Select
                          value={row.startHour}
                          onValueChange={(v) =>
                            setEditableTimings(prev => prev.map((r, i) => (i === idx ? { ...r, startHour: v } : r)))
                          }
                        >
                          <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                          <SelectContent>{HOURS_12.map(h => <SelectItem key={h} value={h} className="text-xs">{h}</SelectItem>)}</SelectContent>
                        </Select>
                        <span>:</span>
                        <Select
                          value={row.startMinute}
                          onValueChange={(v) =>
                            setEditableTimings(prev => prev.map((r, i) => (i === idx ? { ...r, startMinute: v } : r)))
                          }
                        >
                          <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                          <SelectContent>{MINUTES_LIST.map(m => <SelectItem key={m} value={m} className="text-xs">{m}</SelectItem>)}</SelectContent>
                        </Select>
                        <Select
                          value={row.startPeriod}
                          onValueChange={(v: 'AM' | 'PM') =>
                            setEditableTimings(prev => prev.map((r, i) => (i === idx ? { ...r, startPeriod: v } : r)))
                          }
                        >
                          <SelectTrigger className="h-8 text-xs w-20"><SelectValue /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="AM" className="text-xs">AM</SelectItem>
                            <SelectItem value="PM" className="text-xs">PM</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>

                    {/* End Time 12h Picker */}
                    <div className="space-y-1">
                      <Label className="text-[11px] text-muted-foreground">End Time (AM/PM)</Label>
                      <div className="flex items-center gap-1.5">
                        <Select
                          value={row.endHour}
                          onValueChange={(v) =>
                            setEditableTimings(prev => prev.map((r, i) => (i === idx ? { ...r, endHour: v } : r)))
                          }
                        >
                          <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                          <SelectContent>{HOURS_12.map(h => <SelectItem key={h} value={h} className="text-xs">{h}</SelectItem>)}</SelectContent>
                        </Select>
                        <span>:</span>
                        <Select
                          value={row.endMinute}
                          onValueChange={(v) =>
                            setEditableTimings(prev => prev.map((r, i) => (i === idx ? { ...r, endMinute: v } : r)))
                          }
                        >
                          <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                          <SelectContent>{MINUTES_LIST.map(m => <SelectItem key={m} value={m} className="text-xs">{m}</SelectItem>)}</SelectContent>
                        </Select>
                        <Select
                          value={row.endPeriod}
                          onValueChange={(v: 'AM' | 'PM') =>
                            setEditableTimings(prev => prev.map((r, i) => (i === idx ? { ...r, endPeriod: v } : r)))
                          }
                        >
                          <SelectTrigger className="h-8 text-xs w-20"><SelectValue /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="AM" className="text-xs">AM</SelectItem>
                            <SelectItem value="PM" className="text-xs">PM</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                  </div>
                </div>
              ))}

              <Button variant="outline" size="sm" onClick={handleAddTimingRow} className="w-full text-xs">
                <Plus className="w-3.5 h-3.5 mr-1.5" /> Add Another Period Slot
              </Button>

              <div className="flex justify-end gap-2 pt-3 border-t">
                <Button variant="outline" size="sm" onClick={() => setIsTimingsDialogOpen(false)}>
                  Cancel
                </Button>
                <Button size="sm" onClick={handleSaveCommonTimings} disabled={savingTimings}>
                  {savingTimings && <Loader2 className="w-3.5 h-3.5 animate-spin mr-1.5" />}
                  Apply Timings to All Classes
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      )}

      {/* ADMIN-ONLY: MANAGE COLLEGE CLASSROOMS DIALOG */}
      {isAdmin && (
        <Dialog open={isClassroomsDialogOpen} onOpenChange={setIsClassroomsDialogOpen}>
          <DialogContent className="sm:max-w-lg max-h-[85vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Building2 className="w-5 h-5 text-primary" />
                Set Classroom
              </DialogTitle>
              <DialogDescription>
                Add, edit, or remove college classrooms and room numbers. Saved classrooms immediately appear in the Timetable Classroom dropdown.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 py-2">
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                <div className="sm:col-span-6 space-y-1">
                  <Label htmlFor="new-classroom-name" className="text-xs font-medium">
                    Classroom Name *
                  </Label>
                  <Input
                    id="new-classroom-name"
                    value={newClassroomName}
                    onChange={(e) => setNewClassroomName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddClassroomRow();
                      }
                    }}
                    placeholder="e.g. Lecture Hall"
                    className="text-xs h-9"
                  />
                </div>
                <div className="sm:col-span-4 space-y-1">
                  <Label htmlFor="new-classroom-room-number" className="text-xs font-medium">
                    Room Number
                  </Label>
                  <Input
                    id="new-classroom-room-number"
                    value={newClassroomRoomNumber}
                    onChange={(e) => setNewClassroomRoomNumber(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddClassroomRow();
                      }
                    }}
                    placeholder="e.g. 101"
                    className="text-xs h-9"
                  />
                </div>
                <div className="sm:col-span-2">
                  <Button type="button" size="sm" className="w-full h-9" onClick={handleAddClassroomRow} disabled={!newClassroomName.trim()}>
                    <Plus className="w-3.5 h-3.5 mr-1" /> Add
                  </Button>
                </div>
              </div>

              {editableClassrooms.length === 0 ? (
                <p className="text-xs text-muted-foreground text-center py-6 border rounded-lg bg-muted/20">
                  No classrooms configured yet. Add your college classrooms above.
                </p>
              ) : (
                <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                  {editableClassrooms.map((room) => {
                    const isEditing = editingClassroomId === room.id;
                    return (
                      <div key={room.id} className="flex items-center justify-between gap-2 px-3 py-2 border rounded-lg bg-muted/20">
                        {isEditing ? (
                          <div className="flex-1 flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                            <Input
                              id={`edit-classroom-name-${room.id}`}
                              aria-label="Edit Classroom Name"
                              value={editingClassroomName}
                              onChange={(e) => setEditingClassroomName(e.target.value)}
                              placeholder="Classroom Name"
                              className="text-xs h-8 flex-1"
                            />
                            <Input
                              id={`edit-classroom-room-${room.id}`}
                              aria-label="Edit Room Number"
                              value={editingClassroomRoomNumber}
                              onChange={(e) => setEditingClassroomRoomNumber(e.target.value)}
                              placeholder="Room No."
                              className="text-xs h-8 sm:w-28"
                            />
                            <div className="flex items-center gap-1 justify-end">
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className="h-7 w-7 text-emerald-600 hover:text-emerald-700"
                                onClick={handleSaveEditClassroom}
                                title="Save changes"
                              >
                                <Check className="w-3.5 h-3.5" />
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className="h-7 w-7 text-muted-foreground"
                                onClick={handleCancelEditClassroom}
                                title="Cancel edit"
                              >
                                <X className="w-3.5 h-3.5" />
                              </Button>
                            </div>
                          </div>
                        ) : (
                          <>
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="text-xs font-medium truncate">{room.name}</span>
                              {room.roomNumber && (
                                <Badge variant="secondary" className="text-[11px] font-normal shrink-0">
                                  Room {room.roomNumber}
                                </Badge>
                              )}
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className="h-7 w-7 text-muted-foreground hover:text-foreground"
                                onClick={() => handleStartEditClassroom(room)}
                                title="Edit classroom"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className="h-7 w-7 text-destructive hover:text-destructive"
                                onClick={() => handleRemoveClassroomRow(room.id)}
                                title="Remove classroom"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </Button>
                            </div>
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-3 border-t">
                <Button variant="outline" size="sm" onClick={() => setIsClassroomsDialogOpen(false)}>
                  Cancel
                </Button>
                <Button size="sm" onClick={handleSaveClassrooms} disabled={savingClassrooms}>
                  {savingClassrooms && <Loader2 className="w-3.5 h-3.5 animate-spin mr-1.5" />}
                  Save Classrooms
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      )}

      {/* EDIT SESSION DIALOG */}
      <Dialog open={isEditDialogOpen} onOpenChange={setIsEditDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Edit Timetable Session</DialogTitle>
            <DialogDescription>
              Update subject, teacher, classroom, or select a common class timing.
            </DialogDescription>
          </DialogHeader>
          {selectedSlot && (
            <div className="space-y-4 py-2">
              <div>
                <Label className="text-xs font-semibold">Subject</Label>
                <Select
                  value={selectedSlot.subject}
                  onValueChange={(val) => setSelectedSlot({ ...selectedSlot, subject: val })}
                >
                  <SelectTrigger className="mt-1 text-xs">
                    <SelectValue placeholder={courseSubjects.length === 0 ? 'No subjects configured' : 'Select subject'} />
                  </SelectTrigger>
                  <SelectContent>
                    {selectedSlot.subject && !courseSubjects.includes(selectedSlot.subject) && (
                      <SelectItem key={selectedSlot.subject} value={selectedSlot.subject} className="text-xs">
                        {selectedSlot.subject}
                      </SelectItem>
                    )}
                    {courseSubjects.length === 0 ? (
                      <SelectItem value="__no_subjects__" disabled className="text-xs text-muted-foreground">
                        No subjects configured for {selectedCourse} ({selectedYear})
                      </SelectItem>
                    ) : (
                      courseSubjects.map((subj) => (
                        <SelectItem key={subj} value={subj} className="text-xs">
                          {subj}
                        </SelectItem>
                      ))
                    )}
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label className="text-xs font-semibold">Class Timing (Common Institutional Slot)</Label>
                <Select
                  value={`${selectedSlot.startTime}-${selectedSlot.endTime}`}
                  onValueChange={(val) => {
                    const [st, en] = val.split('-');
                    setSelectedSlot({ ...selectedSlot, startTime: st, endTime: en });
                  }}
                >
                  <SelectTrigger className="mt-1 text-xs">
                    <SelectValue placeholder={formatTimeRange12h(selectedSlot.startTime, selectedSlot.endTime)} />
                  </SelectTrigger>
                  <SelectContent>
                    {periodTimings.map(t => (
                      <SelectItem key={t.id} value={`${t.startTime}-${t.endTime}`} className="text-xs">
                        {t.label}: {formatTimeRange12h(t.startTime, t.endTime)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label className="text-xs font-semibold">Teacher</Label>
                <Select
                  value={selectedSlot.teacher}
                  onValueChange={(val) => setSelectedSlot({ ...selectedSlot, teacher: val })}
                >
                  <SelectTrigger className="mt-1 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {teachers.length === 0 ? (
                      <SelectItem value="unassigned" disabled className="text-xs text-muted-foreground">
                        No faculty registered yet in database
                      </SelectItem>
                    ) : (
                      teachers.map(teacher => (
                        <SelectItem key={teacher} value={teacher} className="text-xs">
                          {teacher}
                        </SelectItem>
                      ))
                    )}
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label className="text-xs font-semibold">Classroom</Label>
                <Select
                  value={selectedSlot.roomLab}
                  onValueChange={(val) => setSelectedSlot({ ...selectedSlot, roomLab: val, room: val, classroom: val })}
                >
                  <SelectTrigger className="mt-1 text-xs">
                    <SelectValue placeholder={classrooms.length === 0 ? 'No classrooms configured' : 'Select classroom'} />
                  </SelectTrigger>
                  <SelectContent>
                    {selectedSlot.roomLab && !classrooms.includes(selectedSlot.roomLab) && (
                      <SelectItem key={selectedSlot.roomLab} value={selectedSlot.roomLab} className="text-xs">
                        {selectedSlot.roomLab}
                      </SelectItem>
                    )}
                    {classrooms.length === 0 ? (
                      <SelectItem value="__no_classrooms__" disabled className="text-xs text-muted-foreground">
                        No classrooms configured by Admin
                      </SelectItem>
                    ) : (
                      classrooms.map(room => (
                        <SelectItem key={room} value={room} className="text-xs">
                          {room}
                        </SelectItem>
                      ))
                    )}
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label className="text-xs font-semibold">Session Type</Label>
                <Select
                  value={selectedSlot.sessionType}
                  onValueChange={(val) => setSelectedSlot({ ...selectedSlot, sessionType: val })}
                >
                  <SelectTrigger className="mt-1 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {SESSION_TYPES.map(st => (
                      <SelectItem key={st.id} value={st.id} className="text-xs">
                        {st.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <Button onClick={handleSaveSlot} className="w-full">
                Save Changes to Database
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* IMPORT TIMETABLE FILE DIALOG */}
      <Dialog open={isImportDialogOpen} onOpenChange={setIsImportDialogOpen}>
        <DialogContent className="sm:max-w-3xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FileSpreadsheet className="w-5 h-5 text-primary" />
              Import Timetable File ({selectedCourse} — {selectedYear})
            </DialogTitle>
            <DialogDescription>
              Upload a CSV file (ordered weekly table format or row list) to create or update timetable sessions in Supabase.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs text-muted-foreground">
                Each weekday cell uses <strong className="text-foreground">Subject | Classroom | Teacher</strong> (or upload a row-wise CSV with Day, Time, Subject).
              </div>
              <div className="flex items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,text/csv"
                  onChange={handleImportFileChange}
                  className="hidden"
                />
                <Button size="sm" onClick={() => fileInputRef.current?.click()} className="h-8 text-xs">
                  <Upload className="w-3.5 h-3.5 mr-1.5" />
                  Choose CSV File
                </Button>
              </div>
            </div>

            <ImportSchemaGuide
              title="Timetable Import — Required CSV Columns"
              columns={TIMETABLE_IMPORT_COLUMNS}
              missingColumns={importMissingColumns}
            />

            {importDuplicateWarnings.length > 0 && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 space-y-1">
                <div className="font-semibold">Duplicate Slot Warnings ({importDuplicateWarnings.length})</div>
                <ul className="list-disc pl-5 space-y-0.5">
                  {importDuplicateWarnings.slice(0, 4).map((w, idx) => (
                    <li key={idx}>{w}</li>
                  ))}
                </ul>
              </div>
            )}

            {importedRows.length > 0 && (
              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-foreground">
                    Parsed {importedRows.length} session(s) ready to import
                  </span>
                  <span className="text-muted-foreground">
                    {importedRows.filter(r => !r.isUpdate).length} new • {importedRows.filter(r => r.isUpdate).length} update(s)
                  </span>
                </div>

                <div className="border rounded-xl overflow-x-auto max-h-64 overflow-y-auto">
                  <table className="w-full text-xs text-left border-collapse">
                    <thead className="bg-muted/60 border-b text-[11px] uppercase text-muted-foreground sticky top-0">
                      <tr>
                        <th className="p-2.5">Day</th>
                        <th className="p-2.5">Time</th>
                        <th className="p-2.5">Subject</th>
                        <th className="p-2.5">Classroom</th>
                        <th className="p-2.5">Teacher</th>
                        <th className="p-2.5 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {importedRows.map((r, i) => (
                        <tr key={i} className="hover:bg-muted/20">
                          <td className="p-2.5 font-semibold">{r.day}</td>
                          <td className="p-2.5 whitespace-nowrap">
                            {r.timing.label} ({formatTimeRange12h(r.timing.startTime, r.timing.endTime)})
                          </td>
                          <td className="p-2.5 font-medium">{r.subject}</td>
                          <td className="p-2.5">{r.classroom}</td>
                          <td className="p-2.5">{r.teacher}</td>
                          <td className="p-2.5 text-right">
                            <Badge variant={r.isUpdate ? 'secondary' : 'default'} className="text-[10px]">
                              {r.isUpdate ? 'Update' : 'Create'}
                            </Badge>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <Button variant="outline" size="sm" onClick={() => setIsImportDialogOpen(false)}>
                    Cancel
                  </Button>
                  <Button size="sm" onClick={handleConfirmImport} disabled={importing}>
                    {importing && <Loader2 className="w-3.5 h-3.5 animate-spin mr-1.5" />}
                    Import & Save to Timetable
                  </Button>
                </div>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
