import { useMemo, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter
} from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { CheckCircle2, XCircle, Loader2, CalendarCheck } from 'lucide-react';

interface HodStudentLeavesTabProps {
  department: string;
  requests: any[];
  onDecide: (requestId: string, decision: 'Approve' | 'Reject', note?: string) => Promise<void>;
}

export function HodStudentLeavesTab({ department, requests, onDecide }: HodStudentLeavesTabProps) {
  const [filter, setFilter] = useState<'all' | 'Pending' | 'Approved' | 'Rejected'>('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejectId, setRejectId] = useState<string | null>(null);
  const [rejectNote, setRejectNote] = useState('');

  const filtered = useMemo(() => {
    if (filter === 'all') return requests;
    return requests.filter((r) => r.status === filter);
  }, [requests, filter]);

  const handleApprove = async (id: string) => {
    setBusyId(id);
    try {
      await onDecide(id, 'Approve');
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmReject = async () => {
    if (!rejectId || rejectNote.trim().length < 3) return;
    setBusyId(rejectId);
    try {
      await onDecide(rejectId, 'Reject', rejectNote.trim());
      setRejectId(null);
      setRejectNote('');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <CardTitle className="text-lg font-bold flex items-center gap-2">
                <CalendarCheck className="w-5 h-5 text-teal-700" />
                Student Leave Requests ({filtered.length})
              </CardTitle>
              <CardDescription className="text-xs">
                Review and decide leave requests submitted by students in {department}
              </CardDescription>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(['all', 'Pending', 'Approved', 'Rejected'] as const).map((st) => (
                <Button
                  key={st}
                  size="sm"
                  variant={filter === st ? 'default' : 'outline'}
                  className="h-8 text-xs"
                  onClick={() => setFilter(st)}
                >
                  {st === 'all' ? 'All' : st}
                </Button>
              ))}
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {filtered.length === 0 ? (
            <div className="text-center py-10 text-sm text-muted-foreground">
              No student leave requests found for this filter.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="bg-slate-50 text-xs">
                    <TableHead>Student</TableHead>
                    <TableHead>Class / Semester</TableHead>
                    <TableHead>Leave Dates</TableHead>
                    <TableHead>Reason</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.map((r) => (
                    <TableRow key={r.id} className="text-xs">
                      <TableCell>
                        <p className="font-semibold text-slate-900">{r.student_name}</p>
                        <p className="text-[11px] text-slate-500 font-mono">{r.student_code || '—'}</p>
                      </TableCell>
                      <TableCell>
                        <p>{r.class_name || r.course}</p>
                      </TableCell>
                      <TableCell>
                        <p className="font-medium">{r.from_date} to {r.to_date}</p>
                      </TableCell>
                      <TableCell className="max-w-[240px]">
                        <p className="text-slate-700 line-clamp-2">{r.reason}</p>
                        {r.decision_note && (
                          <p className="text-[11px] text-slate-500 mt-0.5">Note: {r.decision_note}</p>
                        )}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant="outline"
                          className={`text-[10px] ${
                            r.status === 'Approved'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : r.status === 'Rejected'
                                ? 'bg-rose-50 text-rose-700 border-rose-200'
                                : 'bg-amber-50 text-amber-700 border-amber-200'
                          }`}
                        >
                          {r.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        {r.status === 'Pending' ? (
                          <div className="flex items-center justify-end gap-1.5">
                            <Button
                              size="sm"
                              className="h-7 px-2.5 text-[11px] bg-teal-700 hover:bg-teal-800 text-white"
                              disabled={busyId === r.id}
                              onClick={() => handleApprove(r.id)}
                            >
                              {busyId === r.id ? (
                                <Loader2 className="w-3 h-3 animate-spin mr-1" />
                              ) : (
                                <CheckCircle2 className="w-3 h-3 mr-1" />
                              )}
                              Approve
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 px-2 text-[11px] text-rose-600 border-rose-200 hover:bg-rose-50"
                              disabled={busyId === r.id}
                              onClick={() => {
                                setRejectId(r.id);
                                setRejectNote('');
                              }}
                            >
                              <XCircle className="w-3 h-3 mr-1" />
                              Reject
                            </Button>
                          </div>
                        ) : (
                          <span className="text-[11px] text-slate-400">Decided</span>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={!!rejectId} onOpenChange={(o) => !o && setRejectId(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Reject Student Leave Request</DialogTitle>
            <DialogDescription className="text-xs">
              Provide a reason for rejecting this student leave request. The student will be notified.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-2">
            <Label htmlFor="hod-reject-student-reason" className="text-xs font-semibold">
              Rejection Note *
            </Label>
            <Textarea
              id="hod-reject-student-reason"
              value={rejectNote}
              onChange={(e) => setRejectNote(e.target.value)}
              placeholder="Enter reason (minimum 3 characters)..."
              rows={3}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setRejectId(null)}>
              Cancel
            </Button>
            <Button
              size="sm"
              variant="destructive"
              disabled={rejectNote.trim().length < 3 || !!busyId}
              onClick={handleConfirmReject}
            >
              Confirm Rejection
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
