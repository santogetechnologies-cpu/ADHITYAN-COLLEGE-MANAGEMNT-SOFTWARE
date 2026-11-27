import React, { useState, useEffect, useCallback } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Award, RefreshCw, Loader2, Plus } from 'lucide-react';
import { db } from '@/services/supabase/database';
import { useRealtimeSubscription } from '@/hooks/useRealtimeSubscription';
import { ScholarshipMaster, ScholarshipApplication, StudentFee } from '@/types/database.types';
import { useToast } from '@/hooks/use-toast';
import { askText } from '@/lib/dialogs';

const CATEGORIES = ['Merit', 'Government', 'Sports', 'Need-Based', 'Institutional', 'Other'];

export function ScholarshipManager() {
  const { toast } = useToast();
  const [scholarships, setScholarships] = useState<ScholarshipMaster[]>([]);
  const [applications, setApplications] = useState<ScholarshipApplication[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);

  // Create scheme dialog
  const [schemeOpen, setSchemeOpen] = useState(false);
  const [newScheme, setNewScheme] = useState({
    scholarship_name: '',
    code: '',
    category: 'Merit',
    discount_type: 'Percentage' as 'Percentage' | 'Fixed',
    discount_value: '',
    eligibility_criteria: '',
  });

  // Sanction dialog (allows editing amount & choosing specific invoice)
  const [sanctionApp, setSanctionApp] = useState<ScholarshipApplication | null>(null);
  const [sanctionAmount, setSanctionAmount] = useState('');
  const [openFees, setOpenFees] = useState<StudentFee[]>([]);
  const [selectedFeeId, setSelectedFeeId] = useState<string>('auto');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [scholList, appList] = await Promise.all([
        db.getAllScholarships().catch(() => db.getScholarships()),
        db.getScholarshipApplications(),
      ]);
      setScholarships(scholList);
      setApplications(appList);
    } catch (err: any) {
      toast({ title: 'Could not load scholarships', description: err?.message, variant: 'destructive' });
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useRealtimeSubscription({ table: 'scholarship_applications', onChange: loadData, onReconnect: loadData });
  useRealtimeSubscription({ table: 'scholarships_master', onChange: loadData, onReconnect: loadData });

  const handleCreateScheme = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = newScheme.code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '_');
    const val = Number(newScheme.discount_value);
    if (newScheme.scholarship_name.trim().length < 2 || code.length < 2) {
      toast({ title: 'Check details', description: 'Enter a scheme name and short code.', variant: 'destructive' });
      return;
    }
    if (!Number.isFinite(val) || val <= 0 || (newScheme.discount_type === 'Percentage' && val > 100)) {
      toast({
        title: 'Invalid benefit value',
        description: newScheme.discount_type === 'Percentage' ? 'Percentage must be between 1 and 100.' : 'Amount must be greater than zero.',
        variant: 'destructive',
      });
      return;
    }
    setActionLoading(true);
    try {
      await db.createScholarshipScheme({
        scholarship_name: newScheme.scholarship_name.trim(),
        code,
        category: newScheme.category,
        discount_type: newScheme.discount_type,
        discount_value: val,
        eligibility_criteria: newScheme.eligibility_criteria.trim() || 'Subject to institutional verification.',
      });
      toast({ title: 'Scholarship scheme created', description: newScheme.scholarship_name.trim() });
      setSchemeOpen(false);
      setNewScheme({
        scholarship_name: '',
        code: '',
        category: 'Merit',
        discount_type: 'Percentage',
        discount_value: '',
        eligibility_criteria: '',
      });
      await loadData();
    } catch (err: any) {
      toast({ title: 'Could not create scheme', description: err?.message, variant: 'destructive' });
    } finally {
      setActionLoading(false);
    }
  };

  const handleToggleScheme = async (s: ScholarshipMaster) => {
    try {
      await db.toggleScholarshipScheme(s.id, !s.is_active);
      await loadData();
    } catch (err: any) {
      toast({ title: 'Could not update scheme', description: err?.message, variant: 'destructive' });
    }
  };

  const openSanctionDialog = async (app: ScholarshipApplication) => {
    setSanctionApp(app);
    setSanctionAmount(String(app.requested_amount || ''));
    setSelectedFeeId('auto');
    if (app.student_id) {
      const fees = await db.getStudentFees(app.student_id).catch(() => []);
      setOpenFees((fees || []).filter((f: any) => !['cancelled', 'waived', 'paid'].includes(f.status) && Number(f.total_due) > 0));
    } else {
      setOpenFees([]);
    }
  };

  const handleConfirmSanction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sanctionApp) return;
    const amt = Number(sanctionAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      toast({ title: 'Invalid amount', description: 'Enter a sanction amount greater than zero.', variant: 'destructive' });
      return;
    }
    setActionLoading(true);
    try {
      await db.updateScholarshipStatus(
        sanctionApp.id,
        'Approved',
        amt,
        undefined,
        undefined,
        selectedFeeId === 'auto' ? undefined : selectedFeeId
      );
      toast({
        title: 'Scholarship Concession Sanctioned',
        description: `₹${amt.toLocaleString('en-IN')} applied to ${sanctionApp.student_name}'s fee account.`,
      });
      setSanctionApp(null);
      await loadData();
    } catch (err: any) {
      toast({ title: 'Sanction Failed', description: err?.message || 'Could not apply concession.', variant: 'destructive' });
    } finally {
      setActionLoading(false);
    }
  };

  const handleReject = async (app: ScholarshipApplication) => {
    const reason = await askText(`Reason for rejecting ${app.student_name}'s application`, {
      title: 'Reject Scholarship Application',
      required: true,
      minLength: 3,
      confirmLabel: 'Reject',
      destructive: true,
    });
    if (!reason) return;
    setActionLoading(true);
    try {
      await db.updateScholarshipStatus(app.id, 'Rejected', undefined, undefined, reason);
      toast({
        title: 'Scholarship Application Rejected',
        description: `${app.student_name}'s request was declined.`,
      });
      await loadData();
    } catch (err: any) {
      toast({ title: 'Rejection Failed', description: err?.message || 'Could not reject application.', variant: 'destructive' });
    } finally {
      setActionLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-5 border border-slate-200 rounded-2xl shadow-2xs">
        <div className="flex items-center space-x-3">
          <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center font-bold">
            <Award className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900">Scholarships & Fee Concessions Portal</h3>
            <p className="text-xs text-slate-500">Government schemes, Merit waivers, Sports quota, and Institutional fee concessions</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="outline" onClick={loadData} className="h-8 text-xs">
            <RefreshCw className="w-3.5 h-3.5 mr-1" /> Refresh
          </Button>
          <Button size="sm" onClick={() => setSchemeOpen(true)} className="h-8 text-xs bg-[#1D61E7] hover:bg-blue-700 text-white">
            <Plus className="w-3.5 h-3.5 mr-1" /> Add Scheme
          </Button>
        </div>
      </div>

      {/* Available Schemes Master Grid */}
      <div className="space-y-3">
        <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
          Recognized Institutional Schemes ({scholarships.length})
        </h4>
        {scholarships.length === 0 ? (
          <Card className="bg-white text-center py-8">
            <CardContent className="space-y-2">
              <Award className="w-8 h-8 mx-auto text-slate-300" />
              <p className="text-xs text-slate-500">No scholarship schemes configured yet. Click "Add Scheme" to create one.</p>
            </CardContent>
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {scholarships.map((s) => (
              <Card key={s.id} className={`bg-white rounded-2xl border border-slate-200 shadow-2xs ${s.is_active ? '' : 'opacity-60'}`}>
                <CardHeader className="p-4 pb-2">
                  <div className="flex items-center justify-between mb-1">
                    <Badge variant="outline" className="text-[10px] font-bold">
                      {s.code}
                    </Badge>
                    <div className="flex items-center gap-2">
                      <Badge className="bg-amber-50 text-amber-700 border-amber-200 text-[10px] font-bold">
                        {s.category}
                      </Badge>
                      <Switch checked={s.is_active} onCheckedChange={() => handleToggleScheme(s)} aria-label={`Toggle ${s.scholarship_name}`} />
                    </div>
                  </div>
                  <CardTitle className="text-xs font-bold text-slate-900">{s.scholarship_name}</CardTitle>
                </CardHeader>
                <CardContent className="p-4 pt-1 space-y-2 text-xs">
                  <p className="text-[11px] text-slate-500 leading-snug">{s.eligibility_criteria}</p>
                  <div className="pt-2 border-t border-slate-100 flex items-center justify-between font-bold">
                    <span className="text-slate-600">Benefit:</span>
                    <span className="text-emerald-600 font-extrabold">
                      {s.discount_type === 'Percentage' ? `${s.discount_value}% Tuition Waiver` : `₹${Number(s.discount_value).toLocaleString('en-IN')} Concession`}
                    </span>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>

      {/* Student Concession Applications Queue */}
      <div className="space-y-3">
        <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
          Student Concession Applications Queue ({applications.length})
        </h4>

        {loading ? (
          <div className="flex items-center justify-center py-10 bg-white rounded-2xl border border-slate-200">
            <Loader2 className="w-5 h-5 animate-spin text-[#1D61E7]" />
          </div>
        ) : applications.length === 0 ? (
          <Card className="bg-white text-center py-10">
            <CardContent className="space-y-2">
              <Award className="w-8 h-8 mx-auto text-slate-300" />
              <p className="text-xs text-slate-500">No active scholarship or concession requests in queue.</p>
            </CardContent>
          </Card>
        ) : (
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-2xs">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px] font-bold">
                  <tr>
                    <th className="p-3">Candidate</th>
                    <th className="p-3">Scheme Applied</th>
                    <th className="p-3">Department</th>
                    <th className="p-3">Requested</th>
                    <th className="p-3">Sanctioned</th>
                    <th className="p-3">Status</th>
                    <th className="p-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {applications.map((app) => (
                    <tr key={app.id} className="hover:bg-slate-50/50">
                      <td className="p-3">
                        <div className="font-bold text-slate-900">{app.student_name}</div>
                        <div className="text-[10px] text-slate-400 font-mono">{app.roll_number}</div>
                      </td>
                      <td className="p-3 font-medium text-slate-800">{app.scholarship_name}</td>
                      <td className="p-3 text-slate-600">{app.department}</td>
                      <td className="p-3 font-bold text-slate-900">₹{Number(app.requested_amount).toLocaleString('en-IN')}</td>
                      <td className="p-3 font-bold text-emerald-700">
                        {Number(app.sanctioned_amount) > 0 ? `₹${Number(app.sanctioned_amount).toLocaleString('en-IN')}` : '—'}
                      </td>
                      <td className="p-3">
                        <Badge
                          variant={app.status === 'Approved' ? 'default' : app.status === 'Rejected' ? 'destructive' : 'secondary'}
                          className="text-[10px] font-bold"
                        >
                          {app.status}
                        </Badge>
                      </td>
                      <td className="p-3 text-right space-x-1.5">
                        {app.status === 'Submitted' || app.status === 'Verified_Accounts' || app.status === 'Pending' ? (
                          <>
                            <Button
                              size="sm"
                              className="h-7 text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-lg"
                              onClick={() => openSanctionDialog(app)}
                              disabled={actionLoading}
                            >
                              Sanction Waiver
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 text-xs text-rose-600 hover:bg-rose-50 border-rose-200 rounded-lg"
                              onClick={() => handleReject(app)}
                              disabled={actionLoading}
                            >
                              Reject
                            </Button>
                          </>
                        ) : (
                          <span className="text-[11px] text-slate-400 font-medium">Processed</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Add Scheme Dialog */}
      <Dialog open={schemeOpen} onOpenChange={(o) => { if (!actionLoading) setSchemeOpen(o); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">Add Scholarship Scheme</DialogTitle>
            <DialogDescription className="text-xs">Create an institutional or government scholarship / fee concession scheme.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateScheme} className="space-y-3 text-xs">
            <div className="space-y-1">
              <Label className="text-xs font-bold">Scheme Name *</Label>
              <Input value={newScheme.scholarship_name} onChange={(e) => setNewScheme({ ...newScheme, scholarship_name: e.target.value })} placeholder="e.g. Academic Merit Scholarship" required />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-bold">Code *</Label>
                <Input value={newScheme.code} onChange={(e) => setNewScheme({ ...newScheme, code: e.target.value })} placeholder="e.g. MERIT_50" className="font-mono uppercase" required />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-bold">Category</Label>
                <Select value={newScheme.category} onValueChange={(v) => setNewScheme({ ...newScheme, category: v })}>
                  <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>{CATEGORIES.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-bold">Discount Type</Label>
                <Select value={newScheme.discount_type} onValueChange={(v) => setNewScheme({ ...newScheme, discount_type: v as 'Percentage' | 'Fixed' })}>
                  <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Percentage">Percentage (%)</SelectItem>
                    <SelectItem value="Fixed">Fixed Amount (₹)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-bold">{newScheme.discount_type === 'Percentage' ? 'Percentage (%) *' : 'Amount (₹) *'}</Label>
                <Input type="number" min="1" max={newScheme.discount_type === 'Percentage' ? 100 : undefined} step="0.01" value={newScheme.discount_value} onChange={(e) => setNewScheme({ ...newScheme, discount_value: e.target.value })} className="font-mono" required />
              </div>
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-bold">Eligibility Criteria</Label>
              <Textarea rows={2} value={newScheme.eligibility_criteria} onChange={(e) => setNewScheme({ ...newScheme, eligibility_criteria: e.target.value })} placeholder="e.g. Minimum 90% in qualifying examination" />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" size="sm" onClick={() => setSchemeOpen(false)} disabled={actionLoading}>Cancel</Button>
              <Button type="submit" size="sm" disabled={actionLoading} className="bg-[#1D61E7] text-white">
                {actionLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" /> : null}
                Create Scheme
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Sanction Waiver Dialog */}
      <Dialog open={!!sanctionApp} onOpenChange={(o) => { if (!o && !actionLoading) setSanctionApp(null); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">Sanction Fee Concession</DialogTitle>
            <DialogDescription className="text-xs">
              {sanctionApp?.student_name} · {sanctionApp?.scholarship_name}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleConfirmSanction} className="space-y-3 text-xs">
            <div className="space-y-1">
              <Label className="text-xs font-bold">Sanction Amount (₹) *</Label>
              <Input type="number" min="1" step="0.01" value={sanctionAmount} onChange={(e) => setSanctionAmount(e.target.value)} className="font-mono" required />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-bold">Apply to Fee Invoice</Label>
              <Select value={selectedFeeId} onValueChange={setSelectedFeeId}>
                <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="auto">Oldest outstanding invoice (automatic)</SelectItem>
                  {openFees.map((f: any) => (
                    <SelectItem key={f.id} value={f.id}>
                      {f.description || f.class_name} · due ₹{Number(f.total_due).toLocaleString('en-IN')}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {openFees.length === 0 && (
                <p className="text-[11px] text-amber-700">No open invoices found for this student. Generate fees before sanctioning.</p>
              )}
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" size="sm" onClick={() => setSanctionApp(null)} disabled={actionLoading}>Cancel</Button>
              <Button type="submit" size="sm" disabled={actionLoading} className="bg-emerald-600 hover:bg-emerald-700 text-white">
                {actionLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" /> : null}
                Approve &amp; Apply Concession
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
