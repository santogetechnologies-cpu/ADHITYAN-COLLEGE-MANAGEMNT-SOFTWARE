import { useState, useEffect, useCallback, useMemo } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Link } from 'react-router-dom';
import { motion, useMotionValue, useSpring, useTransform, animate } from 'framer-motion';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { useRealtimeSubscription } from '@/hooks/useRealtimeSubscription';
import { invalidateRequestCache } from '@/lib/requestCache';
import { FrontDeskEnquiriesCard } from '@/components/reception/FrontDeskEnquiriesCard';
import {
  computeExecutiveOverview,
  ExecutiveOverviewRawData,
  fetchExecutiveOverviewRaw,
  OverviewDateRange,
} from '@/services/executiveOverviewService';
import {
  Users,
  GraduationCap,
  TrendingUp,
  AlertTriangle,
  CheckCircle,
  Clock,
  BookOpen,
  Shield,
  Heart,
  RefreshCw,
  ArrowUpRight,
  Sparkles,
  Building2,
  UserCheck,
  Award,
} from 'lucide-react';
import {
  FinancialCommandSvg,
  RevenueGrowthSvg,
  PendingDuesSvg,
  PayrollLedgerSvg,
  RevenueChartCrestSvg,
  PendingQueueCrestSvg,
  CoreStatusCrestSvg,
  ModuleGlyphSvg,
  QuickMetricSvg,
  AcademicCrestSvg,
  ActivityPulseSvg,
} from './OverviewCustomSvgs';

function AnimatedINR({ value }: { value: number }) {
  const motionVal = useMotionValue(0);
  const [display, setDisplay] = useState('₹0');

  useEffect(() => {
    const controls = animate(motionVal, value, {
      duration: 1.1,
      ease: [0.16, 1, 0.3, 1],
      onUpdate: (latest) => {
        setDisplay(
          new Intl.NumberFormat('en-IN', {
            style: 'currency',
            currency: 'INR',
            maximumFractionDigits: 0,
          }).format(Math.round(latest))
        );
      },
    });
    return () => controls.stop();
  }, [value, motionVal]);

  return <span>{display}</span>;
}

interface TiltCardProps {
  children: React.ReactNode;
  className?: string;
  delay?: number;
}

function TiltCard({ children, className = '', delay = 0 }: TiltCardProps) {
  const mouseX = useMotionValue(0);
  const mouseY = useMotionValue(0);

  const springConfig = { stiffness: 220, damping: 24, mass: 0.6 };
  const rotateX = useSpring(useTransform(mouseY, [-0.5, 0.5], [2, -2]), springConfig);
  const rotateY = useSpring(useTransform(mouseX, [-0.5, 0.5], [-2, 2]), springConfig);

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const xPct = (e.clientX - rect.left) / rect.width - 0.5;
    const yPct = (e.clientY - rect.top) / rect.height - 0.5;
    mouseX.set(xPct);
    mouseY.set(yPct);
  };

  const handleMouseLeave = () => {
    mouseX.set(0);
    mouseY.set(0);
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 18 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, delay, ease: [0.16, 1, 0.3, 1] }}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      style={{ rotateX, rotateY, transformPerspective: 1100 }}
      className={`bg-white border border-slate-200/80 rounded-3xl shadow-[0_8px_30px_rgb(0,0,0,0.04)] hover:shadow-[0_20px_45px_rgba(15,23,42,0.08)] hover:border-slate-300/90 transition-all duration-300 ${className}`}
    >
      {children}
    </motion.div>
  );
}

const DATE_RANGES: Array<{ id: OverviewDateRange; label: string }> = [
  { id: 'all', label: 'All Time' },
  { id: 'today', label: 'Today' },
  { id: 'month', label: 'This Month' },
  { id: '30d', label: 'Last 30 Days' },
  { id: '7d', label: 'Last 7 Days' },
];

