import { useMemo, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ClipboardCheck, AlertTriangle } from 'lucide-react';

interface HodAttendanceTabProps {
  department: string;
  students: any[];
  sessions: any[];
  records: any[];
}

const isPresentStatus = (status?: string) =>
  ['present', 'late', 'od'].includes(String(status || '').trim().toLowerCase());

const isLeaveStatus = (status?: string) =>
  ['leave', 'excused', 'ml'].includes(String(status || '').trim().toLowerCase());

const extractSemesterNumber = (obj: any): number | null => {
  const direct = Number(obj?.semester);
  if (Number.isFinite(direct) && direct > 0) return direct;
  const current = Number(obj?.current_semester);
  if (Number.isFinite(current) && current > 0) return current;
  const match = String(obj?.class_name || '').match(/sem(?:ester)?\s*(\d+)/i);
  return match ? Number(match[1]) : null;
};

const extractYearNumber = (obj: any, fallbackSem?: number | null): number | null => {
  const direct = Number(obj?.year);
  if (Number.isFinite(direct) && direct > 0) return direct;
  const match = String(obj?.class_name || '').match(/year\s*(\d+)/i);
  if (match) return Number(match[1]);
  const sem = fallbackSem ?? extractSemesterNumber(obj);
  return sem ? Math.ceil(sem / 2) : null;
};

