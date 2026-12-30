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
      className={`bg-white border border-[#7EB5E4]/35 rounded-3xl shadow-[0_8px_30px_rgba(11, 35, 64,0.05)] hover:shadow-[0_18px_42px_rgba(11, 35, 64,0.1)] hover:border-[#1E56A0]/45 transition-all duration-300 ${className}`}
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
        hoverClass: 'hover:border-[#0B2340]/45 hover:shadow-[0_12px_28px_-8px_rgba(11, 35, 64,0.2)]',
      },
      {
        title: 'Active Students',
        value: metrics.users.students.toLocaleString(),
        sub: `${metrics.admissions.approvedOrEnrolled} admissions approved`,
        svgKind: 'students' as const,
        route: '/admin/users',
        hoverClass: 'hover:border-[#1E56A0]/60 hover:shadow-[0_12px_28px_-8px_rgba(30, 86, 160,0.22)]',
      },
      {
        title: 'Parent Accounts',
        value: metrics.users.parents.toLocaleString(),
        sub: 'Verified guardians',
        svgKind: 'parents' as const,
        route: '/admin/users',
        hoverClass: 'hover:border-[#7EB5E4] hover:shadow-[0_12px_28px_-8px_rgba(126, 181, 228,0.3)]',
      },
      {
        title: 'Faculty & HODs',
        value: metrics.users.teachers.toLocaleString(),
        sub: 'Teaching staff',
        svgKind: 'faculty' as const,
        route: '/admin/teachers',
        hoverClass: 'hover:border-[#0B2340]/45 hover:shadow-[0_12px_28px_-8px_rgba(11, 35, 64,0.2)]',
      },
      {
        title: 'Staff & Admin',
        value: metrics.users.staffAndAdmin.toLocaleString(),
        sub: 'Operational & admin',
        svgKind: 'staff' as const,
        route: '/admin/users',
        hoverClass: 'hover:border-[#1E56A0]/60 hover:shadow-[0_12px_28px_-8px_rgba(30, 86, 160,0.22)]',
      },
      {
        title: 'Departments',
        value: metrics.departments.length.toLocaleString(),
        sub: `${metrics.admissions.total} admissions in range`,
        svgKind: 'departments' as const,
        route: '/admin/departments',
        hoverClass: 'hover:border-[#7EB5E4] hover:shadow-[0_12px_28px_-8px_rgba(126, 181, 228,0.3)]',
      },
    ];
  }, [metrics]);

  return (
    <div className="space-y-6 pb-8 overflow-x-hidden select-none text-[#0B2340]">
      {error && (
        <div className="p-4 border border-[#1E56A0]/40 bg-[#E6F0FA]/80 backdrop-blur-xl rounded-2xl flex items-center justify-between text-[#0B2340] text-sm shadow-xs">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="h-4 w-4 shrink-0 text-[#1E56A0]" />
            <span>Connection Notice: {error}</span>
          </div>
          <Button
            size="sm"
            variant="ghost"
            className="h-8 text-xs font-semibold text-[#0B2340] hover:bg-[#7EB5E4]/40"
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
            className="pointer-events-none absolute -top-20 -right-16 h-72 w-72 rounded-full bg-gradient-to-br from-[#7EB5E4]/40 via-[#1E56A0]/15 to-transparent blur-2xl"
          />
          <motion.div
            aria-hidden="true"
            animate={{ y: [0, 16, 0], x: [0, -12, 0] }}
            transition={{ duration: 11, repeat: Infinity, ease: 'easeInOut' }}
            className="pointer-events-none absolute -bottom-24 left-1/4 h-64 w-64 rounded-full bg-gradient-to-tr from-[#E6F0FA]/75 via-[#7EB5E4]/25 to-transparent blur-2xl"
          />

          <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-6 border-b border-[#E6F0FA]">
            <div className="flex items-center gap-3.5">
              <FinancialCommandSvg />
              <div>
                <h2
                  className="text-2xl sm:text-[26px] font-extrabold tracking-tight leading-tight bg-gradient-to-r from-[#0B2340] via-[#9e350d] to-[#1E56A0] bg-clip-text text-transparent"
                  style={{ fontFamily: "'Montserrat', 'Plus Jakarta Sans', sans-serif" }}
                >
                  Executive Financial &amp; Operations Overview
                </h2>
                <p className="text-xs font-medium text-[#0B2340]/65 mt-1 tracking-wide">
                  Real-time revenue, fee dues, payroll &amp; academic insights
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center rounded-xl bg-[#E6F0FA]/65 p-1 border border-[#7EB5E4]/50">
                {DATE_RANGES.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setDateRange(r.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all duration-200 cursor-pointer ${dateRange === r.id
                      ? 'bg-[#0B2340] text-[#E6F0FA] shadow-xs'
                      : 'text-[#0B2340]/75 hover:bg-white hover:text-[#0B2340] hover:shadow-2xs'
                      }`}
                  >
                    {r.label}
                  </button>
                ))}
              </div>

              <Button
                size="sm"
                asChild
                className="h-9 px-4 rounded-xl bg-gradient-to-r from-[#0B2340] to-[#1E56A0] hover:opacity-95 text-[#E6F0FA] hover:text-white hover:-translate-y-0.5 hover:shadow-md transition-all duration-200 text-xs font-semibold shadow-sm border-0"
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
                <Skeleton className="h-36 rounded-2xl bg-[#E6F0FA]/60" />
                <Skeleton className="h-36 rounded-2xl bg-[#E6F0FA]/60" />
                <Skeleton className="h-36 rounded-2xl bg-[#E6F0FA]/60" />
              </div>
              <div className="lg:col-span-4">
                <Skeleton className="h-44 rounded-2xl bg-[#E6F0FA]/60" />
              </div>
            </div>
          ) : (
            <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-6 pt-7 items-stretch">
              {/* Left Split: Reconciled Revenue, Pending Dues, Payroll & Expenses */}
              <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-3 gap-4">
                <Link
                  to="/admin/finance"
                  className="relative overflow-hidden rounded-2xl bg-white border border-[#7EB5E4]/45 p-5 flex flex-col justify-between shadow-xs transition-all duration-300 ease-out hover:-translate-y-1.5 hover:border-[#0B2340]/50 hover:bg-gradient-to-br hover:from-white hover:to-[#E6F0FA]/55 hover:shadow-[0_18px_36px_-10px_rgba(11, 35, 64,0.22)] active:scale-[0.99] group"
                >
                  <span aria-hidden="true" className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-[#0B2340] via-[#1E56A0] to-[#7EB5E4] origin-left scale-x-0 group-hover:scale-x-100 transition-transform duration-300" />
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold uppercase tracking-wider text-[#0B2340]/70">
                        Total Revenue Collected
                      </span>
                      <RevenueGrowthSvg />
                    </div>
                    <div className="mt-2 text-2xl sm:text-3xl font-extrabold tracking-tight text-[#0B2340]">
                      <AnimatedINR value={metrics.financials.totalRevenue} />
                    </div>
                    <p className="mt-1.5 text-xs text-[#0B2340]/70 font-medium flex items-center gap-1">
                      <TrendingUp className="h-3.5 w-3.5 shrink-0 text-[#1E56A0]" />
                      Fees {formatINR(metrics.financials.feeCollected)} + Admissions {formatINR(metrics.financials.admissionDeposits)}
                    </p>
                  </div>
                </Link>

                <Link
                  to="/admin/finance"
                  className="relative overflow-hidden rounded-2xl bg-white border border-[#7EB5E4]/45 p-5 flex flex-col justify-between shadow-xs transition-all duration-300 ease-out hover:scale-[1.02] hover:border-[#1E56A0]/65 hover:bg-gradient-to-br hover:from-white hover:to-[#E6F0FA]/60 hover:shadow-[0_18px_36px_-10px_rgba(30, 86, 160,0.26),inset_0_2px_0_rgba(126, 181, 228,0.8)] active:scale-[0.99] group"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold uppercase tracking-wider text-[#0B2340]/70">
                        Pending Fee Dues
                      </span>
                      <PendingDuesSvg />
                    </div>
                    <div className="mt-2 text-2xl sm:text-3xl font-extrabold tracking-tight text-[#1E56A0]">
                      <AnimatedINR value={metrics.financials.pendingDues} />
                    </div>
                    <p className="mt-1.5 text-xs text-[#0B2340]/70 font-medium flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5 shrink-0 text-[#1E56A0]" />
                      Pending student fee balance
                    </p>
                  </div>
                  <div className="mt-4 pt-3 border-t border-[#E6F0FA] text-xs text-[#0B2340]/70 flex items-center justify-between">
                    <span>Expected Fee Ledger</span>
                    <span className="font-bold text-[#0B2340]">{formatINR(metrics.financials.totalExpectedFees)}</span>
                  </div>
                </Link>

                <Link
                  to="/admin/hr"
                  className="relative overflow-hidden rounded-2xl bg-white border border-[#7EB5E4]/45 p-5 flex flex-col justify-between shadow-xs transition-all duration-300 ease-out hover:-translate-y-1.5 hover:border-[#7EB5E4] hover:bg-gradient-to-br hover:from-white hover:to-[#E6F0FA]/55 hover:shadow-[0_18px_36px_-10px_rgba(126, 181, 228,0.34)] active:scale-[0.99] group"
                >
                  <span aria-hidden="true" className="absolute inset-y-0 left-0 w-1 bg-gradient-to-b from-[#0B2340] via-[#1E56A0] to-[#7EB5E4] origin-top scale-y-0 group-hover:scale-y-100 transition-transform duration-300" />
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold uppercase tracking-wider text-[#0B2340]/70">
                        Payroll &amp; Expenses
                      </span>
                      <PayrollLedgerSvg />
                    </div>
                    <div className="mt-2 text-2xl sm:text-3xl font-extrabold tracking-tight text-[#0B2340]">
                      <AnimatedINR value={metrics.financials.totalExpenses} />
                    </div>
                    <p className="mt-1.5 text-xs text-[#0B2340]/70 font-medium">
                      Payroll {formatINR(metrics.financials.payrollExpenses)} • Ops {formatINR(metrics.financials.operationalExpenses)}
                    </p>
                  </div>
                  <div className="mt-4 pt-3 border-t border-[#E6F0FA] text-xs text-[#0B2340]/70 flex items-center justify-between">
                    <span>Pending Draft Runs ({metrics.payroll.draftRunsCount})</span>
                    <span className="font-bold text-[#1E56A0]">{formatINR(metrics.payroll.draftNetTotal)}</span>
                  </div>
                </Link>
              </div>

              {/* Right Split: Fee Collection Health */}
              <div className="group lg:col-span-4 relative overflow-hidden rounded-2xl bg-white border border-[#7EB5E4]/45 p-5 flex flex-col sm:flex-row items-center justify-between gap-4 shadow-xs transition-all duration-300 ease-out hover:-translate-y-1.5 hover:border-[#1E56A0]/60 hover:bg-gradient-to-tr hover:from-white hover:to-[#E6F0FA]/55 hover:shadow-[0_18px_36px_-10px_rgba(11, 35, 64,0.2)]">
                <div className="relative h-40 w-40 shrink-0 mx-auto sm:mx-0 flex items-center justify-center transition-transform duration-300 group-hover:scale-105">
                  <svg className="h-40 w-40 -rotate-90" viewBox="0 0 160 160">
                    <defs>
                      <linearGradient id="heroCollectionRing" x1="0%" y1="0%" x2="100%" y2="0%">
                        <stop offset="0%" stopColor="#0B2340" />
                        <stop offset="55%" stopColor="#1E56A0" />
                        <stop offset="100%" stopColor="#7EB5E4" />
                      </linearGradient>
                    </defs>
                    <circle cx="80" cy="80" r={radius} fill="none" stroke="#E6F0FA" strokeWidth="12" />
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
                    <span className="text-3xl font-extrabold text-[#0B2340]">
                      {metrics.financials.collectionHealth !== null ? `${metrics.financials.collectionHealth}%` : 'N/A'}
                    </span>
                    <span className="text-[11px] uppercase tracking-wider text-[#0B2340]/65 font-semibold">
                      Fee Health
                    </span>
                  </div>
                </div>

                <div className="flex-1 space-y-2.5 text-center sm:text-left min-w-0">
                  <div>
                    <p className="text-sm font-bold text-[#0B2340]">Fee Collection Health</p>
                    <p className="text-xs text-[#0B2340]/65 mt-0.5">
                      {metrics.financials.collectionHealth !== null
                        ? 'Reconciled against student_fees'
                        : 'No billed fees in selected range'}
                    </p>
                  </div>
                  <div className="space-y-1.5 text-xs">
                    <div className="flex items-center justify-between gap-2 text-[#0B2340]/75">
                      <span>Expected Fees</span>
                      <span className="font-semibold text-[#0B2340]">{formatINR(metrics.financials.totalExpectedFees)}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-[#0B2340]/75">
                      <span>Collected</span>
                      <span className="font-semibold text-[#0B2340]">{formatINR(metrics.financials.feeCollected)}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-[#0B2340]/75">
                      <span>Remaining Due</span>
                      <span className="font-semibold text-[#1E56A0]">{formatINR(metrics.financials.pendingDues)}</span>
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
                <h3 className="text-base font-bold text-[#0B2340]">Revenue Breakdown by Category</h3>
                <p className="text-xs text-[#0B2340]/65">Collected inflows vs pending student fee dues</p>
              </div>
            </div>
            <Link to="/admin/finance">
              <Badge className="bg-[#E6F0FA] text-[#0B2340] border border-[#7EB5E4]/70 text-xs font-semibold transition-all duration-200 hover:bg-[#7EB5E4]/60 hover:-translate-y-0.5 hover:shadow-xs">
                View Ledger
              </Badge>
            </Link>
          </div>

          <div className="h-64 w-full">
            {loading || !metrics ? (
              <Skeleton className="h-full w-full rounded-2xl bg-[#E6F0FA]/60" />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={metrics.financials.categoryBreakdown}
                  margin={{ top: 10, right: 12, left: 0, bottom: 0 }}
                >
                  <defs>
                    <linearGradient id="collectedGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#0B2340" stopOpacity={0.3} />
                      <stop offset="95%" stopColor="#0B2340" stopOpacity={0.02} />
                    </linearGradient>
                    <linearGradient id="pendingGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#1E56A0" stopOpacity={0.28} />
                      <stop offset="95%" stopColor="#7EB5E4" stopOpacity={0.03} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f2e2b8" vertical={false} />
                  <XAxis dataKey="category" stroke="#7a4024" fontSize={12} tickLine={false} axisLine={false} />
                  <YAxis
                    stroke="#7a4024"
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
                      backgroundColor: 'rgba(255,250,242,0.98)',
                      backdropFilter: 'blur(12px)',
                      border: '1px solid #7EB5E4',
                      borderRadius: '14px',
                      color: '#0B2340',
                      fontSize: '12px',
                      boxShadow: '0 8px 24px rgba(11, 35, 64,0.12)',
                    }}
                  />
                  <Area type="monotone" dataKey="collected" stroke="#0B2340" strokeWidth={2.5} fillOpacity={1} fill="url(#collectedGrad)" />
                  <Area type="monotone" dataKey="pending" stroke="#1E56A0" strokeWidth={2} fillOpacity={1} fill="url(#pendingGrad)" />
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
              <h3 className="text-base font-bold text-[#0B2340]">Pending Actions</h3>
              <p className="text-xs text-[#0B2340]/65">Live approvals &amp; follow-ups across ERP</p>
            </div>
          </div>

          <div className="space-y-2.5 overflow-y-auto max-h-64 pr-1 flex-1 sidebar-scroll">
            {(metrics?.pendingActions || []).map((approval, index) => {
              const priorityLabel =
                approval.urgency === 'high' ? 'High' : approval.urgency === 'medium' ? 'Medium' : 'Normal';
              const badgeClasses =
                approval.urgency === 'high'
                  ? 'bg-[#0B2340] text-[#E6F0FA] border-[#0B2340]'
                  : approval.urgency === 'medium'
                    ? 'bg-[#7EB5E4]/45 text-[#0B2340] border-[#7EB5E4]'
                    : 'bg-[#E6F0FA]/70 text-[#0B2340]/80 border-[#7EB5E4]/50';

              return (
                <motion.div key={index} whileHover={{ x: 4 }} transition={{ type: 'spring', stiffness: 400, damping: 25 }}>
                  <Link
                    to={approval.route}
                    className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-[#F7F4EE] border border-[#7EB5E4]/35 transition-all duration-200 hover:-translate-y-0.5 hover:border-[#1E56A0]/60 hover:bg-[#E6F0FA]/50 hover:shadow-[0_10px_24px_-8px_rgba(30, 86, 160,0.2)] active:scale-[0.99] group"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#0B2340] truncate">
                        {approval.type}
                      </p>
                      <p className="text-xs text-[#0B2340]/65 mt-0.5 font-medium">
                        {approval.count} pending {approval.count === 1 ? 'item' : 'items'}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <Badge variant="outline" className={`text-[11px] font-semibold ${badgeClasses}`}>
                        {priorityLabel}
                      </Badge>
                      <ArrowUpRight className="h-4 w-4 text-[#1E56A0] transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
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
            <div className="space-y-5">
              {/* Row 1: Two Clean Academic Intelligence KPI Cards */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="group relative overflow-hidden p-5 sm:p-6 rounded-2xl bg-white border border-[#7EB5E4]/45 shadow-2xs transition-all duration-300 ease-out hover:-translate-y-1 hover:border-[#1E56A0]/65 hover:shadow-[0_16px_32px_-12px_rgba(30, 86, 160,0.28)]">
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-[#0B2340] via-[#1E56A0] to-[#7EB5E4]"
                  />
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0 flex-1">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-[#0B2340]/65">
                        Attendance Performance
                      </span>
                      <div className="text-3xl sm:text-4xl font-black tracking-tight text-[#0B2340] mt-2 leading-none">
                        {metrics.academics.attendanceRate !== null ? `${metrics.academics.attendanceRate}%` : 'No records'}
                      </div>
                      <p className="text-xs font-medium text-[#0B2340]/65 mt-2">
                        Overall institutional attendance rate
                      </p>
                      {metrics.academics.attendanceRate !== null && (
                        <div className="mt-3.5 h-2 w-full rounded-full bg-[#E6F0FA] overflow-hidden">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-[#0B2340] to-[#1E56A0] transition-all duration-500"
                            style={{ width: `${Math.min(100, Math.max(0, metrics.academics.attendanceRate))}%` }}
                          />
                        </div>
                      )}
                    </div>
                    <div className="w-12 h-12 rounded-2xl bg-[#E6F0FA] text-[#1E56A0] border border-[#7EB5E4]/50 flex items-center justify-center shrink-0 transition-all duration-300 group-hover:bg-[#0B2340] group-hover:text-[#E6F0FA] group-hover:scale-105">
                      <UserCheck className="w-6 h-6" />
                    </div>
                  </div>
                </div>

                <Link
                  to="/admin/exams"
                  className="group relative overflow-hidden p-5 sm:p-6 rounded-2xl bg-white border border-[#7EB5E4]/45 shadow-2xs transition-all duration-300 ease-out hover:-translate-y-1 hover:border-[#7EB5E4] hover:shadow-[0_16px_32px_-12px_rgba(11, 35, 64,0.22)] block"
                >
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-[#7EB5E4] via-[#1E56A0] to-[#0B2340]"
                  />
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-[#0B2340]/65">
                          Exam Performance
                        </span>
                        {metrics.academics.examAveragePct !== null && (
                          <span className="inline-flex items-center rounded-full bg-[#E6F0FA] border border-[#7EB5E4]/70 px-2 py-0.5 text-[10.5px] font-bold text-[#0B2340]">
                            Pass Rate: {metrics.academics.examPassRate}%
                          </span>
                        )}
                      </div>
                      <div className="text-3xl sm:text-4xl font-black tracking-tight text-[#0B2340] mt-2 leading-none">
                        {metrics.academics.examAveragePct !== null
                          ? `${metrics.academics.examAveragePct}%`
                          : 'No results'}
                      </div>
                      <p className="text-xs font-medium text-[#0B2340]/65 mt-2">
                        Average score across published examinations
                      </p>
                      {metrics.academics.examAveragePct !== null && (
                        <div className="mt-3.5 h-2 w-full rounded-full bg-[#E6F0FA] overflow-hidden">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-[#1E56A0] to-[#7EB5E4] transition-all duration-500"
                            style={{ width: `${Math.min(100, Math.max(0, metrics.academics.examAveragePct))}%` }}
                          />
                        </div>
                      )}
                    </div>
                    <div className="w-12 h-12 rounded-2xl bg-[#E6F0FA] text-[#0B2340] border border-[#7EB5E4]/50 flex items-center justify-center shrink-0 transition-all duration-300 group-hover:bg-[#1E56A0] group-hover:text-white group-hover:scale-105">
                      <Award className="w-6 h-6" />
                    </div>
                  </div>
                </Link>
              </div>

              {/* Row 2: Spacious Full-Width Department Overview Grid (No Nested Scrolling) */}
              <div className="rounded-2xl bg-[#F7F4EE] border border-[#7EB5E4]/35 p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E6F0FA]">
                  <div className="flex items-center gap-2.5">
                    <span className="w-8 h-8 rounded-xl bg-[#0B2340] text-[#E6F0FA] flex items-center justify-center shrink-0">
                      <svg
                        viewBox="0 0 20 20"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        className="w-4 h-4"
                        aria-hidden="true"
                      >
                        <rect x="3" y="3" width="6" height="14" rx="1.5" />
                        <rect x="11" y="7" width="6" height="10" rx="1.5" />
                        <path d="M5.5 7H6.5M5.5 10.5H6.5M13.5 10.5H14.5" strokeLinecap="round" />
                      </svg>
                    </span>
                    <div>
                      <h3 className="text-sm font-bold text-[#0B2340] leading-tight">
                        Department Overview ({metrics.departments.length})
                      </h3>
                      <p className="text-[11px] text-[#0B2340]/60">
                        Live student &amp; faculty allocation across all programs
                      </p>
                    </div>
                  </div>
                </div>

                {metrics.departments.length === 0 ? (
                  <p className="text-xs text-[#0B2340]/60 py-8 text-center">
                    No departments configured.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
                    {metrics.departments.map((d) => (
                      <div
                        key={d.id}
                        className="group rounded-xl bg-white border border-slate-200/85 p-4 flex flex-col justify-between gap-3.5 transition-all duration-200 hover:-translate-y-0.5 hover:border-[#1E56A0]/55 hover:shadow-[0_12px_24px_-12px_rgba(11, 35, 64,0.18)]"
                      >
                        <div className="flex items-start gap-3 min-w-0">
                          <span className="w-10 h-10 rounded-xl bg-[#E6F0FA]/70 border border-[#7EB5E4]/45 text-[#1E56A0] flex items-center justify-center shrink-0 transition-all duration-200 group-hover:bg-[#0B2340] group-hover:border-[#0B2340] group-hover:text-[#E6F0FA]">
                            <svg
                              viewBox="0 0 20 20"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="1.8"
                              className="w-5 h-5"
                              aria-hidden="true"
                            >
                              <path d="M10 3L17 7L10 11L3 7L10 3Z" strokeLinejoin="round" />
                              <path d="M5.5 9V13.5C5.5 13.5 7.5 15.5 10 15.5C12.5 15.5 14.5 13.5 14.5 13.5V9" strokeLinecap="round" strokeLinejoin="round" />
                            </svg>
                          </span>
                          <p className="text-[13px] font-bold text-[#0B2340] leading-snug line-clamp-2 min-w-0">
                            {d.name}
                          </p>
                        </div>

                        <div className="grid grid-cols-2 gap-2 pt-3 border-t border-slate-100">
                          <div className="rounded-lg bg-[#F7F4EE] px-2.5 py-1.5 text-center">
                            <span className="block text-[10px] font-semibold uppercase tracking-wider text-[#0B2340]/55">
                              Students
                            </span>
                            <span className="text-base font-extrabold text-[#0B2340]">
                              {d.students}
                            </span>
                          </div>
                          <div className="rounded-lg bg-[#F7F4EE] px-2.5 py-1.5 text-center">
                            <span className="block text-[10px] font-semibold uppercase tracking-wider text-[#0B2340]/55">
                              Faculty
                            </span>
                            <span className="text-base font-extrabold text-[#1E56A0]">
                              {d.faculty}
                            </span>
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
