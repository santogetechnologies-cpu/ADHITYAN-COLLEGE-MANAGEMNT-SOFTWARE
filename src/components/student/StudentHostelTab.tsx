import React, { useState, useEffect, useCallback } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Building, Plus, Download, CheckCircle2, Clock, Utensils, Wrench, FileText, Loader2, ClipboardCheck } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useRealtimeSubscription } from '@/hooks/useRealtimeSubscription';
import { db } from '@/services/supabase/database';
import { HostelOutPass } from '@/types/database.types';
import { useToast } from '@/hooks/use-toast';
import { SignaturePad } from '@/components/hostel/SignaturePad';
import { downloadOutpassPdf, OutpassSignatureMeta } from '@/utils/outpassPdfGenerator';

export const StudentHostelTab: React.FC = () => {
  const { user } = useAuth();
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [allotmentInfo, setAllotmentInfo] = useState<{ allotment: any; room: any } | null>(null);
  const [passes, setPasses] = useState<HostelOutPass[]>([]);
  const [signatures, setSignatures] = useState<Record<string, OutpassSignatureMeta>>({});
  const [messConfig, setMessConfig] = useState<{ timings?: Record<string, string>; menu?: Record<string, string> }>({});
  const [myComplaints, setMyComplaints] = useState<any[]>([]);
  const [myAttendance, setMyAttendance] = useState<Array<{ date: string; status: string }>>([]);

  const toLocalDateTimeInput = (ms: number) => {
    const d = new Date(ms);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };

  const [applyOpen, setApplyOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [studentSig, setStudentSig] = useState<string | null>(null);
  const [form, setForm] = useState({
    destination: '',
    purpose: '',
    parent_phone: '',
    departure_time: toLocalDateTimeInput(Date.now() + 3600000),
    expected_return_time: toLocalDateTimeInput(Date.now() + 86400000),
  });

  useEffect(() => {
    if (applyOpen) {
      setForm((prev) => ({
        ...prev,
        departure_time: toLocalDateTimeInput(Date.now() + 3600000),
        expected_return_time: toLocalDateTimeInput(Date.now() + 86400000),
      }));
    }
  }, [applyOpen]);

  const [maintOpen, setMaintOpen] = useState(false);
  const [maintCategory, setMaintCategory] = useState('Electrical');
  const [maintPriority, setMaintPriority] = useState('Medium');
  const [maintDesc, setMaintDesc] = useState('');
  const [maintBusy, setMaintBusy] = useState(false);

  const loadData = useCallback(async () => {
    if (!user?.id) return;
    setLoading(true);
    try {
      const [allot, myPasses, mess, maintSaved, attRows] = await Promise.all([
        db.getStudentHostelAllotment(user.id),
        db.getHostelOutPasses(user.id),
        db.getHostelSetting('hostel_mess_config', {}),
        db.getHostelSetting<{ tickets: any[] }>('hostel_maintenance_tickets', { tickets: [] }),
        db.getStudentHostelAttendance(user.id),
      ]);
      setAllotmentInfo(allot);
      setPasses(myPasses || []);
      setMessConfig(mess || {});
      setMyComplaints((maintSaved?.tickets || []).filter((t: any) => t.student_id === user.id));
      setMyAttendance(attRows || []);
      if (myPasses && myPasses.length > 0) {
        const sigs = await db.getOutpassSignatures(myPasses.map(p => p.id));
        setSignatures(sigs);
      }
    } catch (err) {
      console.warn('StudentHostelTab load error:', err);
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useRealtimeSubscription({ table: 'hostel_out_passes', onChange: loadData, onReconnect: loadData });
  useRealtimeSubscription({ table: 'hostel_allotments', onChange: loadData, onReconnect: loadData });
  useRealtimeSubscription({ table: 'app_settings', onChange: loadData, onReconnect: loadData });

  const roomLabel = allotmentInfo?.room
    ? `${allotmentInfo.room.block_name} - Room ${allotmentInfo.room.room_number}`
    : 'Not Allotted';

  const handleApplyOutpass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.id) return;
    if (!studentSig) {
      toast({ title: 'Digital Signature Required', description: 'Please sign in the Student Digital Signature box before submitting.', variant: 'destructive' });
      return;
    }
    if (!form.destination.trim() || !form.purpose.trim() || !/^[+\d][\d\s-]{6,}$/.test(form.parent_phone.trim())) {
      toast({ title: 'Incomplete Details', description: 'Enter destination, purpose, and valid parent phone number.', variant: 'destructive' });
      return;
    }
    if (new Date(form.expected_return_time) <= new Date(form.departure_time)) {
      toast({ title: 'Invalid Return Time', description: 'Expected return time must be after departure time.', variant: 'destructive' });
      return;
    }
    setSubmitting(true);
    try {
      const created = await db.submitHostelOutPass({
        student_id: user.id,
        student_name: user.name || 'Student',
        roll_number: (user as any).student_id || (user as any).roll_number || user.email || 'STU',
        room_details: roomLabel,
        purpose: form.purpose.trim(),
        destination_address: form.destination.trim(),
        departure_time: new Date(form.departure_time).toISOString(),
        expected_return_time: new Date(form.expected_return_time).toISOString(),
        parent_phone: form.parent_phone.trim(),
        parent_otp_verified: false,
        warden_status: 'Pending',
      });
      if (!created?.id) throw new Error('Out-pass request could not be saved.');
      const sigOk = await db.saveOutpassSignature(created.id, 'student', studentSig, user.name || 'Student');
      if (!sigOk) {
        toast({ title: 'Out-pass created, signature warning', description: 'Pass saved but digital signature attachment failed.', variant: 'destructive' });
      } else {
        toast({ title: 'Out-Pass Submitted', description: 'Your signed out-pass request has been sent to the Hostel Warden.' });
      }
      setStudentSig(null);
      setForm({
        destination: '',
        purpose: '',
        parent_phone: '',
        departure_time: new Date(Date.now() + 3600000).toISOString().slice(0, 16),
        expected_return_time: new Date(Date.now() + 86400000).toISOString().slice(0, 16),
      });
      setApplyOpen(false);
      await loadData();
    } catch (err: any) {
      toast({ title: 'Submission Failed', description: err?.message || 'Could not submit out-pass.', variant: 'destructive' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitMaintenance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!maintDesc.trim()) return;
    setMaintBusy(true);
    const ok = await db.submitHostelMaintenance(roomLabel, maintCategory, maintDesc.trim(), maintPriority);
    setMaintBusy(false);
    if (ok) {
      toast({ title: 'Maintenance Ticket Logged', description: 'The Hostel Warden has been notified.' });
      setMaintDesc('');
      setMaintOpen(false);
      await loadData();
    } else {
      toast({ title: 'Failed to submit ticket', variant: 'destructive' });
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center items-center py-16">
        <Loader2 className="w-6 h-6 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Hostel &amp; Digital Out-Pass</h2>
          <p className="text-sm text-slate-500">Your room allotment, mess schedule, maintenance requests, and signed gate passes</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => setMaintOpen(true)}>
            <Wrench className="w-4 h-4 mr-1.5" /> Report Room Issue
          </Button>
          <Button size="sm" onClick={() => { setStudentSig(null); setApplyOpen(true); }} className="bg-[#1E56A0] text-white">
            <Plus className="w-4 h-4 mr-1.5" /> Request Out-Pass
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base flex items-center gap-2"><Building className="w-4 h-4 text-primary" /> My Hostel Allotment</CardTitle>
          </CardHeader>
          <CardContent className="text-sm space-y-1.5">
            {allotmentInfo?.room ? (
              <>
                <p><span className="text-muted-foreground">Block &amp; Room:</span> <span className="font-semibold">{allotmentInfo.room.block_name} · Room {allotmentInfo.room.room_number}</span></p>
                <p><span className="text-muted-foreground">Floor &amp; Type:</span> Floor {allotmentInfo.room.floor_number} · {allotmentInfo.room.room_type}</p>
                <p><span className="text-muted-foreground">Occupancy:</span> {allotmentInfo.room.current_occupancy}/{allotmentInfo.room.capacity} beds</p>
                <p><span className="text-muted-foreground">Annual Fee:</span> ₹{Number(allotmentInfo.room.annual_fee || 0).toLocaleString('en-IN')}</p>
                <p><span className="text-muted-foreground">Allotted On:</span> {allotmentInfo.allotment.allotted_on ? new Date(allotmentInfo.allotment.allotted_on).toLocaleDateString() : 'Active'}</p>
              </>
            ) : (
              <p className="text-muted-foreground">No active hostel room allotment found for your account.</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base flex items-center gap-2"><Utensils className="w-4 h-4 text-primary" /> Mess &amp; Dining Timings</CardTitle>
          </CardHeader>
          <CardContent className="text-xs space-y-1.5">
            {messConfig?.timings && Object.keys(messConfig.timings).length > 0 ? (
              Object.entries(messConfig.timings).map(([meal, time]) => (
                <div key={meal} className="flex justify-between py-1 border-b last:border-0">
                  <span className="font-semibold capitalize">{meal}</span>
                  <span className="text-muted-foreground">{time}</span>
                </div>
              ))
            ) : (
              <p className="text-muted-foreground text-sm">Mess schedule has not been published by the Warden yet.</p>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2"><FileText className="w-4 h-4 text-primary" /> My Digital Gate Out-Passes ({passes.length})</CardTitle>
          <CardDescription>Download official signed PDFs once approved by the Hostel Warden</CardDescription>
        </CardHeader>
        <CardContent>
          {passes.length === 0 ? (
            <p className="text-sm text-muted-foreground py-6 text-center">You have not requested any hostel out-passes yet.</p>
          ) : (
            <div className="space-y-3">
              {passes.map(p => {
                const sig = signatures[p.id];
                const canDownload = ['Approved', 'Exited', 'Returned'].includes(p.warden_status);
                return (
                  <div key={p.id} className="border rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-sm">{p.destination_address}</span>
                        <Badge variant={p.warden_status === 'Rejected' ? 'destructive' : p.warden_status === 'Approved' || p.warden_status === 'Returned' ? 'default' : 'secondary'}>
                          {p.warden_status}
                        </Badge>
                        {sig?.student?.signature && (
                          <Badge variant="outline" className="text-[10px] text-emerald-700 border-emerald-300">
                            <CheckCircle2 className="w-3 h-3 mr-1" /> Student Signed
                          </Badge>
                        )}
                        {sig?.warden?.signature && (
                          <Badge variant="outline" className="text-[10px] text-blue-700 border-blue-300">
                            <CheckCircle2 className="w-3 h-3 mr-1" /> Warden Signed
                          </Badge>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground">Purpose: {p.purpose} • Room: {p.room_details}</p>
                      <p className="text-xs text-muted-foreground flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        Out: {new Date(p.departure_time).toLocaleString()} → Return: {new Date(p.expected_return_time).toLocaleString()}
                      </p>
                    </div>
                    {canDownload && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => downloadOutpassPdf({ ...p, signatures: sig })}
                      >
                        <Download className="w-4 h-4 mr-1.5" /> Download PDF
                      </Button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Hostel Attendance & Complaints with Warden Replies */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base flex items-center gap-2"><ClipboardCheck className="w-4 h-4 text-primary" /> My Hostel Attendance ({myAttendance.length})</CardTitle>
            <CardDescription>Daily roll-call records marked by the Hostel Warden</CardDescription>
          </CardHeader>
          <CardContent>
            {myAttendance.length === 0 ? (
              <p className="text-xs text-muted-foreground py-4 text-center">No hostel roll-call records logged for your account yet.</p>
            ) : (
              <div className="space-y-1.5 max-h-60 overflow-y-auto">
                {myAttendance.map((att) => (
                  <div key={att.date} className="flex items-center justify-between py-1.5 px-2.5 border rounded-lg text-xs">
                    <span className="font-mono">{att.date}</span>
                    <Badge variant={att.status === 'Present' ? 'default' : att.status === 'Absent' ? 'destructive' : 'secondary'} className="text-[10px]">
                      {att.status}
                    </Badge>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base flex items-center gap-2"><Wrench className="w-4 h-4 text-primary" /> My Hostel Complaints ({myComplaints.length})</CardTitle>
            <CardDescription>Track complaint status and Warden replies</CardDescription>
          </CardHeader>
          <CardContent>
            {myComplaints.length === 0 ? (
              <p className="text-xs text-muted-foreground py-4 text-center">No hostel complaints submitted yet.</p>
            ) : (
              <div className="space-y-2.5 max-h-60 overflow-y-auto">
                {myComplaints.map((t: any) => (
                  <div key={t.id} className="border rounded-lg p-3 space-y-1.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold">{t.category} • {t.block_room}</span>
                      <Badge variant={t.status === 'Resolved' ? 'secondary' : t.status === 'In Progress' ? 'default' : 'outline'} className="text-[10px]">
                        {t.status}
                      </Badge>
                    </div>
                    <p className="text-muted-foreground">{t.description}</p>
                    {t.resolution_note && (
                      <div className="p-2 rounded bg-emerald-50 border border-emerald-200 text-emerald-900">
                        <span className="font-semibold">Warden Reply: </span>{t.resolution_note}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Request Out-Pass Modal */}
      <Dialog open={applyOpen} onOpenChange={setApplyOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Request Hostel Out-Pass</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleApplyOutpass} className="space-y-3 text-xs">
            <div className="p-2.5 rounded-lg bg-slate-50 border text-xs">
              <p className="font-semibold">{user?.name} ({(user as any)?.student_id || (user as any)?.roll_number || user?.email})</p>
              <p className="text-muted-foreground">Hostel Mapping: {roomLabel}</p>
            </div>
            <div className="space-y-1">
              <label className="font-semibold">Destination *</label>
              <Input required value={form.destination} onChange={e => setForm({ ...form, destination: e.target.value })} placeholder="City / Home address" className="h-8 text-xs" />
            </div>
            <div className="space-y-1">
              <label className="font-semibold">Purpose / Reason *</label>
              <Input required value={form.purpose} onChange={e => setForm({ ...form, purpose: e.target.value })} placeholder="Weekend home visit / Medical / Personal" className="h-8 text-xs" />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1 min-w-0">
                <label className="font-semibold">Departure Time *</label>
                <Input type="datetime-local" required value={form.departure_time} onChange={e => setForm({ ...form, departure_time: e.target.value })} className="h-9 w-full px-2.5 text-xs" />
              </div>
              <div className="space-y-1 min-w-0">
                <label className="font-semibold">Expected Return *</label>
                <Input type="datetime-local" required value={form.expected_return_time} onChange={e => setForm({ ...form, expected_return_time: e.target.value })} className="h-9 w-full px-2.5 text-xs" />
              </div>
            </div>
            <div className="space-y-1">
              <label className="font-semibold">Parent / Guardian Phone *</label>
              <Input
                type="tel"
                required
                value={form.parent_phone}
                onChange={e => setForm({ ...form, parent_phone: e.target.value.replace(/\D/g, '').slice(0, 10) })}
                placeholder="9876543210"
                className="h-8 text-xs"
              />
            </div>
            <SignaturePad
              label="Mandatory Student Digital Signature"
              required
              onChange={setStudentSig}
              height={100}
            />
            <DialogFooter>
              <Button type="button" variant="outline" size="sm" onClick={() => setApplyOpen(false)}>Cancel</Button>
              <Button type="submit" size="sm" disabled={submitting || !studentSig}>
                {submitting ? 'Submitting...' : 'Submit Signed Request'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Maintenance Request Modal */}
      <Dialog open={maintOpen} onOpenChange={setMaintOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Report Hostel Maintenance Issue</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSubmitMaintenance} className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="font-semibold">Category</label>
                <select value={maintCategory} onChange={e => setMaintCategory(e.target.value)} className="w-full h-8 px-2 border rounded-md bg-white">
                  <option value="Electrical">Electrical</option>
                  <option value="Plumbing">Plumbing</option>
                  <option value="Furniture">Furniture</option>
                  <option value="Cleaning">Cleaning / Hygiene</option>
                  <option value="Wi-Fi">Wi-Fi / Network</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="font-semibold">Priority</label>
                <select value={maintPriority} onChange={e => setMaintPriority(e.target.value)} className="w-full h-8 px-2 border rounded-md bg-white">
                  <option value="Low">Low</option>
                  <option value="Medium">Medium</option>
                  <option value="High">High</option>
                </select>
              </div>
            </div>
            <div className="space-y-1">
              <label className="font-semibold">Description *</label>
              <Textarea required rows={3} value={maintDesc} onChange={e => setMaintDesc(e.target.value)} placeholder="Describe the issue in your room or block..." />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" size="sm" onClick={() => setMaintOpen(false)}>Cancel</Button>
              <Button type="submit" size="sm" disabled={maintBusy}>{maintBusy ? 'Sending...' : 'Submit Ticket'}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
};
