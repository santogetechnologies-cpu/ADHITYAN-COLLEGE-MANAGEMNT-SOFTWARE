import { useEffect, useRef } from 'react';
import { supabase } from '@/services/supabase/client';
import { getFreshAccessToken } from '@/lib/sessionToken';
import { RealtimePostgresChangesPayload } from '@supabase/supabase-js';

export interface RealtimeSubscriptionOptions<T extends { [key: string]: any }> {
  table: string;
  schema?: string;
  filter?: string;
  event?: 'INSERT' | 'UPDATE' | 'DELETE' | '*';
  enabled?: boolean;
  onInsert?: (payload: RealtimePostgresChangesPayload<T>) => void;
  onUpdate?: (payload: RealtimePostgresChangesPayload<T>) => void;
  onDelete?: (payload: RealtimePostgresChangesPayload<T>) => void;
  onChange?: (payload: RealtimePostgresChangesPayload<T>) => void;
  onReconnect?: () => void;
}

/**
 * Robust Supabase Realtime Postgres Changes Hook
 * - Prevents duplicate channels and memory leaks
 * - Stable ref-based callbacks so parent re-renders don't cause teardown/reconnect churn
 * - Automatic reconnection handling & authoritative re-sync
 */
export function useRealtimeSubscription<T extends { [key: string]: any }>(
  tableOrOptions: string | RealtimeSubscriptionOptions<T>,
  legacyOnInsert?: (payload: RealtimePostgresChangesPayload<T>) => void,
  legacyOnUpdate?: (payload: RealtimePostgresChangesPayload<T>) => void,
  legacyOnDelete?: (payload: RealtimePostgresChangesPayload<T>) => void,
  legacyFilter?: string
) {
  // Normalize options to support both object syntax and legacy positional parameters
  const options: RealtimeSubscriptionOptions<T> = typeof tableOrOptions === 'string'
    ? {
        table: tableOrOptions,
        filter: legacyFilter,
        onInsert: legacyOnInsert,
        onUpdate: legacyOnUpdate,
        onDelete: legacyOnDelete,
      }
    : tableOrOptions;

  const {
    table,
    schema = 'public',
    filter,
    event = '*',
    enabled = true,
    onInsert,
    onUpdate,
    onDelete,
    onChange,
    onReconnect,
  } = options;

  // Keep references to latest callbacks to avoid re-subscribing on every callback definition change
  const onInsertRef = useRef(onInsert);
  const onUpdateRef = useRef(onUpdate);
  const onDeleteRef = useRef(onDelete);
  const onChangeRef = useRef(onChange);
  const onReconnectRef = useRef(onReconnect);

  useEffect(() => {
    onInsertRef.current = onInsert;
    onUpdateRef.current = onUpdate;
    onDeleteRef.current = onDelete;
    onChangeRef.current = onChange;
    onReconnectRef.current = onReconnect;
  });

/** Global switch: auto-refresh via realtime subscriptions is turned off across all sections; users refresh manually via Refresh buttons. */
const AUTO_REFRESH_ENABLED = false;

  useEffect(() => {
    if (!AUTO_REFRESH_ENABLED || !enabled || !table) return;
    if (typeof (supabase as any)?.channel !== 'function') return;

    let hasInitiallySubscribed = false;
    let isDisposed = false;
    let changeTimer: ReturnType<typeof setTimeout> | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let subscribeTimer: ReturnType<typeof setTimeout> | null = null;
    let lastReconnectRun = 0;
    let retryAttempt = 0;
    const baseChannelPrefix = `realtime-${table}-${filter ? filter.replace(/[^a-zA-Z0-9]/g, '_') : 'all'}`;

    let channel: ReturnType<typeof supabase.channel> | null = null;

    const scheduleRetry = (delayMs?: number) => {
      if (isDisposed || retryTimer) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      const waitMs = delayMs ?? Math.min(30_000, 1_500 * Math.pow(2, retryAttempt));
      retryAttempt = Math.min(retryAttempt + 1, 5);
      retryTimer = setTimeout(() => {
        retryTimer = null;
        if (!isDisposed) void connect();
      }, waitMs);
    };

    const connect = async () => {
      if (isDisposed) return;
      const token = await getFreshAccessToken().catch(() => null);
      if (isDisposed) return;
      if (!token) {
        scheduleRetry(5_000);
        return;
      }

      if (channel) {
        const oldChannel = channel;
        channel = null;
        void supabase.removeChannel(oldChannel);
      }

      try {
        supabase.realtime.setAuth(token);
      } catch {
        // ignore if realtime client setAuth is unavailable
      }

      const channelName = `${baseChannelPrefix}-${Math.random().toString(36).substring(2, 7)}`;
      const nextChannel = supabase.channel(channelName);
      channel = nextChannel;

      nextChannel
        .on(
          'postgres_changes',
          {
            event,
            schema,
            table,
            filter,
          },
          (payload: RealtimePostgresChangesPayload<T>) => {
            if (onChangeRef.current) {
              if (changeTimer) clearTimeout(changeTimer);
              const cb = onChangeRef.current;
              changeTimer = setTimeout(() => {
                cb(payload);
              }, 150);
            }
            if (payload.eventType === 'INSERT' && onInsertRef.current) {
              onInsertRef.current(payload);
            } else if (payload.eventType === 'UPDATE' && onUpdateRef.current) {
              onUpdateRef.current(payload);
            } else if (payload.eventType === 'DELETE' && onDeleteRef.current) {
              onDeleteRef.current(payload);
            }
          }
        )
        .subscribe((status, err) => {
          if (isDisposed || channel !== nextChannel) return;
          if (err) {
            const msg = String((err as any)?.message || err);
            if (msg.includes('InvalidJWTToken') || msg.includes('Token has expired')) {
              void getFreshAccessToken().then((fresh) => {
                if (fresh && !isDisposed) {
                  try {
                    supabase.realtime.setAuth(fresh);
                  } catch { /* ignored */ }
                  scheduleRetry(500);
                } else if (!fresh && !isDisposed && channel === nextChannel) {
                  void supabase.removeChannel(nextChannel);
                  channel = null;
                }
              });
              return;
            }
            if (import.meta.env.DEV) {
              console.warn(`[Realtime ${table}] subscription notice:`, msg);
            }
          }
          if (status === 'SUBSCRIBED') {
            retryAttempt = 0;
            if (hasInitiallySubscribed && onReconnectRef.current) {
              const now = Date.now();
              if (now - lastReconnectRun < 5_000) return;
              if (reconnectTimer) clearTimeout(reconnectTimer);
              const cb = onReconnectRef.current;
              reconnectTimer = setTimeout(() => {
                lastReconnectRun = Date.now();
                void getFreshAccessToken().then((fresh) => {
                  if (fresh && !isDisposed) cb();
                });
              }, 300);
            }
            hasInitiallySubscribed = true;
          } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
            scheduleRetry();
          }
        });
    };

    const handleOnline = () => {
      if (isDisposed) return;
      retryAttempt = 0;
      if (retryTimer) {
        clearTimeout(retryTimer);
        retryTimer = null;
      }
      void connect();
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('online', handleOnline);
    }

    // Defer subscription slightly so React StrictMode double-mount cleanup cancels before WebSocket handshake (prevents 1006)
    subscribeTimer = setTimeout(() => {
      void connect();
    }, 50);

    return () => {
      isDisposed = true;
      if (typeof window !== 'undefined') {
        window.removeEventListener('online', handleOnline);
      }
      if (subscribeTimer) clearTimeout(subscribeTimer);
      if (changeTimer) clearTimeout(changeTimer);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (retryTimer) clearTimeout(retryTimer);
      if (channel) {
        void supabase.removeChannel(channel);
      }
    };
  }, [table, schema, filter, event, enabled]);
}
