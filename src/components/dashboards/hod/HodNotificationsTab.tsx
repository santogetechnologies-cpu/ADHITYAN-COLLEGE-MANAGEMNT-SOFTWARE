import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Bell, CheckCheck } from 'lucide-react';

interface HodNotificationsTabProps {
  notifications: any[];
  onMarkRead: (id?: string, markAll?: boolean) => Promise<void>;
}

export function HodNotificationsTab({ notifications, onMarkRead }: HodNotificationsTabProps) {
  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <Card>
      <CardHeader className="pb-3 flex flex-row items-center justify-between">
        <div>
          <CardTitle className="text-lg font-bold flex items-center gap-2">
            <Bell className="w-5 h-5 text-teal-700" />
            Notifications ({unreadCount} unread)
          </CardTitle>
          <CardDescription className="text-xs">
            Leave alerts, department updates, and institutional notices
          </CardDescription>
        </div>
        {unreadCount > 0 && (
          <Button size="sm" variant="outline" className="text-xs" onClick={() => onMarkRead(undefined, true)}>
            <CheckCheck className="w-3.5 h-3.5 mr-1.5" /> Mark All Read
          </Button>
        )}
      </CardHeader>
      <CardContent className="space-y-2.5">
        {notifications.length === 0 ? (
          <p className="text-center py-10 text-sm text-muted-foreground">No notifications yet.</p>
        ) : (
          notifications.map((n) => (
            <div
              key={n.id}
              className={`p-3 rounded-lg border flex items-start justify-between gap-3 ${
                n.read ? 'bg-white' : 'bg-teal-50/60 border-teal-200'
              }`}
            >
              <div>
                <div className="flex items-center gap-2">
                  <p className="text-sm font-semibold text-slate-900">{n.title}</p>
                  {!n.read && <Badge className="bg-teal-700 text-white text-[10px]">New</Badge>}
                </div>
                <p className="text-xs text-slate-600 mt-1">{n.message}</p>
                <p className="text-[10px] text-slate-400 mt-1">
                  {n.created_at ? new Date(n.created_at).toLocaleString() : ''}
                </p>
              </div>
              {!n.read && (
                <Button size="sm" variant="ghost" className="text-xs shrink-0" onClick={() => onMarkRead(n.id, false)}>
                  Mark Read
                </Button>
              )}
            </div>
          ))
        )}
      </CardContent>
    </Card>
  );
}
