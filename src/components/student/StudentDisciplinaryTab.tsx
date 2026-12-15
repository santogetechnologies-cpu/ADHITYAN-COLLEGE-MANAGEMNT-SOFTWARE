import { useCallback, useEffect, useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { AlertTriangle, CheckCircle2, Loader2, ShieldAlert } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { apiUrl } from '@/lib/apiBase';
import { useRealtimeSubscription } from '@/hooks/useRealtimeSubscription';

interface DisciplinaryRecord {
  id: string;
  incident_date: string;
  incident: string;
  severity: string;
  reported_by: string;
  status: string;
  action_taken: string | null;
  class_name: string;
}

export function StudentDisciplinaryTab({
  studentId,
  studentName,
}: {
  studentId?: string;
  studentName?: string;
}) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [incidents, setIncidents] = useState<DisciplinaryRecord[]>([]);

  const load = useCallback(async () => {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.access_token) {
        setError('Session expired. Please sign in again.');
        setLoading(false);
        return;
      }
      const res = await fetch(apiUrl('/api/admin/users'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          action: 'get_my_disciplinary_incidents',
          ...(studentId ? { studentId } : {}),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json?.error || 'Could not load disciplinary records.');
      }
      setIncidents(json?.incidents || []);
      setError(null);
    } catch (e: any) {
      setError(e?.message || 'Failed to load disciplinary records.');
    } finally {
      setLoading(false);
    }
  }, [studentId]);

  useEffect(() => {
    void load();
  }, [load]);

  useRealtimeSubscription({ table: 'disciplinary_incidents', onChange: load, onReconnect: load });

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16 text-muted-foreground">
        <Loader2 className="w-6 h-6 animate-spin mr-2" /> Loading disciplinary records...
      </div>
    );
  }

  return (
    <Card className="rounded-2xl">
      <CardHeader className="pb-3 border-b">
        <CardTitle className="text-base font-bold flex items-center gap-2 text-[#304B8E]">
          <ShieldAlert className="w-5 h-5 text-[#4688BD]" />
          Disciplinary Records{studentName ? ` — ${studentName}` : ''}
        </CardTitle>
        <CardDescription className="text-xs">
          Official read-only disciplinary log, review status, and actions taken
        </CardDescription>
      </CardHeader>
      <CardContent className="p-4">
        {error ? (
          <div className="flex items-center gap-2 text-sm text-destructive py-6 justify-center">
            <AlertTriangle className="w-4 h-4" /> {error}
          </div>
        ) : incidents.length === 0 ? (
          <div className="text-center py-10 space-y-2">
            <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto" />
            <div className="text-sm font-semibold text-slate-900">Clean Disciplinary Record</div>
            <p className="text-xs text-muted-foreground">No disciplinary incidents recorded.</p>
          </div>
        ) : (
          <div className="space-y-3">
            {incidents.map((inc) => (
              <div key={inc.id} className="p-4 rounded-xl border bg-slate-50/50 space-y-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-bold text-sm text-[#304B8E]">{inc.incident}</div>
                  <div className="flex items-center gap-2">
                    <Badge
                      variant={
                        inc.severity === 'Critical'
                          ? 'destructive'
                          : inc.severity === 'Major'
                            ? 'default'
                            : 'secondary'
                      }
                      className="text-[10px]"
                    >
                      {inc.severity}
                    </Badge>
                    <Badge variant={inc.status === 'Resolved' ? 'outline' : 'secondary'} className="text-[10px]">
                      {inc.status}
                    </Badge>
                  </div>
                </div>
                <div className="text-muted-foreground flex flex-wrap gap-4">
                  <span>Date: <b>{new Date(inc.incident_date).toLocaleDateString('en-IN')}</b></span>
                  <span>Reported By: <b>{inc.reported_by}</b></span>
                  <span>Class: <b>{inc.class_name}</b></span>
                </div>
                {inc.action_taken && (
                  <div className="p-2.5 rounded-lg bg-white border text-slate-800">
                    <span className="font-semibold">Action Taken:</span> {inc.action_taken}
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
