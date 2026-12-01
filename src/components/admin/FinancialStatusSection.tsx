import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowUpRight,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Sparkles,
  TrendingUp,
  Wallet,
  CreditCard,
  Layers,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

interface FeeRecord {
  id?: string;
  student_name?: string;
  fee_type?: string;
  total_amount?: number;
  paid_amount?: number;
  status?: string;
  due_date?: string;
}

interface TransactionRecord {
  id?: string;
  type?: string;
  category?: string;
  description?: string;
  amount?: number;
  status?: string;
  date?: string;
  department?: string;
}

interface FinancialStatusSectionProps {
  fees: FeeRecord[];
  transactions: TransactionRecord[];
  loading: boolean;
  lastSyncedAt?: Date | null;
}

function useAnimatedNumber(target: number, duration = 700): number {
  const [display, setDisplay] = useState(0);
  const prevRef = useRef(0);

  useEffect(() => {
    const start = prevRef.current;
    const diff = target - start;
    if (diff === 0) {
      setDisplay(target);
      return;
    }
    let rafId = 0;
    const startTime = performance.now();

    const step = (now: number) => {
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / duration);
      // Cubic ease-out
      const eased = 1 - Math.pow(1 - t, 3);
      const next = Math.round(start + diff * eased);
      setDisplay(next);
      if (t < 1) {
        rafId = requestAnimationFrame(step);
      } else {
        prevRef.current = target;
      }
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [target, duration]);

  return display;
}

function formatINR(val: number): string {
  if (val >= 10000000) return `₹${(val / 10000000).toFixed(2)}Cr`;
  if (val >= 100000) return `₹${(val / 100000).toFixed(2)}L`;
  return `₹${val.toLocaleString('en-IN')}`;
}

export function FinancialStatusSection({
  fees,
  transactions,
  loading,
  lastSyncedAt,
}: FinancialStatusSectionProps) {
  const [activeTab, setActiveTab] = useState<'overview' | 'categories' | 'ledger'>('overview');
  const [hoveredBar, setHoveredBar] = useState<string | null>(null);

  const metrics = useMemo(() => {
    const totalBilled = fees.reduce((s, f) => s + Number(f.total_amount || 0), 0);
    const collectedFees = fees.reduce((s, f) => s + Number(f.paid_amount || 0), 0);
    const pendingDues = fees.reduce(
      (s, f) => s + Math.max(0, Number(f.total_amount || 0) - Number(f.paid_amount || 0)),
      0
    );

    const txIncome = transactions
      .filter(t => t.type === 'Fee Payment' || t.type === 'Income' || (Number(t.amount || 0) > 0 && t.type !== 'Expense' && t.status === 'Approved'))
      .reduce((s, t) => s + Number(t.amount || 0), 0);

    const totalExpenses = transactions
      .filter(t => t.type === 'Expense')
      .reduce((s, t) => s + Math.abs(Number(t.amount || 0)), 0);

    const totalRevenue = Math.max(collectedFees, txIncome, 0);
    const netSurplus = Math.max(0, totalRevenue - totalExpenses);
    const collectionRate =
      totalBilled > 0
        ? Math.min(100, Math.round((collectedFees / totalBilled) * 100))
        : totalRevenue > 0
        ? 100
        : 0;

    const paidCount = fees.filter(f => f.status === 'paid').length;
    const overdueCount = fees.filter(f => f.status === 'overdue').length;
    const pendingCount = Math.max(0, fees.length - paidCount - overdueCount);

    // Group real collections by fee_type or transaction category for 3D bar chart
    const catMap = new Map<string, { label: string; collected: number; pending: number }>();
    fees.forEach((f) => {
      const key = (f.fee_type || 'Tuition Fee').trim();
      const cur = catMap.get(key) || { label: key, collected: 0, pending: 0 };
      cur.collected += Number(f.paid_amount || 0);
      cur.pending += Math.max(0, Number(f.total_amount || 0) - Number(f.paid_amount || 0));
      catMap.set(key, cur);
    });
    if (catMap.size === 0 && transactions.length > 0) {
      transactions.forEach((t) => {
        const key = (t.category || t.type || 'General').trim();
        const cur = catMap.get(key) || { label: key, collected: 0, pending: 0 };
        if (t.type !== 'Expense') cur.collected += Number(t.amount || 0);
        catMap.set(key, cur);
      });
    }

    const categories = Array.from(catMap.values())
      .sort((a, b) => b.collected + b.pending - (a.collected + a.pending))
      .slice(0, 5);

    const maxCatVal = Math.max(1, ...categories.map(c => c.collected + c.pending));

    return {
      totalBilled,
      collectedFees,
      pendingDues,
      totalExpenses,
      totalRevenue,
      netSurplus,
      collectionRate,
      paidCount,
      pendingCount,
      overdueCount,
      categories,
      maxCatVal,
    };
  }, [fees, transactions]);

  const animRevenue = useAnimatedNumber(metrics.totalRevenue);
  const animPending = useAnimatedNumber(metrics.pendingDues);
  const animExpenses = useAnimatedNumber(metrics.totalExpenses);
  const animRate = useAnimatedNumber(metrics.collectionRate);

  const gaugeRadius = 42;
  const gaugeCirc = 2 * Math.PI * gaugeRadius;
  const gaugeOffset = gaugeCirc - (gaugeCirc * Math.min(100, animRate)) / 100;

  return (
    <section
      aria-label="Live Financial Status"
      className="relative rounded-2xl border border-blue-200/70 bg-gradient-to-br from-white via-[#F8FAFF] to-[#FFFDF7] p-4 sm:p-5 shadow-[0_12px_36px_-12px_rgba(30,64,175,0.14)] overflow-hidden transition-all"
    >
      {/* Subtle ambient glow accents (light theme only) */}
      <div className="pointer-events-none absolute -top-16 -right-16 h-48 w-48 rounded-full bg-gradient-to-br from-amber-200/30 via-blue-200/20 to-emerald-200/25 blur-2xl animate-pulse" />
      <div className="pointer-events-none absolute -bottom-16 -left-12 h-44 w-44 rounded-full bg-gradient-to-tr from-blue-200/25 via-emerald-200/20 to-transparent blur-2xl" />

      {/* Header Row */}
      <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-3 pb-4 border-b border-blue-100/80">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-blue-600 via-blue-700 to-emerald-600 text-white flex items-center justify-center shadow-md shadow-blue-500/20">
            <Wallet className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base sm:text-lg font-bold tracking-tight text-slate-900">
                Institutional Financial Status
              </h2>
              <Badge className="bg-emerald-50 text-emerald-700 border border-emerald-200/90 text-[11px] font-semibold px-2 py-0.5 flex items-center gap-1.5 shadow-2xs">
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
                </span>
                LIVE SYNC
              </Badge>
              {lastSyncedAt && (
                <span className="text-[11px] text-slate-500 hidden sm:inline">
                  Updated {lastSyncedAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Real-time Supabase fee collections, pending receivables &amp; ledger analytics
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="inline-flex rounded-xl bg-blue-50/80 p-1 border border-blue-100">
            {(['overview', 'categories', 'ledger'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setActiveTab(tab)}
                className={`px-3 py-1 rounded-lg text-xs font-semibold capitalize transition-all ${
                  activeTab === tab
                    ? 'bg-white text-blue-700 shadow-xs ring-1 ring-blue-200/70'
                    : 'text-slate-600 hover:text-blue-700'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>
          <Button
            size="sm"
            variant="outline"
            asChild
            className="h-8 text-xs font-semibold border-amber-300/80 bg-gradient-to-r from-amber-50 to-white text-amber-800 hover:from-amber-100 hover:text-amber-900 shadow-2xs"
          >
            <Link to="/admin/finance">
              Finance Desk <ArrowUpRight className="w-3.5 h-3.5 ml-1" />
            </Link>
          </Button>
        </div>
      </div>

      {/* Top 4 Animated Financial KPI Tiles */}
      <div className="relative z-10 grid grid-cols-2 lg:grid-cols-4 gap-3 my-4">
        {/* Collected Revenue */}
        <div className="group rounded-xl bg-white/95 border border-blue-100 p-3.5 shadow-[0_6px_18px_-8px_rgba(37,99,235,0.2)] hover:-translate-y-0.5 hover:shadow-[0_12px_24px_-8px_rgba(37,99,235,0.28)] transition-all duration-300">
          <div className="flex items-center justify-between text-xs font-semibold text-blue-700">
            <span>Collected Revenue</span>
            <TrendingUp className="w-4 h-4 text-blue-600 group-hover:scale-110 transition-transform" />
          </div>
          <div className="text-xl sm:text-2xl font-extrabold text-slate-900 mt-1 tabular-nums">
            {loading ? '—' : formatINR(animRevenue)}
          </div>
          <div className="mt-2 h-1.5 w-full rounded-full bg-blue-100 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-blue-600 via-blue-500 to-emerald-500 transition-all duration-700"
              style={{ width: `${Math.max(8, animRate)}%` }}
            />
          </div>
          <p className="text-[11px] text-slate-500 mt-1.5">
            {fees.length} fee records • {transactions.length} ledger entries
          </p>
        </div>

        {/* Pending / Overdue Dues */}
        <div className="group rounded-xl bg-white/95 border border-amber-200/80 p-3.5 shadow-[0_6px_18px_-8px_rgba(217,119,6,0.18)] hover:-translate-y-0.5 hover:shadow-[0_12px_24px_-8px_rgba(217,119,6,0.26)] transition-all duration-300">
          <div className="flex items-center justify-between text-xs font-semibold text-amber-700">
            <span>Receivable Dues</span>
            <Clock className="w-4 h-4 text-amber-600 group-hover:scale-110 transition-transform" />
          </div>
          <div className="text-xl sm:text-2xl font-extrabold text-slate-900 mt-1 tabular-nums">
            {loading ? '—' : formatINR(animPending)}
          </div>
          <div className="mt-2 flex items-center gap-1.5 text-[11px]">
            <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 font-medium">
              {metrics.pendingCount} pending
            </span>
            {metrics.overdueCount > 0 && (
              <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200 font-medium">
                {metrics.overdueCount} overdue
              </span>
            )}
          </div>
        </div>

        {/* Operational Expenses */}
        <div className="group rounded-xl bg-white/95 border border-slate-200/90 p-3.5 shadow-[0_6px_18px_-8px_rgba(15,23,42,0.1)] hover:-translate-y-0.5 hover:shadow-[0_12px_24px_-8px_rgba(15,23,42,0.16)] transition-all duration-300">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
            <span>Recorded Expenses</span>
            <CreditCard className="w-4 h-4 text-amber-600 group-hover:scale-110 transition-transform" />
          </div>
          <div className="text-xl sm:text-2xl font-extrabold text-slate-900 mt-1 tabular-nums">
            {loading ? '—' : formatINR(animExpenses)}
          </div>
          <p className="text-[11px] text-emerald-700 font-medium mt-2">
            Net Surplus: {formatINR(metrics.netSurplus)}
          </p>
        </div>

        {/* Collection Efficiency */}
        <div className="group rounded-xl bg-gradient-to-br from-emerald-50/70 via-white to-amber-50/50 border border-emerald-200/80 p-3.5 shadow-[0_6px_18px_-8px_rgba(5,150,105,0.2)] hover:-translate-y-0.5 hover:shadow-[0_12px_24px_-8px_rgba(5,150,105,0.28)] transition-all duration-300">
          <div className="flex items-center justify-between text-xs font-semibold text-emerald-700">
            <span>Collection Efficiency</span>
            <Sparkles className="w-4 h-4 text-amber-500 group-hover:rotate-12 transition-transform" />
          </div>
          <div className="text-xl sm:text-2xl font-extrabold text-emerald-700 mt-1 tabular-nums">
            {loading ? '—' : `${animRate}%`}
          </div>
          <p className="text-[11px] text-slate-600 mt-2">
            {metrics.paidCount} of {fees.length} fee accounts settled
          </p>
        </div>
      </div>

      {/* Interactive Tab Body */}
      {activeTab === 'overview' && (
        <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
          {/* 3D-Style Layered Bar Chart */}
          <div className="lg:col-span-8 rounded-xl bg-white/95 border border-blue-100 p-4 shadow-xs flex flex-col justify-between">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h3 className="text-xs sm:text-sm font-bold text-slate-800 flex items-center gap-1.5">
                  <Layers className="w-4 h-4 text-blue-600" />
                  3D Fee &amp; Revenue Breakdown by Category
                </h3>
                <p className="text-[11px] text-slate-500">Hover bars to inspect collected vs pending amounts</p>
              </div>
              <div className="flex items-center gap-3 text-[11px] font-medium">
                <span className="flex items-center gap-1 text-blue-700">
                  <span className="h-2.5 w-2.5 rounded-sm bg-gradient-to-tr from-blue-700 to-blue-400" /> Collected
                </span>
                <span className="flex items-center gap-1 text-amber-700">
                  <span className="h-2.5 w-2.5 rounded-sm bg-gradient-to-tr from-amber-500 to-amber-300" /> Pending
                </span>
              </div>
            </div>

            {metrics.categories.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500">
                No fee or transaction categories recorded yet in Supabase.
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 items-end pt-4 pb-1 min-h-[175px]">
                {metrics.categories.map((cat) => {
                  const total = cat.collected + cat.pending;
                  const colPct = Math.max(8, Math.round((cat.collected / metrics.maxCatVal) * 100));
                  const penPct = Math.round((cat.pending / metrics.maxCatVal) * 100);
                  const isHovered = hoveredBar === cat.label;

                  return (
                    <div
                      key={cat.label}
                      onMouseEnter={() => setHoveredBar(cat.label)}
                      onMouseLeave={() => setHoveredBar(null)}
                      className="flex flex-col items-center group cursor-pointer"
                    >
                      <div className="text-[10px] font-bold text-slate-700 mb-1.5 transition-transform group-hover:scale-105">
                        {formatINR(total)}
                      </div>
                      {/* 3D Extruded Bar Container */}
                      <div className="relative h-28 w-12 sm:w-14 flex flex-col justify-end items-center">
                        {penPct > 0 && (
                          <div
                            className="relative w-full rounded-t-md bg-gradient-to-b from-amber-300 via-amber-400 to-amber-500 border-t border-l border-amber-200 transition-all duration-700"
                            style={{
                              height: `${Math.max(6, penPct)}%`,
                              boxShadow: isHovered
                                ? '5px -3px 0px 0px rgba(217,119,6,0.35), 0 8px 16px -4px rgba(217,119,6,0.3)'
                                : '4px -2px 0px 0px rgba(217,119,6,0.22)',
                            }}
                          />
                        )}
                        <div
                          className={`relative w-full ${penPct > 0 ? 'rounded-b-md' : 'rounded-md'} bg-gradient-to-b from-blue-500 via-blue-600 to-emerald-600 border-t border-l border-blue-300/60 transition-all duration-700`}
                          style={{
                            height: `${colPct}%`,
                            boxShadow: isHovered
                              ? '6px -3px 0px 0px rgba(30,64,175,0.35), 0 10px 20px -5px rgba(37,99,235,0.35)'
                              : '4px -2px 0px 0px rgba(30,64,175,0.22)',
                          }}
                        />
                      </div>
                      <span className="mt-2 text-[11px] font-semibold text-slate-700 text-center line-clamp-1 max-w-full">
                        {cat.label}
                      </span>
                      {isHovered && (
                        <span className="text-[10px] text-emerald-700 font-medium">
                          Paid: {formatINR(cat.collected)}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* 3D-Style Radial Collection Gauge + Status Breakdown */}
          <div className="lg:col-span-4 rounded-xl bg-white/95 border border-emerald-100 p-4 shadow-xs flex flex-col items-center justify-between">
            <div className="w-full flex items-center justify-between">
              <h3 className="text-xs sm:text-sm font-bold text-slate-800">Collection Health</h3>
              <span className="text-[11px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full">
                Target 100%
              </span>
            </div>

            <div className="relative my-2 flex items-center justify-center">
              <svg className="w-32 h-32 -rotate-90 drop-shadow-[0_6px_12px_rgba(37,99,235,0.18)]" viewBox="0 0 100 100">
                <defs>
                  <linearGradient id="finGaugeGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#1D4ED8" />
                    <stop offset="55%" stopColor="#10B981" />
                    <stop offset="100%" stopColor="#D97706" />
                  </linearGradient>
                </defs>
                <circle cx="50" cy="50" r={gaugeRadius} fill="none" stroke="#E2E8F0" strokeWidth="10" />
                <circle
                  cx="50"
                  cy="50"
                  r={gaugeRadius}
                  fill="none"
                  stroke="url(#finGaugeGrad)"
                  strokeWidth="10"
                  strokeLinecap="round"
                  strokeDasharray={gaugeCirc}
                  strokeDashoffset={gaugeOffset}
                  className="transition-all duration-700 ease-out"
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-2xl font-extrabold text-slate-900 tabular-nums">{animRate}%</span>
                <span className="text-[10px] font-semibold text-emerald-700 uppercase tracking-wider">Collected</span>
              </div>
            </div>

            <div className="w-full grid grid-cols-3 gap-2 text-center text-[11px] pt-2 border-t border-slate-100">
              <div className="p-1.5 rounded-lg bg-emerald-50/70">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 mx-auto mb-0.5" />
                <div className="font-bold text-slate-900">{metrics.paidCount}</div>
                <div className="text-[10px] text-slate-500">Paid</div>
              </div>
              <div className="p-1.5 rounded-lg bg-amber-50/70">
                <Clock className="w-3.5 h-3.5 text-amber-600 mx-auto mb-0.5" />
                <div className="font-bold text-slate-900">{metrics.pendingCount}</div>
                <div className="text-[10px] text-slate-500">Pending</div>
              </div>
              <div className="p-1.5 rounded-lg bg-rose-50/70">
                <AlertTriangle className="w-3.5 h-3.5 text-rose-600 mx-auto mb-0.5" />
                <div className="font-bold text-slate-900">{metrics.overdueCount}</div>
                <div className="text-[10px] text-slate-500">Overdue</div>
              </div>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'categories' && (
        <div className="relative z-10 rounded-xl bg-white/95 border border-blue-100 p-4 space-y-3">
          {metrics.categories.length === 0 ? (
            <p className="text-xs text-slate-500 text-center py-6">No fee categories found.</p>
          ) : (
            metrics.categories.map((cat) => {
              const total = cat.collected + cat.pending;
              const pct = total > 0 ? Math.round((cat.collected / total) * 100) : 0;
              return (
                <div key={cat.label} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-800">{cat.label}</span>
                    <span className="font-bold text-blue-700 tabular-nums">
                      {formatINR(cat.collected)} / {formatINR(total)} ({pct}%)
                    </span>
                  </div>
                  <div className="h-2.5 w-full rounded-full bg-amber-100/70 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-blue-600 to-emerald-500 transition-all duration-700"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {activeTab === 'ledger' && (
        <div className="relative z-10 rounded-xl bg-white/95 border border-blue-100 divide-y divide-slate-100 overflow-hidden">
          {transactions.length === 0 ? (
            <p className="text-xs text-slate-500 text-center py-6">No financial transactions recorded yet.</p>
          ) : (
            transactions.slice(0, 5).map((tx, idx) => (
              <div key={tx.id || idx} className="px-4 py-2.5 flex items-center justify-between text-xs hover:bg-blue-50/40 transition-colors">
                <div className="min-w-0 pr-3">
                  <p className="font-semibold text-slate-800 truncate">{tx.description || tx.category || tx.type}</p>
                  <p className="text-[11px] text-slate-500">
                    {tx.department || 'Accounts'} • {tx.date || 'Recent'}
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <span className={`font-bold tabular-nums ${tx.type === 'Expense' ? 'text-rose-600' : 'text-emerald-700'}`}>
                    {tx.type === 'Expense' ? '-' : '+'}
                    {formatINR(Math.abs(Number(tx.amount || 0)))}
                  </span>
                  <div className="text-[10px] text-slate-500 capitalize">{tx.status || 'Recorded'}</div>
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </section>
  );
}
