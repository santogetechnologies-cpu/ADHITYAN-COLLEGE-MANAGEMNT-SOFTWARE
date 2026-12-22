import { useCallback, useEffect, useMemo, useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Bell, Calendar, CheckCheck, ExternalLink, Loader2, Megaphone, Paperclip, Search, User } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { db } from '@/services/supabase/database';
import { useRealtimeSubscription } from '@/hooks/useRealtimeSubscription';
import { formatBroadcastAudienceLabel, matchesBroadcastAudience, normalizeBroadcastAudience } from '@/lib/broadcastAudience';
import type { InstitutionalBroadcast } from '@/types/database.types';

interface PortalAnnouncementsSectionProps {
  viewerRole: 'student' | 'parent' | 'teacher';
  title?: string;
  subtitle?: string;
}

function getAttachments(row: any): Array<{ label: string; url: string }> {
  const list: Array<{ label: string; url: string }> = [];
  if (typeof row?.attachment_url === 'string' && row.attachment_url.trim()) {
    list.push({ label: row.attachment_name || 'Attachment', url: row.attachment_url.trim() });
  }
  if (Array.isArray(row?.attachments)) {
    row.attachments.forEach((att: any, idx: number) => {
      if (typeof att === 'string' && att.trim()) {
        list.push({ label: `Attachment ${idx + 1}`, url: att.trim() });
      } else if (att && typeof att.url === 'string' && att.url.trim()) {
        list.push({ label: String(att.name || att.label || `Attachment ${idx + 1}`), url: att.url.trim() });
      }
    });
  }
  return list;
}