export default function AdminOverview() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dateRange, setDateRange] = useState<OverviewDateRange>('all');
  const [rawData, setRawData] = useState<ExecutiveOverviewRawData | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null);
  const [activityLimit, setActivityLimit] = useState(5);

  const loadData = useCallback(async (force = false) => {
    try {
      setError(null);
      if (force) setRefreshing(true);
      const raw = await fetchExecutiveOverviewRaw(force);
      setRawData(raw);
      setLastSyncedAt(new Date());
    } catch (err: any) {
      console.warn('loadAdminOverview error:', err);
      setError(err?.message || 'Failed to connect to Supabase database.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadData(false);
  }, [loadData]);

  const handleRefresh = useCallback(() => {
    invalidateRequestCache();
    void loadData(true);
  }, [loadData]);

  // Real-time subscriptions across core institutional tables
  useRealtimeSubscription('profiles', handleRefresh);
  useRealtimeSubscription('student_fees', handleRefresh);
  useRealtimeSubscription('finance_transactions', handleRefresh);
  useRealtimeSubscription('staff_payroll_runs', handleRefresh);
  useRealtimeSubscription('staff_leave_applications', handleRefresh);
  useRealtimeSubscription('admission_applications', handleRefresh);
  useRealtimeSubscription('transport_vehicles', handleRefresh);
  useRealtimeSubscription('inventory_transactions', handleRefresh);
  useRealtimeSubscription('reception_enquiries', handleRefresh);
  useRealtimeSubscription('audit_logs', handleRefresh);

  const metrics = useMemo(() => {
    if (!rawData) return null;
    return computeExecutiveOverview(rawData, dateRange);
  }, [rawData, dateRange]);

  const formatINR = (amount: number) =>
    new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 0,
    }).format(amount);

  const healthPct = metrics?.financials.collectionHealth ?? 0;
  const radius = 64;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (healthPct / 100) * circumference;

  const quickMetrics = useMemo(() => {
    if (!metrics) return [];
    return [
      {
        title: 'Active Users',
        value: metrics.users.active.toLocaleString(),
        sub: `${metrics.users.total} total accounts`,
        svgKind: 'users' as const,
        route: '/admin/users',
        hoverClass: 'hover:border-blue-400 hover:shadow-[0_12px_28px_-8px_rgba(37,99,235,0.22)]',
      },
      {
        title: 'Active Students',
        value: metrics.users.students.toLocaleString(),
        sub: `${metrics.admissions.approvedOrEnrolled} admissions approved`,
        svgKind: 'students' as const,
        route: '/admin/users',
        hoverClass: 'hover:border-emerald-400 hover:shadow-[0_12px_28px_-8px_rgba(5,150,105,0.22)]',
      },
      {
        title: 'Parent Accounts',
        value: metrics.users.parents.toLocaleString(),
        sub: 'Verified guardians',
        svgKind: 'parents' as const,
        route: '/admin/users',
        hoverClass: 'hover:border-rose-400 hover:shadow-[0_12px_28px_-8px_rgba(225,29,72,0.22)]',
      },
      {
        title: 'Faculty & HODs',
        value: metrics.users.teachers.toLocaleString(),
        sub: 'Teaching staff',
        svgKind: 'faculty' as const,
        route: '/admin/teachers',
        hoverClass: 'hover:border-purple-400 hover:shadow-[0_12px_28px_-8px_rgba(124,58,237,0.22)]',
      },
      {
        title: 'Staff & Admin',
        value: metrics.users.staffAndAdmin.toLocaleString(),
        sub: 'Operational & admin',
        svgKind: 'staff' as const,
        route: '/admin/users',
        hoverClass: 'hover:border-amber-400 hover:shadow-[0_12px_28px_-8px_rgba(217,119,6,0.22)]',
      },
      {
        title: 'Departments',
        value: metrics.departments.length.toLocaleString(),
        sub: `${metrics.admissions.total} admissions in range`,
        svgKind: 'departments' as const,
        route: '/admin/departments',
        hoverClass: 'hover:border-cyan-400 hover:shadow-[0_12px_28px_-8px_rgba(8,145,178,0.22)]',
      },
    ];
  }, [metrics]);

  return (
    <div className="space-y-6 pb-8 overflow-x-hidden select-none text-slate-900">
      {error && (
        <div className="p-4 border border-rose-200/80 bg-rose-50/80 backdrop-blur-xl rounded-2xl flex items-center justify-between text-rose-700 text-sm shadow-xs">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600" />
            <span>Connection Notice: {error}</span>
          </div>
          <Button
            size="sm"
            variant="ghost"
            className="h-8 text-xs font-semibold text-rose-700 hover:bg-rose-100"
            onClick={handleRefresh}
          >
            Retry
          </Button>
        </div>
      )}

      {/* BENTO GRID (12 Columns) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* HERO SECTION: FINANCIAL & EXECUTIVE COMMAND HERO */}
        <TiltCard delay={0.02} className="lg:col-span-12 relative overflow-hidden p-6 sm:p-8">
          <motion.div
            aria-hidden="true"
            animate={{ y: [0, -18, 0], x: [0, 14, 0], scale: [1, 1.06, 1] }}
            transition={{ duration: 9, repeat: Infinity, ease: 'easeInOut' }}
            className="pointer-events-none absolute -top-20 -right-16 h-72 w-72 rounded-full bg-gradient-to-br from-emerald-300/35 via-teal-200/25 to-transparent blur-2xl"
          />
          <motion.div
            aria-hidden="true"
            animate={{ y: [0, 16, 0], x: [0, -12, 0] }}
            transition={{ duration: 11, repeat: Infinity, ease: 'easeInOut' }}
            className="pointer-events-none absolute -bottom-24 left-1/4 h-64 w-64 rounded-full bg-gradient-to-tr from-sky-300/30 via-purple-200/25 to-transparent blur-2xl"
          />

          <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-6 border-b border-slate-200/60">
            <div className="flex items-center gap-3.5">
              <FinancialCommandSvg />
              <div>
                <h2
                  className="text-2xl sm:text-[26px] font-extrabold tracking-tight leading-tight bg-gradient-to-r from-[#002855] via-[#1d5fa7] to-teal-600 bg-clip-text text-transparent"
                  style={{ fontFamily: "'Montserrat', 'Plus Jakarta Sans', sans-serif" }}
                >
                  Executive Financial &amp; Operations Overview
                </h2>
                <p className="text-xs font-medium text-slate-500 mt-1 tracking-wide">
                  Real-time revenue, fee dues, payroll &amp; academic insights
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center rounded-xl bg-slate-100 p-1 border border-slate-200">
                {DATE_RANGES.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setDateRange(r.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all duration-200 cursor-pointer ${dateRange === r.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-700 hover:bg-white hover:text-slate-900 hover:shadow-2xs'
                      }`}
                  >
                    {r.label}
                  </button>
                ))}
              </div>

              <Button
                size="sm"
                asChild
                className="h-9 px-4 rounded-xl bg-slate-900 hover:bg-slate-900 text-white hover:text-white hover:-translate-y-0.5 hover:shadow-md transition-all duration-200 text-xs font-semibold shadow-sm"
              >
                <Link to="/admin/finance">
                  Open Finance <ArrowUpRight className="w-3.5 h-3.5 ml-1" />
                </Link>
              </Button>
            </div>
          </div>

          {loading || !metrics ? (
            <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-6 pt-7 items-center">
              <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-3 gap-4">
                <Skeleton className="h-36 rounded-2xl bg-slate-100/80" />
                <Skeleton className="h-36 rounded-2xl bg-slate-100/80" />
                <Skeleton className="h-36 rounded-2xl bg-slate-100/80" />
              </div>
              <div className="lg:col-span-4">
                <Skeleton className="h-44 rounded-2xl bg-slate-100/80" />
              </div>
            </div>
          ) : (
            <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-6 pt-7 items-stretch">
              {/* Left Split: Reconciled Revenue, Pending Dues, Payroll & Expenses */}
              <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-3 gap-4">
                <Link
                  to="/admin/finance"
                  className="relative overflow-hidden rounded-2xl bg-white border border-emerald-200/80 p-5 flex flex-col justify-between shadow-xs transition-all duration-300 ease-out hover:-translate-y-1.5 hover:border-emerald-400 hover:bg-gradient-to-br hover:from-white hover:to-emerald-50/60 hover:shadow-[0_18px_36px_-10px_rgba(16,185,129,0.3)] active:scale-[0.99] group"
                >
                  <span aria-hidden="true" className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-emerald-500 via-teal-400 to-cyan-400 origin-left scale-x-0 group-hover:scale-x-100 transition-transform duration-300" />
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold uppercase tracking-wider text-slate-600">
                        Total Revenue Collected
                      </span>
                      <RevenueGrowthSvg />
                    </div>
                    <div className="mt-2 text-2xl sm:text-3xl font-extrabold tracking-tight text-emerald-700">
                      <AnimatedINR value={metrics.financials.totalRevenue} />
                    </div>
                    <p className="mt-1.5 text-xs text-emerald-700 font-medium flex items-center gap-1">
                      <TrendingUp className="h-3.5 w-3.5 shrink-0" />
                      Fees {formatINR(metrics.financials.feeCollected)} + Admissions {formatINR(metrics.financials.admissionDeposits)}
                    </p>
                  </div>
                </Link>

                <Link
                  to="/admin/finance"
                  className="relative overflow-hidden rounded-2xl bg-white border border-amber-200/80 p-5 flex flex-col justify-between shadow-xs transition-all duration-300 ease-out hover:scale-[1.02] hover:border-amber-400 hover:bg-gradient-to-br hover:from-white hover:to-amber-50/60 hover:shadow-[0_18px_36px_-10px_rgba(245,158,11,0.32),inset_0_2px_0_rgba(251,191,36,0.65)] active:scale-[0.99] group"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold uppercase tracking-wider text-slate-600">
                        Pending Fee Dues
                      </span>
                      <PendingDuesSvg />
                    </div>
                    <div className="mt-2 text-2xl sm:text-3xl font-extrabold tracking-tight text-amber-600">
                      <AnimatedINR value={metrics.financials.pendingDues} />
                    </div>
                    <p className="mt-1.5 text-xs text-amber-700 font-medium flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5 shrink-0" />
                      Pending student fee balance
                    </p>
                  </div>
                  <div className="mt-4 pt-3 border-t border-slate-100 text-xs text-slate-600 flex items-center justify-between">
                    <span>Expected Fee Ledger</span>
                    <span className="font-bold text-slate-900">{formatINR(metrics.financials.totalExpectedFees)}</span>
                  </div>
                </Link>

                <Link
                  to="/admin/hr"
                  className="relative overflow-hidden rounded-2xl bg-white border border-indigo-200/80 p-5 flex flex-col justify-between shadow-xs transition-all duration-300 ease-out hover:-translate-y-1.5 hover:border-indigo-400 hover:bg-gradient-to-br hover:from-white hover:to-indigo-50/60 hover:shadow-[0_18px_36px_-10px_rgba(99,102,241,0.3)] active:scale-[0.99] group"
                >
                  <span aria-hidden="true" className="absolute inset-y-0 left-0 w-1 bg-gradient-to-b from-indigo-500 via-violet-500 to-sky-400 origin-top scale-y-0 group-hover:scale-y-100 transition-transform duration-300" />
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold uppercase tracking-wider text-slate-600">
                        Payroll &amp; Expenses
                      </span>
                      <PayrollLedgerSvg />
                    </div>
                    <div className="mt-2 text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">
                      <AnimatedINR value={metrics.financials.totalExpenses} />
                    </div>
                    <p className="mt-1.5 text-xs text-slate-600 font-medium">
                      Payroll {formatINR(metrics.financials.payrollExpenses)} • Ops {formatINR(metrics.financials.operationalExpenses)}
                    </p>
                  </div>
                  <div className="mt-4 pt-3 border-t border-slate-100 text-xs text-slate-600 flex items-center justify-between">
                    <span>Pending Draft Runs ({metrics.payroll.draftRunsCount})</span>
                    <span className="font-bold text-indigo-700">{formatINR(metrics.payroll.draftNetTotal)}</span>
                  </div>
                </Link>
              </div>

              {/* Right Split: Fee Collection Health */}
              <div className="group lg:col-span-4 relative overflow-hidden rounded-2xl bg-white border border-slate-200 p-5 flex flex-col sm:flex-row items-center justify-between gap-4 shadow-xs transition-all duration-300 ease-out hover:-translate-y-1.5 hover:border-sky-400 hover:bg-gradient-to-tr hover:from-white hover:to-sky-50/60 hover:shadow-[0_18px_36px_-10px_rgba(14,165,233,0.3)]">
                <div className="relative h-40 w-40 shrink-0 mx-auto sm:mx-0 flex items-center justify-center transition-transform duration-300 group-hover:scale-105">
                  <svg className="h-40 w-40 -rotate-90" viewBox="0 0 160 160">
                    <defs>
                      <linearGradient id="heroCollectionRing" x1="0%" y1="0%" x2="100%" y2="0%">
                        <stop offset="0%" stopColor="#10b981" />
                        <stop offset="100%" stopColor="#0ea5e9" />
                      </linearGradient>
                    </defs>
                    <circle cx="80" cy="80" r={radius} fill="none" stroke="#e2e8f0" strokeWidth="12" />
                    <motion.circle
                      cx="80"
                      cy="80"
                      r={radius}
                      fill="none"
                      stroke="url(#heroCollectionRing)"
                      strokeWidth="12"
                      strokeLinecap="round"
                      strokeDasharray={circumference}
                      initial={{ strokeDashoffset: circumference }}
                      animate={{ strokeDashoffset }}
                      transition={{ type: 'spring', stiffness: 50, damping: 14, mass: 1 }}
                    />
                  </svg>
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                    <span className="text-3xl font-extrabold text-slate-900">
                      {metrics.financials.collectionHealth !== null ? `${metrics.financials.collectionHealth}%` : 'N/A'}
                    </span>
                    <span className="text-[11px] uppercase tracking-wider text-slate-700 font-semibold">
                      Fee Health
                    </span>
                  </div>
                </div>

                <div className="flex-1 space-y-2.5 text-center sm:text-left min-w-0">
                  <div>
                    <p className="text-sm font-bold text-slate-900">Fee Collection Health</p>
                    <p className="text-xs text-slate-700 mt-0.5">
                      {metrics.financials.collectionHealth !== null
                        ? 'Reconciled against student_fees'
                        : 'No billed fees in selected range'}
                    </p>
                  </div>
                  <div className="space-y-1.5 text-xs">
                    <div className="flex items-center justify-between gap-2 text-slate-700">
                      <span>Expected Fees</span>
                      <span className="font-semibold text-slate-900">{formatINR(metrics.financials.totalExpectedFees)}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-slate-700">
                      <span>Collected</span>
                      <span className="font-semibold text-emerald-700">{formatINR(metrics.financials.feeCollected)}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-slate-700">
                      <span>Remaining Due</span>
                      <span className="font-semibold text-amber-700">{formatINR(metrics.financials.pendingDues)}</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </TiltCard>

        {/* BENTO ROW 1: Revenue Breakdown Chart (8 cols) + Pending Actions (4 cols) */}
        <TiltCard delay={0.08} className="lg:col-span-8 p-6 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-4 mb-5">
            <div className="flex items-center gap-2.5">
              <RevenueChartCrestSvg />
              <div>
                <h3 className="text-base font-bold text-slate-900">Revenue Breakdown by Category</h3>
                <p className="text-xs text-slate-700">Collected inflows vs pending student fee dues</p>
              </div>
            </div>
            <Link to="/admin/finance">
              <Badge className="bg-blue-50 text-blue-700 border border-blue-200 text-xs font-semibold transition-all duration-200 hover:bg-blue-50 hover:-translate-y-0.5 hover:border-blue-400 hover:shadow-xs">
                View Ledger
              </Badge>
            </Link>
          </div>

          <div className="h-64 w-full">
            {loading || !metrics ? (
              <Skeleton className="h-full w-full rounded-2xl" />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={metrics.financials.categoryBreakdown}
                  margin={{ top: 10, right: 12, left: 0, bottom: 0 }}
                >
                  <defs>
                    <linearGradient id="collectedGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#059669" stopOpacity={0.34} />
                      <stop offset="95%" stopColor="#059669" stopOpacity={0.02} />
                    </linearGradient>
                    <linearGradient id="pendingGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#d97706" stopOpacity={0.25} />
                      <stop offset="95%" stopColor="#d97706" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="category" stroke="#64748b" fontSize={12} tickLine={false} axisLine={false} />
                  <YAxis
                    stroke="#64748b"
                    fontSize={11}
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={(v) => (v >= 1000 ? `₹${Math.round(v / 1000)}k` : `₹${v}`)}
                  />
                  <Tooltip
                    formatter={(value: number, name: string) => [
                      formatINR(value),
                      name === 'collected' ? 'Collected' : 'Pending Dues',
                    ]}
                    contentStyle={{
                      backgroundColor: 'rgba(255,255,255,0.95)',
                      backdropFilter: 'blur(12px)',
                      border: '1px solid #e2e8f0',
                      borderRadius: '14px',
                      color: '#0f172a',
                      fontSize: '12px',
                      boxShadow: '0 8px 24px rgba(0,0,0,0.08)',
                    }}
                  />
                  <Area type="monotone" dataKey="collected" stroke="#059669" strokeWidth={2.5} fillOpacity={1} fill="url(#collectedGrad)" />
                  <Area type="monotone" dataKey="pending" stroke="#d97706" strokeWidth={2} fillOpacity={1} fill="url(#pendingGrad)" />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </TiltCard>

        {/* Pending Actions */}
        <TiltCard delay={0.12} className="lg:col-span-4 p-6 flex flex-col">
          <div className="flex items-center gap-2.5 mb-4">
            <PendingQueueCrestSvg />
            <div>
              <h3 className="text-base font-bold text-slate-900">Pending Actions</h3>
              <p className="text-xs text-slate-700">Live approvals &amp; follow-ups across ERP</p>
            </div>
          </div>

          <div className="space-y-2.5 overflow-y-auto max-h-64 pr-1 flex-1">
            {(metrics?.pendingActions || []).map((approval, index) => {
              const priorityLabel =
                approval.urgency === 'high' ? 'High' : approval.urgency === 'medium' ? 'Medium' : 'Normal';
              const badgeClasses =
                approval.urgency === 'high'
                  ? 'bg-rose-50 text-rose-700 border-rose-200'
                  : approval.urgency === 'medium'
                    ? 'bg-amber-50 text-amber-700 border-amber-200'
                    : 'bg-slate-50 text-slate-600 border-slate-200';

              return (
                <motion.div key={index} whileHover={{ x: 4 }} transition={{ type: 'spring', stiffness: 400, damping: 25 }}>
                  <Link
                    to={approval.route}
                    className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-white border border-slate-200/80 transition-all duration-200 hover:-translate-y-0.5 hover:border-amber-400 hover:shadow-[0_10px_24px_-8px_rgba(245,158,11,0.22)] active:scale-[0.99] group"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 truncate">
                        {approval.type}
                      </p>
                      <p className="text-xs text-slate-700 mt-0.5 font-medium">
                        {approval.count} pending {approval.count === 1 ? 'item' : 'items'}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <Badge variant="outline" className={`text-[11px] font-semibold ${badgeClasses}`}>
                        {priorityLabel}
                      </Badge>
                      <ArrowUpRight className="h-4 w-4 text-slate-700 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                    </div>
                  </Link>
                </motion.div>
              );
            })}
          </div>
        </TiltCard>

        {/* Academics, Admissions & Department Breakdown */}
        <TiltCard delay={0.16} className="lg:col-span-12 p-5 sm:p-6 flex flex-col gap-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-border/70">
            <div className="flex items-center gap-3 min-w-0">
              <AcademicCrestSvg />
              <div className="min-w-0">
                <h3 className="text-base sm:text-lg font-extrabold text-foreground tracking-tight truncate">
                  Academic &amp; Department
                </h3>
                <p className="text-xs text-muted-foreground">
                  Attendance, examinations &amp; department-wise distribution
                </p>
              </div>
            </div>
            <Link
              to="/admin/departments"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-primary/10 text-primary hover:bg-primary hover:text-primary-foreground text-xs font-semibold transition-all duration-200 w-fit shrink-0"
            >
              <span>Manage Departments</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {metrics ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
              {/* Left 4 cols: Core Academic KPI Cards */}
              <div className="lg:col-span-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-3.5">
                <div className="group relative overflow-hidden p-4 rounded-2xl bg-white border border-border/90 shadow-xs transition-all duration-300 ease-out hover:-translate-y-1 hover:border-teal-400 hover:shadow-[0_14px_28px_-10px_rgba(13,148,136,0.28)]">
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-emerald-500 via-teal-500 to-cyan-400 origin-left scale-x-0 group-hover:scale-x-100 transition-transform duration-300"
                  />
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                        Attendance Rate
                      </span>
                      <div className="text-2xl sm:text-3xl font-black tracking-tight text-foreground mt-1.5 group-hover:text-teal-700 transition-colors">
                        {metrics.academics.attendanceRate !== null ? `${metrics.academics.attendanceRate}%` : 'No records'}
                      </div>
                    </div>
                    <div className="w-10 h-10 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center shrink-0 transition-all duration-300 group-hover:bg-teal-600 group-hover:text-white group-hover:scale-110 group-hover:-rotate-3">
                      <UserCheck className="w-5 h-5" />
                    </div>
                  </div>
                </div>

                <Link
                  to="/admin/exams"
                  className="group relative overflow-hidden p-4 rounded-2xl bg-white border border-border/90 shadow-xs transition-all duration-300 ease-out hover:-translate-y-1 hover:border-indigo-400 hover:shadow-[0_14px_28px_-10px_rgba(79,70,229,0.26)] block"
                >
                  <span
                    aria-hidden="true"
                    className="absolute inset-y-0 left-0 w-1 bg-gradient-to-b from-indigo-500 via-violet-500 to-teal-400 origin-top scale-y-0 group-hover:scale-y-100 transition-transform duration-300"
                  />
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                        Exam Avg / Pass
                      </span>
                      <div className="text-2xl sm:text-3xl font-black tracking-tight text-foreground mt-1.5 group-hover:text-indigo-700 transition-colors">
                        {metrics.academics.examAveragePct !== null
                          ? `${metrics.academics.examAveragePct}%`
                          : 'No results'}
                      </div>
                      {metrics.academics.examAveragePct !== null && (
                        <p className="text-xs font-semibold text-indigo-600 mt-0.5">
                          Pass Rate: {metrics.academics.examPassRate}%
                        </p>
                      )}
                    </div>
                    <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-700 flex items-center justify-center shrink-0 transition-all duration-300 group-hover:bg-indigo-600 group-hover:text-white group-hover:scale-110 group-hover:rotate-3">
                      <Award className="w-5 h-5" />
                    </div>
                  </div>
                </Link>
              </div>

              {/* Right 8 cols: Department Cards Grid */}
              <div className="lg:col-span-8 rounded-2xl bg-secondary/40 border border-border/80 p-4 flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-foreground flex items-center gap-2">
                    <svg
                      viewBox="0 0 20 20"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      className="w-4 h-4 text-primary shrink-0"
                      aria-hidden="true"
                    >
                      <rect x="3" y="3" width="6" height="14" rx="1.5" />
                      <rect x="11" y="7" width="6" height="10" rx="1.5" />
                      <path d="M5.5 7H6.5M5.5 10.5H6.5M13.5 10.5H14.5" strokeLinecap="round" />
                    </svg>
                    Departments ({metrics.departments.length})
                  </span>
                  <span className="text-[11px] font-medium text-muted-foreground">
                    Live student &amp; faculty counts
                  </span>
                </div>

                {metrics.departments.length === 0 ? (
                  <p className="text-xs text-muted-foreground py-8 text-center">
                    No departments configured.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2.5 max-h-60 overflow-y-auto pr-1 sidebar-scroll">
                    {metrics.departments.map((d) => (
                      <div
                        key={d.id}
                        className="group rounded-xl bg-white border border-border/80 p-3 flex items-center justify-between gap-2.5 transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/45 hover:shadow-[0_10px_22px_-10px_rgba(19,103,93,0.28)]"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="w-8 h-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0 transition-all duration-200 group-hover:bg-primary group-hover:text-primary-foreground group-hover:scale-105">
                            <svg
                              viewBox="0 0 20 20"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="1.8"
                              className="w-4 h-4"
                              aria-hidden="true"
                            >
                              <path d="M10 3L17 7L10 11L3 7L10 3Z" strokeLinejoin="round" />
                              <path d="M5.5 9V13.5C5.5 13.5 7.5 15.5 10 15.5C12.5 15.5 14.5 13.5 14.5 13.5V9" strokeLinecap="round" strokeLinejoin="round" />
                            </svg>
                          </span>
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-foreground truncate">
                              {d.name}
                            </p>
                            <div className="flex items-center gap-2 mt-0.5 text-[11px] font-medium text-muted-foreground">
                              <span><strong className="text-foreground">{d.students}</strong> stu</span>
                              <span>•</span>
                              <span><strong className="text-foreground">{d.faculty}</strong> fac</span>
                            </div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <Skeleton className="h-44 rounded-2xl" />
          )}
        </TiltCard>

      </div>
    </div>
  );
}
