import { supabase } from '@/lib/supabase';
import { db } from '@/services/supabase/database';
import type { ReceptionEnquiry } from '@/types/database.types';

export type OverviewDateRange = 'all' | 'today' | '7d' | '30d' | 'month';

export interface ExecutiveOverviewRawData {
  profiles: any[];
  departments: any[];
  admissions: any[];
  fees: any[];
  transactions: any[];
  payrollRuns: any[];
  staffLeaves: any[];
  naac: any[];
  attendanceMetrics: { rate: number; totalRecords: number; presentRecords: number };
  examResults: any[];
  vehicles: any[];
  hostelRooms: any[];
  libraryBooks: any[];
  libraryCirculation: any[];
  inventoryItems: any[];
  inventoryTx: any[];
  concerns: any[];
  enquiries: ReceptionEnquiry[];
  auditLogs: any[];
}

export interface ExecutiveOverviewMetrics {
  dateRange: OverviewDateRange;
  syncedAt: string;
  users: {
    total: number;
    active: number;
    students: number;
    parents: number;
    teachers: number;
    staffAndAdmin: number;
  };
  financials: {
    feeCollected: number;
    admissionDeposits: number;
    otherIncome: number;
    totalRevenue: number;
    pendingDues: number;
    totalExpectedFees: number;
    collectionHealth: number | null;
    totalExpenses: number;
    payrollExpenses: number;
    operationalExpenses: number;
    netBalance: number;
    revenueTimeline: Array<{ date: string; revenue: number; expense: number }>;
    categoryBreakdown: Array<{ category: string; collected: number; pending: number }>;
  };
  payroll: {
    activeRunsCount: number;
    draftRunsCount: number;
    draftNetTotal: number;
    disbursedRunsCount: number;
    disbursedNetTotal: number;
  };
  admissions: {
    total: number;
    pending: number;
    approvedOrEnrolled: number;
    rejected: number;
  };
  academics: {
    attendanceRate: number | null;
    attendanceRecords: number;
    examResultCount: number;
    examAveragePct: number | null;
    examPassRate: number | null;
  };
  departments: Array<{
    id: string;
    name: string;
    code: string;
    students: number;
    faculty: number;
  }>;
  moduleStatus: Array<{
    module: string;
    completion: number | null;
    summary: string;
    status: 'operational' | 'in-progress' | 'empty';
    route: string;
  }>;
  pendingActions: Array<{
    type: string;
    count: number;
    urgency: 'high' | 'medium' | 'low';
    route: string;
  }>;
  activities: Array<{
    id: string;
    activity: string;
    user: string;
    timestamp: string;
    displayTime: string;
    type: 'success' | 'warning' | 'info';
  }>;
  enquiries: ReceptionEnquiry[];
}

const EXPENSE_TYPES = new Set([
  'expense',
  'debit',
  'refund',
  'payroll',
  'salary',
  'maintenance',
  'office_supplies',
  'petty_cash',
  'vendor',
  'purchase',
]);

function isApprovedTx(status?: string): boolean {
  const s = String(status || 'approved').trim().toLowerCase();
  return !['rejected', 'cancelled', 'failed', 'void'].includes(s);
}

function getCutoffDate(range: OverviewDateRange): Date | null {
  const now = new Date();
  if (range === 'all') return null;
  if (range === 'today') {
    return new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  }
  if (range === 'month') {
    return new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
  }
  const days = range === '7d' ? 7 : 30;
  return new Date(now.getTime() - days * 86_400_000);
}

function inRange(dateValue: string | null | undefined, cutoff: Date | null): boolean {
  if (!cutoff) return true;
  if (!dateValue) return false;
  const parsed = new Date(dateValue);
  return !Number.isNaN(parsed.getTime()) && parsed >= cutoff;
}

