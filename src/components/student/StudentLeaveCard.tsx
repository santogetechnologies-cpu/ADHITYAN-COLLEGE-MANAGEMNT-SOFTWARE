import { useCallback, useEffect, useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks/use-toast';
import { CalendarOff, CheckCircle2, History, Loader2, Plus, X } from 'lucide-react';
import { campusOpsService, LeaveRow } from '@/services/campusOpsService';
import { useRealtimeSubscription } from '@/hooks/useRealtimeSubscription';

const tone: Record<string, string> = {
  Pending: 'text-amber-700 border-amber-300 bg-amber-50',
  Approved: 'text-emerald-700 border-emerald-300 bg-emerald-50',
  Rejected: 'text-rose-700 border-rose-300 bg-rose-50',
  Cancelled: 'text-slate-500 border-slate-200 bg-slate-50',
};

export function StudentLeaveCard() {
  const { toast } = useToast();
  const today = new Date().toISOString().slice(0, 10);
  const [rows, setRows] = useState<LeaveRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [submittedConfirmation, setSubmittedConfirmation] = useState(false);
  const [form, setForm] = useState({ type: 'Medical', from: today, to: today, reason: '' });
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setRows(await campusOpsService.leaveList());
    } catch {
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useRealtimeSubscription({
    table: 'student_leave_requests',
    onChange: load,
    onReconnect: load,
  });

  const submit = async () => {
    setBusy(true);
    try {
      await campusOpsService.leaveApply(form.type, form.from, form.to, form.reason);
      setSubmittedConfirmation(true);
      setForm({ type: 'Medical', from: today, to: today, reason: '' });
      setShowForm(false);
      await load();
      toast({
        title: 'Submitted',
        description: 'Your leave request has been sent. Your class teacher will review it soon.',
      });
    } catch (e: any) {
      toast({ title: 'Could not send the request', description: e.message, variant: 'destructive' });
    } finally {
      setBusy(false);
    }
  };

  const cancel = async (id: string) => {
    try {
      await campusOpsService.leaveCancel(id);
      toast({ title: 'Request cancelled' });
      await load();
    } catch (e: any) {
      toast({ title: 'Could not cancel', description: e.message, variant: 'destructive' });
    }
  };

  return (
    <Card>
      <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <CardTitle className="text-base flex items-center gap-2">
            <CalendarOff className="w-4 h-4 text-primary" />
            Student Leave Management
          </CardTitle>
          <CardDescription>
            Apply for leave and track approval status and staff replies.
          </CardDescription>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant={showForm ? 'secondary' : 'default'}
            size="sm"
            onClick={() => {
              setShowForm((v) => !v);
              setSubmittedConfirmation(false);
            }}
          >
            {showForm ? <X className="w-4 h-4 mr-1.5" /> : <Plus className="w-4 h-4 mr-1.5" />}
            Apply for Leave
          </Button>
          <Button
            type="button"
            variant={showHistory ? 'secondary' : 'outline'}
            size="sm"
            onClick={() => {
              const next = !showHistory;
              setShowHistory(next);
              if (next) void load();
            }}
          >
            <History className="w-4 h-4 mr-1.5" />
            Leave History ({rows.length})
          </Button>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {submittedConfirmation && (
          <div
            role="status"
            className="flex items-center justify-between gap-3 rounded-lg border border-emerald-300 bg-emerald-50 px-4 py-3 text-emerald-800"
          >
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
              <div>
                <div className="text-sm font-semibold">Submitted</div>
                <div className="text-xs text-emerald-700">
                  Your leave request has been saved and routed for staff review.
                </div>
              </div>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-emerald-800 hover:bg-emerald-100"
              onClick={() => setSubmittedConfirmation(false)}
            >
              <X className="w-4 h-4" />
            </Button>
          </div>
        )}

        {showForm && (
          <div className="rounded-lg border bg-slate-50/60 p-4 space-y-4">
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1">
                <Label>Leave Type</Label>
                <select
                  aria-label="Leave Type"
                  className="w-full border rounded-md h-10 px-3 text-sm bg-white"
                  value={form.type}
                  onChange={(e) => setForm({ ...form, type: e.target.value })}
                >
                  {['Medical', 'Personal', 'Family', 'Event', 'Other'].map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label>From Date</Label>
                <Input
                  aria-label="From Date"
                  type="date"
                  value={form.from}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      from: e.target.value,
                      to: e.target.value > form.to ? e.target.value : form.to,
                    })
                  }
                />
              </div>
              <div className="space-y-1">
                <Label>To Date</Label>
                <Input
                  aria-label="To Date"
                  type="date"
                  min={form.from}
                  value={form.to}
                  onChange={(e) => setForm({ ...form, to: e.target.value })}
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label>Reason</Label>
              <Textarea
                aria-label="Reason"
                value={form.reason}
                onChange={(e) => setForm({ ...form, reason: e.target.value })}
                placeholder="Enter reason for leave (minimum 5 characters)"
              />
            </div>

            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setShowForm(false)}>
                Cancel
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={busy || form.reason.trim().length < 5}
                onClick={submit}
              >
                {busy ? 'Submitting…' : 'Submit Leave Request'}
              </Button>
            </div>
          </div>
        )}

        {showHistory && (
          <div className="rounded-lg border p-3 sm:p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-semibold">Leave Request History</h4>
              <span className="text-xs text-muted-foreground">Live Supabase Records</span>
            </div>

            {loading ? (
              <div className="flex items-center gap-2 py-4 text-sm text-muted-foreground">
                <Loader2 className="w-4 h-4 animate-spin" />
                Loading leave history…
              </div>
            ) : rows.length === 0 ? (
              <p className="text-sm text-slate-500 py-3">No leave requests yet.</p>
            ) : (
              <ul className="divide-y">
                {rows.map((r) => (
                  <li key={r.id} className="py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-sm">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold">{r.leave_type}</span>
                        <span className="text-xs text-muted-foreground font-mono">
                          {r.from_date} → {r.to_date}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600">{r.reason}</p>
                      <p className="text-xs text-slate-700">
                        <span className="font-medium">Staff Reply:</span>{' '}
                        {r.decision_note ? r.decision_note : <span className="text-muted-foreground italic">No reply yet</span>}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <Badge variant="outline" className={tone[r.status]}>
                        {r.status}
                      </Badge>
                      {['Pending', 'Approved'].includes(r.status) && r.to_date >= today && (
                        <Button size="sm" variant="ghost" onClick={() => cancel(r.id)}>
                          Cancel Request
                        </Button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
