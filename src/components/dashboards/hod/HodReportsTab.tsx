import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { FileBarChart2, Download } from 'lucide-react';

interface HodReportsTabProps {
  department: string;
  students: any[];
  teachers: any[];
  teacherLeaves: any[];
  studentLeaves: any[];
  disciplinary: any[];
}

function downloadCsv(filename: string, rows: string[][]) {
  const csv = rows
    .map((r) => r.map((cell) => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(','))
    .join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function HodReportsTab({
  department,
  students,
  teachers,
  teacherLeaves,
  studentLeaves,
  disciplinary,
}: HodReportsTabProps) {
  const exportStudents = () => {
    const rows = [
      ['Student ID', 'Register No', 'Name', 'Course', 'Year', 'Semester', 'Email', 'Phone', 'Status'],
      ...students.map((s) => [
        s.student_id || '',
        s.roll_number || '',
        s.name || '',
        s.course || department,
        String(s.year || ''),
        String(s.semester || ''),
        s.email || '',
        s.phone || '',
        s.status || 'Active',
      ]),
    ];
    downloadCsv(`${department.replace(/\s+/g, '_')}_Students_Report.csv`, rows);
  };

  const exportTeacherLeaves = () => {
    const rows = [
      ['Teacher', 'Department', 'Leave Type', 'Start Date', 'End Date', 'Days', 'Status', 'Reason'],
      ...teacherLeaves.map((l) => [
        l.staff_name || '',
        l.department || department,
        l.leave_type || '',
        l.start_date || '',
        l.end_date || '',
        String(l.total_days || 1),
        l.status || '',
        l.reason || '',
      ]),
    ];
    downloadCsv(`${department.replace(/\s+/g, '_')}_Teacher_Leaves.csv`, rows);
  };

  const exportDisciplinary = () => {
    const rows = [
      ['Student', 'Roll No', 'Class', 'Date', 'Severity', 'Status', 'Incident', 'Action Taken'],
      ...disciplinary.map((d) => [
        d.student_name || '',
        d.roll_no || '',
        d.class_name || '',
        d.incident_date || '',
        d.severity || '',
        d.status || '',
        d.incident || '',
        d.action_taken || '',
      ]),
    ];
    downloadCsv(`${department.replace(/\s+/g, '_')}_Disciplinary_Report.csv`, rows);
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg font-bold flex items-center gap-2">
          <FileBarChart2 className="w-5 h-5 text-teal-700" />
          Department Reports
        </CardTitle>
        <CardDescription className="text-xs">
          Export real-time CSV reports strictly scoped to {department}
        </CardDescription>
      </CardHeader>
      <CardContent className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card className="bg-slate-50/70">
          <CardContent className="p-4 space-y-3">
            <h3 className="font-bold text-sm">Students & Faculty Roster</h3>
            <p className="text-xs text-muted-foreground">
              {students.length} enrolled students • {teachers.length} teachers
            </p>
            <Button size="sm" variant="outline" className="w-full text-xs" onClick={exportStudents}>
              <Download className="w-3.5 h-3.5 mr-1.5" /> Export Students CSV
            </Button>
          </CardContent>
        </Card>

        <Card className="bg-slate-50/70">
          <CardContent className="p-4 space-y-3">
            <h3 className="font-bold text-sm">Leave Activity Report</h3>
            <p className="text-xs text-muted-foreground">
              {teacherLeaves.length} teacher requests • {studentLeaves.length} student requests
            </p>
            <Button size="sm" variant="outline" className="w-full text-xs" onClick={exportTeacherLeaves}>
              <Download className="w-3.5 h-3.5 mr-1.5" /> Export Teacher Leaves CSV
            </Button>
          </CardContent>
        </Card>

        <Card className="bg-slate-50/70">
          <CardContent className="p-4 space-y-3">
            <h3 className="font-bold text-sm">Disciplinary Register</h3>
            <p className="text-xs text-muted-foreground">
              {disciplinary.length} recorded incidents in {department}
            </p>
            <Button size="sm" variant="outline" className="w-full text-xs" onClick={exportDisciplinary}>
              <Download className="w-3.5 h-3.5 mr-1.5" /> Export Disciplinary CSV
            </Button>
          </CardContent>
        </Card>
      </CardContent>
    </Card>
  );
}