function formatShortTime(ts?: string): string {
  if (!ts) return 'Recent';
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return String(ts);
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function computeExecutiveOverview(
  raw: ExecutiveOverviewRawData,
  dateRange: OverviewDateRange = 'all'
): ExecutiveOverviewMetrics {
  const cutoff = getCutoffDate(dateRange);

  // 1. Users & Role Breakdown
  const profiles = raw.profiles || [];
  const activeProfiles = profiles.filter((p) => (p.status || 'active') === 'active');
  const students = activeProfiles.filter((p) => p.role === 'student').length;
  const parents = activeProfiles.filter((p) => p.role === 'parent').length;
  const teachers = activeProfiles.filter((p) => p.role === 'teacher' || p.role === 'hod').length;
  const staffAndAdmin = activeProfiles.filter((p) => p.role !== 'student' && p.role !== 'parent').length;

  // 2. Reconciled Financials (no double-counting between student_fees & finance_transactions)
  const filteredFees = (raw.fees || []).filter((f) => inRange(f.created_at || f.due_date, cutoff));
  const filteredTx = (raw.transactions || []).filter((t) => inRange(t.created_at || t.date, cutoff));

  // Pending dues come from student_fees.total_due (fallback to original_amount - waived - paid if total_due absent)
  const feeCollected = filteredFees.reduce((sum, f) => sum + Math.max(0, Number(f.paid_amount ?? 0)), 0);
  const pendingDues = filteredFees.reduce((sum, f) => {
    const due =
      f.total_due !== undefined && f.total_due !== null
        ? Number(f.total_due)
        : Number(f.original_amount ?? 0) - Number(f.waived_amount ?? 0) - Number(f.paid_amount ?? 0);
    return sum + Math.max(0, due);
  }, 0);
  const totalExpectedFees = feeCollected + pendingDues;
  const collectionHealth = totalExpectedFees > 0 ? Math.min(100, Math.round((feeCollected / totalExpectedFees) * 100)) : null;

  let admissionDeposits = 0;
  let otherIncome = 0;
  let payrollExpenses = 0;
  let operationalExpenses = 0;

  const timelineMap = new Map<string, { revenue: number; expense: number }>();
  const bumpTimeline = (dateStr: string | undefined, rev: number, exp: number) => {
    const key = dateStr ? String(dateStr).slice(0, 10) : 'Unknown';
    const cur = timelineMap.get(key) || { revenue: 0, expense: 0 };
    cur.revenue += rev;
    cur.expense += exp;
    timelineMap.set(key, cur);
  };

  for (const t of filteredTx) {
    if (!isApprovedTx(t.status)) continue;
    const amt = Math.max(0, Number(t.amount ?? 0));
    const typeLow = String(t.type || '').trim().toLowerCase();
    const dateKey = t.created_at || t.date;

    if (EXPENSE_TYPES.has(typeLow)) {
      if (typeLow === 'payroll' || typeLow === 'salary') payrollExpenses += amt;
      else operationalExpenses += amt;
      bumpTimeline(dateKey, 0, amt);
    } else if (typeLow === 'fee payment' || typeLow === 'fee_payment') {
      // Fee Payment in finance_transactions mirrors student_fees.paid_amount; track on timeline only (avoid double-count!)
      bumpTimeline(dateKey, amt, 0);
    } else if (typeLow === 'admission deposit' || typeLow === 'admission_deposit') {
      admissionDeposits += amt;
      bumpTimeline(dateKey, amt, 0);
    } else {
      otherIncome += amt;
      bumpTimeline(dateKey, amt, 0);
    }
  }

  // If student_fees had payments with no mirrored Fee Payment transaction in range, keep feeCollected accurate
  const totalRevenue = feeCollected + admissionDeposits + otherIncome;
  const totalExpenses = payrollExpenses + operationalExpenses;
  const netBalance = totalRevenue - totalExpenses;

  const revenueTimeline = Array.from(timelineMap.entries())
    .filter(([date]) => date !== 'Unknown')
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, vals]) => ({
      date: formatShortTime(date),
      revenue: vals.revenue,
      expense: vals.expense,
    }));

  const categoryBuckets: Record<string, { collected: number; pending: number }> = {
    'Tuition & Fees': { collected: 0, pending: 0 },
    'Admission Deposits': { collected: admissionDeposits, pending: 0 },
    Hostel: { collected: 0, pending: 0 },
    Transport: { collected: 0, pending: 0 },
    'Exam & Lab': { collected: 0, pending: 0 },
    Other: { collected: otherIncome, pending: 0 },
  };

  const normalizeFeeCategory = (rawDesc?: string) => {
    const s = String(rawDesc || '').toLowerCase();
    if (s.includes('hostel') || s.includes('mess') || s.includes('dorm')) return 'Hostel';
    if (s.includes('transport') || s.includes('bus') || s.includes('fleet')) return 'Transport';
    if (s.includes('exam') || s.includes('lab') || s.includes('library')) return 'Exam & Lab';
    return 'Tuition & Fees';
  };

  for (const f of filteredFees) {
    const cat = normalizeFeeCategory(f.description || f.term_label || f.fee_type);
    const paid = Math.max(0, Number(f.paid_amount ?? 0));
    const due = Math.max(0, Number(f.total_due ?? 0));
    categoryBuckets[cat].collected += paid;
    categoryBuckets[cat].pending += due;
  }

  const categoryBreakdown = Object.entries(categoryBuckets).map(([category, vals]) => ({
    category,
    collected: vals.collected,
    pending: vals.pending,
  }));

  // 3. Payroll Runs (exclude Cancelled)
  const validRuns = (raw.payrollRuns || []).filter((r) => String(r.status || '').toLowerCase() !== 'cancelled' && inRange(r.created_at || r.run_date, cutoff));
  const draftRuns = validRuns.filter((r) => ['draft', 'pending', 'submitted', 'approved'].includes(String(r.status || '').toLowerCase()));
  const disbursedRuns = validRuns.filter((r) => ['disbursed', 'paid', 'completed'].includes(String(r.status || '').toLowerCase()));
  const draftNetTotal = draftRuns.reduce((s, r) => s + Math.max(0, Number(r.total_net_disbursed ?? 0)), 0);
  const disbursedNetTotal = disbursedRuns.reduce((s, r) => s + Math.max(0, Number(r.total_net_disbursed ?? 0)), 0);

  // 4. Admissions
  const filteredAdmissions = (raw.admissions || []).filter((a) => inRange(a.created_at || a.submitted_at, cutoff));
  const pendingAdmissions = filteredAdmissions.filter((a) => ['Submitted', 'Under Review', 'Pending'].includes(a.status));
  const approvedOrEnrolledAdmissions = filteredAdmissions.filter((a) => ['Approved', 'Enrolled', 'Confirmed'].includes(a.status));
  const rejectedAdmissions = filteredAdmissions.filter((a) => a.status === 'Rejected');

  // 5. Academics (Attendance & Exams)
  const att = raw.attendanceMetrics || { rate: 0, totalRecords: 0, presentRecords: 0 };
  const examResults = (raw.examResults || []).filter((e) => inRange(e.created_at, cutoff));
  let examAveragePct: number | null = null;
  let examPassRate: number | null = null;
  if (examResults.length > 0) {
    const pcts = examResults.map((r) => {
      const maxM = Number(r.max_marks || 100);
      return maxM > 0 ? (Number(r.marks_obtained || 0) / maxM) * 100 : 0;
    });
    examAveragePct = Math.round(pcts.reduce((a, b) => a + b, 0) / pcts.length);
    const passed = examResults.filter((r) => {
      const maxM = Number(r.max_marks || 100);
      return maxM > 0 ? (Number(r.marks_obtained || 0) / maxM) * 100 >= 40 : false;
    }).length;
    examPassRate = Math.round((passed / examResults.length) * 100);
  }

  // 6. Departments
  const departments = (raw.departments || []).map((d) => {
    const dNameLow = String(d.name || '').trim().toLowerCase();
    const dCodeLow = String(d.code || '').trim().toLowerCase();
    const deptStudents = activeProfiles.filter(
      (p) =>
        p.role === 'student' &&
        (String(p.department || '').trim().toLowerCase() === dNameLow ||
          String(p.department || '').trim().toLowerCase() === dCodeLow ||
          String(p.class_name || '').toLowerCase().includes(dNameLow))
    ).length;
    const deptFaculty = activeProfiles.filter(
      (p) =>
        (p.role === 'teacher' || p.role === 'hod') &&
        (String(p.department || '').trim().toLowerCase() === dNameLow ||
          String(p.department || '').trim().toLowerCase() === dCodeLow)
    ).length;
    return {
      id: d.id,
      name: d.name,
      code: d.code || '',
      students: deptStudents,
      faculty: deptFaculty,
    };
  });

  // 7. Module Core Status (NAAC, Finance, Hostel, Library, Store, Transport)
  const naacRows = raw.naac || [];
  const naacPct = naacRows.length > 0 ? Math.round(naacRows.reduce((s, n) => s + Number(n.completion_percentage || 0), 0) / naacRows.length) : null;

  const hostelRooms = raw.hostelRooms || [];
  const hostelCap = hostelRooms.reduce((s, r) => s + Number(r.capacity || 0), 0);
  const hostelOcc = hostelRooms.reduce((s, r) => s + Number(r.current_occupancy || 0), 0);
  const hostelPct = hostelCap > 0 ? Math.round((hostelOcc / hostelCap) * 100) : null;

  const libraryBooks = raw.libraryBooks || [];
  const totalCopies = libraryBooks.reduce((s, b) => s + Number(b.total_copies ?? 1), 0);
  const availCopies = libraryBooks.reduce((s, b) => s + Number(b.available_copies ?? 0), 0);
  const libraryPct = totalCopies > 0 ? Math.round((availCopies / totalCopies) * 100) : null;

  const inventoryItems = raw.inventoryItems || [];
  const storePct =
    inventoryItems.length > 0
      ? Math.round((inventoryItems.filter((i) => Number(i.current_stock || 0) > 0).length / inventoryItems.length) * 100)
      : null;

  const vehicles = raw.vehicles || [];
  const activeVehicles = vehicles.filter((v) => v.status === 'active' || v.status === 'on-route').length;
  const transportPct = vehicles.length > 0 ? Math.round((activeVehicles / vehicles.length) * 100) : null;

  const moduleStatus: ExecutiveOverviewMetrics['moduleStatus'] = [
    {
      module: 'NAAC Accreditation',
      completion: naacPct,
      summary: naacRows.length > 0 ? `${naacRows.length} criteria tracked` : 'No criteria records',
      status: naacPct === null ? 'empty' : naacPct >= 80 ? 'operational' : 'in-progress',
      route: '/admin/naac',
    },
    {
      module: 'Fee Collections',
      completion: collectionHealth,
      summary: totalExpectedFees > 0 ? `${filteredFees.length} fee ledgers` : 'No billed fees in range',
      status: collectionHealth === null ? 'empty' : collectionHealth >= 75 ? 'operational' : 'in-progress',
      route: '/admin/finance',
    },
    {
      module: 'Hostel Occupancy',
      completion: hostelPct,
      summary: hostelRooms.length > 0 ? `${hostelOcc}/${hostelCap} beds occupied` : 'No hostel rooms',
      status: hostelPct === null ? 'empty' : 'operational',
      route: '/admin/hostel',
    },
    {
      module: 'Library Availability',
      completion: libraryPct,
      summary: libraryBooks.length > 0 ? `${availCopies}/${totalCopies} copies available` : 'No library titles',
      status: libraryPct === null ? 'empty' : 'operational',
      route: '/admin/library',
    },
    {
      module: 'Store Inventory',
      completion: storePct,
      summary: inventoryItems.length > 0 ? `${inventoryItems.length} catalog items` : 'No store items',
      status: storePct === null ? 'empty' : storePct >= 80 ? 'operational' : 'in-progress',
      route: '/admin/store',
    },
    {
      module: 'Transport Fleet',
      completion: transportPct,
      summary: vehicles.length > 0 ? `${activeVehicles}/${vehicles.length} vehicles active` : 'No vehicles registered',
      status: transportPct === null ? 'empty' : 'operational',
      route: '/admin/transport',
    },
  ];

  // 8. Pending Actions Queue
  const unpaidFeesCount = filteredFees.filter((f) => Number(f.total_due ?? 0) > 0).length;
  const pendingLeavesCount = (raw.staffLeaves || []).filter((l) => String(l.status || '').toLowerCase() === 'pending').length;
  const pendingConcernsCount = (raw.concerns || []).filter((c) => ['Pending', 'In Progress'].includes(c.status)).length;
  const pendingProcurementCount = (raw.inventoryTx || []).filter((t) => String(t.status || '').toLowerCase() === 'pending').length;
  const filteredEnquiries = (raw.enquiries || []).filter((e) => inRange((e as any).created_at, cutoff));
  const pendingEnquiriesCount = filteredEnquiries.filter((e) => !['enrolled', 'closed', 'converted'].includes(String(e.status || '').toLowerCase())).length;

  const pendingActions: ExecutiveOverviewMetrics['pendingActions'] = [
    {
      type: 'Admission Applications',
      count: pendingAdmissions.length,
      urgency: pendingAdmissions.length > 5 ? 'high' : pendingAdmissions.length > 0 ? 'medium' : 'low',
      route: '/admin/admissions',
    },
    {
      type: 'Pending / Partial Fee Ledgers',
      count: unpaidFeesCount,
      urgency: unpaidFeesCount > 0 ? 'high' : 'low',
      route: '/admin/finance',
    },
    {
      type: 'Draft / Pending Payroll Runs',
      count: draftRuns.length,
      urgency: draftRuns.length > 0 ? 'medium' : 'low',
      route: '/admin/hr',
    },
    {
      type: 'Staff Leave Requests',
      count: pendingLeavesCount,
      urgency: pendingLeavesCount > 0 ? 'medium' : 'low',
      route: '/admin/hr',
    },
    {
      type: 'Reception Enquiries Follow-Up',
      count: pendingEnquiriesCount,
      urgency: pendingEnquiriesCount > 0 ? 'medium' : 'low',
      route: '/admin/receptionist',
    },
    {
      type: 'Student Concerns',
      count: pendingConcernsCount,
      urgency: pendingConcernsCount > 3 ? 'high' : pendingConcernsCount > 0 ? 'medium' : 'low',
      route: '/admin/disciplinary',
    },
    {
      type: 'Store Procurement',
      count: pendingProcurementCount,
      urgency: pendingProcurementCount > 0 ? 'medium' : 'low',
      route: '/admin/store',
    },
  ];

  // 9. Genuine Recent Live Activities (audit_logs + transactions + admissions sorted by timestamp)
  const rawEvents: ExecutiveOverviewMetrics['activities'] = [];

  for (const log of (raw.auditLogs || []).slice(0, 15)) {
    const ts = log.created_at || new Date().toISOString();
    if (!inRange(ts, cutoff)) continue;
    rawEvents.push({
      id: `audit-${log.id}`,
      activity: `${String(log.action || 'system_event').replace(/_/g, ' ')} (${log.entity_type || 'system'})`,
      user: log.user_email || log.user_role || 'System',
      timestamp: ts,
      displayTime: formatShortTime(ts),
      type: String(log.action || '').includes('fail') || String(log.action || '').includes('reject') ? 'warning' : 'info',
    });
  }

  for (const tx of filteredTx.slice(0, 8)) {
    const ts = tx.created_at || tx.date || '';
    const isExp = EXPENSE_TYPES.has(String(tx.type || '').toLowerCase());
    rawEvents.push({
      id: `tx-${tx.id}`,
      activity: `${tx.type}: ₹${Number(tx.amount || 0).toLocaleString('en-IN')} — ${tx.description || tx.department || 'Ledger entry'}`,
      user: tx.department || 'Finance Desk',
      timestamp: ts,
      displayTime: formatShortTime(ts),
      type: isExp ? 'warning' : 'success',
    });
  }

  for (const adm of filteredAdmissions.slice(0, 6)) {
    const ts = adm.created_at || adm.submitted_at || '';
    rawEvents.push({
      id: `adm-${adm.id}`,
      activity: `Admission (${adm.status}): ${adm.applicant_name || 'Applicant'}`,
      user: adm.class_name || 'Admissions',
      timestamp: ts,
      displayTime: formatShortTime(ts),
      type: adm.status === 'Rejected' ? 'warning' : 'success',
    });
  }

  rawEvents.sort((a, b) => new Date(b.timestamp || 0).getTime() - new Date(a.timestamp || 0).getTime());

  return {
    dateRange,
    syncedAt: new Date().toISOString(),
    users: {
      total: profiles.length,
      active: activeProfiles.length,
      students,
      parents,
      teachers,
      staffAndAdmin,
    },
    financials: {
      feeCollected,
      admissionDeposits,
      otherIncome,
      totalRevenue,
      pendingDues,
      totalExpectedFees,
      collectionHealth,
      totalExpenses,
      payrollExpenses,
      operationalExpenses,
      netBalance,
      revenueTimeline,
      categoryBreakdown,
    },
    payroll: {
      activeRunsCount: validRuns.length,
      draftRunsCount: draftRuns.length,
      draftNetTotal,
      disbursedRunsCount: disbursedRuns.length,
      disbursedNetTotal,
    },
    admissions: {
      total: filteredAdmissions.length,
      pending: pendingAdmissions.length,
      approvedOrEnrolled: approvedOrEnrolledAdmissions.length,
      rejected: rejectedAdmissions.length,
    },
    academics: {
      attendanceRate: att.totalRecords > 0 ? att.rate : null,
      attendanceRecords: att.totalRecords,
      examResultCount: examResults.length,
      examAveragePct,
      examPassRate,
    },
    departments,
    moduleStatus,
    pendingActions,
    activities: rawEvents.slice(0, 20),
    enquiries: filteredEnquiries,
  };
}

