import { useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import { Clock, MessageSquare, Search, Send, Loader2 } from 'lucide-react';
import type { Concern } from '@/types/database.types';

interface HodHelpdeskTabProps {
  department: string;
  concerns: any[];
  onUpdateConcern: (concernId: string, status: Concern['status'], resolutionNotes?: string) => Promise<void>;
}

const STATUS_OPTIONS: Concern['status'][] = ['Pending', 'In Progress', 'Resolved', 'Dismissed'];

export function HodHelpdeskTab({ department, concerns, onUpdateConcern }: HodHelpdeskTabProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [statusDrafts, setStatusDrafts] = useState<Record<string, Concern['status']>>({});
  const [savingId, setSavingId] = useState<string | null>(null);

  const filtered = concerns.filter((c) => {
    if (statusFilter !== 'all' && c.status !== statusFilter) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    const hay = `${c.student_name || ''} ${c.student_code || ''} ${c.subject || ''} ${c.description || ''} ${c.concern_type || c.category || ''}`.toLowerCase();
    return hay.includes(q);
  });

  const handleSave = async (concern: any) => {
    const nextStatus = statusDrafts[concern.id] || concern.status || 'Pending';
    const notes = (replyDrafts[concern.id] ?? concern.resolution_notes ?? '').trim();
    setSavingId(concern.id);
    try {
      await onUpdateConcern(concern.id, nextStatus, notes || undefined);
    } finally {
      setSavingId(null);
    }
  };

  const getPriorityBadge = (p: string) => {
    switch (String(p || '').toLowerCase()) {
      case 'critical':
      case 'high':
        return <Badge variant="destructive" className="text-[10px] capitalize">{p}</Badge>;
      case 'medium':
        return <Badge variant="secondary" className="text-[10px] capitalize">{p}</Badge>;
      default:
        return <Badge variant="outline" className="text-[10px] capitalize">{p || 'low'}</Badge>;
    }
  };

  const getStatusBadge = (s: string) => {
    switch (s) {
      case 'Resolved':
        return <Badge className="bg-emerald-50 text-emerald-700 border-emerald-300 text-[10px]">Resolved</Badge>;
      case 'In Progress':
        return <Badge className="bg-blue-50 text-blue-700 border-blue-300 text-[10px]">In Progress</Badge>;
      case 'Dismissed':
        return <Badge variant="outline" className="text-slate-600 text-[10px]">Dismissed</Badge>;
      default:
        return <Badge variant="outline" className="bg-amber-50 text-amber-800 border-amber-300 text-[10px]">Pending</Badge>;
    }
  };

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <CardTitle className="text-lg font-bold flex items-center gap-2">
              <MessageSquare className="w-5 h-5 text-teal-700" />
              Student Helpdesk — {department}
            </CardTitle>
            <CardDescription className="text-xs">
              Helpdesk messages and concerns submitted strictly by students in your department
            </CardDescription>
          </div>
          <Badge variant="outline" className="text-xs w-fit">
            {concerns.filter((c) => c.status === 'Pending' || c.status === 'In Progress').length} Open / {concerns.length} Total
          </Badge>
        </div>

        <div className="flex flex-col sm:flex-row gap-2 pt-3">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search student name, ID, subject..."
              className="pl-8 h-9 text-xs"
            />
          </div>
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-full sm:w-44 h-9 text-xs">
              <SelectValue placeholder="Filter status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Statuses</SelectItem>
              {STATUS_OPTIONS.map((st) => (
                <SelectItem key={st} value={st}>{st}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {filtered.length === 0 ? (
          <div className="text-center py-12 text-sm text-muted-foreground border rounded-lg">
            <MessageSquare className="w-9 h-9 mx-auto mb-2 opacity-30" />
            No student helpdesk messages found for {department}.
          </div>
        ) : (
          filtered.map((c) => {
            const currentStatus = statusDrafts[c.id] || c.status || 'Pending';
            const currentReply = replyDrafts[c.id] ?? c.resolution_notes ?? '';
            return (
              <div key={c.id} className="border rounded-xl p-4 space-y-3 bg-white">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2 border-b pb-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant="outline" className="text-[10px] font-mono">
                        #{String(c.id).slice(0, 8).toUpperCase()}
                      </Badge>
                      <Badge variant="secondary" className="text-[10px]">
                        {c.concern_type || c.category || 'General'}
                      </Badge>
                      {getPriorityBadge(c.priority)}
                      {getStatusBadge(c.status)}
                    </div>
                    <h4 className="font-semibold text-sm text-slate-900 pt-0.5">{c.subject}</h4>
                    <p className="text-xs text-muted-foreground">
                      <span className="font-medium text-slate-700">{c.student_name}</span>
                      {c.student_code ? ` (${c.student_code})` : ''}
                      {c.class_name ? ` • ${c.class_name}` : ''}
                      {c.semester ? ` • Sem ${c.semester}` : ''}
                    </p>
                  </div>
                  <div className="text-[11px] text-muted-foreground flex items-center gap-1 shrink-0">
                    <Clock className="w-3.5 h-3.5" />
                    <span>{c.created_at ? new Date(c.created_at).toLocaleString() : '—'}</span>
                  </div>
                </div>

                <p className="text-xs text-slate-700 whitespace-pre-wrap leading-relaxed">{c.description}</p>

                <div className="pt-2 border-t space-y-2">
                  <Textarea
                    value={currentReply}
                    onChange={(e) => setReplyDrafts((prev) => ({ ...prev, [c.id]: e.target.value }))}
                    placeholder="Write your reply to this student..."
                    rows={2}
                    className="text-xs"
                  />
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <Select
                      value={currentStatus}
                      onValueChange={(v) => setStatusDrafts((prev) => ({ ...prev, [c.id]: v as Concern['status'] }))}
                    >
                      <SelectTrigger className="w-full sm:w-44 h-8 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {STATUS_OPTIONS.map((st) => (
                          <SelectItem key={st} value={st}>{st}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Button
                      size="sm"
                      className="h-8 text-xs"
                      disabled={savingId === c.id}
                      onClick={() => void handleSave(c)}
                    >
                      {savingId === c.id ? (
                        <><Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" /> Sending...</>
                      ) : (
                        <><Send className="w-3.5 h-3.5 mr-1.5" /> Save &amp; Send Reply</>
                      )}
                    </Button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </CardContent>
    </Card>
  );
}
