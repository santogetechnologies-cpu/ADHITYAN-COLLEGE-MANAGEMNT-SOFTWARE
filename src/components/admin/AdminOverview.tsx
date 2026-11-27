import { useState, useEffect, useCallback } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';
import { Link } from 'react-router-dom';
import { db } from '@/services/supabase/database';
import { useRealtimeSubscription } from '@/hooks/useRealtimeSubscription';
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
} from 'lucide-react';

export default function AdminOverview() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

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
    { type: 'Student Admission', count: 0, urgency: 'medium', route: '/admission-management' },
    { type: 'Fee Balance / Dues', count: 0, urgency: 'medium', route: '/admin/finance' },
    { type: 'Student Concerns', count: 0, urgency: 'low', route: '/disciplinary-management' },
    { type: 'Store Requisitions', count: 0, urgency: 'medium', route: '/admin/store' }
  ]);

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
        inventoryItems
      ] = await Promise.all([
        db.getAllProfiles(),
        db.getFinanceTransactions(),
        db.getStudentFees(),
        db.getTransportVehicles(),
        db.getNAACCriterionProgress(),
        db.getAdmissionApplications(),
        db.getConcerns(),
        db.getInventoryTransactions(),
        db.getInventoryItems()
      ]);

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

  return (
    <div className="h-full flex flex-col justify-between space-y-4 overflow-x-hidden select-none">
      {/* 1. Header Bar with enhanced typography */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 shrink-0">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              Admin Overview
            </h1>
            <Badge variant="outline" className="text-xs text-emerald-600 border-emerald-200 bg-emerald-50/60 dark:bg-emerald-950/40">
              ● Live Telemetry
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground mt-0.5">
            Real-time institutional telemetry and database health monitoring
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => { setLoading(true); loadData(); }}
          className="h-9 px-3 text-sm font-medium self-start sm:self-auto"
        >
          <RefreshCw className={`w-4 h-4 mr-1.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh Metrics
        </Button>
      </div>

      {/* Error state if connection notice occurs */}
      {error && (
        <div className="p-3 border border-destructive/20 bg-destructive/10 rounded-xl flex items-center justify-between text-destructive text-sm shrink-0">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>Connection Notice: {error}</span>
          </div>
          <Button size="sm" variant="ghost" className="h-7 text-xs font-semibold" onClick={() => { setLoading(true); loadData(); }}>
            Retry
          </Button>
        </div>
      )}

      {/* 2. System Statistics KPIs (6 Cards, Fully Responsive Grid) */}
      <div className="grid gap-3 grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 shrink-0">
        {loading ? (
          [...Array(6)].map((_, i) => (
            <Card key={i} className="shadow-2xs p-3">
              <Skeleton className="h-4 w-20 mb-2" />
              <Skeleton className="h-7 w-16 mb-1" />
              <Skeleton className="h-3 w-24" />
            </Card>
          ))
        ) : (
          systemStats.map((stat) => {
            const Icon = stat.icon;
            return (
              <Card key={stat.title} className="shadow-2xs border-slate-200/80 dark:border-slate-800 p-3 sm:p-3.5 flex flex-col justify-between hover:shadow-xs transition-shadow">
                <div className="flex items-center justify-between">
                  <span className="text-xs sm:text-sm font-semibold text-slate-600 dark:text-slate-400 truncate">
                    {stat.title}
                  </span>
                  <Icon className="h-4 w-4 text-slate-400 shrink-0" />
                </div>
                <div className="my-1.5">
                  <div className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100 leading-tight">
                    {stat.value}
                  </div>
                </div>
                <p className={`text-xs font-medium flex items-center gap-1 truncate ${
                  stat.positive ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                }`}>
                  <TrendingUp className="h-3 w-3 shrink-0" />
                  <span className="truncate">{stat.trend}</span>
                </p>
              </Card>
            );
          })
        )}
      </div>

      {/* 3. Three Executive Telemetry Columns (Responsive Stacking: 1 col on mobile, 2 on tablet, 3 on desktop) */}
      <div className="grid gap-3 sm:gap-4 grid-cols-1 md:grid-cols-2 lg:grid-cols-3 flex-1 min-h-0">
        
        {/* Column A: Module Operational Status */}
        <Card className="flex flex-col shadow-2xs border-slate-200/80 dark:border-slate-800 overflow-hidden">
          <CardHeader className="py-3 px-4 border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50">
            <CardTitle className="text-sm sm:text-base font-bold flex items-center gap-2 text-slate-800 dark:text-slate-200">
              <BarChart3 className="h-4 w-4 text-blue-600" />
              Operational Core Status
            </CardTitle>
          </CardHeader>
          <CardContent className="p-3.5 space-y-3.5 flex-1 flex flex-col justify-around">
            {moduleStatus.map((module, index) => (
              <div key={index} className="space-y-1.5">
                <div className="flex items-center justify-between text-xs sm:text-sm">
                  <span className="font-semibold text-slate-700 dark:text-slate-300">{module.module}</span>
                  <Badge 
                    variant={module.status === 'operational' ? 'default' : 'secondary'}
                    className="text-xs h-4.5 px-2 font-medium"
                  >
                    {module.completion}%
                  </Badge>
                </div>
                <Progress value={module.completion} className="h-2" />
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span className="capitalize">{module.status}</span>
                  <span className="capitalize font-medium">{module.priority} priority</span>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>

        {/* Column B: Pending Action Approvals */}
        <Card className="flex flex-col shadow-2xs border-slate-200/80 dark:border-slate-800 overflow-hidden">
          <CardHeader className="py-3 px-4 border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50">
            <CardTitle className="text-sm sm:text-base font-bold flex items-center gap-2 text-slate-800 dark:text-slate-200">
              <Clock className="h-4 w-4 text-amber-600" />
              Pending Action Approvals
            </CardTitle>
          </CardHeader>
          <CardContent className="p-3 space-y-2.5 flex-1 flex flex-col justify-around">
            {pendingApprovals.map((approval, index) => (
              <div key={index} className="flex items-center justify-between p-2.5 border border-slate-100 dark:border-slate-800 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-900/50 transition-colors">
                <div className="min-w-0 pr-2">
                  <div className="font-semibold text-xs sm:text-sm text-slate-800 dark:text-slate-200 truncate">
                    {approval.type}
                  </div>
                  <div className="text-xs text-muted-foreground mt-0.5">
                    {approval.count} pending items
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Badge 
                    variant={
                      approval.urgency === 'high' ? 'destructive' :
                      approval.urgency === 'medium' ? 'secondary' : 'outline'
                    }
                    className="text-xs px-1.5 py-0.5 font-medium"
                  >
                    {approval.urgency}
                  </Badge>
                  <Button size="sm" variant="outline" className="h-7 px-2.5 text-xs font-semibold" asChild>
                    <Link to={approval.route}>
                      Review
                    </Link>
                  </Button>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>

        {/* Column C: Real-Time Live Activity Feed */}
        <Card className="flex flex-col shadow-2xs border-slate-200/80 dark:border-slate-800 overflow-hidden">
          <CardHeader className="py-3 px-4 border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50">
            <CardTitle className="text-sm sm:text-base font-bold flex items-center gap-2 text-slate-800 dark:text-slate-200">
              <FileText className="h-4 w-4 text-emerald-600" />
              Recent Live Activities
            </CardTitle>
          </CardHeader>
          <CardContent className="p-3 space-y-2.5 flex-1 flex flex-col justify-around">
            {recentActivities.length === 0 ? (
              <div className="py-6 text-center text-xs text-muted-foreground">
                <Clock className="w-8 h-8 mx-auto text-muted-foreground/40 mb-1.5" />
                <p className="font-semibold text-sm text-slate-700 dark:text-slate-300">No recent activity recorded</p>
                <p className="text-xs text-muted-foreground mt-1">Real-time telemetry events will stream here automatically.</p>
              </div>
            ) : (
              recentActivities.slice(0, 4).map((activity, index) => (
                <div key={index} className="flex items-start gap-2.5 p-2.5 border border-slate-100 dark:border-slate-800 rounded-xl">
                  {activity.type === 'success' && <CheckCircle className="h-4 w-4 text-emerald-500 mt-0.5 shrink-0" />}
                  {activity.type === 'warning' && <AlertTriangle className="h-4 w-4 text-amber-500 mt-0.5 shrink-0" />}
                  {activity.type === 'info' && <FileText className="h-4 w-4 text-blue-500 mt-0.5 shrink-0" />}
                  <div className="min-w-0 flex-1">
                    <p className="text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-200 truncate">{activity.activity}</p>
                    <p className="text-xs text-muted-foreground truncate mt-0.5">
                      {activity.user} • {activity.time}
                    </p>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>

      </div>
    </div>
  );
}
