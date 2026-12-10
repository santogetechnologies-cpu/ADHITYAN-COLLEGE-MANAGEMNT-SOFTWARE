import { useCallback, useEffect, useMemo, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  ArrowLeft,
  Building2,
  CheckCircle2,
  Clock,
  GraduationCap,
  Layers,
  Loader2,
  MoreVertical,
  Percent,
  Plus,
  Users,
} from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { supabase } from '@/lib/supabase';
import { db } from '@/services/supabase/database';
import { useToast } from '@/hooks/use-toast';
import { useRealtimeSubscription } from '@/hooks/useRealtimeSubscription';
import type { FeeReceipt, StudentFee } from '@/types/database.types';

const sb: any = supabase;
const inr = (n: number) => `₹${Number(n || 0).toLocaleString('en-IN')}`;

interface EnrolledStudent {
  id: string;
  user_id?: string | null;
  student_id?: string | null;
  roll_number?: string | null;
  name: string;
  department: string;
  class_name?: string | null;
  current_semester?: number | null;
  semester?: number | null;
  status?: string;
}

export function DepartmentSemesterFeeManager({
  onFeesChanged,
}: {
  onFeesChanged?: () => void;
}) {
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [departments, setDepartments] = useState<string[]>([]);
  const [students, setStudents] = useState<EnrolledStudent[]>([]);
  const [fees, setFees] = useState<StudentFee[]>([]);
  const [receipts, setReceipts] = useState<FeeReceipt[]>([]);

  // Navigation state: Department -> Semester -> Student List
  const [selectedDept, setSelectedDept] = useState<string | null>(null);
  const [selectedSem, setSelectedSem] = useState<number | null>(null);

  // Bulk allocation form state
  const [feeType, setFeeType] = useState<'Semester Fee' | 'Exam Fee' | 'Lab Fee' | 'Other Fee'>('Semester Fee');
  const [feeAmount, setFeeAmount] = useState('');
  const [dueDate, setDueDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 30);
    return d.toISOString().slice(0, 10);
  });
  const [allocating, setAllocating] = useState(false);

  // 3-dot Discount / Scholarship dialog state
  const [discountTarget, setDiscountTarget] = useState<{
    student: EnrolledStudent;
    stuFees: StudentFee[];
  } | null>(null);
  const [adjType, setAdjType] = useState<'Discount' | 'Scholarship'>('Discount');
  const [adjMode, setAdjMode] = useState<'fixed' | 'percent'>('fixed');
  const [adjValue, setAdjValue] = useState('');
  const [adjReason, setAdjReason] = useState('');
  const [adjRemarks, setAdjRemarks] = useState('');
  const [savingAdj, setSavingAdj] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const [deptsRes, stuRes, feesRes, rcptsRes] = await Promise.all([
        db.getDepartments().catch(() => []),
        sb
          .from('students')
          .select('id, user_id, student_id, roll_number, name, department, class_name, current_semester, status')
          .eq('status', 'active')
          .order('name'),
        sb.from('student_fees').select('*').order('created_at', { ascending: false }),
        sb.from('fee_receipts').select('*').order('payment_date', { ascending: false }),
      ]);

      const stuList = (stuRes.data || []) as EnrolledStudent[];
      const feeList = (feesRes.data || []) as StudentFee[];
      const rcptList = (rcptsRes.data || []) as FeeReceipt[];

      const deptSet = new Set<string>();
      (deptsRes || []).forEach((d: any) => {
        if (d?.name) deptSet.add(d.name);
      });
      stuList.forEach((s) => {
        if (s.department) deptSet.add(s.department);
      });
      feeList.forEach((f: any) => {
        if (f.department) deptSet.add(f.department);
      });

      setDepartments(Array.from(deptSet).sort());
      setStudents(stuList);
      setFees(feeList);
      setReceipts(rcptList);
    } catch (err) {
      console.error('Failed to load department/semester fee data:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useRealtimeSubscription({ table: 'student_fees', onChange: loadData, onReconnect: loadData });
  useRealtimeSubscription({ table: 'fee_receipts', onChange: loadData, onReconnect: loadData });

  // Helper: map student_id (could be students.id or user_id)
  const studentMatchesFee = (s: EnrolledStudent, f: any) =>
    f.student_id === s.id || f.student_record_id === s.id || (s.user_id && f.student_id === s.user_id);

  const getFeeSemester = (f: any): number | null => {
    const raw = String(f.term_label || '');
    const m = raw.match(/\d+/);
    return m ? Number(m[0]) : null;
  };

  // Level 1: Department summary cards
  const departmentCards = useMemo(() => {
    return departments.map((dept) => {
      const deptStudents = students.filter((s) => s.department === dept);
      const deptFees = fees.filter(
        (f: any) =>
          deptStudents.some((s) => studentMatchesFee(s, f)) ||
          String(f.class_name || '').toLowerCase().includes(dept.toLowerCase())
      );
      const totalAllocated = deptFees.reduce(
        (sum, f: any) => sum + Number(f.total_due ?? 0) + Number(f.paid_amount ?? 0),
        0
      );
      const totalPaid = deptFees.reduce((sum, f: any) => sum + Number(f.paid_amount ?? 0), 0);
      const totalPending = deptFees.reduce((sum, f: any) => sum + Number(f.total_due ?? 0), 0);
      return {
        dept,
        studentCount: deptStudents.length,
        totalAllocated,
        totalPaid,
        totalPending,
      };
    });
  }, [departments, students, fees]);

  // Level 2: Semester cards for selectedDept
  const semesterCards = useMemo(() => {
    if (!selectedDept) return [];
    const deptStudents = students.filter((s) => s.department === selectedDept);
    const semSet = new Set<number>();
    deptStudents.forEach((s) => {
      const sem = Number(s.current_semester || s.semester || 1);
      if (sem > 0) semSet.add(sem);
    });
    fees
      .filter((f: any) => String(f.class_name || '').toLowerCase().includes(selectedDept.toLowerCase()))
      .forEach((f: any) => {
        const s = getFeeSemester(f);
        if (s && s > 0) semSet.add(s);
      });

    if (semSet.size === 0) {
      [1, 2, 3, 4, 5, 6].forEach((n) => semSet.add(n));
    }

    return Array.from(semSet)
      .sort((a, b) => a - b)
      .map((sem) => {
        const semStudents = deptStudents.filter(
          (s) => Number(s.current_semester || s.semester || 1) === sem
        );
        const semFees = fees.filter(
          (f: any) =>
            semStudents.some((s) => studentMatchesFee(s, f)) &&
            (getFeeSemester(f) === sem || getFeeSemester(f) === null)
        );
        const allocatedCount = semStudents.filter((s) =>
          semFees.some((f: any) => studentMatchesFee(s, f))
        ).length;
        const totalAllocated = semFees.reduce(
          (sum, f: any) => sum + Number(f.total_due ?? 0) + Number(f.paid_amount ?? 0),
          0
        );
        const totalPaid = semFees.reduce((sum, f: any) => sum + Number(f.paid_amount ?? 0), 0);
        const totalPending = semFees.reduce((sum, f: any) => sum + Number(f.total_due ?? 0), 0);
        const status =
          semStudents.length === 0
            ? 'No Students'
            : allocatedCount === semStudents.length
              ? 'Allocated'
              : allocatedCount > 0
                ? 'Partially Allocated'
                : 'Not Allocated';

        return {
          sem,
          studentCount: semStudents.length,
          allocatedCount,
          totalAllocated,
          totalPaid,
          totalPending,
          status,
        };
      });
  }, [selectedDept, students, fees]);

  // Level 3: Student list for selectedDept + selectedSem
  const semesterStudents = useMemo(() => {
    if (!selectedDept || selectedSem === null) return [];
    const list = students.filter(
      (s) =>
        s.department === selectedDept &&
        Number(s.current_semester || s.semester || 1) === selectedSem
    );
    return list.map((s) => {
      const stuFees = fees.filter(
        (f: any) => studentMatchesFee(s, f) && (getFeeSemester(f) === selectedSem || getFeeSemester(f) === null)
      );
      const totalAllocated = stuFees.reduce(
        (sum, f: any) => sum + Number(f.total_due ?? 0) + Number(f.paid_amount ?? 0),
        0
      );
      const paidAmount = stuFees.reduce((sum, f: any) => sum + Number(f.paid_amount ?? 0), 0);
      const balanceDue = stuFees.reduce((sum, f: any) => sum + Number(f.total_due ?? 0), 0);

      const stuReceipts = receipts.filter(
        (r: any) =>
          r.student_id === s.id ||
          (s.user_id && r.student_id === s.user_id) ||
          (s.roll_number && r.roll_number === s.roll_number)
      );
      const latestReceipt = stuReceipts[0];

      const paymentStatus =
        stuFees.length === 0
          ? 'Not Allocated'
          : balanceDue <= 0
            ? 'Paid'
            : paidAmount > 0
              ? 'Partially Paid'
              : 'Pending';

      return {
        student: s,
        stuFees,
        totalAllocated,
        paidAmount,
        balanceDue,
        paymentStatus,
        latestReceipt,
      };
    });
  }, [selectedDept, selectedSem, students, fees, receipts]);

  const handleBulkAllocate = async () => {
    if (!selectedDept || selectedSem === null) return;
    const amt = Number(feeAmount);
    if (!amt || amt <= 0) {
      toast({ title: 'Enter a valid fee amount', variant: 'destructive' });
      return;
    }
    if (semesterStudents.length === 0) {
      toast({ title: 'No enrolled students in this semester', variant: 'destructive' });
      return;
    }

    setAllocating(true);
    try {
      let created = 0;
      let skipped = 0;
      const payloads: any[] = [];

      for (const row of semesterStudents) {
        // student_fees.student_id references profiles(id) (nullable); student_record_id references students(id)
        const targetProfileId = row.student.user_id || null;
        // Prevent duplicate allocation for the same student, semester, and feeType
        const alreadyExists = row.stuFees.some(
          (f: any) =>
            (f.description || 'Semester Fee').toLowerCase() === feeType.toLowerCase() &&
            (getFeeSemester(f) === selectedSem || getFeeSemester(f) === null)
        );
        if (alreadyExists) {
          skipped++;
          continue;
        }

        payloads.push({
          student_id: targetProfileId,
          student_record_id: row.student.id,
          student_code: row.student.student_id || row.student.roll_number || null,
          student_name: row.student.name,
          class_name: row.student.class_name || `${selectedDept} - Semester ${selectedSem}`,
          term_label: `Semester ${selectedSem}`,
          description: feeType,
          original_amount: amt,
          total_due: amt,
          paid_amount: 0,
          status: 'pending',
          due_date: dueDate,
        });
        created++;
      }

      if (payloads.length > 0) {
        const { error } = await sb.from('student_fees').insert(payloads);
        if (error) throw error;
      }

      toast({
        title: `${feeType} Allocated`,
        description: `Allocated to ${created} student(s).${skipped > 0 ? ` Skipped ${skipped} duplicate(s).` : ''}`,
      });
      setFeeAmount('');
      await loadData();
      onFeesChanged?.();
    } catch (err: any) {
      toast({
        title: 'Allocation failed',
        description: err?.message || 'Could not allocate semester fees.',
        variant: 'destructive',
      });
    } finally {
      setAllocating(false);
    }
  };

  const handleApplyAdjustment = async () => {
    if (!discountTarget) return;
    const pendingFees = discountTarget.stuFees.filter((f: any) => Number(f.total_due ?? 0) > 0);
    if (pendingFees.length === 0) {
      toast({ title: 'No pending fee balance to adjust', variant: 'destructive' });
      return;
    }
    const val = Number(adjValue);
    if (!val || val <= 0) {
      toast({ title: 'Enter a valid amount or percentage', variant: 'destructive' });
      return;
    }
    if (!adjReason.trim()) {
      toast({ title: 'Reason is required', variant: 'destructive' });
      return;
    }

    setSavingAdj(true);
    try {
      const targetFee: any = pendingFees[0];
      const currentDue = Number(targetFee.total_due ?? 0);
      const currentWaived = Number(targetFee.waived_amount ?? 0);
      const deduction =
        adjMode === 'percent' ? Math.round((currentDue * Math.min(100, val)) / 100) : Math.min(currentDue, val);
      const newDue = Math.max(0, currentDue - deduction);
      const newWaived = currentWaived + deduction;
      const newStatus = newDue <= 0 ? 'paid' : Number(targetFee.paid_amount ?? 0) > 0 ? 'partially_paid' : 'pending';
      const note = `${adjType}: ${adjReason.trim()}${adjRemarks.trim() ? ` (${adjRemarks.trim()})` : ''}`;
      const updatedDesc = targetFee.description ? `${targetFee.description} [${note}]` : note;

      const { error } = await sb
        .from('student_fees')
        .update({
          waived_amount: newWaived,
          total_due: newDue,
          status: newStatus,
          description: updatedDesc,
        })
        .eq('id', targetFee.id);
      if (error) throw error;

      toast({
        title: `${adjType} Applied`,
        description: `Deducted ${inr(deduction)} for ${discountTarget.student.name}. New balance: ${inr(newDue)}.`,
      });
      setDiscountTarget(null);
      setAdjValue('');
      setAdjReason('');
      setAdjRemarks('');
      await loadData();
      onFeesChanged?.();
    } catch (err: any) {
      toast({
        title: 'Adjustment failed',
        description: err?.message || 'Could not apply discount/scholarship.',
        variant: 'destructive',
      });
    } finally {
      setSavingAdj(false);
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center py-12">
        <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Breadcrumb Navigation */}
      <div className="flex items-center justify-between bg-white p-3.5 rounded-2xl border border-slate-200 shadow-2xs">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <button
            type="button"
            onClick={() => {
              setSelectedDept(null);
              setSelectedSem(null);
            }}
            className={`hover:text-[#1D61E7] transition-colors ${!selectedDept ? 'text-[#1D61E7]' : 'text-slate-500'}`}
          >
            All Departments
          </button>
          {selectedDept && (
            <>
              <span className="text-slate-300">/</span>
              <button
                type="button"
                onClick={() => setSelectedSem(null)}
                className={`hover:text-[#1D61E7] transition-colors ${selectedSem === null ? 'text-[#1D61E7]' : 'text-slate-500'}`}
              >
                {selectedDept}
              </button>
            </>
          )}
          {selectedSem !== null && (
            <>
              <span className="text-slate-300">/</span>
              <span className="text-[#1D61E7]">Semester {selectedSem}</span>
            </>
          )}
        </div>
        {(selectedDept || selectedSem !== null) && (
          <Button
            size="sm"
            variant="outline"
            className="h-8 text-xs"
            onClick={() => {
              if (selectedSem !== null) setSelectedSem(null);
              else setSelectedDept(null);
            }}
          >
            <ArrowLeft className="w-3.5 h-3.5 mr-1" /> Back
          </Button>
        )}
      </div>

      {/* LEVEL 1: DEPARTMENT CARDS */}
      {!selectedDept && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {departmentCards.map((d) => (
            <Card
              key={d.dept}
              onClick={() => setSelectedDept(d.dept)}
              className="cursor-pointer hover:border-[#1D61E7] hover:shadow-md transition-all rounded-2xl"
            >
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between">
                  <div className="p-2 rounded-xl bg-blue-50 text-[#1D61E7]">
                    <Building2 className="w-5 h-5" />
                  </div>
                  <Badge variant="outline" className="text-xs">
                    <Users className="w-3 h-3 mr-1" /> {d.studentCount} Students
                  </Badge>
                </div>
                <CardTitle className="text-base mt-2">{d.dept}</CardTitle>
              </CardHeader>
              <CardContent className="grid grid-cols-3 gap-2 pt-2 border-t text-xs">
                <div>
                  <div className="text-slate-400">Allocated</div>
                  <div className="font-bold text-slate-900">{inr(d.totalAllocated)}</div>
                </div>
                <div>
                  <div className="text-slate-400">Collected</div>
                  <div className="font-bold text-emerald-600">{inr(d.totalPaid)}</div>
                </div>
                <div>
                  <div className="text-slate-400">Pending</div>
                  <div className="font-bold text-amber-600">{inr(d.totalPending)}</div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* LEVEL 2: SEMESTER CARDS */}
      {selectedDept && selectedSem === null && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {semesterCards.map((s) => (
            <Card
              key={s.sem}
              onClick={() => setSelectedSem(s.sem)}
              className="cursor-pointer hover:border-[#1D61E7] hover:shadow-md transition-all rounded-2xl"
            >
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between">
                  <div className="p-2 rounded-xl bg-indigo-50 text-indigo-600">
                    <Layers className="w-5 h-5" />
                  </div>
                  <Badge
                    variant={s.status === 'Allocated' ? 'default' : 'outline'}
                    className={
                      s.status === 'Allocated'
                        ? 'bg-emerald-600 text-white'
                        : s.status === 'Partially Allocated'
                          ? 'border-amber-400 text-amber-700'
                          : ''
                    }
                  >
                    {s.status}
                  </Badge>
                </div>
                <CardTitle className="text-base mt-2 flex items-center justify-between">
                  <span>Semester {s.sem}</span>
                  <span className="text-xs font-normal text-slate-500">
                    {s.allocatedCount}/{s.studentCount} allocated
                  </span>
                </CardTitle>
              </CardHeader>
              <CardContent className="grid grid-cols-3 gap-2 pt-2 border-t text-xs">
                <div>
                  <div className="text-slate-400">Allocated</div>
                  <div className="font-bold text-slate-900">{inr(s.totalAllocated)}</div>
                </div>
                <div>
                  <div className="text-slate-400">Paid</div>
                  <div className="font-bold text-emerald-600">{inr(s.totalPaid)}</div>
                </div>
                <div>
                  <div className="text-slate-400">Pending</div>
                  <div className="font-bold text-amber-600">{inr(s.totalPending)}</div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* LEVEL 3: ENROLLED STUDENTS & BULK SEMESTER FEE ALLOCATION */}
      {selectedDept && selectedSem !== null && (
        <div className="space-y-4">
          {/* Bulk Allocation Card */}
          <Card className="rounded-2xl border-blue-200 bg-blue-50/40">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm flex items-center gap-2">
                <GraduationCap className="w-4 h-4 text-[#1D61E7]" />
                Bulk Fee Allocation — {selectedDept} (Semester {selectedSem})
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
                <div>
                  <Label className="text-xs">Fee Type</Label>
                  <Select value={feeType} onValueChange={(v: any) => setFeeType(v)}>
                    <SelectTrigger className="h-9 text-xs bg-white mt-1">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Semester Fee">Semester Fee</SelectItem>
                      <SelectItem value="Exam Fee">Exam Fee</SelectItem>
                      <SelectItem value="Lab Fee">Lab Fee</SelectItem>
                      <SelectItem value="Other Fee">Other Fee</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label className="text-xs">Amount (₹)</Label>
                  <Input
                    type="number"
                    min="1"
                    placeholder="e.g. 25000"
                    value={feeAmount}
                    onChange={(e) => setFeeAmount(e.target.value)}
                    className="h-9 text-xs bg-white mt-1"
                  />
                </div>
                <div>
                  <Label className="text-xs">Due Date</Label>
                  <Input
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="h-9 text-xs bg-white mt-1"
                  />
                </div>
                <Button
                  onClick={handleBulkAllocate}
                  disabled={allocating || semesterStudents.length === 0}
                  className="h-9 text-xs font-bold bg-[#1D61E7] hover:bg-[#1550c4] text-white"
                >
                  {allocating ? (
                    <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                  ) : (
                    <Plus className="w-3.5 h-3.5 mr-1.5" />
                  )}
                  Allocate to {semesterStudents.length} Student(s)
                </Button>
              </div>
            </CardContent>
          </Card>

          {/* Enrolled Student Payment & Allocation List */}
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-2xs">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px] font-bold">
                  <tr>
                    <th className="p-3">Student ID &amp; Name</th>
                    <th className="p-3">Semester Fee</th>
                    <th className="p-3">Paid Amount</th>
                    <th className="p-3">Balance Due</th>
                    <th className="p-3">Status</th>
                    <th className="p-3">Payment Date &amp; Txn ID</th>
                    <th className="p-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {semesterStudents.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="p-8 text-center text-slate-400">
                        No active enrolled students found in {selectedDept} — Semester {selectedSem}.
                      </td>
                    </tr>
                  ) : (
                    semesterStudents.map((row) => (
                      <tr key={row.student.id} className="hover:bg-slate-50/50">
                        <td className="p-3">
                          <div className="font-bold text-slate-900">{row.student.name}</div>
                          <div className="text-[10px] text-slate-400 font-mono">
                            {row.student.student_id || row.student.roll_number || row.student.id.slice(0, 8)}
                          </div>
                        </td>
                        <td className="p-3 font-semibold text-slate-900">{inr(row.totalAllocated)}</td>
                        <td className="p-3 font-bold text-emerald-600">{inr(row.paidAmount)}</td>
                        <td className="p-3 font-bold text-amber-600">{inr(row.balanceDue)}</td>
                        <td className="p-3">
                          {row.paymentStatus === 'Paid' ? (
                            <Badge className="bg-emerald-100 text-emerald-700 hover:bg-emerald-100 text-[10px]">
                              <CheckCircle2 className="w-3 h-3 mr-1" /> Paid
                            </Badge>
                          ) : row.paymentStatus === 'Partially Paid' ? (
                            <Badge className="bg-blue-100 text-blue-700 hover:bg-blue-100 text-[10px]">
                              Partially Paid
                            </Badge>
                          ) : row.paymentStatus === 'Pending' ? (
                            <Badge className="bg-amber-100 text-amber-700 hover:bg-amber-100 text-[10px]">
                              <Clock className="w-3 h-3 mr-1" /> Pending
                            </Badge>
                          ) : (
                            <Badge variant="outline" className="text-[10px] text-slate-400">
                              Not Allocated
                            </Badge>
                          )}
                        </td>
                        <td className="p-3 font-mono text-[11px] text-slate-500">
                          {row.latestReceipt ? (
                            <div>
                              <div>{new Date(row.latestReceipt.payment_date).toLocaleDateString('en-IN')}</div>
                              <div className="text-[10px] text-[#1D61E7]">
                                {(row.latestReceipt as any).transaction_id || row.latestReceipt.receipt_number}
                              </div>
                            </div>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="p-3 text-right">
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button size="icon" variant="ghost" className="h-7 w-7">
                                <MoreVertical className="w-4 h-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem
                                disabled={row.balanceDue <= 0}
                                onClick={() => {
                                  setDiscountTarget({ student: row.student, stuFees: row.stuFees });
                                  setAdjType('Discount');
                                  setAdjMode('fixed');
                                  setAdjValue('');
                                  setAdjReason('');
                                  setAdjRemarks('');
                                }}
                              >
                                <Percent className="w-3.5 h-3.5 mr-2 text-purple-600" />
                                Apply Discount / Scholarship
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Discount & Scholarship Dialog */}
      <Dialog open={!!discountTarget} onOpenChange={(o) => { if (!o) setDiscountTarget(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Apply Discount / Scholarship</DialogTitle>
            <DialogDescription>
              {discountTarget?.student.name} — Current Balance:{' '}
              {inr(
                (discountTarget?.stuFees || []).reduce((s, f: any) => s + Number(f.total_due ?? 0), 0)
              )}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2 text-xs">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label className="text-xs">Type</Label>
                <Select value={adjType} onValueChange={(v: any) => setAdjType(v)}>
                  <SelectTrigger className="h-8 text-xs mt-1"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Discount">Discount</SelectItem>
                    <SelectItem value="Scholarship">Scholarship</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-xs">Calculation Mode</Label>
                <Select value={adjMode} onValueChange={(v: any) => setAdjMode(v)}>
                  <SelectTrigger className="h-8 text-xs mt-1"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="fixed">Fixed Amount (₹)</SelectItem>
                    <SelectItem value="percent">Percentage (%)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div>
              <Label className="text-xs">{adjMode === 'percent' ? 'Percentage (%)' : 'Amount (₹)'}</Label>
              <Input
                type="number"
                min="1"
                max={adjMode === 'percent' ? '100' : undefined}
                value={adjValue}
                onChange={(e) => setAdjValue(e.target.value)}
                placeholder={adjMode === 'percent' ? 'e.g. 25' : 'e.g. 5000'}
                className="h-8 text-xs mt-1"
              />
            </div>
            <div>
              <Label className="text-xs">Reason *</Label>
              <Input
                value={adjReason}
                onChange={(e) => setAdjReason(e.target.value)}
                placeholder="e.g. Merit Scholarship / Financial Aid"
                className="h-8 text-xs mt-1"
              />
            </div>
            <div>
              <Label className="text-xs">Remarks</Label>
              <Input
                value={adjRemarks}
                onChange={(e) => setAdjRemarks(e.target.value)}
                placeholder="Optional approval reference or notes"
                className="h-8 text-xs mt-1"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setDiscountTarget(null)}>Cancel</Button>
            <Button size="sm" onClick={handleApplyAdjustment} disabled={savingAdj}>
              {savingAdj ? 'Applying...' : `Apply ${adjType}`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