let cachedRaw: { data: ExecutiveOverviewRawData; loadedAt: number } | null = null;
const CACHE_TTL_MS = 15_000;

export async function fetchExecutiveOverviewRaw(force = false): Promise<ExecutiveOverviewRawData> {
  if (!force && cachedRaw && Date.now() - cachedRaw.loadedAt < CACHE_TTL_MS) {
    return cachedRaw.data;
  }

  const [
    profiles,
    departments,
    admissions,
    fees,
    transactions,
    payrollRuns,
    staffLeaves,
    naac,
    attendanceMetrics,
    examResults,
    vehicles,
    hostelRooms,
    libraryBooks,
    libraryCirculation,
    inventoryItems,
    inventoryTx,
    concerns,
    enquiries,
    auditRes,
  ] = await Promise.all([
    db.getAllProfiles().catch(() => []),
    db.getDepartments().catch(() => []),
    db.getAdmissionApplications().catch(() => []),
    db.getStudentFees().catch(() => []),
    db.getFinanceTransactions().catch(() => []),
    db.getStaffPayrollRuns().catch(() => []),
    db.getStaffLeaveApplications().catch(() => []),
    db.getNAACCriterionProgress().catch(() => []),
    db.getInstitutionalAttendanceMetrics().catch(() => ({ rate: 0, totalRecords: 0, presentRecords: 0 })),
    db.getExamResults().catch(() => []),
    db.getTransportVehicles().catch(() => []),
    db.getHostelRooms().catch(() => []),
    db.getLibraryBooks().catch(() => []),
    db.getLibraryCirculation().catch(() => []),
    db.getInventoryItems().catch(() => []),
    db.getInventoryTransactions().catch(() => []),
    db.getConcerns().catch(() => []),
    db.getReceptionEnquiries().catch(() => []),
    supabase.from('audit_logs').select('id, user_email, user_role, action, entity_type, created_at').order('created_at', { ascending: false }).limit(20),
  ]);

  const data: ExecutiveOverviewRawData = {
    profiles: profiles || [],
    departments: departments || [],
    admissions: admissions || [],
    fees: fees || [],
    transactions: transactions || [],
    payrollRuns: payrollRuns || [],
    staffLeaves: staffLeaves || [],
    naac: naac || [],
    attendanceMetrics: attendanceMetrics || { rate: 0, totalRecords: 0, presentRecords: 0 },
    examResults: examResults || [],
    vehicles: vehicles || [],
    hostelRooms: hostelRooms || [],
    libraryBooks: libraryBooks || [],
    libraryCirculation: libraryCirculation || [],
    inventoryItems: inventoryItems || [],
    inventoryTx: inventoryTx || [],
    concerns: concerns || [],
    enquiries: enquiries || [],
    auditLogs: auditRes?.data || [],
  };

  cachedRaw = { data, loadedAt: Date.now() };
  return data;
}
