import React, { useState, useMemo } from 'react';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Award,
  Calendar,
  BarChart3,
  Plus,
  Trash2,
  Loader2,
  Download
} from 'lucide-react';
import { Exam, ExamSchedule, ExamResult, Department } from '@/types/database.types';
import { db } from '@/services/supabase/database';
import { useToast } from '@/hooks/use-toast';
import { exportToCSV } from '@/lib/exportUtils';

interface ExaminationsModuleProps {
  exams: Exam[];
  schedules: ExamSchedule[];
  results: ExamResult[];
  departments: Department[];
  onRefresh?: () => Promise<void>;
}

export function ExaminationsModule({
  exams,
  schedules,
  results,
  departments,
  onRefresh
}: ExaminationsModuleProps) {
  const { toast } = useToast();
  const [selectedExamId, setSelectedExamId] = useState<string>('all');
  const [examModalOpen, setExamModalOpen] = useState(false);
  const [scheduleModalOpen, setScheduleModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const [newExam, setNewExam] = useState({ name: '', start_date: '', end_date: '', academic_year: '2026-2027' });
  const [newSchedule, setNewSchedule] = useState({
    exam_id: '',
    subject: '',
    class_name: departments[0]?.name || '',
    exam_date: '',
    start_time: '09:30',
    end_time: '12:30',
    room: 'Examination Hall A'
  });

  const handleCreateExam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newExam.name.trim() || !newExam.start_date || !newExam.end_date) return;
    setSaving(true);
    try {
      const created = await db.createExam({
        name: newExam.name.trim(),
        start_date: newExam.start_date,
        end_date: newExam.end_date,
        academic_year: newExam.academic_year.trim(),
      });
      if (!created) throw new Error('Could not create examination session.');
      toast({ title: 'Exam Session Created', description: `${created.name} scheduled.` });
      setExamModalOpen(false);
      setNewExam({ name: '', start_date: '', end_date: '', academic_year: '2026-2027' });
      await onRefresh?.();
    } catch (err: any) {
      toast({ title: 'Create Failed', description: err.message, variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  const handleCreateSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSchedule.subject.trim() || !newSchedule.exam_date) return;
    setSaving(true);
    try {
      const created = await db.createExamSchedule({
        exam_id: newSchedule.exam_id || exams[0]?.id,
        subject: newSchedule.subject.trim(),
        class_name: newSchedule.class_name || 'General',
        exam_date: newSchedule.exam_date,
        start_time: newSchedule.start_time,
        end_time: newSchedule.end_time,
        room: newSchedule.room.trim() || 'Examination Hall',
      } as any);
      if (!created) throw new Error('Could not add exam schedule slot.');
      toast({ title: 'Exam Slot Added', description: `${created.subject} scheduled.` });
      setScheduleModalOpen(false);
      setNewSchedule(prev => ({ ...prev, subject: '', exam_date: '' }));
      await onRefresh?.();
    } catch (err: any) {
      toast({ title: 'Schedule Failed', description: err.message, variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteSchedule = async (id: string) => {
    const ok = await db.deleteExamSchedule(id);
    if (ok) {
      toast({ title: 'Schedule Removed' });
      await onRefresh?.();
    } else {
      toast({ title: 'Delete Failed', variant: 'destructive' });
    }
  };

  const filteredSchedules = useMemo(() => {
    if (selectedExamId === 'all') return schedules;
    return schedules.filter(s => s.exam_id === selectedExamId);
  }, [schedules, selectedExamId]);

  // Overall pass percentage calculation from real database results
  const passStats = useMemo(() => {
    const appeared = results.filter(r => r.result_status !== 'Absent');
    if (appeared.length === 0) return { total: 0, passed: 0, rate: 0 };
    const passed = appeared.filter(r => r.result_status === 'Pass').length;
    const rate = Math.round((passed / appeared.length) * 1000) / 10;
    return { total: appeared.length, passed, rate };
  }, [results]);

  return (
    <div className="space-y-5">
      {/* Module Title Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2 border-b border-slate-200">
        <div>
          <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            <Award className="w-5 h-5 text-purple-600" />
            <span>Examinations & Assessment Oversight</span>
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            Master examination schedules, assessment timetables, and department-wise pass percentages
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="outline" className="h-8 text-xs" onClick={() => setExamModalOpen(true)}>
            <Plus className="w-3.5 h-3.5 mr-1" /> New Exam Session
          </Button>
          <Button size="sm" className="h-8 text-xs" onClick={() => { setNewSchedule(prev => ({ ...prev, exam_id: prev.exam_id || exams[0]?.id || '' })); setScheduleModalOpen(true); }}>
            <Plus className="w-3.5 h-3.5 mr-1" /> Add Paper Slot
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="h-8 text-xs"
            disabled={results.length === 0}
            onClick={() => exportToCSV('principal-exam-results', ['Student', 'Subject', 'Marks', 'Max', 'Status'], results.map(r => [r.student_name, r.subject, r.marks_obtained ?? '', r.max_marks ?? '', r.result_status ?? '']))}
          >
            <Download className="w-3.5 h-3.5 mr-1" /> Export Results
          </Button>
        </div>
      </div>

      {/* Summary Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="bg-white border-slate-200 shadow-2xs">
          <CardHeader className="p-4 pb-2">
            <span className="text-xs font-semibold text-muted-foreground">Scheduled Examinations</span>
          </CardHeader>
          <CardContent className="p-4 pt-0">
            <div className="text-3xl font-black text-slate-900">{exams.length}</div>
            <p className="text-[11px] text-muted-foreground mt-1">Mid-term, internal & end-semester</p>
          </CardContent>
        </Card>

        <Card className="bg-white border-slate-200 shadow-2xs">
          <CardHeader className="p-4 pb-2">
            <span className="text-xs font-semibold text-muted-foreground">Subject Assessment Papers</span>
          </CardHeader>
          <CardContent className="p-4 pt-0">
            <div className="text-3xl font-black text-indigo-700">{schedules.length}</div>
            <p className="text-[11px] text-muted-foreground mt-1">Timetable slots confirmed</p>
          </CardContent>
        </Card>

        <Card className="bg-white border-slate-200 shadow-2xs">
          <CardHeader className="p-4 pb-2">
            <span className="text-xs font-semibold text-muted-foreground">Overall Pass Rate</span>
          </CardHeader>
          <CardContent className="p-4 pt-0">
            <div className="text-3xl font-black text-emerald-700">
              {passStats.total > 0 ? `${passStats.rate}%` : '—'}
            </div>
            <p className="text-[11px] text-muted-foreground mt-1">
              {passStats.total > 0 ? `${passStats.passed} passed of ${passStats.total} graded tests` : 'No examination marks graded yet'}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Tabs */}
      <Tabs defaultValue="schedules" className="w-full">
        <TabsList className="bg-slate-100 p-1 rounded-lg">
          <TabsTrigger value="schedules" className="text-xs font-semibold px-3 py-1.5 data-[state=active]:bg-white">
            Examination Timetable ({schedules.length})
          </TabsTrigger>
          <TabsTrigger value="exams" className="text-xs font-semibold px-3 py-1.5 data-[state=active]:bg-white">
            Upcoming Exam Sessions ({exams.length})
          </TabsTrigger>
          <TabsTrigger value="results" className="text-xs font-semibold px-3 py-1.5 data-[state=active]:bg-white">
            Results & Evaluations ({results.length})
          </TabsTrigger>
        </TabsList>

        {/* Tab 1: Schedules */}
        <TabsContent value="schedules" className="space-y-3 mt-3">
          {exams.length > 0 && (
            <div className="flex justify-end">
              <select
                value={selectedExamId}
                onChange={(e) => setSelectedExamId(e.target.value)}
                className="h-8 px-2.5 text-xs border border-slate-200 rounded-md bg-white text-slate-700"
              >
                <option value="all">All Examination Sessions ({schedules.length})</option>
                {exams.map((ex) => (
                  <option key={ex.id} value={ex.id}>
                    {ex.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          <Card className="bg-white border-slate-200 shadow-2xs overflow-hidden">
            {filteredSchedules.length === 0 ? (
              <div className="py-12 text-center text-xs text-muted-foreground">
                <Calendar className="w-8 h-8 mx-auto text-slate-300 mb-2" />
                <p className="font-semibold text-slate-800">No Examination Schedules on Record</p>
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  Exam slots published by the Controller of Examinations will appear here.
                </p>
              </div>
            ) : (
              <Table>
                <TableHeader className="bg-slate-50">
                  <TableRow>
                    <TableHead className="text-xs font-bold text-slate-700">Subject Name & Code</TableHead>
                    <TableHead className="text-xs font-bold text-slate-700">Class / Program</TableHead>
                    <TableHead className="text-xs font-bold text-slate-700">Exam Date</TableHead>
                    <TableHead className="text-xs font-bold text-slate-700">Session Timing</TableHead>
                    <TableHead className="text-xs font-bold text-slate-700">Hall / Room</TableHead>
                    <TableHead className="text-xs font-bold text-slate-700 text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredSchedules.map((s) => (
                    <TableRow key={s.id} className="hover:bg-slate-50">
                      <TableCell className="font-semibold text-xs text-slate-900 py-3">
                        {s.subject}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground py-3">
                        {s.class_name}
                      </TableCell>
                      <TableCell className="text-xs font-medium py-3">
                        {s.exam_date}
                      </TableCell>
                      <TableCell className="text-xs py-3">
                        {s.start_time} - {s.end_time}
                      </TableCell>
                      <TableCell className="text-xs py-3">
                        <Badge variant="outline" className="text-[10px]">
                          {s.room || 'Examination Hall'}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right py-3">
                        <Button size="icon" variant="ghost" className="h-7 w-7 text-rose-600 hover:bg-rose-50" onClick={() => handleDeleteSchedule(s.id)} aria-label="Remove slot">
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </Card>
        </TabsContent>

        {/* Tab 2: Exam Sessions */}
        <TabsContent value="exams" className="space-y-3 mt-3">
          <Card className="bg-white border-slate-200 shadow-2xs overflow-hidden">
            {exams.length === 0 ? (
              <div className="py-12 text-center text-xs text-muted-foreground">
                <Award className="w-8 h-8 mx-auto text-slate-300 mb-2" />
                <p className="font-semibold text-slate-800">No Active Examination Sessions</p>
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  Scheduled semester and university assessment sessions will be displayed here.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {exams.map(e => (
                  <div key={e.id} className="p-4 flex items-center justify-between text-xs hover:bg-slate-50">
                    <div>
                      <h4 className="font-bold text-slate-900 text-sm">{e.name}</h4>
                      <p className="text-[11px] text-muted-foreground mt-0.5">
                        Schedule: {e.start_date} to {e.end_date} • Academic Term: {e.academic_year || '2026-2027'}
                      </p>
                    </div>
                    <Badge className="text-[10px] bg-purple-50 text-purple-800 border-purple-200">
                      Official Session
                    </Badge>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </TabsContent>

        {/* Tab 3: Results */}
        <TabsContent value="results" className="space-y-3 mt-3">
          <Card className="bg-white border-slate-200 shadow-2xs overflow-hidden">
            {results.length === 0 ? (
              <div className="py-12 text-center text-xs text-muted-foreground">
                <BarChart3 className="w-8 h-8 mx-auto text-slate-300 mb-2" />
                <p className="font-semibold text-slate-800">No Graded Results Recorded</p>
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  When examination marks are published, evaluation and pass percentages will appear here.
                </p>
              </div>
            ) : (
              <Table>
                <TableHeader className="bg-slate-50">
                  <TableRow>
                    <TableHead className="text-xs font-bold text-slate-700">Student</TableHead>
                    <TableHead className="text-xs font-bold text-slate-700">Subject</TableHead>
                    <TableHead className="text-xs font-bold text-slate-700 text-center">Marks</TableHead>
                    <TableHead className="text-xs font-bold text-slate-700 text-center">Percentage</TableHead>
                    <TableHead className="text-xs font-bold text-slate-700 text-center">Result Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {results.map((r) => (
                    <TableRow key={r.id}>
                      <TableCell className="font-semibold text-xs text-slate-900 py-2.5">
                        {r.student_name}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground py-2.5">
                        {r.subject}
                      </TableCell>
                      <TableCell className="text-xs font-bold text-center py-2.5">
                        {r.result_status === 'Absent' ? 'Absent' : `${r.marks_obtained ?? '—'} / ${r.max_marks ?? '—'}`}
                      </TableCell>
                      <TableCell className="text-xs text-center py-2.5">
                        {r.max_marks && r.result_status !== 'Absent' ? `${Math.round((Number(r.marks_obtained) / Number(r.max_marks)) * 100)}%` : '—'}
                      </TableCell>
                      <TableCell className="text-center py-2.5">
                        <Badge variant={r.result_status === 'Pass' ? 'default' : 'destructive'} className="text-[10px]">
                          {(r.result_status || 'pending').toUpperCase()}
                        </Badge>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </Card>
        </TabsContent>
      </Tabs>

      {/* Create Exam Session Modal */}
      <Dialog open={examModalOpen} onOpenChange={setExamModalOpen}>
        <DialogContent className="max-w-md bg-white p-6 rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">Schedule Examination Session</DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">Create an official exam term in Supabase.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateExam} className="space-y-3 text-xs pt-2">
            <div className="space-y-1">
              <Label>Exam Title *</Label>
              <Input value={newExam.name} onChange={(e) => setNewExam(p => ({ ...p, name: e.target.value }))} placeholder="e.g. Semester End University Exam" required />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Start Date *</Label>
                <Input type="date" value={newExam.start_date} onChange={(e) => setNewExam(p => ({ ...p, start_date: e.target.value }))} required />
              </div>
              <div className="space-y-1">
                <Label>End Date *</Label>
                <Input type="date" value={newExam.end_date} onChange={(e) => setNewExam(p => ({ ...p, end_date: e.target.value }))} required />
              </div>
            </div>
            <div className="space-y-1">
              <Label>Academic Year</Label>
              <Input value={newExam.academic_year} onChange={(e) => setNewExam(p => ({ ...p, academic_year: e.target.value }))} />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setExamModalOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={saving}>{saving ? <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" /> : null}Create Exam</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Add Exam Schedule Slot Modal */}
      <Dialog open={scheduleModalOpen} onOpenChange={setScheduleModalOpen}>
        <DialogContent className="max-w-md bg-white p-6 rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">Add Subject Exam Slot</DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">Add a paper date and hall allocation.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateSchedule} className="space-y-3 text-xs pt-2">
            {exams.length > 0 && (
              <div className="space-y-1">
                <Label>Exam Session</Label>
                <select value={newSchedule.exam_id} onChange={(e) => setNewSchedule(p => ({ ...p, exam_id: e.target.value }))} className="w-full h-9 px-2 border rounded-md bg-white">
                  {exams.map(ex => <option key={ex.id} value={ex.id}>{ex.name}</option>)}
                </select>
              </div>
            )}
            <div className="space-y-1">
              <Label>Subject Name *</Label>
              <Input value={newSchedule.subject} onChange={(e) => setNewSchedule(p => ({ ...p, subject: e.target.value }))} placeholder="e.g. Clinical Biochemistry" required />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Class / Program</Label>
                <Input value={newSchedule.class_name} onChange={(e) => setNewSchedule(p => ({ ...p, class_name: e.target.value }))} />
              </div>
              <div className="space-y-1">
                <Label>Exam Date *</Label>
                <Input type="date" value={newSchedule.exam_date} onChange={(e) => setNewSchedule(p => ({ ...p, exam_date: e.target.value }))} required />
              </div>
              <div className="space-y-1">
                <Label>Start Time</Label>
                <Input type="time" value={newSchedule.start_time} onChange={(e) => setNewSchedule(p => ({ ...p, start_time: e.target.value }))} />
              </div>
              <div className="space-y-1">
                <Label>End Time</Label>
                <Input type="time" value={newSchedule.end_time} onChange={(e) => setNewSchedule(p => ({ ...p, end_time: e.target.value }))} />
              </div>
            </div>
            <div className="space-y-1">
              <Label>Hall / Room</Label>
              <Input value={newSchedule.room} onChange={(e) => setNewSchedule(p => ({ ...p, room: e.target.value }))} />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setScheduleModalOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={saving}>{saving ? <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" /> : null}Add Slot</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
