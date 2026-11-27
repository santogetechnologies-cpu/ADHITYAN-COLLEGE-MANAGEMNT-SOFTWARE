import React, { useState, useEffect, useCallback } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Building, ClipboardCheck, FileText, Wrench, Bell, Download, Loader2, Clock, CheckCircle2 } from 'lucide-react';
import { db } from '@/services/supabase/database';
import { useRealtimeSubscription } from '@/hooks/useRealtimeSubscription';
import { LinkedChildItem } from '@/components/parent/ParentChildSwitcher';
import { downloadOutpassPdf, OutpassSignatureMeta } from '@/utils/outpassPdfGenerator';

interface ParentHostelViewProps {
  linkedChildren: LinkedChildItem[];
  parentId?: string;
}

interface ChildHostelBundle {
  studentId: string;
  studentName: string;
  studentCode: string;
  allotment: any | null;
  room: any | null;
  outPasses: any[];
  attendance: Array<{ date: string; status: string }>;
  complaints: any[];
}

export const ParentHostelView: React.FC<ParentHostelViewProps> = ({ linkedChildren, parentId }) => {
  const [loading, setLoading] = useState(true);
  const [bundles, setBundles] = useState<ChildHostelBundle[]>([]);
  const [signatures, setSignatures] = useState<Record<string, OutpassSignatureMeta>>({});
  const [hostelNotifs, setHostelNotifs] = useState<any[]>([]);
  const [messConfig, setMessConfig] = useState<{ timings?: Record<string, string> }>({});

  const loadAll = useCallback(async () => {
    if (!linkedChildren || linkedChildren.length === 0) {
      setBundles([]);
      setLoading(false);
      return;
    }
    try {
      const [maintSaved, mess, notifs] = await Promise.all([
        db.getHostelSetting<{ tickets: any[] }>('hostel_maintenance_tickets', { tickets: [] }),
        db.getHostelSetting('hostel_mess_config', {}),
        parentId ? db.getNotifications(parentId) : Promise.resolve([]),
      ]);

      setMessConfig(mess || {});
      setHostelNotifs(
        (notifs || []).filter((n: any) =>
          `${n.title} ${n.message}`.toLowerCase().includes('hostel') ||
          `${n.title} ${n.message}`.toLowerCase().includes('out-pass')
        )
      );

      const allTickets = maintSaved?.tickets || [];
      const allPassIds: string[] = [];

      const perChild = await Promise.all(
        linkedChildren.map(async (item) => {
          const sid = item.student.id;
          const [allotInfo, passes, att] = await Promise.all([
            db.getStudentHostelAllotment(sid),
            db.getHostelOutPasses(sid),
            db.getStudentHostelAttendance(sid),
          ]);
          (passes || []).forEach((p: any) => allPassIds.push(p.id));
          return {
            studentId: sid,
            studentName: item.student.name,
            studentCode: (item.student as any).student_id || item.student.roll_number || '—',
            allotment: allotInfo?.allotment || null,
            room: allotInfo?.room || null,
            outPasses: passes || [],
            attendance: att || [],
            complaints: allTickets.filter((t: any) => t.student_id === sid),
          };
        })
      );

      setBundles(perChild);
      if (allPassIds.length > 0) {
        const sigs = await db.getOutpassSignatures(allPassIds);
        setSignatures(sigs);
      }
    } catch (err) {
      console.warn('ParentHostelView load error:', err);
    } finally {
      setLoading(false);
    }
  }, [linkedChildren, parentId]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useRealtimeSubscription({ table: 'hostel_allotments', onChange: loadAll, onReconnect: loadAll });
  useRealtimeSubscription({ table: 'hostel_out_passes', onChange: loadAll, onReconnect: loadAll });
  useRealtimeSubscription({ table: 'notifications', onChange: loadAll, onReconnect: loadAll });
  useRealtimeSubscription({ table: 'app_settings', onChange: loadAll, onReconnect: loadAll });

  if (loading) {
    return (
      <div className="flex justify-center py-12">
        <Loader2 className="w-6 h-6 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Hostel Notifications & Mess Timings */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base flex items-center gap-2"><Bell className="w-4 h-4 text-primary" /> Hostel Alerts &amp; Notifications ({hostelNotifs.length})</CardTitle>
            <CardDescription>Real-time out-pass &amp; complaint updates for your ward(s)</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-xs max-h-48 overflow-y-auto">
            {hostelNotifs.length === 0 ? (
              <p className="text-muted-foreground py-3 text-center">No hostel notifications yet.</p>
            ) : hostelNotifs.map((n: any) => (
              <div key={n.id} className="p-2.5 border rounded-lg">
                <div className="font-semibold">{n.title}</div>
                <div className="text-muted-foreground">{n.message}</div>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base flex items-center gap-2"><Clock className="w-4 h-4 text-primary" /> Hostel Mess Timings</CardTitle>
            <CardDescription>Published dining schedule</CardDescription>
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
              <p className="text-muted-foreground py-3 text-center">Mess schedule not published yet.</p>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Separate Hostel Section Per Linked Student */}
      {bundles.map((b) => (
        <Card key={b.studentId} className="border-slate-200/90 shadow-xs">
          <CardHeader className="pb-3 border-b bg-slate-50/70">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <Building className="w-5 h-5 text-[#1D61E7]" />
                <div>
                  <CardTitle className="text-base font-bold">{b.studentName}</CardTitle>
                  <CardDescription className="text-xs font-mono">Student ID: {b.studentCode}</CardDescription>
                </div>
              </div>
              {b.room ? (
                <Badge className="bg-emerald-100 text-emerald-800 border-emerald-200">
                  {b.room.block_name} • Room {b.room.room_number}
                </Badge>
              ) : (
                <Badge variant="outline">No Hostel Allotment</Badge>
              )}
            </div>
          </CardHeader>
          <CardContent className="p-4 space-y-5">
            {/* Room Allocation Details */}
            {b.room ? (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs p-3 rounded-xl bg-slate-50 border">
                <div><span className="text-muted-foreground">Hostel Block</span><p className="font-semibold">{b.room.block_name}</p></div>
                <div><span className="text-muted-foreground">Room &amp; Floor</span><p className="font-semibold">Room {b.room.room_number} (Floor {b.room.floor_number})</p></div>
                <div><span className="text-muted-foreground">Room Type &amp; Fee</span><p className="font-semibold">{b.room.room_type} • ₹{Number(b.room.annual_fee || 0).toLocaleString('en-IN')}/yr</p></div>
                <div><span className="text-muted-foreground">Allotted Date</span><p className="font-semibold">{b.allotment?.allotted_on ? new Date(b.allotment.allotted_on).toLocaleDateString() : 'Active'}</p></div>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">This student does not have an active hostel room allocation.</p>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              {/* Out-Pass Status & Return */}
              <div className="space-y-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5 text-primary" /> Out-Pass Applications ({b.outPasses.length})
                </h4>
                {b.outPasses.length === 0 ? (
                  <p className="text-xs text-muted-foreground border rounded-lg p-3 text-center">No out-pass requests.</p>
                ) : (
                  <div className="space-y-2 max-h-60 overflow-y-auto">
                    {b.outPasses.map((p: any) => {
                      const sig = signatures[p.id];
                      const canPdf = ['Approved', 'Exited', 'Returned'].includes(p.warden_status);
                      return (
                        <div key={p.id} className="border rounded-lg p-2.5 text-xs space-y-1">
                          <div className="flex items-center justify-between gap-1">
                            <span className="font-semibold truncate">{p.destination_address}</span>
                            <Badge variant={p.warden_status === 'Rejected' ? 'destructive' : p.warden_status === 'Returned' || p.warden_status === 'Approved' ? 'default' : 'secondary'} className="text-[10px]">
                              {p.warden_status}
                            </Badge>
                          </div>
                          <p className="text-muted-foreground">{p.purpose}</p>
                          <p className="text-[11px] text-muted-foreground">
                            Out: {new Date(p.departure_time).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })}
                          </p>
                          {p.actual_return_time && (
                            <p className="text-[11px] text-emerald-700 flex items-center gap-1">
                              <CheckCircle2 className="w-3 h-3" /> Returned: {new Date(p.actual_return_time).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })}
                            </p>
                          )}
                          {canPdf && (
                            <Button size="sm" variant="outline" className="h-6 text-[10px] mt-1" onClick={() => downloadOutpassPdf({ ...p, signatures: sig })}>
                              <Download className="w-3 h-3 mr-1" /> PDF
                            </Button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Hostel Attendance */}
              <div className="space-y-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                  <ClipboardCheck className="w-3.5 h-3.5 text-primary" /> Hostel Attendance ({b.attendance.length})
                </h4>
                {b.attendance.length === 0 ? (
                  <p className="text-xs text-muted-foreground border rounded-lg p-3 text-center">No roll-call records yet.</p>
                ) : (
                  <div className="space-y-1.5 max-h-60 overflow-y-auto">
                    {b.attendance.map((att) => (
                      <div key={att.date} className="flex items-center justify-between px-2.5 py-1.5 border rounded-lg text-xs">
                        <span className="font-mono">{att.date}</span>
                        <Badge variant={att.status === 'Present' ? 'default' : att.status === 'Absent' ? 'destructive' : 'secondary'} className="text-[10px]">
                          {att.status}
                        </Badge>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Hostel Complaints & Warden Replies */}
              <div className="space-y-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                  <Wrench className="w-3.5 h-3.5 text-primary" /> Hostel Complaints ({b.complaints.length})
                </h4>
                {b.complaints.length === 0 ? (
                  <p className="text-xs text-muted-foreground border rounded-lg p-3 text-center">No hostel complaints submitted.</p>
                ) : (
                  <div className="space-y-2 max-h-60 overflow-y-auto">
                    {b.complaints.map((t: any) => (
                      <div key={t.id} className="border rounded-lg p-2.5 text-xs space-y-1">
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-semibold">{t.category}</span>
                          <Badge variant={t.status === 'Resolved' ? 'secondary' : 'default'} className="text-[10px]">{t.status}</Badge>
                        </div>
                        <p className="text-muted-foreground">{t.description}</p>
                        {t.resolution_note && (
                          <div className="p-1.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-900">
                            <strong>Warden Reply:</strong> {t.resolution_note}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
};
