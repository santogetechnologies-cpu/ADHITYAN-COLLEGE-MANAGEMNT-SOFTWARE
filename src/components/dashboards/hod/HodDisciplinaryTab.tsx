import { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter
} from '@/components/ui/dialog';
import { ShieldAlert, Plus, Edit3, Loader2 } from 'lucide-react';

interface HodDisciplinaryTabProps {
  department: string;
  students: any[];
  records: any[];
  onCreate: (payload: {
    studentId: string;
    incident: string;
    severity: 'Minor' | 'Major' | 'Critical';
    incidentDate: string;
    status: 'Pending Review' | 'Under Investigation' | 'Resolved';
    actionTaken?: string;
  }) => Promise<void>;
  onUpdate: (payload: {
    recordId: string;
    status: 'Pending Review' | 'Under Investigation' | 'Resolved';
    actionTaken?: string;
    severity: 'Minor' | 'Major' | 'Critical';
  }) => Promise<void>;
}

export function HodDisciplinaryTab({ department, students, records, onCreate, onUpdate }: HodDisciplinaryTabProps) {
  const [createOpen, setCreateOpen] = useState(false);
  const [editRecord, setEditRecord] = useState<any | null>(null);
  const [busy, setBusy] = useState(false);

  const [form, setForm] = useState({
    studentId: '',
    severity: 'Minor' as 'Minor' | 'Major' | 'Critical',
    incidentDate: new Date().toISOString().split('T')[0],
    incident: '',
    status: 'Pending Review' as 'Pending Review' | 'Under Investigation' | 'Resolved',
    actionTaken: '',
  });

  const [editForm, setEditForm] = useState({
    status: 'Pending Review' as 'Pending Review' | 'Under Investigation' | 'Resolved',
    severity: 'Minor' as 'Minor' | 'Major' | 'Critical',
    actionTaken: '',
  });

  const handleCreate = async () => {
    if (!form.studentId || !form.incident.trim()) return;
    setBusy(true);
    try {
      await onCreate(form);
      setCreateOpen(false);
      setForm({
        studentId: '',
        severity: 'Minor',
        incidentDate: new Date().toISOString().split('T')[0],
        incident: '',
        status: 'Pending Review',
        actionTaken: '',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleUpdate = async () => {
    if (!editRecord) return;
    setBusy(true);
    try {
      await onUpdate({ recordId: editRecord.id, ...editForm });
      setEditRecord(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <CardTitle className="text-lg font-bold flex items-center gap-2">
                <ShieldAlert className="w-5 h-5 text-amber-600" />
                Department Disciplinary Management ({records.length})
              </CardTitle>
              <CardDescription className="text-xs">
                Log, review, and resolve disciplinary records for students in {department}
              </CardDescription>
            </div>
            <Button size="sm" className="bg-teal-700 hover:bg-teal-800 text-white" onClick={() => setCreateOpen(true)}>
              <Plus className="w-4 h-4 mr-1.5" /> Record Incident
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {records.length === 0 ? (
            <div className="text-center py-10 text-sm text-muted-foreground">
              No disciplinary records found for {department}.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="bg-slate-50 text-xs">
                    <TableHead>Student</TableHead>
                    <TableHead>Date & Class</TableHead>
                    <TableHead>Severity</TableHead>
                    <TableHead>Incident & Action Taken</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Manage</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {records.map((r) => (
                    <TableRow key={r.id} className="text-xs">
                      <TableCell>
                        <p className="font-semibold text-slate-900">{r.student_name}</p>
                        <p className="text-[11px] text-slate-500 font-mono">{r.roll_no || '—'}</p>
                      </TableCell>
                      <TableCell>
                        <p>{r.incident_date}</p>
                        <p className="text-[11px] text-slate-500">{r.class_name}</p>
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant="outline"
                          className={`text-[10px] ${
                            r.severity === 'Critical'
                              ? 'bg-rose-50 text-rose-700 border-rose-200'
                              : r.severity === 'Major'
                                ? 'bg-amber-50 text-amber-700 border-amber-200'
                                : 'bg-slate-50 text-slate-700'
                          }`}
                        >
                          {r.severity}
                        </Badge>
                      </TableCell>
                      <TableCell className="max-w-[280px]">
                        <p className="text-slate-800">{r.incident}</p>
                        {r.action_taken && (
                          <p className="text-[11px] text-teal-700 mt-0.5">Action: {r.action_taken}</p>
                        )}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant="outline"
                          className={`text-[10px] ${
                            r.status === 'Resolved'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-amber-50 text-amber-700 border-amber-200'
                          }`}
                        >
                          {r.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 text-[11px]"
                          onClick={() => {
                            setEditRecord(r);
                            setEditForm({
                              status: r.status || 'Pending Review',
                              severity: r.severity || 'Minor',
                              actionTaken: r.action_taken || '',
                            });
                          }}
                        >
                          <Edit3 className="w-3 h-3 mr-1" /> Update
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

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Record Disciplinary Incident</DialogTitle>
            <DialogDescription className="text-xs">
              Only students enrolled in {department} are available for selection.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-1">
              <Label htmlFor="hod-disc-student" className="text-xs font-semibold">Student *</Label>
              <Select value={form.studentId} onValueChange={(v) => setForm({ ...form, studentId: v })}>
                <SelectTrigger id="hod-disc-student" className="text-xs">
                  <SelectValue placeholder="Select department student..." />
                </SelectTrigger>
                <SelectContent>
                  {students.map((s) => (
                    <SelectItem key={s.id} value={s.id} className="text-xs">
                      {s.student_id || s.roll_number || 'ID'} — {s.name} (Sem {s.semester || 1})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="hod-disc-severity" className="text-xs font-semibold">Severity *</Label>
                <Select value={form.severity} onValueChange={(v: any) => setForm({ ...form, severity: v })}>
                  <SelectTrigger id="hod-disc-severity" className="text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Minor">Minor</SelectItem>
                    <SelectItem value="Major">Major</SelectItem>
                    <SelectItem value="Critical">Critical</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="hod-disc-date" className="text-xs font-semibold">Incident Date *</Label>
                <Input
                  id="hod-disc-date"
                  type="date"
                  value={form.incidentDate}
                  onChange={(e) => setForm({ ...form, incidentDate: e.target.value })}
                  className="text-xs"
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label htmlFor="hod-disc-desc" className="text-xs font-semibold">Incident Description *</Label>
              <Textarea
                id="hod-disc-desc"
                value={form.incident}
                onChange={(e) => setForm({ ...form, incident: e.target.value })}
                placeholder="Describe the disciplinary incident..."
                rows={3}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="hod-disc-status" className="text-xs font-semibold">Status</Label>
                <Select value={form.status} onValueChange={(v: any) => setForm({ ...form, status: v })}>
                  <SelectTrigger id="hod-disc-status" className="text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Pending Review">Pending Review</SelectItem>
                    <SelectItem value="Under Investigation">Under Investigation</SelectItem>
                    <SelectItem value="Resolved">Resolved</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="hod-disc-action" className="text-xs font-semibold">Action Taken</Label>
                <Input
                  id="hod-disc-action"
                  value={form.actionTaken}
                  onChange={(e) => setForm({ ...form, actionTaken: e.target.value })}
                  placeholder="Optional action..."
                  className="text-xs"
                />
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button size="sm" disabled={!form.studentId || !form.incident.trim() || busy} onClick={handleCreate}>
              {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" /> : null}
              Save Record
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!editRecord} onOpenChange={(o) => !o && setEditRecord(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Update Disciplinary Record</DialogTitle>
            <DialogDescription className="text-xs">
              {editRecord?.student_name} • {editRecord?.incident_date}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-1">
              <Label htmlFor="hod-edit-disc-status" className="text-xs font-semibold">Status</Label>
              <Select value={editForm.status} onValueChange={(v: any) => setEditForm({ ...editForm, status: v })}>
                <SelectTrigger id="hod-edit-disc-status" className="text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Pending Review">Pending Review</SelectItem>
                  <SelectItem value="Under Investigation">Under Investigation</SelectItem>
                  <SelectItem value="Resolved">Resolved</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="hod-edit-disc-severity" className="text-xs font-semibold">Severity</Label>
              <Select value={editForm.severity} onValueChange={(v: any) => setEditForm({ ...editForm, severity: v })}>
                <SelectTrigger id="hod-edit-disc-severity" className="text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Minor">Minor</SelectItem>
                  <SelectItem value="Major">Major</SelectItem>
                  <SelectItem value="Critical">Critical</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="hod-edit-disc-action" className="text-xs font-semibold">Action Taken</Label>
              <Textarea
                id="hod-edit-disc-action"
                value={editForm.actionTaken}
                onChange={(e) => setEditForm({ ...editForm, actionTaken: e.target.value })}
                placeholder="Document action taken..."
                rows={3}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setEditRecord(null)}>Cancel</Button>
            <Button size="sm" disabled={busy} onClick={handleUpdate}>
              {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" /> : null}
              Save Changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