export function PortalAnnouncementsSection({
  viewerRole,
  title = 'Announcements',
  subtitle,
}: PortalAnnouncementsSectionProps) {
  const { user } = useAuth();
  const [items, setItems] = useState<InstitutionalBroadcast[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'unread'>('all');
  const [selected, setSelected] = useState<InstitutionalBroadcast | null>(null);

  const readStorageKey = user?.id ? `adhityan_read_announcements_${user.id}` : null;
  const [readIds, setReadIds] = useState<Set<string>>(() => {
    if (!readStorageKey || typeof sessionStorage === 'undefined') return new Set();
    try {
      const raw = sessionStorage.getItem(readStorageKey);
      const parsed = raw ? JSON.parse(raw) : [];
      return new Set(Array.isArray(parsed) ? parsed : []);
    } catch {
      return new Set();
    }
  });

  const persistReadIds = useCallback(
    (next: Set<string>) => {
      setReadIds(next);
      if (!readStorageKey || typeof sessionStorage === 'undefined') return;
      try {
        sessionStorage.setItem(readStorageKey, JSON.stringify(Array.from(next)));
      } catch {
        // Ignore storage errors
      }
    },
    [readStorageKey]
  );

  const loadAnnouncements = useCallback(async () => {
    try {
      const [broadcastData, calendarEvents] = await Promise.all([
        db.getInstitutionalBroadcasts(viewerRole),
        db.getCalendarEvents().catch(() => []),
      ]);

      const mappedEvents: InstitutionalBroadcast[] = (calendarEvents || [])
        .filter((evt) => matchesBroadcastAudience(evt.target_audience, viewerRole))
        .map((evt) => {
          const details = [
            evt.description?.trim(),
            evt.date ? `Date: ${evt.date}${evt.time ? ` • ${evt.time}` : ''}` : '',
            evt.location ? `Venue: ${evt.location}` : '',
          ]
            .filter(Boolean)
            .join('\n');
          return {
            id: `event_${evt.id}`,
            title: evt.title,
            message: details || 'Institutional campus event scheduled.',
            category: 'Circular',
            priority: evt.priority === 'high' ? 'High' : 'Normal',
            target_audience: normalizeBroadcastAudience(evt.target_audience),
            author_name: 'Principal',
            published_at: evt.created_at || evt.date,
            created_at: evt.created_at || evt.date,
          };
        });

      const merged = [...(broadcastData || []), ...mappedEvents]
        .filter((b) => matchesBroadcastAudience(b.target_audience, viewerRole))
        .sort((a, b) =>
          String(b.published_at || b.created_at || '').localeCompare(
            String(a.published_at || a.created_at || '')
          )
        );
      setItems(merged);
    } catch (err) {
      console.warn('Failed to load announcements:', err);
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [viewerRole]);

  useEffect(() => {
    void loadAnnouncements();
  }, [loadAnnouncements]);

  useRealtimeSubscription({
    table: 'institutional_broadcasts',
    onChange: loadAnnouncements,
    onReconnect: loadAnnouncements,
  });

  useRealtimeSubscription({
    table: 'calendar_events',
    onChange: loadAnnouncements,
    onReconnect: loadAnnouncements,
  });

  const unreadCount = useMemo(
    () => items.filter((b) => !readIds.has(b.id)).length,
    [items, readIds]
  );

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((b) => {
      if (statusFilter === 'unread' && readIds.has(b.id)) return false;
      if (!q) return true;
      return (
        String(b.title || '').toLowerCase().includes(q) ||
        String(b.message || '').toLowerCase().includes(q) ||
        String(b.category || '').toLowerCase().includes(q) ||
        String(b.author_name || '').toLowerCase().includes(q)
      );
    });
  }, [items, search, statusFilter, readIds]);

  const handleOpenAnnouncement = (b: InstitutionalBroadcast) => {
    setSelected(b);
    if (!readIds.has(b.id)) {
      const next = new Set(readIds);
      next.add(b.id);
      persistReadIds(next);
    }
  };

  const handleMarkAllRead = () => {
    const next = new Set(readIds);
    items.forEach((b) => next.add(b.id));
    persistReadIds(next);
  };

  const defaultSubtitle =
    viewerRole === 'student'
      ? 'Official Principal circulars and notices for Students & Campus.'
      : viewerRole === 'parent'
      ? 'Official Principal circulars and notices for Parents & Guardians.'
      : 'Official Principal circulars and notices for Teachers & Faculty.';

  return (
    <div className="space-y-4 w-full min-w-0">
      <Card className="border-slate-200/80 shadow-xs">
        <CardHeader className="pb-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0">
              <CardTitle className="text-lg sm:text-xl flex items-center gap-2">
                <Megaphone className="w-5 h-5 text-[#1D61E7] shrink-0" />
                <span>{title}</span>
                {unreadCount > 0 && (
                  <Badge className="bg-[#1D61E7] text-white text-[10px]">
                    {unreadCount} Unread
                  </Badge>
                )}
              </CardTitle>
              <CardDescription className="text-xs sm:text-sm mt-0.5">
                {subtitle || defaultSubtitle}
              </CardDescription>
            </div>

            {items.length > 0 && unreadCount > 0 && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleMarkAllRead}
                className="h-8 text-xs self-start sm:self-auto shrink-0"
              >
                <CheckCheck className="w-3.5 h-3.5 mr-1.5" />
                Mark All Read
              </Button>
            )}
          </div>

          <div className="flex flex-col sm:flex-row gap-2 pt-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <Input
                id={`announcements-search-${viewerRole}`}
                name={`announcements-search-${viewerRole}`}
                aria-label="Search announcements"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by title, message, category..."
                className="pl-9 h-9 text-xs"
              />
            </div>
            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                size="sm"
                variant={statusFilter === 'all' ? 'default' : 'outline'}
                onClick={() => setStatusFilter('all')}
                className="h-9 text-xs"
              >
                All ({items.length})
              </Button>
              <Button
                type="button"
                size="sm"
                variant={statusFilter === 'unread' ? 'default' : 'outline'}
                onClick={() => setStatusFilter('unread')}
                className="h-9 text-xs"
              >
                Unread ({unreadCount})
              </Button>
            </div>
          </div>
        </CardHeader>

        <CardContent>
          {loading ? (
            <div className="flex items-center justify-center py-12 text-xs text-muted-foreground gap-2">
              <Loader2 className="w-4 h-4 animate-spin" /> Loading announcements...
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/50 p-8 text-center">
              <Bell className="w-9 h-9 mx-auto text-slate-400 mb-2" />
              <p className="text-sm font-semibold text-slate-800">
                {statusFilter === 'unread' ? 'No unread announcements' : 'No announcements available'}
              </p>
              <p className="text-xs text-slate-500 mt-1">
                {search.trim()
                  ? 'Try adjusting your search keywords.'
                  : 'Official announcements published by the Principal for your portal will appear here.'}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredItems.map((b) => {
                const isUnread = !readIds.has(b.id);
                const attachments = getAttachments(b);
                const priorityClass =
                  b.priority === 'Urgent'
                    ? 'bg-rose-50 text-rose-700 border-rose-200'
                    : b.priority === 'High'
                    ? 'bg-amber-50 text-amber-700 border-amber-200'
                    : 'bg-slate-50 text-slate-700 border-slate-200';

                return (
                  <div
                    key={b.id}
                    onClick={() => handleOpenAnnouncement(b)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        handleOpenAnnouncement(b);
                      }
                    }}
                    className={`w-full text-left rounded-xl border p-4 transition-all cursor-pointer hover:shadow-sm ${
                      isUnread
                        ? 'border-blue-200 bg-blue-50/35'
                        : 'border-slate-200 bg-white hover:bg-slate-50/60'
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                      <div className="space-y-1.5 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {isUnread && (
                            <span className="inline-block w-2 h-2 rounded-full bg-[#1D61E7] shrink-0" aria-label="Unread" />
                          )}
                          <h3 className="text-sm font-bold text-slate-900 break-words">{b.title}</h3>
                          <Badge variant="outline" className={`text-[10px] ${priorityClass}`}>
                            {b.priority || 'Normal'}
                          </Badge>
                          <Badge variant="secondary" className="text-[10px]">
                            {b.category || 'Circular'}
                          </Badge>
                          <Badge variant="outline" className="text-[10px] bg-blue-50 text-blue-700 border-blue-200">
                            {formatBroadcastAudienceLabel(b.target_audience)}
                          </Badge>
                        </div>

                        <p className="text-xs text-slate-600 line-clamp-2 break-words">{b.message}</p>

                        <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500 pt-0.5">
                          <span className="flex items-center gap-1">
                            <Calendar className="w-3 h-3" />
                            {new Date(b.published_at || b.created_at).toLocaleDateString()}
                          </span>
                          {b.author_name && (
                            <span className="flex items-center gap-1">
                              <User className="w-3 h-3" />
                              {b.author_name}
                            </span>
                          )}
                          {attachments.length > 0 && (
                            <span className="flex items-center gap-1 text-[#1D61E7] font-medium">
                              <Paperclip className="w-3 h-3" />
                              {attachments.length} Attachment{attachments.length > 1 ? 's' : ''}
                            </span>
                          )}
                        </div>
                      </div>

                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-7 text-xs text-[#1D61E7] self-start shrink-0"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleOpenAnnouncement(b);
                        }}
                      >
                        View Details
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={Boolean(selected)} onOpenChange={(open) => { if (!open) setSelected(null); }}>
        <DialogContent className="max-w-lg bg-white">
          {selected && (
            <>
              <DialogHeader>
                <div className="flex flex-wrap items-center gap-1.5 mb-1">
                  <Badge variant="outline" className="text-[10px]">
                    {selected.priority || 'Normal'}
                  </Badge>
                  <Badge variant="secondary" className="text-[10px]">
                    {selected.category || 'Circular'}
                  </Badge>
                  <Badge variant="outline" className="text-[10px] bg-blue-50 text-blue-700 border-blue-200">
                    {formatBroadcastAudienceLabel(selected.target_audience)}
                  </Badge>
                </div>
                <DialogTitle className="text-base font-bold text-slate-900 break-words">
                  {selected.title}
                </DialogTitle>
                <DialogDescription className="text-xs text-slate-500 flex flex-wrap items-center gap-3 pt-1">
                  <span className="flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5" />
                    {new Date(selected.published_at || selected.created_at).toLocaleString()}
                  </span>
                  {selected.author_name && (
                    <span className="flex items-center gap-1">
                      <User className="w-3.5 h-3.5" />
                      {selected.author_name}
                    </span>
                  )}
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-4 pt-2">
                <div className="rounded-lg border bg-slate-50/70 p-3.5 text-xs sm:text-sm text-slate-700 whitespace-pre-wrap break-words leading-relaxed">
                  {selected.message}
                </div>

                {getAttachments(selected).length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                      <Paperclip className="w-3.5 h-3.5" /> Attachments
                    </p>
                    <div className="space-y-1.5">
                      {getAttachments(selected).map((att, idx) => (
                        <a
                          key={idx}
                          href={att.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center justify-between rounded-lg border px-3 py-2 text-xs text-[#1D61E7] hover:bg-blue-50/50 transition-colors"
                        >
                          <span className="truncate">{att.label}</span>
                          <ExternalLink className="w-3.5 h-3.5 shrink-0 ml-2" />
                        </a>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
