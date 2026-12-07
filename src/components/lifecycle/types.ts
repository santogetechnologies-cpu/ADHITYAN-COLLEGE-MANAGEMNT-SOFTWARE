export interface LifecycleStudentRow {
  id: string;
  user_id: string | null;
  student_id: string;
  roll_number: string | null;
  name: string;
  email: string | null;
  department: string | null;
  class_name: string | null;
  current_semester: number;
  entry_academic_year: string | null;
  status: string;
}
