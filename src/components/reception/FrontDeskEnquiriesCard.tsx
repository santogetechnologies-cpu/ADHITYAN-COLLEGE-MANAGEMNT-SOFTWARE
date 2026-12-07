import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { db } from '@/services/supabase/database';
import type { ReceptionEnquiry } from '@/types/database.types';
import { CheckCircle, Clock, MessageSquare, Phone } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';

interface FrontDeskEnquiriesCardProps {
  enquiries: ReceptionEnquiry[];
  onRefresh: () => void;
}

/** Real-time Front-Desk Enquiries feed shared by Admin and Principal/Dean dashboards. */
export function FrontDeskEnquiriesCard({ enquiries, onRefresh }: FrontDeskEnquiriesCardProps) {
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const handleStatusChange = async (id: string, status: ReceptionEnquiry['status']) => {
    setUpdatingId(id);
    try {
      const ok = await db.updateReceptionEnquiryStatus(id, status);
      if (ok) {
        toast.success(`Enquiry marked ${status.replace('_', ' ')}`);
        onRefresh();
      }
    } catch (err: any) {
      toast.error(err?.message || 'Failed to update enquiry status');
    } finally {
      setUpdatingId(null);
    }
  };

  const pendingCount = enquiries.filter((e) => e.status === 'pending').length;

  return (
    <Card className="border-slate-200/80 shadow-xs bg-white/80 backdrop-blur-sm">
      <CardHeader className="pb-3 flex flex-row items-center justify-between gap-2">
        <div>
          <CardTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
            <MessageSquare className="w-4 h-4 text-indigo-600" />
            Front-Desk Reception Enquiries
            {pendingCount > 0 && (
              <Badge variant="destructive" className="text-[10px]">
                {pendingCount} Pending
              </Badge>
            )}
          </CardTitle>
          <CardDescription className="text-xs">
            Live enquiries logged at the Reception Desk for Admin &amp; Dean review.
          </CardDescription>
        </div>
      </CardHeader>
      <CardContent>
        {enquiries.length === 0 ? (
          <div className="py-6 text-center text-xs text-slate-500">
            No front-desk enquiries logged yet.
          </div>
        ) : (
          <div className="space-y-2.5 max-h-80 overflow-y-auto">
            {enquiries.slice(0, 12).map((enq) => (
              <div
                key={enq.id}
                className="rounded-xl border border-slate-200/70 bg-white p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-bold text-slate-900">{enq.enquiry_code}</span>
                    <Badge variant="outline" className="text-[10px]">{enq.type}</Badge>
                    <Badge
                      variant={
                        enq.priority === 'high'
                          ? 'destructive'
                          : enq.priority === 'medium'
                          ? 'secondary'
                          : 'outline'
                      }
                      className="text-[10px] uppercase"
                    >
                      {enq.priority}
                    </Badge>
                    <Badge
                      variant={enq.status === 'resolved' ? 'default' : 'outline'}
                      className="text-[10px]"
                    >
                      {enq.status.replace('_', ' ')}
                    </Badge>
                  </div>
                  <div className="font-semibold text-slate-800">
                    {enq.parent_name} • <span className="text-slate-500 font-normal">{enq.grade}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
                    <span className="flex items-center gap-1">
                      <Phone className="w-3 h-3" /> {enq.phone}
                    </span>
                    {enq.notes && <span className="italic truncate max-w-md">{enq.notes}</span>}
                  </div>
                </div>
                {enq.status !== 'resolved' && (
                  <div className="flex items-center gap-1.5 shrink-0">
                    {enq.status === 'pending' && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-[11px]"
                        disabled={updatingId === enq.id}
                        onClick={() => void handleStatusChange(enq.id, 'in_progress')}
                      >
                        <Clock className="w-3 h-3 mr-1" />
                        In Progress
                      </Button>
                    )}
                    <Button
                      size="sm"
                      className="h-7 text-[11px] bg-emerald-600 hover:bg-emerald-700 text-white"
                      disabled={updatingId === enq.id}
                      onClick={() => void handleStatusChange(enq.id, 'resolved')}
                    >
                      <CheckCircle className="w-3 h-3 mr-1" />
                      Resolve
                    </Button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
