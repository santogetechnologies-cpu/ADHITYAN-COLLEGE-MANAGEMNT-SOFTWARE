import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import {
  Building, Home, Users, ShieldCheck, Plus, RefreshCw, Search, CheckCircle2,
  LogOut, LogIn, Download, PenTool, ClipboardCheck, Utensils, Wrench,
  IndianRupee, BarChart3, AlertTriangle, FileText
} from 'lucide-react';
import { db } from '@/services/supabase/database';
import { useRealtimeSubscription } from '@/hooks/useRealtimeSubscription';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell } from 'recharts';
import { campusOpsService, HostelRoomView } from '@/services/campusOpsService';
import { HostelRoom, HostelOutPass, Profile } from '@/types/database.types';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/context/AuthContext';
import { HostelRoomsPanel } from '@/components/hostel/HostelRoomsPanel';
import { SignaturePad } from '@/components/hostel/SignaturePad';
import { downloadOutpassPdf, OutpassSignatureMeta } from '@/utils/outpassPdfGenerator';

const IS_UUID = (v?: string | null): v is string => !!v && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

interface HostellerRecord {
  allotment_id: string;
  student_id: string;
  student_name: string;
  roll_number: string;
  department: string;
  class_name: string;
  block: string;
  room: string;
  floor: number;
  room_type: string;
  annual_fee: number;
  since: string;
}

