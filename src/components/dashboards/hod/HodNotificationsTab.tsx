import { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import { Bell, CheckCheck, Loader2, Reply, Send, X } from 'lucide-react';

interface HodNotificationsTabProps {
  notifications: any[];
  onMarkRead: (id?: string, markAll?: boolean) => Promise<void>;
  onReply?: (notificationId: string, replyText: string) => Promise<void>;
}

export function HodNotificationsTab({ notifications, onMarkRead, onReply }: HodNotificationsTabProps) {
  const [replyingId, setReplyingId] = useState<string | null>(null);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [sentReplies, setSentReplies] = useState<Record<string, string>>({});
  const [sendingId, setSendingId] = useState<string | null>(null);

  const isNotifRead = (n: any) => Boolean(n.is_read ?? n.read);
  const unreadCount = notifications.filter((n) => !isNotifRead(n)).length;

  const handleSendReply = async (id: string) => {
    const text = (replyDrafts[id] || '').trim();
    if (!text || !onReply) return;
    setSendingId(id);
    try {
      await onReply(id, text);
      setSentReplies((prev) => ({ ...prev, [id]: text }));
      setReplyDrafts((prev) => ({ ...prev, [id]: '' }));
      setReplyingId(null);
    } finally {
      setSendingId(null);
    }
  };

  return (
    <Card>
      <CardHeader className="pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <CardTitle className="text-lg font-bold flex items-center gap-2">
            <Bell className="w-5 h-5 text-teal-700" />
            Notifications ({unreadCount} unread)
          </CardTitle>
          <CardDescription className="text-xs">
            Leave alerts, department updates, and institutional notices — reply directly to messages
          </CardDescription>
        </div>
        {unreadCount > 0 && (
          <Button size="sm" variant="outline" className="text-xs shrink-0" onClick={() => void onMarkRead(undefined, true)}>
            <CheckCheck className="w-3.5 h-3.5 mr-1.5" /> Mark All Read
          </Button>
        )}
      </CardHeader>
      <CardContent className="space-y-2.5">
        {notifications.length === 0 ? (
          <p className="text-center py-10 text-sm text-muted-foreground">No notifications yet.</p>
        ) : (
          notifications.map((n) => {
            const read = isNotifRead(n);
            const isReplying = replyingId === n.id;
            const sentText = sentReplies[n.id];
            return (
              <div
                key={n.id}
                className={`p-3 rounded-lg border space-y-2.5 ${
                  read ? 'bg-white' : 'bg-teal-50/60 border-teal-200'
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-semibold text-slate-900">{n.title}</p>
                      {!read && <Badge className="bg-teal-700 text-white text-[10px]">New</Badge>}
                    </div>
                    <p className="text-xs text-slate-600 mt-1 whitespace-pre-wrap">{n.message}</p>
                    <p className="text-[10px] text-slate-400 mt-1">
                      {n.created_at ? new Date(n.created_at).toLocaleString() : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {onReply && (
                      <Button
                        size="sm"
                        variant={isReplying ? 'secondary' : 'outline'}
                        className="h-7 text-xs px-2.5"
                        onClick={() => setReplyingId(isReplying ? null : n.id)}
                      >
                        {isReplying ? (
                          <><X className="w-3 h-3 mr-1" /> Cancel</>
                        ) : (
                          <><Reply className="w-3 h-3 mr-1" /> Reply</>
                        )}
                      </Button>
                    )}
                    {!read && (
                      <Button size="sm" variant="ghost" className="h-7 text-xs px-2.5" onClick={() => void onMarkRead(n.id, false)}>
                        Mark Read
                      </Button>
                    )}
                  </div>
                </div>

                {sentText && (
                  <div className="rounded-md bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs text-emerald-900">
                    <p className="font-semibold text-[11px] text-emerald-700">Your reply sent:</p>
                    <p className="mt-0.5 whitespace-pre-wrap">{sentText}</p>
                  </div>
                )}

                {isReplying && onReply && (
                  <div className="pt-2 border-t space-y-2">
                    <Textarea
                      value={replyDrafts[n.id] || ''}
                      onChange={(e) => setReplyDrafts((prev) => ({ ...prev, [n.id]: e.target.value }))}
                      placeholder="Write your reply message..."
                      rows={2}
                      className="text-xs bg-white"
                    />
                    <div className="flex justify-end">
                      <Button
                        size="sm"
                        className="h-8 text-xs"
                        disabled={sendingId === n.id || !(replyDrafts[n.id] || '').trim()}
                        onClick={() => void handleSendReply(n.id)}
                      >
                        {sendingId === n.id ? (
                          <><Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" /> Sending...</>
                        ) : (
                          <><Send className="w-3.5 h-3.5 mr-1.5" /> Send Reply</>
                        )}
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </CardContent>
    </Card>
  );
}
