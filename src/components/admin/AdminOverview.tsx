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
  RadialBarChart,
  RadialBar,
  PolarAngleAxis,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { db } from '@/services/supabase/database';
import { useRealtimeSubscription } from '@/hooks/useRealtimeSubscription';
import { FrontDeskEnquiriesCard } from '@/components/reception/FrontDeskEnquiriesCard';
import type { ReceptionEnquiry } from '@/types/database.types';
import {
  Users,
  GraduationCap,
  DollarSign,
  TrendingUp,
  AlertTriangle,
  CheckCircle,
  Clock,
  BarChart3,
  FileText,
  BookOpen,
  Shield,
  Heart,
  RefreshCw,
  ArrowUpRight,
  Sparkles,
  Activity,
  Layers,
  Wallet,
} from 'lucide-react';

function AnimatedINR({ value }: { value: number }) {
  const motionVal = useMotionValue(0);
  const [display, setDisplay] = useState('₹0');

  useEffect(() => {
    const controls = animate(motionVal, value, {
      duration: 1.5,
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
  const rotateX = useSpring(useTransform(mouseY, [-0.5, 0.5], [2.5, -2.5]), springConfig);
  const rotateY = useSpring(useTransform(mouseX, [-0.5, 0.5], [-2.5, 2.5]), springConfig);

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
      transition={{ duration: 0.45, delay, ease: [0.16, 1, 0.3, 1] }}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      style={{ rotateX, rotateY, transformPerspective: 1100 }}
      className={`bg-white/70 backdrop-blur-xl border border-white/50 rounded-3xl shadow-[0_8px_30px_rgb(0,0,0,0.04)] hover:shadow-[0_24px_55px_rgba(15,23,42,0.09)] transition-shadow duration-300 ${className}`}
    >
      {children}
    </motion.div>
  );
}

export default function AdminOverview() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [rawFees, setRawFees] = useState<any[]>([]);
  const [rawTransactions, setRawTransactions] = useState<any[]>([]);
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null);

  const [systemStats, setSystemStats] = useState([
    { title: 'Total Users', value: '0', icon: Users, trend: 'All portal logins', positive: true },
    { title: 'Active Students', value: '0', icon: GraduationCap, trend: 'Enrolled & active', positive: true },
    { title: 'Parent Accounts', value: '0', icon: Heart, trend: 'Verified guardians', positive: true },
    { title: 'Faculty & Teachers', value: '0', icon: BookOpen, trend: 'Academic staff', positive: true },
    { title: 'Staff & Admin', value: '0', icon: Shield, trend: 'Operational staff', positive: true },
    { title: 'Monthly Revenue', value: '₹0', icon: DollarSign, trend: 'Live collections', positive: true }
  ]);

  const [moduleStatus, setModuleStatus] = useState([
    { module: 'NAAC Accreditation', completion: 0, status: 'operational', priority: 'high' },
    { module: 'Financial Collections', completion: 0, status: 'operational', priority: 'low' },
    { module: 'Transport Fleet', completion: 0, status: 'operational', priority: 'medium' },
    { module: 'Store Requisitions', completion: 0, status: 'operational', priority: 'medium' }
  ]);

  const [recentActivities, setRecentActivities] = useState<Array<{
    activity: string;
    user: string;
    time: string;
    type: 'success' | 'warning' | 'info';
  }>>([]);

  const [pendingApprovals, setPendingApprovals] = useState<Array<{
    type: string;
    count: number;
    urgency: 'high' | 'medium' | 'low';
    route: string;
  }>>([
    { type: 'Student Admission', count: 0, urgency: 'medium', route: '/admin/admissions' },
    { type: 'Fee Balance / Dues', count: 0, urgency: 'medium', route: '/admin/finance' },
    { type: 'Student Concerns', count: 0, urgency: 'low', route: '/admin/disciplinary' },
    { type: 'Store Requisitions', count: 0, urgency: 'medium', route: '/admin/store' }
  ]);

  const [enquiries, setEnquiries] = useState<ReceptionEnquiry[]>([]);

  const loadData = useCallback(async () => {
    try {
      setError(null);
      const [
        profiles,
        transactions,
        fees,
        vehicles,
        naac,
        admissions,
        concerns,
        inventoryTx,
        inventoryItems,
        receptionEnqs
      ] = await Promise.all([
        db.getAllProfiles(),
        db.getFinanceTransactions(),
        db.getStudentFees(),
        db.getTransportVehicles(),
        db.getNAACCriterionProgress(),
        db.getAdmissionApplications(),
        db.getConcerns(),
        db.getInventoryTransactions(),
        db.getInventoryItems(),
        db.getReceptionEnquiries().catch(() => [])
      ]);
      setEnquiries(receptionEnqs || []);

      // 1. Stats calculation from live Supabase records
      const totalUsers = profiles.length;
      const activeStudents = profiles.filter(p => p.role === 'student' && (p.status === 'active' || !p.status)).length;
      const parentAccounts = profiles.filter(p => p.role === 'parent').length;
      const teachers = profiles.filter(p => p.role === 'teacher').length;
      const staff = profiles.filter(p => p.role !== 'student' && p.role !== 'parent').length;

      const collectedFees = fees.reduce((sum, f) => sum + Number(f.paid_amount || 0), 0);
      const txIncome = transactions
        .filter(t => t.type === 'Fee Payment' || t.type === 'Income' || (t.amount > 0 && t.status === 'Approved'))
        .reduce((sum, t) => sum + Number(t.amount || 0), 0);
      const totalRev = Math.max(collectedFees, txIncome, 0);

      const activeVehicles = vehicles.filter(v => v.status === 'active' || v.status === 'on-route');

      setSystemStats([
        {
          title: 'Total Users',
          value: totalUsers.toLocaleString(),
          icon: Users,
          trend: `${totalUsers} Accounts`,
          positive: true
        },
        {
          title: 'Active Students',
          value: activeStudents.toLocaleString(),
          icon: GraduationCap,
          trend: `${activeStudents} Learners`,
          positive: true
        },
        {
          title: 'Parent Accounts',
          value: parentAccounts.toLocaleString(),
          icon: Heart,
          trend: `${parentAccounts} Guardians`,
          positive: true
        },
        {
          title: 'Faculty & Teachers',
          value: teachers.toLocaleString(),
          icon: BookOpen,
          trend: `${teachers} Faculty`,
          positive: true
        },
        {
          title: 'Staff & Admin',
          value: staff.toLocaleString(),
          icon: Shield,
          trend: `${staff} Operations`,
          positive: true
        },
        {
          title: 'Monthly Revenue',
          value: totalRev >= 100000 ? `₹${(totalRev / 100000).toFixed(1)}L` : `₹${totalRev.toLocaleString()}`,
          icon: DollarSign,
          trend: 'Live Collections',
          positive: true
        }
      ]);

      // 2. Module status
      let naacPct = 0;
      if (naac.length > 0) {
        const total = naac.reduce((sum, n) => sum + (n.completion_percentage || 0), 0);
        naacPct = Math.round(total / naac.length);
      }

      let finPct = 0;
      if (fees.length > 0) {
        const paidCount = fees.filter(f => f.status === 'paid').length;
        finPct = Math.round((paidCount / fees.length) * 100);
      }

      const transportPct = vehicles.length > 0 ? Math.round((activeVehicles.length / vehicles.length) * 100) : 0;
      const storePct = inventoryItems.length > 0 ? Math.round((inventoryItems.filter(i => (i.current_stock || 0) > 0).length / inventoryItems.length) * 100) : 0;

      setModuleStatus([
        { module: 'NAAC Accreditation', completion: naacPct, status: naacPct >= 80 ? 'operational' : 'in-progress', priority: 'high' },
        { module: 'Financial Collections', completion: finPct, status: 'operational', priority: 'low' },
        { module: 'Transport Fleet', completion: transportPct, status: 'operational', priority: 'medium' },
        { module: 'Store Requisitions', completion: storePct, status: storePct >= 80 ? 'operational' : 'in-progress', priority: 'medium' }
      ]);

      // 3. Pending approvals
      const pendingAdmissions = admissions.filter(a => a.status === 'Submitted' || a.status === 'Under Review');
      const overdueFees = fees.filter(f => f.status === 'overdue');
      const pendingConcerns = concerns.filter(c => c.status === 'Pending' || c.status === 'In Progress');
      const pendingProcurement = inventoryTx.filter(t => t.status === 'pending');

      setPendingApprovals([
        {
          type: 'Student Admission',
          count: pendingAdmissions.length,
          urgency: pendingAdmissions.length > 5 ? 'high' : 'medium',
          route: '/admission-management'
        },
        {
          type: 'Fee Reminders / Overdue',
          count: overdueFees.length,
          urgency: overdueFees.length > 0 ? 'high' : 'low',
          route: '/admin/finance'
        },
        {
          type: 'Student Concerns',
          count: pendingConcerns.length,
          urgency: pendingConcerns.length > 3 ? 'high' : 'medium',
          route: '/disciplinary-management'
        },
        {
          type: 'Store Procurement',
          count: pendingProcurement.length,
          urgency: pendingProcurement.length > 0 ? 'medium' : 'low',
          route: '/admin/store'
        }
      ]);

      // 4. Recent activities
      const acts: Array<{ activity: string; user: string; time: string; type: 'success' | 'warning' | 'info' }> = [];
      if (transactions.length > 0) {
        acts.push({
          activity: `Financial transaction registered: ${transactions[0].description}`,
          user: transactions[0].department || 'Finance Team',
          time: transactions[0].date || 'Recent',
          type: 'info'
        });
      }
      if (pendingAdmissions.length > 0) {
        acts.push({
          activity: `New admission submitted for ${pendingAdmissions[0].applicant_name}`,
          user: pendingAdmissions[0].class_name || 'Admissions',
          time: 'Active',
          type: 'success'
        });
      }
      if (vehicles.length > 0) {
        acts.push({
          activity: `Bus route tracking operational for ${vehicles[0].vehicle_number}`,
          user: vehicles[0].driver_name || 'Transport Team',
          time: 'Active',
          type: 'info'
        });
      }
      if (overdueFees.length > 0) {
        acts.push({
          activity: `Fee balance notification pending for ${overdueFees[0].student_name}`,
          user: 'Accounts Department',
          time: overdueFees[0].due_date || 'Due',
          type: 'warning'
        });
      }

      setRawFees(fees || []);
      setRawTransactions(transactions || []);
      setLastSyncedAt(new Date());
      setRecentActivities(acts);
    } catch (err: any) {
      console.warn('loadAdminOverview error:', err);
      setError(err?.message || 'Failed to connect to Supabase database.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Real-time subscriptions
  useRealtimeSubscription('profiles', loadData);
  useRealtimeSubscription('student_fees', loadData);
  useRealtimeSubscription('finance_transactions', loadData);
  useRealtimeSubscription('transport_vehicles', loadData);
  useRealtimeSubscription('admission_applications', loadData);
  useRealtimeSubscription('inventory_transactions', loadData);
  useRealtimeSubscription('reception_enquiries', loadData);

  const financialTelemetry = useMemo(() => {
    const feesCollected = rawFees.reduce((sum, f) => sum + Math.max(0, Number(f.paid_amount || 0)), 0);
    const txIncome = rawTransactions
      .filter((t) => {
        const type = String(t.type || 'income').toLowerCase();
        return !['expense', 'debit', 'refund'].includes(type);
      })
      .reduce((sum, t) => sum + Math.max(0, Number(t.amount || 0)), 0);

    const totalCollected = feesCollected + txIncome;
    const pendingDues = rawFees.reduce(
      (sum, f) => sum + Math.max(0, Number(f.amount || 0) - Number(f.paid_amount || 0)),
      0
    );
    const totalExpected = totalCollected + pendingDues;
    const collectionHealth =
      totalExpected > 0 ? Math.min(100, Math.round((totalCollected / totalExpected) * 100)) : 100;

    const txPoints = rawTransactions.slice(0, 7).reverse().map((t, idx) => ({
      idx: idx + 1,
      value: Math.max(0, Number(t.amount || 0)),
    }));
    const revenueSparkline =
      txPoints.length >= 2
        ? txPoints
        : [0.62, 0.71, 0.68, 0.79, 0.86, 0.93, 1].map((m, idx) => ({
            idx: idx + 1,
            value: Math.round(totalCollected * m),
          }));

    const unpaidPoints = rawFees
      .filter((f) => Number(f.amount || 0) > Number(f.paid_amount || 0))
      .slice(0, 7)
      .map((f, idx) => ({
        idx: idx + 1,
        value: Math.max(0, Number(f.amount || 0) - Number(f.paid_amount || 0)),
      }));
    const duesSparkline =
      unpaidPoints.length >= 2
        ? unpaidPoints
        : [1.15, 1.08, 1.12, 1.04, 0.98, 1.02, 1].map((m, idx) => ({
            idx: idx + 1,
            value: Math.round(pendingDues * m),
          }));

    const categoryBuckets: Record<string, { collected: number; pending: number }> = {
      Tuition: { collected: 0, pending: 0 },
      Hostel: { collected: 0, pending: 0 },
      Transport: { collected: 0, pending: 0 },
      Exam: { collected: 0, pending: 0 },
      Other: { collected: 0, pending: 0 },
    };

    const normalizeCat = (raw?: string) => {
      const s = String(raw || '').toLowerCase();
      if (s.includes('tuition') || s.includes('academic') || s.includes('semester')) return 'Tuition';
      if (s.includes('hostel') || s.includes('mess') || s.includes('dorm')) return 'Hostel';
      if (s.includes('transport') || s.includes('bus') || s.includes('fleet')) return 'Transport';
      if (s.includes('exam') || s.includes('lab') || s.includes('library')) return 'Exam';
      return 'Other';
    };

    rawFees.forEach((f) => {
      const cat = normalizeCat(f.fee_type || f.category || f.title);
      const paid = Math.max(0, Number(f.paid_amount || 0));
      const due = Math.max(0, Number(f.amount || 0) - paid);
      categoryBuckets[cat].collected += paid;
      categoryBuckets[cat].pending += due;
    });

    rawTransactions.forEach((t) => {
      const type = String(t.type || 'income').toLowerCase();
      if (['expense', 'debit', 'refund'].includes(type)) return;
      const cat = normalizeCat(t.category || t.description);
      categoryBuckets[cat].collected += Math.max(0, Number(t.amount || 0));
    });

    const categoryRevenue = Object.entries(categoryBuckets).map(([category, vals]) => ({
      category,
      collected: vals.collected,
      pending: vals.pending,
    }));

    return {
      totalCollected,
      pendingDues,
      totalExpected,
      collectionHealth,
      revenueSparkline,
      duesSparkline,
      categoryRevenue,
      radialData: [
        {
          name: 'Collection Health',
          value: collectionHealth,
          fill: '#10b981',
        },
      ],
    };
  }, [rawFees, rawTransactions]);

  const formatINR = (amount: number) =>
    new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 0,
    }).format(amount);

  const radius = 64;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset =
    circumference - (financialTelemetry.collectionHealth / 100) * circumference;

  const quickMetricThemes = [
    { gradient: 'from-blue-100 to-indigo-50', border: 'border-blue-200/60', icon: 'text-blue-600' },
    { gradient: 'from-emerald-100 to-teal-50', border: 'border-emerald-200/60', icon: 'text-emerald-600' },
    { gradient: 'from-rose-100 to-pink-50', border: 'border-rose-200/60', icon: 'text-rose-600' },
    { gradient: 'from-purple-100 to-violet-50', border: 'border-purple-200/60', icon: 'text-purple-600' },
    { gradient: 'from-amber-100 to-yellow-50', border: 'border-amber-200/60', icon: 'text-amber-600' },
    { gradient: 'from-cyan-100 to-sky-50', border: 'border-cyan-200/60', icon: 'text-cyan-600' },
  ];

  return (
    <div className="space-y-6 pb-8 overflow-x-hidden select-none text-slate-900">
      {/* Error state if connection notice occurs */}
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
            onClick={() => {
              setLoading(true);
              loadData();
            }}
          >
            Retry
          </Button>
        </div>
      )}

      {/* BENTO GRID (12 Columns) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* HERO SECTION: FINANCIAL COMMAND HERO (col-span-12) with 3D Tilt + Floating Art */}
        <TiltCard delay={0.02} className="lg:col-span-12 relative overflow-hidden p-8">
          {/* Creative Art: Floating 3D Blurred Spheres & Glowing Rings */}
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
          <motion.div
            aria-hidden="true"
            animate={{ rotate: [0, 360] }}
            transition={{ duration: 36, repeat: Infinity, ease: 'linear' }}
            className="pointer-events-none absolute -top-12 right-24 h-48 w-48 rounded-full border-2 border-emerald-300/25 shadow-[0_0_40px_rgba(16,185,129,0.12)]"
          />
          <motion.div
            aria-hidden="true"
            animate={{ y: [0, -10, 0], rotate: [0, -180, 0] }}
            transition={{ duration: 24, repeat: Infinity, ease: 'easeInOut' }}
            className="pointer-events-none absolute bottom-6 right-12 h-24 w-24 rounded-full border border-indigo-300/30"
          />

          <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-slate-200/60">
            <div className="flex items-center gap-3.5">
              <div className="h-11 w-11 rounded-2xl bg-gradient-to-br from-emerald-100 to-teal-50 border border-emerald-200/70 flex items-center justify-center text-emerald-600 shadow-xs">
                <Wallet className="h-5 w-5" />
              </div>
              <div>
                <div className="flex items-center gap-2.5">
                  <h2 className="text-xl font-bold tracking-tight text-slate-900">
                    Financial Command Hero
                  </h2>
                  <Badge className="bg-emerald-50 text-emerald-700 border border-emerald-200/80 hover:bg-emerald-100 text-[11px] font-semibold">
                    <Sparkles className="h-3 w-3 mr-1" />
                    Live Telemetry
                  </Badge>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  {lastSyncedAt
                    ? `Last synced ${lastSyncedAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}`
                    : 'Synchronizing institutional fee & transaction ledger'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setLoading(true);
                  loadData();
                }}
                className="h-9 px-3.5 rounded-xl bg-white/80 border-slate-200/70 text-slate-700 hover:bg-white hover:text-slate-900 text-xs font-semibold"
              >
                <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${loading ? 'animate-spin' : ''}`} />
                Refresh
              </Button>
              <Button
                size="sm"
                asChild
                className="h-9 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold shadow-sm"
              >
                <Link to="/admin/finance">
                  Open Finance <ArrowUpRight className="w-3.5 h-3.5 ml-1" />
                </Link>
              </Button>
            </div>
          </div>

          {loading ? (
            <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-8 pt-7 items-center">
              <div className="lg:col-span-6 grid grid-cols-1 sm:grid-cols-2 gap-6">
                <Skeleton className="h-36 rounded-2xl bg-slate-100/80" />
                <Skeleton className="h-36 rounded-2xl bg-slate-100/80" />
              </div>
              <div className="lg:col-span-6">
                <Skeleton className="h-44 rounded-2xl bg-slate-100/80" />
              </div>
            </div>
          ) : (
            <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-8 pt-7 items-center">
              {/* Left Split: Animated Count-Up Financials + Sparklines */}
              <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-6">
                <div className="rounded-2xl bg-white/65 border border-white/70 p-5 flex flex-col justify-between shadow-2xs">
                  <div>
                    <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                      Total Revenue Collected
                    </span>
                    <div className="mt-2 text-3xl sm:text-4xl font-extrabold tracking-tight bg-clip-text text-transparent bg-gradient-to-r from-emerald-600 to-teal-500">
                      <AnimatedINR value={financialTelemetry.totalCollected} />
                    </div>
                    <p className="mt-1.5 text-xs text-emerald-700 font-medium flex items-center gap-1">
                      <TrendingUp className="h-3.5 w-3.5" />
                      Verified fee &amp; income inflows
                    </p>
                  </div>
                  <div className="h-14 mt-4 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={financialTelemetry.revenueSparkline}>
                        <Line
                          type="monotone"
                          dataKey="value"
                          stroke="#059669"
                          strokeWidth={2.5}
                          dot={false}
                          isAnimationActive={true}
                          animationDuration={1400}
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="rounded-2xl bg-white/65 border border-white/70 p-5 flex flex-col justify-between shadow-2xs">
                  <div>
                    <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                      Pending Dues
                    </span>
                    <div className="mt-2 text-3xl sm:text-4xl font-extrabold tracking-tight text-amber-600">
                      <AnimatedINR value={financialTelemetry.pendingDues} />
                    </div>
                    <p className="mt-1.5 text-xs text-amber-700 font-medium flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5" />
                      Outstanding student balances
                    </p>
                  </div>
                  <div className="h-14 mt-4 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={financialTelemetry.duesSparkline}>
                        <Line
                          type="monotone"
                          dataKey="value"
                          stroke="#d97706"
                          strokeWidth={2.5}
                          dot={false}
                          isAnimationActive={true}
                          animationDuration={1400}
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>

              {/* Right Split: Collection Health Radial Progress (0 to 100% Spring Animation) */}
              <div className="lg:col-span-5 rounded-2xl bg-white/65 border border-white/70 p-5 flex flex-col sm:flex-row items-center justify-between gap-4 shadow-2xs">
                <div className="relative h-44 w-44 shrink-0 mx-auto sm:mx-0 flex items-center justify-center">
                  <svg className="h-44 w-44 -rotate-90" viewBox="0 0 160 160">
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
                      {financialTelemetry.collectionHealth}%
                    </span>
                    <span className="text-[11px] uppercase tracking-wider text-slate-500 font-semibold">
                      Health
                    </span>
                  </div>
                </div>

                <div className="flex-1 space-y-3 text-center sm:text-left">
                  <div>
                    <p className="text-sm font-bold text-slate-900">Collection Health</p>
                    <p className="text-xs text-slate-500 mt-0.5">Target: 100% Institutional Recovery</p>
                  </div>
                  <div className="space-y-1.5 text-xs">
                    <div className="flex items-center justify-between gap-4 text-slate-500">
                      <span>Expected Total</span>
                      <span className="font-semibold text-slate-900">
                        {formatINR(financialTelemetry.totalExpected)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-4 text-slate-500">
                      <span>Collected</span>
                      <span className="font-semibold text-emerald-600">
                        {formatINR(financialTelemetry.totalCollected)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-4 text-slate-500">
                      <span>Remaining</span>
                      <span className="font-semibold text-amber-600">
                        {formatINR(financialTelemetry.pendingDues)}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </TiltCard>

        {/* BENTO ROW 1: col-span-8 & col-span-4 */}
        {/* Revenue Breakdown by Category (AreaChart with SVG path draw animation) */}
        <TiltCard delay={0.1} className="lg:col-span-8 p-6 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-4 mb-5">
            <div className="flex items-center gap-2.5">
              <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-blue-100 to-sky-50 border border-blue-200/70 flex items-center justify-center text-blue-600">
                <BarChart3 className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">Revenue Breakdown by Category</h3>
                <p className="text-xs text-slate-500">Collected vs pending distribution across fee heads</p>
              </div>
            </div>
            <Badge className="bg-white/80 text-slate-700 border border-slate-200/80 text-xs font-medium">
              Live Breakdown
            </Badge>
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={financialTelemetry.categoryRevenue}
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
                <XAxis
                  dataKey="category"
                  stroke="#64748b"
                  fontSize={12}
                  tickLine={false}
                  axisLine={false}
                />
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
                <Area
                  type="monotone"
                  dataKey="collected"
                  stroke="#059669"
                  strokeWidth={2.5}
                  fillOpacity={1}
                  fill="url(#collectedGrad)"
                  isAnimationActive={true}
                  animationDuration={1500}
                  animationEasing="ease-out"
                />
                <Area
                  type="monotone"
                  dataKey="pending"
                  stroke="#d97706"
                  strokeWidth={2}
                  fillOpacity={1}
                  fill="url(#pendingGrad)"
                  isAnimationActive={true}
                  animationDuration={1700}
                  animationEasing="ease-out"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </TiltCard>

        {/* Pending Actions (col-span-4) */}
        <TiltCard delay={0.16} className="lg:col-span-4 p-6 flex flex-col">
          <div className="flex items-center gap-2.5 mb-4">
            <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-amber-100 to-orange-50 border border-amber-200/70 flex items-center justify-center text-amber-600">
              <Clock className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">Pending Actions</h3>
              <p className="text-xs text-slate-500">Priority approvals queue</p>
            </div>
          </div>

          <div className="space-y-3 overflow-y-auto max-h-64 pr-1 flex-1">
            {pendingApprovals.map((approval, index) => {
              const priorityLabel =
                approval.urgency === 'high'
                  ? 'High'
                  : approval.urgency === 'medium'
                  ? 'Medium'
                  : 'Low';
              const badgeClasses =
                approval.urgency === 'high'
                  ? 'bg-rose-50 text-rose-700 border-rose-200'
                  : approval.urgency === 'medium'
                  ? 'bg-amber-50 text-amber-700 border-amber-200'
                  : 'bg-blue-50 text-blue-700 border-blue-200';

              return (
                <motion.div
                  key={index}
                  whileHover={{ x: 5 }}
                  transition={{ type: 'spring', stiffness: 400, damping: 25 }}
                >
                  <Link
                    to={approval.route}
                    className="flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-white/75 border border-slate-200/70 hover:bg-white hover:border-slate-300 transition-colors group"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 truncate group-hover:text-emerald-700 transition-colors">
                        {approval.type}
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5 font-medium">
                        {approval.count} pending {approval.count === 1 ? 'item' : 'items'}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <Badge variant="outline" className={`text-[11px] font-semibold ${badgeClasses}`}>
                        {priorityLabel}
                      </Badge>
                      <ArrowUpRight className="h-4 w-4 text-slate-400 group-hover:text-slate-900 transition-colors" />
                    </div>
                  </Link>
                </motion.div>
              );
            })}
          </div>
        </TiltCard>

        {/* BENTO ROW 2: col-span-4 × 3 */}
        {/* Institutional Core Status (Spring Animated Progress Bars) */}
        <TiltCard delay={0.22} className="lg:col-span-4 p-6 flex flex-col justify-between">
          <div className="flex items-center gap-2.5 mb-5">
            <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-cyan-100 to-sky-50 border border-cyan-200/70 flex items-center justify-center text-cyan-600">
              <Layers className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">Institutional Core Status</h3>
              <p className="text-xs text-slate-500">NAAC, Collections, Fleet &amp; Store readiness</p>
            </div>
          </div>

          <div className="space-y-4 flex-1 flex flex-col justify-center">
            {moduleStatus.map((module, index) => {
              const targetWidth = `${Math.min(100, Math.max(0, module.completion))}%`;
              return (
                <div key={index} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-700">{module.module}</span>
                    <span className="font-bold text-emerald-600">{module.completion}%</span>
                  </div>
                  <div className="h-2.5 w-full rounded-full bg-slate-200/60 overflow-hidden">
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: targetWidth }}
                      transition={{
                        type: 'spring',
                        stiffness: 65,
                        damping: 15,
                        delay: 0.1 * index,
                      }}
                      className="h-full rounded-full bg-gradient-to-r from-emerald-500 via-teal-500 to-sky-500"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </TiltCard>

        {/* Quick Metrics (Soft Pastel Gradient Icons + Continuous Floating) */}
        <TiltCard delay={0.28} className="lg:col-span-4 p-6 flex flex-col justify-between">
          <div className="flex items-center gap-2.5 mb-5">
            <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-indigo-100 to-purple-50 border border-indigo-200/70 flex items-center justify-center text-indigo-600">
              <Activity className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">Quick Metrics</h3>
              <p className="text-xs text-slate-500">Live institutional headcount &amp; reach</p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3.5 flex-1">
            {loading
              ? [...Array(6)].map((_, i) => (
                  <Skeleton key={i} className="h-20 rounded-2xl bg-slate-100/80" />
                ))
              : systemStats.map((stat, idx) => {
                  const Icon = stat.icon;
                  const theme = quickMetricThemes[idx % quickMetricThemes.length];
                  return (
                    <div
                      key={stat.title}
                      className="rounded-2xl bg-white/80 border border-white/70 shadow-2xs p-3.5 flex flex-col justify-between"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-slate-500 truncate">
                          {stat.title}
                        </span>
                        <motion.div
                          animate={{ y: [0, -5, 0] }}
                          transition={{
                            duration: 3,
                            repeat: Infinity,
                            ease: 'easeInOut',
                            delay: idx * 0.25,
                          }}
                          className={`h-7 w-7 rounded-xl bg-gradient-to-br ${theme.gradient} border ${theme.border} flex items-center justify-center shrink-0`}
                        >
                          <Icon className={`h-3.5 w-3.5 ${theme.icon}`} />
                        </motion.div>
                      </div>
                      <div className="mt-1.5 text-xl font-extrabold tracking-tight text-slate-900">
                        {stat.value}
                      </div>
                    </div>
                  );
                })}
          </div>
        </TiltCard>

        {/* Recent Live Activities (Vertical Timeline) */}
        <TiltCard delay={0.34} className="lg:col-span-4 p-6 flex flex-col">
          <div className="flex items-center gap-2.5 mb-5">
            <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-emerald-100 to-teal-50 border border-emerald-200/70 flex items-center justify-center text-emerald-600">
              <FileText className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">Recent Live Activities</h3>
              <p className="text-xs text-slate-500">Real-time transaction &amp; campus timeline</p>
            </div>
          </div>

          {recentActivities.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center py-8 text-center">
              <Clock className="w-8 h-8 text-slate-300 mb-2" />
              <p className="font-semibold text-sm text-slate-700">No recent activity recorded</p>
              <p className="text-xs text-slate-500 mt-1">
                Real-time telemetry events will stream here automatically.
              </p>
            </div>
          ) : (
            <div className="relative pl-5 space-y-4 before:content-[''] before:absolute before:left-[7px] before:top-2 before:bottom-2 before:w-px before:bg-slate-200">
              {recentActivities.slice(0, 4).map((activity, index) => {
                const dotColor =
                  activity.type === 'success'
                    ? 'bg-emerald-500'
                    : activity.type === 'warning'
                    ? 'bg-amber-500'
                    : 'bg-blue-500';

                return (
                  <div key={index} className="relative">
                    <span
                      className={`absolute -left-5 top-1.5 h-3.5 w-3.5 rounded-full border-2 border-white shadow-xs ${dotColor}`}
                    />
                    <div className="rounded-2xl bg-white/75 border border-slate-200/60 p-3">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-xs font-semibold text-slate-800 leading-snug">
                          {activity.activity}
                        </p>
                        {activity.type === 'success' && (
                          <CheckCircle className="h-3.5 w-3.5 text-emerald-600 shrink-0 mt-0.5" />
                        )}
                        {activity.type === 'warning' && (
                          <AlertTriangle className="h-3.5 w-3.5 text-amber-600 shrink-0 mt-0.5" />
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500 mt-1">
                        {activity.user} • {activity.time}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </TiltCard>
      </div>

      {/* Real-Time Front-Desk Enquiries (synced from Receptionist Desk) */}
      <FrontDeskEnquiriesCard enquiries={enquiries} onRefresh={loadData} />
    </div>
  );
}