export default function HostelWardenDashboard() {
  const { toast } = useToast();
  const { user } = useAuth();
  const canAct = ['admin', 'principal', 'hostel_warden'].includes(user?.role ?? '');

  const [rooms, setRooms] = useState<HostelRoom[]>([]);
  const [roomViews, setRoomViews] = useState<HostelRoomView[]>([]);
  const [outPasses, setOutPasses] = useState<HostelOutPass[]>([]);
  const [signatures, setSignatures] = useState<Record<string, OutpassSignatureMeta>>({});
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchParams, setSearchParams] = useSearchParams();
  const validHostelTabs = ['outpasses', 'rooms', 'hostellers', 'attendance', 'mess', 'maintenance', 'analytics'];
  const urlTab = searchParams.get('tab');
  const activeTab = urlTab && validHostelTabs.includes(urlTab) ? urlTab : 'outpasses';
  const setActiveTab = (nextTab: string) => {
    const next = new URLSearchParams(searchParams);
    if (nextTab === 'outpasses') next.delete('tab');
    else next.set('tab', nextTab);
    setSearchParams(next, { replace: true });
  };

  // Issue Out-Pass Modal
  const [passModalOpen, setPassModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [wardenIssueSig, setWardenIssueSig] = useState<string | null>(null);
  const [matchedHosteller, setMatchedHosteller] = useState<HostellerRecord | null>(null);
  const [formData, setFormData] = useState({
    student_id_input: '',
    student_name: '',
    hostel_block: '',
    room_number: '',
    destination: '',
    purpose: '',
    parent_phone: '',
    out_time: new Date().toISOString().slice(0, 16),
    expected_in_time: new Date(Date.now() + 86400000).toISOString().slice(0, 16),
    parent_consent_verified: false,
  });

  // Warden Approval Signature Modal
  const [approveTarget, setApproveTarget] = useState<HostelOutPass | null>(null);
  const [approveSig, setApproveSig] = useState<string | null>(null);
  const [approving, setApproving] = useState(false);

  // Return Verification Modal
  const [returnTarget, setReturnTarget] = useState<HostelOutPass | null>(null);
  const [returnNotes, setReturnNotes] = useState('');
  const [returnSig, setReturnSig] = useState<string | null>(null);
  const [returning, setReturning] = useState(false);

  // Module 7: Daily Attendance
  const [attendanceDate, setAttendanceDate] = useState(new Date().toISOString().split('T')[0]);
  const [attendanceMap, setAttendanceMap] = useState<Record<string, 'Present' | 'Absent' | 'On Out-Pass'>>({});
  const [savingAttendance, setSavingAttendance] = useState(false);

  // Module 8: Mess & Dining — no hardcoded defaults; loaded strictly from database
  const [messConfig, setMessConfig] = useState<{
    timings: Record<string, string>;
    menu: Record<string, string>;
  }>({
    timings: { breakfast: '', lunch: '', snacks: '', dinner: '' },
    menu: { breakfast: '', lunch: '', snacks: '', dinner: '' },
  });
  const [savingMess, setSavingMess] = useState(false);

  // Module 9: Maintenance Tickets
  const [tickets, setTickets] = useState<any[]>([]);
  const [ticketReplies, setTicketReplies] = useState<Record<string, string>>({});
  const [ticketStatuses, setTicketStatuses] = useState<Record<string, string>>({});
  const [savingTicketId, setSavingTicketId] = useState<string | null>(null);
  const [newTicketOpen, setNewTicketOpen] = useState(false);
  const [newTicket, setNewTicket] = useState({ block_room: '', category: 'Electrical', priority: 'Medium', description: '' });

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      const [roomsData, occViews, passesData, profilesData, messSaved, maintSaved] = await Promise.all([
        db.getHostelRooms(),
        campusOpsService.hostelOccupancy().catch(() => []),
        db.getHostelOutPasses(),
        db.getStudentDirectory().catch(() => []),
        db.getHostelSetting('hostel_mess_config', null as any),
        db.getHostelSetting<{ tickets: any[] }>('hostel_maintenance_tickets', { tickets: [] }),
      ]);

      setRooms(roomsData || []);
      setRoomViews(occViews || []);
      setOutPasses(passesData || []);
      setProfiles(profilesData || []);
      if (messSaved?.timings) setMessConfig(messSaved);
      setTickets(maintSaved?.tickets || []);

      if (passesData && passesData.length > 0) {
        const sigs = await db.getOutpassSignatures(passesData.map(p => p.id));
        setSignatures(sigs);
      }
    } catch (err) {
      console.warn('Failed to load hostel data:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useRealtimeSubscription({ table: 'hostel_out_passes', onChange: loadData, onReconnect: loadData });
  useRealtimeSubscription({ table: 'hostel_rooms', onChange: loadData, onReconnect: loadData });
  useRealtimeSubscription({ table: 'hostel_allotments', onChange: loadData, onReconnect: loadData });
  useRealtimeSubscription({ table: 'app_settings', onChange: loadData, onReconnect: loadData });

  // Student-Hostel Mapping Directory (Module 4)
  const hostellers = useMemo<HostellerRecord[]>(() => {
    const stuMap = new Map(profiles.map(p => [p.id, p]));
    const list: HostellerRecord[] = [];
    roomViews.forEach(rv => {
      rv.occupants.forEach(occ => {
        const st = stuMap.get(occ.student_id);
        list.push({
          allotment_id: occ.allotment_id,
          student_id: occ.student_id,
          student_name: occ.name || st?.name || 'Student',
          roll_number: (st as any)?.student_id || occ.roll || st?.roll_number || 'N/A',
          department: st?.department || '',
          class_name: st?.class_name || '',
          block: rv.block,
          room: rv.room,
          floor: rv.floor,
          room_type: rv.type,
          annual_fee: Number(rv.annual_fee || 0),
          since: occ.since,
        });
      });
    });
    return list;
  }, [roomViews, profiles]);

  // Load Attendance for selected date
  useEffect(() => {
    let active = true;
    db.getHostelSetting<Record<string, any>>(`hostel_att_${attendanceDate.replace(/-/g, '')}`, {}).then((saved) => {
      if (!active) return;
      const next: Record<string, 'Present' | 'Absent' | 'On Out-Pass'> = {};
      const activeOutIds = new Set(outPasses.filter(p => p.warden_status === 'Exited').map(p => p.student_id));
      hostellers.forEach(h => {
        if (saved && saved[h.student_id]) {
          next[h.student_id] = saved[h.student_id];
        } else if (activeOutIds.has(h.student_id)) {
          next[h.student_id] = 'On Out-Pass';
        } else {
          next[h.student_id] = 'Present';
        }
      });
      setAttendanceMap(next);
    });
    return () => { active = false; };
  }, [attendanceDate, hostellers, outPasses]);

  const handleStudentIdLookup = (val: string) => {
    const q = val.trim().toLowerCase();
    const hosteller = hostellers.find(h =>
      h.roll_number.toLowerCase() === q ||
      h.student_id.toLowerCase() === q
    ) || null;
    const stuProfile = profiles.find(p =>
      ((p as any).student_id && String((p as any).student_id).toLowerCase() === q) ||
      (p.roll_number && p.roll_number.toLowerCase() === q) ||
      (p.email && p.email.toLowerCase() === q) ||
      p.id.toLowerCase() === q
    ) || null;

    setMatchedHosteller(hosteller);
    setFormData(prev => ({
      ...prev,
      student_id_input: val,
      student_name: hosteller?.student_name || stuProfile?.name || prev.student_name,
      hostel_block: hosteller?.block || prev.hostel_block,
      room_number: hosteller?.room || prev.room_number,
    }));
  };

  const handleUpdateStatus = async (id: string, newStatus: string) => {
    const ok = await db.updateHostelOutPassStatus(id, newStatus);
    if (!ok) {
      toast({ title: 'Not updated', description: 'Status change failed or permission denied.', variant: 'destructive' });
      return;
    }
    toast({ title: `Out-Pass ${newStatus}` });
    await loadData();
  };

  const handleApproveWithSignature = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!approveTarget || !approveSig) {
      toast({ title: 'Warden Signature Required', description: 'Please sign before approving the out-pass.', variant: 'destructive' });
      return;
    }
    setApproving(true);
    try {
      const ok = await db.updateHostelOutPassStatus(approveTarget.id, 'Approved');
      if (!ok) throw new Error('Could not update out-pass status.');
      const sigOk = await db.saveOutpassSignature(approveTarget.id, 'warden', approveSig, user?.name || 'Hostel Warden');
      if (!sigOk) throw new Error('Status updated, but Warden signature save failed.');
      toast({ title: 'Out-Pass Approved & Digitally Signed' });
      setApproveTarget(null);
      setApproveSig(null);
      await loadData();
    } catch (err: any) {
      toast({ title: 'Approval Failed', description: err?.message, variant: 'destructive' });
    } finally {
      setApproving(false);
    }
  };

  const handleVerifyReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!returnTarget) return;
    setReturning(true);
    try {
      const ok = await db.updateHostelOutPassStatus(returnTarget.id, 'Returned');
      if (!ok) throw new Error('Could not log return.');
      const isLate = new Date() > new Date(returnTarget.expected_return_time);
      const summaryNote = `${isLate ? '[LATE RETURN] ' : '[ON TIME] '}${returnNotes.trim() || 'Verified at hostel gate'}`;
      if (returnSig) {
        await db.saveOutpassSignature(returnTarget.id, 'return', returnSig, user?.name || 'Hostel Warden', summaryNote);
      }
      toast({ title: 'Return Verified & Logged' });
      setReturnTarget(null);
      setReturnNotes('');
      setReturnSig(null);
      await loadData();
    } catch (err: any) {
      toast({ title: 'Return Verification Failed', description: err?.message, variant: 'destructive' });
    } finally {
      setReturning(false);
    }
  };

  const handleCreatePass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.student_name.trim() || !formData.student_id_input.trim() || !formData.destination.trim() || !formData.purpose.trim() || !formData.room_number.trim()) {
      toast({ title: 'Fill in Student ID, Name, Room, Destination and Purpose', variant: 'destructive' });
      return;
    }
    if (!/^[+\d][\d\s-]{6,}$/.test(formData.parent_phone.trim())) {
      toast({ title: 'Enter valid parent / guardian phone number', variant: 'destructive' });
      return;
    }
    if (new Date(formData.expected_in_time) <= new Date(formData.out_time)) {
      toast({ title: 'Return time must be after departure time', variant: 'destructive' });
      return;
    }
    if (!wardenIssueSig) {
      toast({ title: 'Warden Signature Required', description: 'Please sign to authorize this out-pass.', variant: 'destructive' });
      return;
    }
    try {
      setSubmitting(true);
      const q = formData.student_id_input.trim().toLowerCase();
      const matchedProfile = profiles.find(p =>
        ((p as any).student_id && String((p as any).student_id).toLowerCase() === q) ||
        (p.roll_number && p.roll_number.toLowerCase() === q) ||
        (p.email && p.email.toLowerCase() === q) ||
        p.id.toLowerCase() === q
      );
      const resolvedStudentId = matchedHosteller?.student_id || (matchedProfile?.id && IS_UUID(matchedProfile.id) ? matchedProfile.id : undefined);

      const res = await db.submitHostelOutPass({
        student_id: resolvedStudentId,
        student_name: formData.student_name.trim(),
        roll_number: formData.student_id_input.trim(),
        room_details: `${formData.hostel_block || 'Block A'} - Room ${formData.room_number.trim()}`,
        purpose: formData.purpose.trim(),
        destination_address: formData.destination.trim(),
        departure_time: new Date(formData.out_time).toISOString(),
        expected_return_time: new Date(formData.expected_in_time).toISOString(),
        parent_phone: formData.parent_phone.trim(),
        parent_otp_verified: formData.parent_consent_verified,
        warden_status: 'Approved'
      } as Partial<HostelOutPass>);
      if (!res?.id) throw new Error('Out-pass not saved.');

      await db.saveOutpassSignature(res.id, 'warden', wardenIssueSig, user?.name || 'Hostel Warden');
      toast({ title: 'Out-Pass Issued & Signed' });
      setWardenIssueSig(null);
      setMatchedHosteller(null);
      setFormData({
        student_id_input: '', student_name: '', hostel_block: '', room_number: '', destination: '', purpose: '', parent_phone: '',
        out_time: new Date().toISOString().slice(0, 16), expected_in_time: new Date(Date.now() + 86400000).toISOString().slice(0, 16), parent_consent_verified: false,
      });
      setPassModalOpen(false);
      await loadData();
    } catch (err: any) {
      toast({ title: 'Out-pass not saved', description: err?.message, variant: 'destructive' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveAttendance = async () => {
    setSavingAttendance(true);
    const ok = await db.saveHostelSetting(`hostel_att_${attendanceDate.replace(/-/g, '')}`, attendanceMap);
    setSavingAttendance(false);
    if (ok) toast({ title: `Attendance saved for ${attendanceDate}` });
    else toast({ title: 'Failed to save attendance', variant: 'destructive' });
  };

  const handleSaveMess = async () => {
    setSavingMess(true);
    const ok = await db.saveHostelSetting('hostel_mess_config', messConfig);
    setSavingMess(false);
    if (ok) toast({ title: 'Mess schedule & menu published' });
    else toast({ title: 'Failed to save mess schedule', variant: 'destructive' });
  };

  const handleUpdateTicket = async (ticketId: string) => {
    const t = tickets.find(x => x.id === ticketId);
    if (!t) return;
    const nextStatus = ticketStatuses[ticketId] || t.status || 'Open';
    const nextReply = (ticketReplies[ticketId] ?? t.resolution_note ?? '').trim();
    setSavingTicketId(ticketId);
    const ok = await db.replyHostelMaintenance(ticketId, nextStatus, nextReply);
    setSavingTicketId(null);
    if (ok) {
      toast({ title: 'Complaint Updated', description: `Marked ${nextStatus}${nextReply ? ' with reply sent to student' : ''}.` });
      await loadData();
    } else {
      toast({ title: 'Failed to update complaint', variant: 'destructive' });
    }
  };

  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTicket.block_room.trim() || !newTicket.description.trim()) return;
    const item = {
      id: crypto.randomUUID(),
      student_id: user?.id || '',
      student_name: user?.name || 'Warden',
      block_room: newTicket.block_room.trim(),
      category: newTicket.category,
      priority: newTicket.priority,
      description: newTicket.description.trim(),
      status: 'Open',
      resolution_note: '',
      created_at: new Date().toISOString(),
    };
    const updated = [item, ...tickets];
    const ok = await db.saveHostelSetting('hostel_maintenance_tickets', { tickets: updated });
    if (ok) {
      setTickets(updated);
      setNewTicket({ block_room: '', category: 'Electrical', priority: 'Medium', description: '' });
      setNewTicketOpen(false);
      toast({ title: 'Maintenance ticket created' });
    }
  };

  const exportCsv = () => {
    const headers = ['Student Name', 'Student ID', 'Block', 'Room', 'Floor', 'Type', 'Annual Fee'];
    const rows = hostellers.map(h => [h.student_name, h.roll_number, h.block, h.room, h.floor, h.room_type, h.annual_fee]);
    const csv = [headers.join(','), ...rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Hostel_Report_${new Date().toISOString().split('T')[0]}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const totalBeds = useMemo(() => rooms.reduce((acc, r) => acc + (r.capacity || 0), 0), [rooms]);
  const occupiedBeds = useMemo(() => rooms.reduce((acc, r) => acc + ((r as any).current_occupancy ?? 0), 0), [rooms]);
  const availableBeds = Math.max(0, totalBeds - occupiedBeds);
  const pendingCount = useMemo(() => outPasses.filter(p => p.warden_status === 'Pending').length, [outPasses]);
  const outsideCount = useMemo(() => outPasses.filter(p => p.warden_status === 'Exited').length, [outPasses]);
  const overdueReturnsCount = useMemo(
    () => outPasses.filter(p => p.warden_status === 'Exited' && new Date() > new Date(p.expected_return_time)).length,
    [outPasses]
  );

  const filteredPasses = useMemo(() => {
    if (!searchQuery) return outPasses;
    const q = searchQuery.toLowerCase();
    return outPasses.filter(p =>
      p.student_name.toLowerCase().includes(q) ||
      p.roll_number.toLowerCase().includes(q) ||
      (p.room_details && p.room_details.toLowerCase().includes(q)) ||
      (p.destination_address && p.destination_address.toLowerCase().includes(q))
    );
  }, [outPasses, searchQuery]);

  const filteredHostellers = useMemo(() => {
    if (!searchQuery) return hostellers;
    const q = searchQuery.toLowerCase();
    return hostellers.filter(h =>
      h.student_name.toLowerCase().includes(q) ||
      h.roll_number.toLowerCase().includes(q) ||
      h.block.toLowerCase().includes(q) ||
      h.room.toLowerCase().includes(q)
    );
  }, [hostellers, searchQuery]);

  const totalAnnualRevenue = useMemo(
    () => rooms.reduce((s, r) => s + Number(r.annual_fee || 0) * Number((r as any).current_occupancy ?? 0), 0),
    [rooms]
  );

  const blockOccupancyChart = useMemo(() => {
    const map = new Map<string, { block: string; capacity: number; occupied: number }>();
    rooms.forEach(r => {
      const blk = r.block_name || 'Hostel';
      const entry = map.get(blk) || { block: blk, capacity: 0, occupied: 0 };
      entry.capacity += Number(r.capacity || 0);
      entry.occupied += Number((r as any).current_occupancy ?? 0);
      map.set(blk, entry);
    });
    return Array.from(map.values());
  }, [rooms]);

  const outpassStatusChart = useMemo(() => {
    const counts = new Map<string, number>();
    outPasses.forEach(p => {
      const st = p.warden_status || 'Pending';
      counts.set(st, (counts.get(st) || 0) + 1);
    });
    const colors: Record<string, string> = {
      Pending: '#3b82f6',
      Approved: '#10b981',
      Exited: '#f59e0b',
      Returned: '#64748b',
      Rejected: '#ef4444',
    };
    return Array.from(counts.entries()).map(([name, value]) => ({
      name,
      value,
      color: colors[name] || '#8b5cf6',
    }));
  }, [outPasses]);

  return (
    <div className="space-y-6">
      {/* Top Banner */}
      <div className="bg-white p-5 border border-slate-200/80 rounded-2xl shadow-xs flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="flex items-center space-x-3">
          <div className="w-11 h-11 rounded-xl bg-[#071E47] text-white flex items-center justify-center font-bold shadow-xs">
            <Building className="w-6 h-6" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
                Hostel Directorate &amp; Digital Gate Out-Pass Desk
              </h1>
              {overdueReturnsCount > 0 && (
                <Badge variant="destructive" className="text-[10px]">
                  <AlertTriangle className="w-3 h-3 mr-1" /> {overdueReturnsCount} Overdue Return(s)
                </Badge>
              )}
            </div>
            <p className="text-xs text-slate-500">
              Complete 10-module Hostel Management, Digital Signatures, Out-Pass PDF &amp; Return Verification
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full md:w-auto justify-end">
          <Button variant="outline" size="sm" onClick={loadData} className="h-9 text-xs">
            <RefreshCw className="w-3.5 h-3.5 mr-1.5" /> Refresh
          </Button>
          {canAct && (
            <Button
              size="sm"
              onClick={() => { setWardenIssueSig(null); setMatchedHosteller(null); setPassModalOpen(true); }}
              className="h-9 text-xs font-semibold bg-[#1D61E7] hover:bg-blue-700 text-white shadow-xs"
            >
              <Plus className="w-3.5 h-3.5 mr-1.5" /> Issue Digital Out-Pass
            </Button>
          )}
        </div>
      </div>

      {/* Module 1: KPI Cards */}
      <div className="grid gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="bg-white border-slate-200/80 shadow-2xs">
          <CardContent className="p-4 space-y-1">
            <div className="flex items-center justify-between text-slate-500">
              <span className="text-xs font-medium uppercase tracking-wider">Total Bed Capacity</span>
              <Home className="w-4 h-4 text-primary" />
            </div>
            <div className="text-2xl font-black text-slate-900">{totalBeds}</div>
            <span className="text-[11px] text-slate-500">{new Set(rooms.map(r => r.block_name)).size} block(s) • {rooms.length} room(s)</span>
          </CardContent>
        </Card>
        <Card className="bg-white border-slate-200/80 shadow-2xs">
          <CardContent className="p-4 space-y-1">
            <div className="flex items-center justify-between text-slate-500">
              <span className="text-xs font-medium uppercase tracking-wider">Hostellers Resident</span>
              <Users className="w-4 h-4 text-blue-600" />
            </div>
            <div className="text-2xl font-black text-slate-900">{occupiedBeds}</div>
            <span className="text-[11px] text-emerald-600 font-medium">{totalBeds ? Math.round((occupiedBeds / totalBeds) * 100) : 0}% occupancy</span>
          </CardContent>
        </Card>
        <Card className="bg-white border-slate-200/80 shadow-2xs">
          <CardContent className="p-4 space-y-1">
            <div className="flex items-center justify-between text-slate-500">
              <span className="text-xs font-medium uppercase tracking-wider">Available Vacancies</span>
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
            </div>
            <div className="text-2xl font-black text-emerald-800">{availableBeds}</div>
            <span className="text-[11px] text-slate-500">Ready for Allotment</span>
          </CardContent>
        </Card>
        <Card className="bg-white border-slate-200/80 shadow-2xs">
          <CardContent className="p-4 space-y-1">
            <div className="flex items-center justify-between text-slate-500">
              <span className="text-xs font-medium uppercase tracking-wider">Gate Out-Passes</span>
              <LogOut className="w-4 h-4 text-amber-600" />
            </div>
            <div className="text-2xl font-black text-amber-700">{pendingCount} Pending / {outsideCount} Out</div>
            <span className="text-[11px] text-slate-500">{outPasses.length} total pass(es)</span>
          </CardContent>
        </Card>
      </div>

      {/* All 10 Hostel Management Modules */}
      <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
        <TabsList className="flex flex-wrap h-auto gap-1 bg-slate-100 p-1 rounded-xl">
          <TabsTrigger value="outpasses" className="text-xs">Out-Pass &amp; Gate ({outPasses.length})</TabsTrigger>
          <TabsTrigger value="rooms" className="text-xs">Rooms &amp; Allotments</TabsTrigger>
          <TabsTrigger value="hostellers" className="text-xs">Hostellers ({hostellers.length})</TabsTrigger>
          <TabsTrigger value="attendance" className="text-xs">Daily Attendance</TabsTrigger>
          <TabsTrigger value="mess" className="text-xs">Mess &amp; Dining</TabsTrigger>
          <TabsTrigger value="maintenance" className="text-xs">Complaints ({tickets.filter(t => t.status !== 'Resolved').length})</TabsTrigger>
          <TabsTrigger value="analytics" className="text-xs">Fees &amp; Analytics</TabsTrigger>
        </TabsList>

        {/* Modules 5 & 6: Out-Pass Approval, Digital Signatures, PDF, Gate Exit & Return Verification */}
        <TabsContent value="outpasses" className="mt-4">
          <Card className="bg-white border-slate-200/80 shadow-2xs">
            <CardHeader className="pb-3 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <CardTitle className="text-base font-bold text-slate-900">
                  Digital Gate Out-Pass Ledger ({filteredPasses.length})
                </CardTitle>
                <CardDescription className="text-xs text-slate-500">
                  Mandatory student &amp; warden digital signatures, downloadable PDFs, and gate return verification.
                </CardDescription>
              </div>
              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <Input
                  placeholder="Search student / ID / block..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-9 h-8 text-xs bg-slate-50/50"
                />
              </div>
            </CardHeader>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px] font-bold tracking-wider">
                    <tr>
                      <th className="p-3">Student</th>
                      <th className="p-3">Block &amp; Room</th>
                      <th className="p-3">Destination &amp; Reason</th>
                      <th className="p-3">Timing</th>
                      <th className="p-3">Signatures</th>
                      <th className="p-3">Status</th>
                      <th className="p-3 text-right">Actions &amp; PDF</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredPasses.length === 0 ? (
                      <tr><td colSpan={7} className="p-6 text-center text-slate-500">No out-pass records found.</td></tr>
                    ) : filteredPasses.map((p) => {
                      const sig = signatures[p.id];
                      const st = p.warden_status || 'Pending';
                      const isOverdue = st === 'Exited' && new Date() > new Date(p.expected_return_time);
                      const canDownload = ['Approved', 'Exited', 'Returned'].includes(st);
                      return (
                        <tr key={p.id} className="hover:bg-slate-50/70">
                          <td className="p-3">
                            <div className="font-bold text-slate-900">{p.student_name}</div>
                            <div className="text-[10px] text-slate-500 font-mono">{p.roll_number}</div>
                          </td>
                          <td className="p-3 text-slate-700 font-medium">{p.room_details || 'Hostel Block'}</td>
                          <td className="p-3">
                            <div className="font-medium text-slate-900">{p.destination_address}</div>
                            <div className="text-[10px] text-slate-500">{p.purpose}</div>
                          </td>
                          <td className="p-3 font-mono text-[11px] text-slate-600">
                            <div>Out: {new Date(p.departure_time).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })}</div>
                            <div>Due: {new Date(p.expected_return_time).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })}</div>
                            {p.actual_return_time && (
                              <div className="text-emerald-700">In: {new Date(p.actual_return_time).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })}</div>
                            )}
                          </td>
                          <td className="p-3 space-y-1">
                            <div>
                              <Badge variant="outline" className={`text-[10px] ${sig?.student?.signature ? 'text-emerald-700 border-emerald-300' : 'text-slate-400'}`}>
                                {sig?.student?.signature ? 'Student Signed' : 'No Student Sig'}
                              </Badge>
                            </div>
                            <div>
                              <Badge variant="outline" className={`text-[10px] ${sig?.warden?.signature ? 'text-blue-700 border-blue-300' : 'text-slate-400'}`}>
                                {sig?.warden?.signature ? 'Warden Signed' : 'Pending Warden Sig'}
                              </Badge>
                            </div>
                          </td>
                          <td className="p-3">
                            <Badge className={`text-[10px] ${isOverdue ? 'bg-rose-100 text-rose-800' : st === 'Returned' ? 'bg-slate-100 text-slate-700' : st === 'Exited' ? 'bg-amber-100 text-amber-800' : st === 'Approved' ? 'bg-emerald-100 text-emerald-800' : st === 'Rejected' ? 'bg-rose-100 text-rose-700' : 'bg-blue-100 text-blue-800'}`}>
                              {isOverdue ? 'Overdue Return' : st}
                            </Badge>
                          </td>
                          <td className="p-3 text-right">
                            <div className="flex justify-end flex-wrap gap-1">
                              {canAct && st === 'Pending' && (
                                <>
                                  <Button size="sm" onClick={() => { setApproveTarget(p); setApproveSig(null); }} className="h-7 px-2 text-[11px] bg-emerald-600 hover:bg-emerald-700 text-white">
                                    <PenTool className="w-3 h-3 mr-1" /> Sign &amp; Approve
                                  </Button>
                                  <Button size="sm" variant="outline" onClick={() => handleUpdateStatus(p.id, 'Rejected')} className="h-7 px-2 text-[11px]">
                                    Reject
                                  </Button>
                                </>
                              )}
                              {canAct && st === 'Approved' && (
                                <Button size="sm" onClick={() => handleUpdateStatus(p.id, 'Exited')} className="h-7 px-2 text-[11px] bg-amber-600 hover:bg-amber-700 text-white">
                                  <LogOut className="w-3 h-3 mr-1" /> Log Exit
                                </Button>
                              )}
                              {canAct && st === 'Exited' && (
                                <Button size="sm" onClick={() => { setReturnTarget(p); setReturnNotes(''); setReturnSig(null); }} className="h-7 px-2 text-[11px] bg-emerald-600 hover:bg-emerald-700 text-white">
                                  <LogIn className="w-3 h-3 mr-1" /> Verify Return
                                </Button>
                              )}
                              {canDownload && (
                                <Button size="sm" variant="outline" onClick={() => downloadOutpassPdf({ ...p, signatures: sig })} className="h-7 px-2 text-[11px]">
                                  <Download className="w-3 h-3 mr-1" /> PDF
                                </Button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Modules 2 & 3: Rooms & Bed Allotment / Transfer / Vacate */}
        <TabsContent value="rooms" className="mt-4">
          <HostelRoomsPanel canManage={canAct} onChanged={loadData} />
        </TabsContent>

        {/* Module 4: Hostellers Directory & Student-Hostel Mapping */}
        <TabsContent value="hostellers" className="mt-4">
          <Card className="bg-white border-slate-200/80 shadow-2xs">
            <CardHeader className="pb-3 border-b flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <CardTitle className="text-base font-bold">Student–Hostel Mapping Directory ({filteredHostellers.length})</CardTitle>
                <CardDescription className="text-xs">Active hostellers mapped to blocks, rooms, and annual fees</CardDescription>
              </div>
              <Input value={searchQuery} onChange={e => setSearchQuery(e.target.value)} placeholder="Search hosteller, ID, room..." className="h-8 text-xs sm:w-64" />
            </CardHeader>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b text-slate-500 uppercase text-[10px] font-bold">
                    <tr>
                      <th className="p-3">Student ID</th>
                      <th className="p-3">Student Name</th>
                      <th className="p-3">Department / Class</th>
                      <th className="p-3">Block &amp; Room</th>
                      <th className="p-3">Type</th>
                      <th className="p-3">Annual Fee</th>
                      <th className="p-3">Allotted Since</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {filteredHostellers.map(h => (
                      <tr key={h.allotment_id} className="hover:bg-slate-50/70">
                        <td className="p-3 font-mono font-semibold">{h.roll_number}</td>
                        <td className="p-3 font-semibold text-slate-900">{h.student_name}</td>
                        <td className="p-3 text-slate-600">{h.department || h.class_name || 'Student'}</td>
                        <td className="p-3 font-medium">{h.block} · Room {h.room} (Fl {h.floor})</td>
                        <td className="p-3">{h.room_type}</td>
                        <td className="p-3 font-mono">₹{h.annual_fee.toLocaleString('en-IN')}</td>
                        <td className="p-3 text-slate-500">{h.since ? new Date(h.since).toLocaleDateString() : '-'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Module 7: Daily Hostel Attendance */}
        <TabsContent value="attendance" className="mt-4">
          <Card className="bg-white border-slate-200/80 shadow-2xs">
            <CardHeader className="pb-3 border-b flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <CardTitle className="text-base font-bold flex items-center gap-2"><ClipboardCheck className="w-4 h-4 text-primary" /> Daily Hostel Roll Call</CardTitle>
                <CardDescription className="text-xs">Students on active gate exit are automatically flagged as On Out-Pass</CardDescription>
              </div>
              <div className="flex items-center gap-2">
                <Input type="date" value={attendanceDate} onChange={e => setAttendanceDate(e.target.value)} className="h-8 text-xs w-40" />
                {canAct && (
                  <Button size="sm" onClick={handleSaveAttendance} disabled={savingAttendance} className="h-8 text-xs">
                    {savingAttendance ? 'Saving...' : 'Save Roll Call'}
                  </Button>
                )}
              </div>
            </CardHeader>
            <CardContent className="p-4 space-y-2">
              {hostellers.length === 0 ? (
                <p className="text-xs text-muted-foreground text-center py-6">No hostellers allotted yet.</p>
              ) : hostellers.map(h => {
                const st = attendanceMap[h.student_id] || 'Present';
                return (
                  <div key={h.student_id} className="flex flex-wrap items-center justify-between gap-2 p-2.5 border rounded-lg text-xs">
                    <div>
                      <span className="font-semibold">{h.student_name}</span>
                      <span className="text-slate-500 ml-2 font-mono">{h.roll_number}</span>
                      <span className="text-slate-500 ml-2">• {h.block} Room {h.room}</span>
                    </div>
                    <div className="flex gap-1">
                      {(['Present', 'Absent', 'On Out-Pass'] as const).map(opt => (
                        <Button
                          key={opt}
                          type="button"
                          size="sm"
                          variant={st === opt ? 'default' : 'outline'}
                          disabled={!canAct}
                          onClick={() => setAttendanceMap(prev => ({ ...prev, [h.student_id]: opt }))}
                          className="h-7 px-2.5 text-[11px]"
                        >
                          {opt}
                        </Button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Module 8: Mess & Dining Schedule */}
        <TabsContent value="mess" className="mt-4">
          <Card className="bg-white border-slate-200/80 shadow-2xs">
            <CardHeader className="pb-3 border-b flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-base font-bold flex items-center gap-2"><Utensils className="w-4 h-4 text-primary" /> Mess &amp; Dining Schedule</CardTitle>
                <CardDescription className="text-xs">Published timings &amp; menu are visible to all hostellers in the Student Portal</CardDescription>
              </div>
              {canAct && (
                <Button size="sm" onClick={handleSaveMess} disabled={savingMess} className="h-8 text-xs">
                  {savingMess ? 'Saving...' : 'Publish Mess Schedule'}
                </Button>
              )}
            </CardHeader>
            <CardContent className="p-4 grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              {(['breakfast', 'lunch', 'snacks', 'dinner'] as const).map(meal => (
                <div key={meal} className="border rounded-xl p-3 space-y-2">
                  <div className="font-bold uppercase tracking-wider text-slate-700">{meal}</div>
                  <div className="space-y-1">
                    <label className="text-slate-500">Timing</label>
                    <Input
                      value={messConfig.timings[meal] || ''}
                      onChange={e => setMessConfig(prev => ({ ...prev, timings: { ...prev.timings, [meal]: e.target.value } }))}
                      className="h-8 text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-slate-500">Menu Items</label>
                    <Input
                      value={messConfig.menu[meal] || ''}
                      onChange={e => setMessConfig(prev => ({ ...prev, menu: { ...prev.menu, [meal]: e.target.value } }))}
                      className="h-8 text-xs"
                    />
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Module 9: Hostel Maintenance & Complaints */}
        <TabsContent value="maintenance" className="mt-4">
          <Card className="bg-white border-slate-200/80 shadow-2xs">
            <CardHeader className="pb-3 border-b flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-base font-bold flex items-center gap-2"><Wrench className="w-4 h-4 text-primary" /> Hostel Maintenance &amp; Complaints ({tickets.length})</CardTitle>
                <CardDescription className="text-xs">Room maintenance tickets submitted by students and hostel staff</CardDescription>
              </div>
              {canAct && (
                <Button size="sm" onClick={() => setNewTicketOpen(true)} className="h-8 text-xs">
                  <Plus className="w-3.5 h-3.5 mr-1" /> Log Maintenance
                </Button>
              )}
            </CardHeader>
            <CardContent className="p-4 space-y-3">
              {tickets.length === 0 ? (
                <p className="text-xs text-muted-foreground text-center py-6">No maintenance tickets logged.</p>
              ) : tickets.map(t => {
                const currentStatus = ticketStatuses[t.id] || t.status || 'Open';
                const currentReply = ticketReplies[t.id] ?? t.resolution_note ?? '';
                return (
                  <div key={t.id} className="border rounded-xl p-3 space-y-2 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-bold">{t.category}</span> • <span className="text-slate-600">{t.block_room}</span>
                        <span className="text-slate-400 ml-2">by {t.student_name}</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Badge variant="outline" className="text-[10px]">{t.priority}</Badge>
                        <Badge variant={t.status === 'Resolved' ? 'secondary' : 'default'} className="text-[10px]">{t.status}</Badge>
                      </div>
                    </div>
                    <p className="text-slate-700">{t.description}</p>
                    {t.resolution_note && (
                      <div className="p-2 rounded bg-emerald-50 border border-emerald-200 text-emerald-900">
                        <span className="font-semibold">Warden Reply: </span>{t.resolution_note}
                      </div>
                    )}
                    {canAct && (
                      <div className="pt-2 border-t space-y-2">
                        <Textarea
                          rows={2}
                          placeholder="Write reply to student..."
                          value={currentReply}
                          onChange={e => setTicketReplies(prev => ({ ...prev, [t.id]: e.target.value }))}
                          className="text-xs"
                        />
                        <div className="flex items-center justify-between gap-2">
                          <select
                            value={currentStatus}
                            onChange={e => setTicketStatuses(prev => ({ ...prev, [t.id]: e.target.value }))}
                            className="h-8 px-2 border rounded-md bg-white text-xs"
                          >
                            <option value="Open">Open</option>
                            <option value="In Progress">In Progress</option>
                            <option value="Resolved">Resolved</option>
                          </select>
                          <Button size="sm" disabled={savingTicketId === t.id} onClick={() => handleUpdateTicket(t.id)} className="h-7 text-[11px] bg-emerald-600 text-white">
                            {savingTicketId === t.id ? 'Saving...' : 'Save Reply & Status'}
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Module 10: Hostel Fees & Analytics */}
        <TabsContent value="analytics" className="mt-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Card className="bg-white border-slate-200/80 shadow-2xs">
              <CardHeader className="pb-2 flex flex-row items-center justify-between">
                <div>
                  <CardTitle className="text-base font-bold flex items-center gap-2"><IndianRupee className="w-4 h-4 text-primary" /> Hostel Fee Summary</CardTitle>
                  <CardDescription className="text-xs">Projected annual hostel fee revenue from allotted beds</CardDescription>
                </div>
                <Button size="sm" variant="outline" onClick={exportCsv} className="h-8 text-xs">
                  <Download className="w-3.5 h-3.5 mr-1" /> Export CSV
                </Button>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                <div className="p-3 rounded-xl bg-slate-50 border">
                  <p className="text-slate-500">Total Projected Annual Hostel Fee</p>
                  <p className="text-2xl font-black text-slate-900">₹{totalAnnualRevenue.toLocaleString('en-IN')}</p>
                </div>
                {rooms.map(r => (
                  <div key={r.id} className="flex justify-between py-1.5 border-b last:border-0">
                    <span>{r.block_name} · Room {r.room_number} ({(r as any).current_occupancy ?? 0}/{r.capacity})</span>
                    <span className="font-mono font-semibold">₹{(Number(r.annual_fee || 0) * Number((r as any).current_occupancy ?? 0)).toLocaleString('en-IN')}</span>
                  </div>
                ))}
              </CardContent>
            </Card>

            <Card className="bg-white border-slate-200/80 shadow-2xs">
              <CardHeader className="pb-2">
                <CardTitle className="text-base font-bold flex items-center gap-2"><BarChart3 className="w-4 h-4 text-primary" /> Out-Pass &amp; Occupancy Analytics</CardTitle>
                <CardDescription className="text-xs">Live operational breakdown from hostel database</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2 text-xs">
                <div className="flex justify-between py-1.5 border-b"><span>Pending Approval</span><span className="font-bold">{pendingCount}</span></div>
                <div className="flex justify-between py-1.5 border-b"><span>Approved (At Hostel)</span><span className="font-bold">{outPasses.filter(p => p.warden_status === 'Approved').length}</span></div>
                <div className="flex justify-between py-1.5 border-b"><span>Currently Outside Campus</span><span className="font-bold text-amber-700">{outsideCount}</span></div>
                <div className="flex justify-between py-1.5 border-b"><span>Overdue Returns</span><span className="font-bold text-rose-600">{overdueReturnsCount}</span></div>
                <div className="flex justify-between py-1.5 border-b"><span>Completed &amp; Returned</span><span className="font-bold text-emerald-700">{outPasses.filter(p => p.warden_status === 'Returned').length}</span></div>
                <div className="flex justify-between py-1.5"><span>Open / Active Complaints</span><span className="font-bold text-slate-800">{tickets.filter(t => t.status !== 'Resolved').length} / {tickets.length}</span></div>
              </CardContent>
            </Card>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mt-4">
            <Card className="bg-white border-slate-200/80 shadow-2xs">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-bold">Block-wise Bed Capacity vs Occupancy</CardTitle>
                <CardDescription className="text-xs">Real-time room capacity and allotted students</CardDescription>
              </CardHeader>
              <CardContent className="h-60">
                {blockOccupancyChart.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-xs text-muted-foreground">No hostel rooms configured.</div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={blockOccupancyChart}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="block" tick={{ fontSize: 11 }} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Bar dataKey="capacity" fill="#94a3b8" name="Total Capacity" />
                      <Bar dataKey="occupied" fill="#1D61E7" name="Occupied Beds" />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </CardContent>
            </Card>

            <Card className="bg-white border-slate-200/80 shadow-2xs">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-bold">Out-Pass Status Distribution</CardTitle>
                <CardDescription className="text-xs">Live breakdown of all hostel out-pass requests</CardDescription>
              </CardHeader>
              <CardContent className="h-60">
                {outpassStatusChart.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-xs text-muted-foreground">No out-pass records yet.</div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={outpassStatusChart}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        outerRadius={75}
                        label={({ name, value }) => `${name} (${value})`}
                      >
                        {outpassStatusChart.map((entry, idx) => (
                          <Cell key={idx} fill={entry.color} />
                        ))}
                      </Pie>
                      <Tooltip />
                    </PieChart>
                  </ResponsiveContainer>
                )}
              </CardContent>
            </Card>
          </div>
        </TabsContent>
      </Tabs>

      {/* Issue Digital Out-Pass Modal (with Student-Hostel Auto-Mapping & Warden Signature) */}
      <Dialog open={passModalOpen} onOpenChange={setPassModalOpen}>
        <DialogContent className="max-w-md bg-white p-6 rounded-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center space-x-2">
              <Building className="w-4 h-4 text-primary" />
              <span>Issue Hostel Gate Out-Pass</span>
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreatePass} className="space-y-3 pt-2 text-xs">
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="font-semibold text-slate-700">Student ID *</label>
                <Input
                  required
                  placeholder="e.g. 001, STU-2026-001"
                  value={formData.student_id_input}
                  onChange={(e) => handleStudentIdLookup(e.target.value)}
                  className="h-8 text-xs font-mono"
                />
              </div>
              <div className="space-y-1">
                <label className="font-semibold text-slate-700">Student Name *</label>
                <Input
                  required
                  value={formData.student_name}
                  onChange={(e) => setFormData({ ...formData, student_name: e.target.value })}
                  className="h-8 text-xs"
                />
              </div>
            </div>

            {matchedHosteller && (
              <div className="p-2 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 text-[11px]">
                Mapped Hosteller: <strong>{matchedHosteller.student_name}</strong> • {matchedHosteller.block} Room {matchedHosteller.room}
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="font-semibold text-slate-700">Hostel Block *</label>
                <Input
                  required
                  placeholder="Block A"
                  value={formData.hostel_block}
                  onChange={(e) => setFormData({ ...formData, hostel_block: e.target.value })}
                  className="h-8 text-xs"
                />
              </div>
              <div className="space-y-1">
                <label className="font-semibold text-slate-700">Room Number *</label>
                <Input
                  required
                  value={formData.room_number}
                  onChange={(e) => setFormData({ ...formData, room_number: e.target.value })}
                  className="h-8 text-xs font-mono"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="font-semibold text-slate-700">Destination Location *</label>
              <Input required value={formData.destination} onChange={(e) => setFormData({ ...formData, destination: e.target.value })} className="h-8 text-xs" />
            </div>
            <div className="space-y-1">
              <label className="font-semibold text-slate-700">Reason / Purpose *</label>
              <Input required value={formData.purpose} onChange={(e) => setFormData({ ...formData, purpose: e.target.value })} className="h-8 text-xs" />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="font-semibold text-slate-700">Departure Time</label>
                <Input type="datetime-local" required value={formData.out_time} onChange={(e) => setFormData({ ...formData, out_time: e.target.value })} className="h-8 text-xs" />
              </div>
              <div className="space-y-1">
                <label className="font-semibold text-slate-700">Expected Return</label>
                <Input type="datetime-local" required value={formData.expected_in_time} onChange={(e) => setFormData({ ...formData, expected_in_time: e.target.value })} className="h-8 text-xs" />
              </div>
            </div>
            <div className="space-y-1">
              <label className="font-semibold text-slate-700">Parent / Guardian Phone *</label>
              <Input required value={formData.parent_phone} onChange={(e) => setFormData({ ...formData, parent_phone: e.target.value })} className="h-8 text-xs" />
            </div>
            <label className="flex items-center space-x-2 pt-1 cursor-pointer">
              <input type="checkbox" checked={formData.parent_consent_verified} onChange={(e) => setFormData({ ...formData, parent_consent_verified: e.target.checked })} />
              <span className="font-medium text-slate-700">Parent Consent Verified</span>
            </label>

            <SignaturePad label="Warden Authorization Signature" required onChange={setWardenIssueSig} height={95} />

            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setPassModalOpen(false)} className="h-8 text-xs">Cancel</Button>
              <Button type="submit" size="sm" disabled={submitting || !wardenIssueSig} className="h-8 text-xs bg-[#1D61E7] text-white">
                {submitting ? 'Issuing...' : 'Authorize & Issue'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Warden Approval + Digital Signature Modal */}
      <Dialog open={!!approveTarget} onOpenChange={(o) => { if (!o) { setApproveTarget(null); setApproveSig(null); } }}>
        <DialogContent className="max-w-md bg-white p-6 rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">Approve &amp; Sign Out-Pass</DialogTitle>
          </DialogHeader>
          {approveTarget && (
            <form onSubmit={handleApproveWithSignature} className="space-y-3 text-xs">
              <div className="p-3 rounded-lg bg-slate-50 border space-y-1">
                <p className="font-semibold">{approveTarget.student_name} ({approveTarget.roll_number})</p>
                <p className="text-slate-600">{approveTarget.room_details} → {approveTarget.destination_address}</p>
                <p className="text-slate-500">Purpose: {approveTarget.purpose}</p>
              </div>
              {signatures[approveTarget.id]?.student?.signature && (
                <div className="space-y-1">
                  <p className="font-semibold text-slate-700">Student Digital Signature (Verified)</p>
                  <img src={signatures[approveTarget.id].student?.signature} alt="Student Signature" className="h-16 border rounded bg-white p-1" />
                </div>
              )}
              <SignaturePad label="Mandatory Warden Digital Signature" required onChange={setApproveSig} height={105} />
              <DialogFooter>
                <Button type="button" variant="outline" size="sm" onClick={() => setApproveTarget(null)}>Cancel</Button>
                <Button type="submit" size="sm" disabled={approving || !approveSig} className="bg-emerald-600 text-white">
                  {approving ? 'Approving...' : 'Approve & Sign'}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* Return Verification Modal */}
      <Dialog open={!!returnTarget} onOpenChange={(o) => { if (!o) { setReturnTarget(null); setReturnSig(null); } }}>
        <DialogContent className="max-w-md bg-white p-6 rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">Verify Student Return</DialogTitle>
          </DialogHeader>
          {returnTarget && (
            <form onSubmit={handleVerifyReturn} className="space-y-3 text-xs">
              <div className="p-3 rounded-lg bg-slate-50 border space-y-1">
                <p className="font-semibold">{returnTarget.student_name} ({returnTarget.roll_number})</p>
                <p className="text-slate-600">Expected Return: {new Date(returnTarget.expected_return_time).toLocaleString()}</p>
                {new Date() > new Date(returnTarget.expected_return_time) ? (
                  <Badge variant="destructive" className="text-[10px]">Late Return</Badge>
                ) : (
                  <Badge className="bg-emerald-100 text-emerald-800 text-[10px]">On Time</Badge>
                )}
              </div>
              <div className="space-y-1">
                <label className="font-semibold">Return Verification Remarks</label>
                <Textarea rows={2} value={returnNotes} onChange={e => setReturnNotes(e.target.value)} placeholder="Condition / Gate check remarks..." />
              </div>
              <SignaturePad label="Warden / Gate Return Verification Signature" onChange={setReturnSig} height={95} />
              <DialogFooter>
                <Button type="button" variant="outline" size="sm" onClick={() => setReturnTarget(null)}>Cancel</Button>
                <Button type="submit" size="sm" disabled={returning} className="bg-emerald-600 text-white">
                  {returning ? 'Verifying...' : 'Confirm Return'}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* New Maintenance Ticket Modal */}
      <Dialog open={newTicketOpen} onOpenChange={setNewTicketOpen}>
        <DialogContent className="max-w-md bg-white p-6 rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">Log Hostel Maintenance</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreateTicket} className="space-y-3 text-xs">
            <div className="space-y-1">
              <label className="font-semibold">Block &amp; Room *</label>
              <Input required value={newTicket.block_room} onChange={e => setNewTicket({ ...newTicket, block_room: e.target.value })} placeholder="Block A - Room 1" />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="font-semibold">Category</label>
                <select value={newTicket.category} onChange={e => setNewTicket({ ...newTicket, category: e.target.value })} className="w-full h-8 px-2 border rounded-md bg-white">
                  <option value="Electrical">Electrical</option>
                  <option value="Plumbing">Plumbing</option>
                  <option value="Furniture">Furniture</option>
                  <option value="Cleaning">Cleaning</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="font-semibold">Priority</label>
                <select value={newTicket.priority} onChange={e => setNewTicket({ ...newTicket, priority: e.target.value })} className="w-full h-8 px-2 border rounded-md bg-white">
                  <option value="Low">Low</option>
                  <option value="Medium">Medium</option>
                  <option value="High">High</option>
                </select>
              </div>
            </div>
            <div className="space-y-1">
              <label className="font-semibold">Description *</label>
              <Textarea required rows={3} value={newTicket.description} onChange={e => setNewTicket({ ...newTicket, description: e.target.value })} />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" size="sm" onClick={() => setNewTicketOpen(false)}>Cancel</Button>
              <Button type="submit" size="sm">Create Ticket</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
