import { useMemo, useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { useToast } from '@/hooks/use-toast';
import { campusOpsService } from '@/services/campusOpsService';
import { askText } from '@/lib/dialogs';
import { Loader2, Search, UserCheck, UserX } from 'lucide-react';
import type { LifecycleStudentRow } from './types';

const DISCONTINUATION_REASONS = [
  'Withdrawn',
  'Dropout',
  'Transfer Certificate',
  'Expelled',
  'Other',
] as const;

interface DiscontinuationSectionProps {
  students: LifecycleStudentRow[];
  loading: boolean;
  onRefresh: () => Promise<void>;
}

export function DiscontinuationSection({ students, loading, onRefresh }: DiscontinuationSectionProps) {
  const { toast } = useToast();

  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'active' | 'withdrawn' | 'all'>('active');

  const [target, setTarget] = useState<LifecycleStudentRow | null>(null);
  const [reasonType, setReasonType] = useState<string>('Withdrawn');
  const [effectiveDate, setEffectiveDate] = useState(new Date().toISOString().slice(0, 10));
  const [remarks, setRemarks] = useState('');
  const [duesConfirm, setDuesConfirm] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return students.filter((s) => {
      if (s.status === 'graduated') return false;
      if (statusFilter === 'active' && s.status !== 'active') return false;
      if (statusFilter === 'withdrawn' && !['withdrawn', 'inactive'].includes(s.status)) return false;
      if (q) {
        const hit =
          s.name.toLowerCase().includes(q) ||
          s.student_id.toLowerCase().includes(q) ||
          (s.roll_number || '').toLowerCase().includes(q) ||
          (s.email || '').toLowerCase().includes(q) ||
          (s.department || '').toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [students, query, statusFilter]);

  const openDiscontinue = (student: LifecycleStudentRow) => {
    if (!['active', 'suspended', 'inactive'].includes(student.status)) {
      toast({
        title: 'Cannot Discontinue',
        description: `Student is already ${student.status}.`,
        variant: 'destructive',
      });
      return;
    }
    setTarget(student);
    setReasonType('Withdrawn');
    setEffectiveDate(new Date().toISOString().slice(0, 10));
    setRemarks('');
    setDuesConfirm(null);
  };

  const submitDiscontinue = async (force = false) => {
    if (!target || busy) return;
    if (remarks.trim().length < 3) {
      toast({
        title: 'Remarks Required',
        description: 'Enter at least 3 characters describing the discontinuation reason and remarks.',
        variant: 'destructive',
      });
      return;
    }
    setBusy(true);
    try {
      const res = await campusOpsService.discontinue(
        target.id,
        reasonType,
        remarks.trim(),
        effectiveDate,
        force
      );
      toast({
        title: 'Student Discontinued',
        description: `${target.name} (${target.student_id}) marked withdrawn across all portals.${res?.released_hostel ? ' Hostel allotment vacated.' : ''}`,
      });
      setTarget(null);
      setDuesConfirm(null);
      await onRefresh();
    } catch (e: any) {
      if (e?.code === 'DUES_PENDING') {
        setDuesConfirm(Number(e.dues || 0));
      } else {
        toast({
          title: 'Discontinuation Failed',
          description: e?.message || 'Could not discontinue student.',
          variant: 'destructive',
        });
      }
    } finally {
      setBusy(false);
    }
  };

  const handleReinstate = async (student: LifecycleStudentRow) => {
    const why = await askText(`Enter reason to reinstate ${student.name}:`, {
      title: 'Reinstate Student',
      placeholder: 'e.g. Re-admission approved by Principal',
      confirmLabel: 'Reinstate',
    });
    if (!why || why.trim().length < 3) return;
    setBusy(true);
    try {
      await campusOpsService.reinstate(student.id, why.trim());
      toast({
        title: 'Student Reinstated',
        description: `${student.name} is active again across all portals.`,
      });
      await onRefresh();
    } catch (e: any) {
      toast({
        title: 'Reinstate Failed',
        description: e?.message || 'Could not reinstate student.',
        variant: 'destructive',
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <UserX className="w-4 h-4 text-rose-600" />
            Individual Student Discontinuation
          </CardTitle>
          <CardDescription>
            Search and select an individual student to discontinue, capturing reason, effective date, and remarks. Updates student status across all portals and preserves academic history.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
            <div className="relative flex-1 max-w-md">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-3 text-muted-foreground" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search by Student Name, Student ID, Email, or Department..."
                className="pl-8 h-9 text-xs"
              />
            </div>

            <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v as any)}>
              <SelectTrigger className="w-full sm:w-48 h-9 text-xs"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="active">Active Students</SelectItem>
                <SelectItem value="withdrawn">Discontinued / Withdrawn</SelectItem>
                <SelectItem value="all">All Non-Graduated</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {loading ? (
            <div className="py-10 flex justify-center text-muted-foreground">
              <Loader2 className="w-5 h-5 animate-spin" />
            </div>
          ) : filtered.length === 0 ? (
            <EmptyState
              title="No matching student records"
              description="Try searching by student name, ID, or switching the status filter."
              size="sm"
            />
          ) : (
            <div className="overflow-x-auto border rounded-lg">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Student</TableHead>
                    <TableHead>Department &amp; Semester</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.slice(0, 100).map((s) => (
                    <TableRow key={s.id}>
                      <TableCell>
                        <div className="font-medium text-sm">{s.name}</div>
                        <div className="text-xs font-mono text-muted-foreground">
                          {s.student_id}{s.email ? ` · ${s.email}` : ''}
                        </div>
                      </TableCell>
                      <TableCell className="text-xs">
                        <div>{s.department || '—'}</div>
                        <div className="text-muted-foreground">Semester {s.current_semester}</div>
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={s.status === 'active' ? 'default' : 'destructive'}
                          className={s.status === 'active' ? 'bg-emerald-600 text-xs' : 'text-xs'}
                        >
                          {s.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        {s.status === 'active' ? (
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-xs text-rose-600 border-rose-200 hover:bg-rose-50"
                            disabled={busy}
                            onClick={() => openDiscontinue(s)}
                          >
                            <UserX className="w-3.5 h-3.5 mr-1" /> Discontinue
                          </Button>
                        ) : (
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-xs text-emerald-700 border-emerald-200 hover:bg-emerald-50"
                            disabled={busy}
                            onClick={() => handleReinstate(s)}
                          >
                            <UserCheck className="w-3.5 h-3.5 mr-1" /> Reinstate
                          </Button>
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

      <Dialog open={!!target} onOpenChange={(o) => !o && !busy && setTarget(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Discontinue Student</DialogTitle>
            <DialogDescription>
              {target?.name} ({target?.student_id}) — {target?.department || '—'} · Semester {target?.current_semester}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 text-sm">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Reason *</Label>
              <Select value={reasonType} onValueChange={setReasonType}>
                <SelectTrigger className="text-xs"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {DISCONTINUATION_REASONS.map((r) => (
                    <SelectItem key={r} value={r}>{r}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Discontinuation Date *</Label>
              <Input
                type="date"
                value={effectiveDate}
                onChange={(e) => setEffectiveDate(e.target.value)}
                className="text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Remarks &amp; Details *</Label>
              <Textarea
                rows={3}
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="Enter reason details, TC reference, or administrative remarks..."
                className="text-xs"
                maxLength={500}
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setTarget(null)} disabled={busy}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => submitDiscontinue(false)}
              disabled={busy || remarks.trim().length < 3}
            >
              {busy ? <Loader2 className="w-4 h-4 mr-1.5 animate-spin" /> : null}
              Confirm Discontinuation
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={duesConfirm !== null} onOpenChange={(o) => !o && setDuesConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Pending Fee Dues Detected</AlertDialogTitle>
            <AlertDialogDescription>
              {target?.name} currently has ₹{(duesConfirm ?? 0).toLocaleString('en-IN')} in pending fee dues. Do you want to proceed with discontinuation while keeping the dues on record?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => submitDiscontinue(true)}
              disabled={busy}
              className="bg-rose-600 hover:bg-rose-700"
            >
              Discontinue Anyway
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
