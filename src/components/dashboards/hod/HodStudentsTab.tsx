import { useMemo, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Search, GraduationCap, Eye, Mail, Phone } from 'lucide-react';

interface HodStudentsTabProps {
  department: string;
  students: any[];
}

export function HodStudentsTab({ department, students }: HodStudentsTabProps) {
  const [search, setSearch] = useState('');
  const [yearFilter, setYearFilter] = useState('all');
  const [semFilter, setSemFilter] = useState('all');
  const [selectedStudent, setSelectedStudent] = useState<any | null>(null);

  const years = useMemo(() => {
    const set = new Set<string>();
    students.forEach((s) => {
      if (s.year) set.add(String(s.year));
    });
    return Array.from(set).sort();
  }, [students]);

  const semesters = useMemo(() => {
    const set = new Set<string>();
    students.forEach((s) => {
      if (s.semester) set.add(String(s.semester));
    });
    return Array.from(set).sort((a, b) => Number(a) - Number(b));
  }, [students]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return students.filter((s) => {
      if (yearFilter !== 'all' && String(s.year || '') !== yearFilter) return false;
      if (semFilter !== 'all' && String(s.semester || '') !== semFilter) return false;
      if (!q) return true;
      return (
        (s.name || '').toLowerCase().includes(q) ||
        (s.student_id || '').toLowerCase().includes(q) ||
        (s.roll_number || '').toLowerCase().includes(q) ||
        (s.email || '').toLowerCase().includes(q) ||
        (s.phone || '').toLowerCase().includes(q)
      );
    });
  }, [students, search, yearFilter, semFilter]);

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="pb-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <CardTitle className="text-lg font-bold flex items-center gap-2">
                <GraduationCap className="w-5 h-5 text-teal-700" />
                Department Students ({filtered.length})
              </CardTitle>
              <CardDescription className="text-xs">
                Students enrolled in {department}
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-full sm:w-56">
                <Search className="w-4 h-4 absolute left-3 top-2.5 text-muted-foreground" />
                <Input
                  placeholder="Search ID, name, reg no..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="pl-9 h-9 text-xs"
                />
              </div>
              <Select value={yearFilter} onValueChange={setYearFilter}>
                <SelectTrigger className="w-32 h-9 text-xs">
                  <SelectValue placeholder="Year" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Years</SelectItem>
                  {years.map((y) => (
                    <SelectItem key={y} value={y}>Year {y}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={semFilter} onValueChange={setSemFilter}>
                <SelectTrigger className="w-36 h-9 text-xs">
                  <SelectValue placeholder="Semester" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Semesters</SelectItem>
                  {semesters.map((s) => (
                    <SelectItem key={s} value={s}>Semester {s}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {filtered.length === 0 ? (
            <div className="text-center py-10 text-sm text-muted-foreground">
              No students match the current filters in {department}.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="bg-slate-50 text-xs">
                    <TableHead>Student ID / Reg No</TableHead>
                    <TableHead>Name</TableHead>
                    <TableHead>Course</TableHead>
                    <TableHead>Year & Semester</TableHead>
                    <TableHead>Contact</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Profile</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.map((s) => (
                    <TableRow key={s.id} className="text-xs">
                      <TableCell>
                        <p className="font-mono font-semibold text-slate-900">{s.student_id || '—'}</p>
                        <p className="text-[11px] text-slate-500">{s.roll_number || 'Reg N/A'}</p>
                      </TableCell>
                      <TableCell className="font-semibold text-slate-900">{s.name}</TableCell>
                      <TableCell>{s.course || s.department || department}</TableCell>
                      <TableCell>
                        <span>{s.year ? `Year ${s.year}` : '—'}</span>
                        <span className="text-slate-400 mx-1">•</span>
                        <span>{s.semester ? `Sem ${s.semester}` : '—'}</span>
                      </TableCell>
                      <TableCell>
                        <p className="flex items-center gap-1 text-slate-700">
                          <Mail className="w-3 h-3 text-slate-400" /> {s.email || '—'}
                        </p>
                        <p className="flex items-center gap-1 text-slate-500">
                          <Phone className="w-3 h-3 text-slate-400" /> {s.phone || '—'}
                        </p>
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className="text-[10px] bg-emerald-50 text-emerald-700 border-emerald-200">
                          {s.status || 'Active'}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <Button size="sm" variant="outline" className="h-7 text-[11px]" onClick={() => setSelectedStudent(s)}>
                          <Eye className="w-3 h-3 mr-1" /> View
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={!!selectedStudent} onOpenChange={(o) => !o && setSelectedStudent(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{selectedStudent?.name}</DialogTitle>
            <DialogDescription className="text-xs">
              Student ID: {selectedStudent?.student_id || '—'} • {department}
            </DialogDescription>
          </DialogHeader>
          {selectedStudent && (
            <div className="grid grid-cols-2 gap-3 text-xs py-2">
              <div className="p-2.5 rounded bg-slate-50">
                <p className="text-slate-500">Register Number</p>
                <p className="font-semibold">{selectedStudent.roll_number || '—'}</p>
              </div>
              <div className="p-2.5 rounded bg-slate-50">
                <p className="text-slate-500">Course</p>
                <p className="font-semibold">{selectedStudent.course || selectedStudent.department || department}</p>
              </div>
              <div className="p-2.5 rounded bg-slate-50">
                <p className="text-slate-500">Year / Semester</p>
                <p className="font-semibold">Year {selectedStudent.year || '—'} • Semester {selectedStudent.semester || '—'}</p>
              </div>
              <div className="p-2.5 rounded bg-slate-50">
                <p className="text-slate-500">Class</p>
                <p className="font-semibold">{selectedStudent.class_name || '—'}</p>
              </div>
              <div className="p-2.5 rounded bg-slate-50">
                <p className="text-slate-500">Email</p>
                <p className="font-semibold break-all">{selectedStudent.email || '—'}</p>
              </div>
              <div className="p-2.5 rounded bg-slate-50">
                <p className="text-slate-500">Phone</p>
                <p className="font-semibold">{selectedStudent.phone || '—'}</p>
              </div>
              <div className="p-2.5 rounded bg-slate-50">
                <p className="text-slate-500">Academic Year</p>
                <p className="font-semibold">{selectedStudent.academic_year || '—'}</p>
              </div>
              <div className="p-2.5 rounded bg-slate-50">
                <p className="text-slate-500">Status</p>
                <p className="font-semibold">{selectedStudent.status || 'Active'}</p>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