export function HodAttendanceTab({ department, students, records }: HodAttendanceTabProps) {
  const [yearFilter, setYearFilter] = useState('all');
  const [semFilter, setSemFilter] = useState('all');
  const [classFilter, setClassFilter] = useState('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const studentByKey = useMemo(() => {
    const map = new Map<string, any>();
    for (const st of students) {
      if (st?.id) map.set(String(st.id), st);
      if (st?.user_id) map.set(String(st.user_id), st);
      if (st?.profile_id) map.set(String(st.profile_id), st);
      if (st?.student_id) map.set(String(st.student_id).toLowerCase(), st);
    }
    return map;
  }, [students]);

  const normalizedRecords = useMemo(
    () =>
      records.map((r) => {
        const matchedStudent =
          (r?.student_id ? studentByKey.get(String(r.student_id)) : undefined) ||
          (r?.student_code ? studentByKey.get(String(r.student_code).toLowerCase()) : undefined);
        const sem = extractSemesterNumber(r) ?? extractSemesterNumber(matchedStudent);
        const yr = extractYearNumber(r, sem) ?? extractYearNumber(matchedStudent, sem);
        return {
          ...r,
          year: yr,
          semester: sem,
          class_name: r.class_name || matchedStudent?.class_name || '',
        };
      }),
    [records, studentByKey]
  );

  const classes = useMemo(() => {
    const s = new Set<string>();
    normalizedRecords.forEach((r) => r.class_name && s.add(r.class_name));
    students.forEach((st) => st.class_name && s.add(st.class_name));
    return Array.from(s).sort();
  }, [normalizedRecords, students]);

  const semesters = useMemo(() => {
    const s = new Set<number>();
    const addIfMatchesYear = (sem: number | null, yr: number | null) => {
      if (!sem) return;
      if (yearFilter !== 'all') {
        const effectiveYr = yr ?? Math.ceil(sem / 2);
        if (yearFilter === '3+') {
          if (effectiveYr < 3) return;
        } else if (String(effectiveYr) !== yearFilter) {
          return;
        }
      }
      s.add(sem);
    };
    students.forEach((st) => {
      const sem = extractSemesterNumber(st);
      addIfMatchesYear(sem, extractYearNumber(st, sem));
    });
    normalizedRecords.forEach((r) => {
      addIfMatchesYear(r.semester, r.year);
    });
    return Array.from(s).sort((a, b) => a - b).map(String);
  }, [students, normalizedRecords, yearFilter]);

  const handleYearChange = (val: string) => {
    setYearFilter(val);
    if (val !== 'all' && semFilter !== 'all') {
      const semYear = Math.ceil(Number(semFilter) / 2);
      const valid = val === '3+' ? semYear >= 3 : String(semYear) === val;
      if (!valid) setSemFilter('all');
    }
  };

  const filteredRecords = useMemo(() => {
    return normalizedRecords.filter((r) => {
      if (yearFilter !== 'all') {
        const y = Number(r.year || 0);
        if (yearFilter === '3+') {
          if (y < 3) return false;
        } else if (String(y) !== yearFilter) {
          return false;
        }
      }
      if (semFilter !== 'all' && String(r.semester || '') !== semFilter) return false;
      if (classFilter !== 'all' && r.class_name !== classFilter) return false;
      if (fromDate && r.session_date && r.session_date < fromDate) return false;
      if (toDate && r.session_date && r.session_date > toDate) return false;
      return true;
    });
  }, [normalizedRecords, yearFilter, semFilter, classFilter, fromDate, toDate]);

  const summary = useMemo(() => {
    const total = filteredRecords.length;
    const present = filteredRecords.filter((r) => isPresentStatus(r.status)).length;
    const leave = filteredRecords.filter((r) => isLeaveStatus(r.status)).length;
    const absent = total - present - leave;
    const pct = total > 0 ? Math.round((present / total) * 100) : 0;
    return { total, present, absent, leave, pct };
  }, [filteredRecords]);

  const groupStats = (keyFn: (r: any) => string) => {
    const map = new Map<string, { label: string; present: number; absent: number; leave: number; total: number }>();
    for (const r of filteredRecords) {
      const k = keyFn(r) || 'Unassigned';
      const cur = map.get(k) || { label: k, present: 0, absent: 0, leave: 0, total: 0 };
      cur.total += 1;
      if (isPresentStatus(r.status)) cur.present += 1;
      else if (isLeaveStatus(r.status)) cur.leave += 1;
      else cur.absent += 1;
      map.set(k, cur);
    }
    return Array.from(map.values()).map((g) => ({
      ...g,
      pct: g.total > 0 ? Math.round((g.present / g.total) * 100) : 0,
    }));
  };

  const yearWise = useMemo(
    () => groupStats((r) => (r.year ? (Number(r.year) >= 3 ? '3rd+ Year' : `Year ${r.year}`) : 'Unknown Year')),
    [filteredRecords]
  );

  const semesterWise = useMemo(
    () => groupStats((r) => (r.semester ? `Semester ${r.semester}` : 'Unknown Semester')),
    [filteredRecords]
  );

  const classWise = useMemo(() => groupStats((r) => r.class_name || 'Unassigned Class'), [filteredRecords]);

  const studentWise = useMemo(() => {
    const map = new Map<string, { id: string; name: string; code: string; class_name: string; present: number; absent: number; leave: number; total: number }>();
    for (const r of filteredRecords) {
      const k = r.student_id || r.student_name;
      const cur = map.get(k) || {
        id: k,
        name: r.student_name || 'Student',
        code: r.student_code || '—',
        class_name: r.class_name || '—',
        present: 0,
        absent: 0,
        leave: 0,
        total: 0,
      };
      cur.total += 1;
      if (isPresentStatus(r.status)) cur.present += 1;
      else if (isLeaveStatus(r.status)) cur.leave += 1;
      else cur.absent += 1;
      map.set(k, cur);
    }
    return Array.from(map.values())
      .map((s) => ({ ...s, pct: s.total > 0 ? Math.round((s.present / s.total) * 100) : 0 }))
      .sort((a, b) => a.pct - b.pct);
  }, [filteredRecords]);

  const lowAttendance = useMemo(() => studentWise.filter((s) => s.total > 0 && s.pct < 75), [studentWise]);

  const dateWise = useMemo(
    () => groupStats((r) => r.session_date || 'Unknown Date').sort((a, b) => b.label.localeCompare(a.label)),
    [filteredRecords]
  );

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <CardTitle className="text-lg font-bold flex items-center gap-2">
                <ClipboardCheck className="w-5 h-5 text-teal-700" />
                Department Attendance Analytics (Read-Only)
              </CardTitle>
              <CardDescription className="text-xs">
                Real-time attendance tracking across years, semesters, classes, and students in {department}
              </CardDescription>
            </div>
            <Badge variant="outline" className="text-xs w-fit">Read-Only Oversight</Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <div>
              <Label htmlFor="hod-att-year" className="text-[11px] font-semibold">Year</Label>
              <Select value={yearFilter} onValueChange={handleYearChange}>
                <SelectTrigger id="hod-att-year" className="h-8 text-xs mt-1">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Years</SelectItem>
                  <SelectItem value="1">1st Year</SelectItem>
                  <SelectItem value="2">2nd Year</SelectItem>
                  <SelectItem value="3+">3rd+ Years</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="hod-att-sem" className="text-[11px] font-semibold">Semester</Label>
              <Select value={semFilter} onValueChange={setSemFilter}>
                <SelectTrigger id="hod-att-sem" className="h-8 text-xs mt-1">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Semesters</SelectItem>
                  {semesters.map((s) => (
                    <SelectItem key={s} value={s}>Semester {s}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="hod-att-class" className="text-[11px] font-semibold">Class</Label>
              <Select value={classFilter} onValueChange={setClassFilter}>
                <SelectTrigger id="hod-att-class" className="h-8 text-xs mt-1">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Classes</SelectItem>
                  {classes.map((c) => (
                    <SelectItem key={c} value={c}>{c}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="hod-att-from" className="text-[11px] font-semibold">From Date</Label>
              <Input id="hod-att-from" type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="h-8 text-xs mt-1" />
            </div>
            <div>
              <Label htmlFor="hod-att-to" className="text-[11px] font-semibold">To Date</Label>
              <Input id="hod-att-to" type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="h-8 text-xs mt-1" />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <div className="p-3 rounded-lg border bg-teal-50/60">
              <p className="text-[11px] text-teal-800">Overall Attendance</p>
              <p className="text-2xl font-bold text-teal-900">{summary.pct}%</p>
            </div>
            <div className="p-3 rounded-lg border bg-emerald-50/60">
              <p className="text-[11px] text-emerald-800">Present</p>
              <p className="text-2xl font-bold text-emerald-900">{summary.present}</p>
            </div>
            <div className="p-3 rounded-lg border bg-rose-50/60">
              <p className="text-[11px] text-rose-800">Absent</p>
              <p className="text-2xl font-bold text-rose-900">{summary.absent}</p>
            </div>
            <div className="p-3 rounded-lg border bg-amber-50/60">
              <p className="text-[11px] text-amber-800">On Leave</p>
              <p className="text-2xl font-bold text-amber-900">{summary.leave}</p>
            </div>
            <div className="p-3 rounded-lg border bg-slate-50">
              <p className="text-[11px] text-slate-600">Low Attendance (&lt;75%)</p>
              <p className="text-2xl font-bold text-rose-600">{lowAttendance.length}</p>
            </div>
          </div>
        </CardContent>
      </Card>

      <Tabs defaultValue="breakdown" className="space-y-4">
        <TabsList className="flex flex-wrap h-auto">
          <TabsTrigger value="breakdown" className="text-xs">Year / Sem / Class</TabsTrigger>
          <TabsTrigger value="students" className="text-xs">Individual Students ({studentWise.length})</TabsTrigger>
          <TabsTrigger value="low" className="text-xs">Low Attendance ({lowAttendance.length})</TabsTrigger>
          <TabsTrigger value="history" className="text-xs">Date-Wise History</TabsTrigger>
        </TabsList>

        <TabsContent value="breakdown" className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {[
            { title: 'Year-Wise Breakdown', rows: yearWise },
            { title: 'Semester-Wise Breakdown', rows: semesterWise },
            { title: 'Class-Wise Breakdown', rows: classWise },
          ].map((panel) => (
            <Card key={panel.title}>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-bold">{panel.title}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {panel.rows.length === 0 ? (
                  <p className="text-xs text-muted-foreground py-4 text-center">No attendance records</p>
                ) : (
                  panel.rows.map((row) => (
                    <div key={row.label} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-slate-800 truncate">{row.label}</span>
                        <span className="font-bold text-teal-800">{row.pct}% ({row.present}/{row.total})</span>
                      </div>
                      <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${row.pct >= 75 ? 'bg-teal-600' : 'bg-rose-500'}`}
                          style={{ width: `${row.pct}%` }}
                        />
                      </div>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          ))}
        </TabsContent>

        <TabsContent value="students">
          <Card>
            <CardContent className="pt-4 overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="bg-slate-50 text-xs">
                    <TableHead>Student</TableHead>
                    <TableHead>Class</TableHead>
                    <TableHead>Present</TableHead>
                    <TableHead>Absent</TableHead>
                    <TableHead>Leave</TableHead>
                    <TableHead>Percentage</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {studentWise.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={6} className="text-center py-8 text-xs text-muted-foreground">
                        No attendance records match the selected filters.
                      </TableCell>
                    </TableRow>
                  ) : (
                    studentWise.map((s) => (
                      <TableRow key={s.id} className="text-xs">
                        <TableCell>
                          <p className="font-semibold">{s.name}</p>
                          <p className="text-[11px] text-slate-500 font-mono">{s.code}</p>
                        </TableCell>
                        <TableCell>{s.class_name}</TableCell>
                        <TableCell className="text-emerald-700 font-semibold">{s.present}</TableCell>
                        <TableCell className="text-rose-600 font-semibold">{s.absent}</TableCell>
                        <TableCell className="text-amber-700">{s.leave}</TableCell>
                        <TableCell>
                          <Badge variant={s.pct < 75 ? 'destructive' : 'outline'} className="text-[11px]">
                            {s.pct}%
                          </Badge>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="low">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-bold flex items-center gap-2 text-rose-700">
                <AlertTriangle className="w-4 h-4" />
                Low Attendance Students (&lt; 75%)
              </CardTitle>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="bg-slate-50 text-xs">
                    <TableHead>Student</TableHead>
                    <TableHead>Class</TableHead>
                    <TableHead>Attended / Total</TableHead>
                    <TableHead>Percentage</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {lowAttendance.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={4} className="text-center py-8 text-xs text-muted-foreground">
                        All students in this view have 75% or higher attendance.
                      </TableCell>
                    </TableRow>
                  ) : (
                    lowAttendance.map((s) => (
                      <TableRow key={s.id} className="text-xs">
                        <TableCell>
                          <p className="font-semibold">{s.name}</p>
                          <p className="text-[11px] text-slate-500 font-mono">{s.code}</p>
                        </TableCell>
                        <TableCell>{s.class_name}</TableCell>
                        <TableCell>{s.present} / {s.total}</TableCell>
                        <TableCell>
                          <Badge variant="destructive" className="text-[11px]">{s.pct}%</Badge>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="history">
          <Card>
            <CardContent className="pt-4 overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="bg-slate-50 text-xs">
                    <TableHead>Date</TableHead>
                    <TableHead>Present</TableHead>
                    <TableHead>Absent</TableHead>
                    <TableHead>Leave</TableHead>
                    <TableHead>Total</TableHead>
                    <TableHead>Attendance %</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {dateWise.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={6} className="text-center py-8 text-xs text-muted-foreground">
                        No date-wise attendance history found.
                      </TableCell>
                    </TableRow>
                  ) : (
                    dateWise.map((d) => (
                      <TableRow key={d.label} className="text-xs">
                        <TableCell className="font-semibold">{d.label}</TableCell>
                        <TableCell className="text-emerald-700">{d.present}</TableCell>
                        <TableCell className="text-rose-600">{d.absent}</TableCell>
                        <TableCell className="text-amber-700">{d.leave}</TableCell>
                        <TableCell>{d.total}</TableCell>
                        <TableCell>
                          <Badge variant="outline" className="text-[11px]">{d.pct}%</Badge>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
