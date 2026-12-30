import { useCallback, useEffect, useState } from 'react';
import { Navigation } from '@/components/Navigation';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import { EmptyState } from '@/components/ui/empty-state';
import { useToast } from '@/hooks/use-toast';
import { History, Loader2, Megaphone, Plus, RefreshCw, Search, AlertCircle } from 'lucide-react';
import { campusOpsService } from '@/services/campusOpsService';
import { NotificationChannelsPanel } from '@/components/admin/NotificationChannelsPanel';

export default function Announcements() {
  const { toast } = useToast();
  const [list, setList] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const [historySearch, setHistorySearch] = useState('');
  const [f, setF] = useState({
    title: '',
    message: '',
    category: 'Circular',
    priority: 'Normal',
    audience: 'All',
    className: '',
    department: '',
  });
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await campusOpsService.announcements();
      setList(Array.isArray(data) ? data : []);
    } catch (e: any) {
      setLoadError(e?.message || 'Could not load published announcements.');
      setList([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const sel = 'w-full border rounded-md h-10 px-3 text-sm bg-white';

  const publish = async () => {
    setBusy(true);
    try {
      const r = await campusOpsService.announce(f);
      toast({
        title: 'Announcement published',
        description: r?.recipients
          ? `${r.recipients} people notified.`
          : 'Everyone in the chosen audience has been notified.',
      });
      setF({ ...f, title: '', message: '' });
      await load();
    } catch (e: any) {
      toast({
        title: 'Could not publish',
        description: e?.message || 'Failed to save announcement.',
        variant: 'destructive',
      });
    } finally {
      setBusy(false);
    }
  };

  const filteredList = list.filter((a) => {
    const q = historySearch.trim().toLowerCase();
    if (!q) return true;
    return (
      String(a.title || '').toLowerCase().includes(q) ||
      String(a.message || '').toLowerCase().includes(q) ||
      String(a.category || '').toLowerCase().includes(q) ||
      String(a.target_audience || '').toLowerCase().includes(q) ||
      String(a.target_department || '').toLowerCase().includes(q)
    );
  });

  return (
    <Navigation className="min-h-screen bg-transparent">
      <main className="w-full space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-[#0B2340] flex items-center gap-2">
              <Megaphone className="w-6 h-6 text-[#1E56A0]" /> Announcements
            </h1>
            <p className="text-sm text-muted-foreground mt-0.5">
              Publish a notice. It appears on the chosen people's dashboards and in their notification bell.
            </p>
          </div>
          <Button
            type="button"
            variant={showHistory ? 'default' : 'outline'}
            className="shrink-0 h-9 rounded-xl gap-2 font-semibold"
            onClick={() => {
              const next = !showHistory;
              setShowHistory(next);
              if (next) void load();
            }}
          >
            {showHistory ? (
              <>
                <Plus className="w-4 h-4" />
                New Announcement
              </>
            ) : (
              <>
                <History className="w-4 h-4" />
                Published History ({list.length})
              </>
            )}
          </Button>
        </div>

        {!showHistory ? (
          <>
            <Card className="rounded-2xl border border-[#7EB5E4]/40 bg-white/95 shadow-2xs">
              <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4">
                <div>
                  <CardTitle className="text-base text-[#0B2340]">New announcement</CardTitle>
                  <CardDescription>
                    Choose who should see it before publishing — it cannot be recalled from notification bells.
                  </CardDescription>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="shrink-0 rounded-xl gap-1.5"
                  onClick={() => {
                    setShowHistory(true);
                    void load();
                  }}
                >
                  <History className="w-3.5 h-3.5 text-[#1E56A0]" />
                  Published History ({list.length})
                </Button>
              </CardHeader>
              <CardContent className="grid gap-3 sm:grid-cols-3">
                <div className="sm:col-span-3">
                  <Label>Title</Label>
                  <Input
                    value={f.title}
                    onChange={(e) => setF({ ...f, title: e.target.value })}
                    maxLength={200}
                    placeholder="Enter announcement title..."
                  />
                </div>
                <div className="sm:col-span-3">
                  <Label>Message</Label>
                  <Textarea
                    value={f.message}
                    onChange={(e) => setF({ ...f, message: e.target.value })}
                    maxLength={2000}
                    placeholder="Write announcement details..."
                  />
                </div>
                <div>
                  <Label>Audience</Label>
                  <select className={sel} value={f.audience} onChange={(e) => setF({ ...f, audience: e.target.value })}>
                    {['All', 'Students', 'Faculty', 'Parents'].map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <Label>Category</Label>
                  <select className={sel} value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>
                    {['Circular', 'Exam', 'Holiday', 'Event', 'Emergency'].map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <Label>Priority</Label>
                  <select className={sel} value={f.priority} onChange={(e) => setF({ ...f, priority: e.target.value })}>
                    {['Normal', 'High', 'Urgent'].map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <Label>Only this class (optional)</Label>
                  <Input
                    value={f.className}
                    onChange={(e) => setF({ ...f, className: e.target.value })}
                    placeholder="e.g. BMLT-1"
                  />
                </div>
                <div>
                  <Label>Only this department (optional)</Label>
                  <Input
                    value={f.department}
                    onChange={(e) => setF({ ...f, department: e.target.value })}
                    placeholder="e.g. Radiology"
                  />
                </div>
                <p className="text-xs text-muted-foreground self-end">
                  Leave both empty to reach everyone in the audience.
                </p>
                <div className="sm:col-span-3 pt-1">
                  <Button
                    disabled={busy || f.title.trim().length < 3 || f.message.trim().length < 3}
                    onClick={publish}
                  >
                    {busy ? 'Publishing…' : 'Publish and notify'}
                  </Button>
                </div>
              </CardContent>
            </Card>
            <NotificationChannelsPanel />
          </>
        ) : (
          <Card className="rounded-2xl border border-[#7EB5E4]/40 bg-white/95 shadow-2xs">
            <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4">
              <div>
                <CardTitle className="text-base text-[#0B2340] flex items-center gap-2">
                  <History className="w-4 h-4 text-[#1E56A0]" />
                  Published History ({list.length})
                </CardTitle>
                <CardDescription>
                  All saved announcements broadcast across institutional portals
                </CardDescription>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative w-full sm:w-60">
                  <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={historySearch}
                    onChange={(e) => setHistorySearch(e.target.value)}
                    placeholder="Search history..."
                    className="h-9 pl-8 text-xs rounded-xl"
                  />
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-9 rounded-xl gap-1.5"
                  onClick={() => void load()}
                  disabled={loading}
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                  Refresh
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              {loadError && (
                <div className="mb-4 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{loadError}</span>
                </div>
              )}

              {loading ? (
                <div className="flex items-center justify-center py-12 text-sm text-muted-foreground gap-2">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Loading published announcements...
                </div>
              ) : filteredList.length === 0 ? (
                <EmptyState
                  title={historySearch.trim() ? 'No matching announcements' : 'No announcements yet'}
                  description={
                    historySearch.trim()
                      ? 'Try a different search keyword.'
                      : 'Publish your first announcement using the New Announcement button.'
                  }
                  size="sm"
                />
              ) : (
                <ul className="divide-y divide-[#E6F0FA]">
                  {filteredList.map((a) => (
                    <li key={a.id} className="py-4 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-[#0B2340]">
                        <span>{a.title}</span>
                        <Badge variant="outline" className="text-[10.5px] bg-[#E6F0FA]/60 border-[#7EB5E4]/60 text-[#0B2340]">
                          {a.target_audience}
                          {a.target_class ? ` · ${a.target_class}` : ''}
                          {a.target_department ? ` · ${a.target_department}` : ''}
                        </Badge>
                        {a.priority && a.priority !== 'Normal' && (
                          <Badge variant="outline" className="text-[10.5px] text-rose-700 border-rose-300 bg-rose-50">
                            {a.priority}
                          </Badge>
                        )}
                      </div>
                      <p className="text-sm text-slate-700 whitespace-pre-wrap">{a.message}</p>
                      <div className="text-xs text-muted-foreground">
                        {a.category}
                        {a.author_name ? ` · ${a.author_name}` : ''}
                        {a.published_at ? ` · ${new Date(a.published_at).toLocaleString()}` : ''}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        )}
      </main>
    </Navigation>
  );
}
