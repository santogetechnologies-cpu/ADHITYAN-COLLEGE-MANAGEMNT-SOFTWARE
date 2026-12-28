import { useCallback, useEffect, useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { AlertTriangle, Clock, Loader2, Paperclip, RefreshCw, Search } from 'lucide-react';
import { db } from '@/services/supabase/database';
import { useRealtimeSubscription } from '@/hooks/useRealtimeSubscription';

interface AdminStudentConcern {
  id: string;
  concern_type?: string;
  priority?: string;
  subject: string;
  description: string;
  attachments?: string[];
  created_by_name?: string;
  created_at?: string;
}

export function StudentAdminConcernsTab() {
  const [concerns, setConcerns] = useState<AdminStudentConcern[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  const loadConcerns = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await db.listAdminStudentConcerns();
      setConcerns(Array.isArray(res?.concerns) ? res.concerns : []);
    } catch (err: any) {
      setError(err?.message || 'Unable to load admin concern notices.');
      setConcerns([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadConcerns();
  }, [loadConcerns]);

  useRealtimeSubscription({
    table: 'app_settings',
    onChange: loadConcerns,
    onReconnect: loadConcerns,
  });

  const filtered = concerns.filter((c) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return `${c.subject || ''} ${c.description || ''} ${c.concern_type || ''} ${c.created_by_name || ''}`
      .toLowerCase()
      .includes(q);
  });

  const getPriorityBadge = (priority?: string) => {
    switch (String(priority || '').toLowerCase()) {
      case 'critical':
      case 'high':
        return <Badge variant="destructive" className="text-[10px] capitalize">{priority}</Badge>;
      case 'medium':
        return <Badge variant="secondary" className="text-[10px] capitalize">{priority}</Badge>;
      default:
        return <Badge variant="outline" className="text-[10px] capitalize">{priority || 'low'}</Badge>;
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-5 border border-border rounded-xl">
        <div className="flex items-center gap-2.5">
          <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
          <div>
            <h2 className="text-xl font-bold text-foreground">Admin Concerns</h2>
            <p className="text-xs text-muted-foreground">
              Official concern messages and notices sent to all students by college administration
            </p>
          </div>
        </div>
        <Button variant="outline" size="sm" onClick={() => void loadConcerns()} disabled={loading} className="h-8 w-fit">
          <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </Button>
      </div>

      <Card className="bg-white border-border shadow-xs">
        <CardHeader className="pb-3 border-b border-border space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base font-bold text-foreground">
                Student Concern Notices ({filtered.length})
              </CardTitle>
              <CardDescription className="text-xs">
                All messages published from the Admin Student Concerns Desk
              </CardDescription>
            </div>
          </div>
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search subject, category, or message..."
              className="pl-8 h-9 text-xs bg-white"
            />
          </div>
        </CardHeader>

        <CardContent className="p-4 sm:p-6">
          {loading ? (
            <div className="flex flex-col items-center justify-center py-12 gap-2">
              <Loader2 className="w-6 h-6 animate-spin text-primary" />
              <p className="text-xs text-muted-foreground">Loading admin concern notices...</p>
            </div>
          ) : error ? (
            <div className="p-4 rounded-lg border border-rose-200 bg-rose-50 text-rose-800 text-xs space-y-2">
              <p className="font-semibold">Unable to load notices</p>
              <p>{error}</p>
              <Button size="sm" variant="outline" onClick={() => void loadConcerns()}>Retry</Button>
            </div>
          ) : filtered.length === 0 ? (
            <div className="text-center py-12 space-y-2">
              <AlertTriangle className="w-10 h-10 mx-auto text-muted-foreground/30" />
              <h4 className="text-sm font-semibold text-foreground">No Admin Concern Messages Yet</h4>
              <p className="text-xs text-muted-foreground max-w-sm mx-auto">
                Messages sent to students by college administration from the Student Concerns Desk will appear here.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {filtered.map((c) => (
                <div key={c.id} className="p-4 border border-border rounded-xl bg-white space-y-2.5 hover:border-primary/40 transition-colors">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2 border-b border-border pb-2.5">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="secondary" className="text-[10px] capitalize">
                          {c.concern_type || 'General'}
                        </Badge>
                        {getPriorityBadge(c.priority)}
                      </div>
                      <h4 className="font-bold text-sm text-foreground pt-0.5">{c.subject}</h4>
                    </div>
                    <div className="text-[11px] text-muted-foreground flex items-center gap-1 shrink-0">
                      <Clock className="w-3.5 h-3.5" />
                      <span>{c.created_at ? new Date(c.created_at).toLocaleString() : '—'}</span>
                    </div>
                  </div>

                  <p className="text-xs text-foreground/85 leading-relaxed whitespace-pre-wrap">{c.description}</p>

                  {Array.isArray(c.attachments) && c.attachments.length > 0 && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {c.attachments.map((url, idx) => (
                        <a
                          key={idx}
                          href={url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] text-primary hover:underline bg-muted/50 px-2.5 py-1 rounded-md"
                        >
                          <Paperclip className="w-3 h-3" /> Attachment {idx + 1}
                        </a>
                      ))}
                    </div>
                  )}

                  <div className="pt-1 border-t border-border/60 text-[11px] text-muted-foreground">
                    Sent by <span className="font-medium text-foreground/80">{c.created_by_name || 'Administration'}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
