import { publishAppSettingIfAdmin } from '@/lib/appSettingsClient';
import { supabase } from '@/lib/supabase';

const sb = supabase as any;
const NOTIF_KEY = 'hr_staff_portal_notifications';
const LOCAL_NOTIF_KEY = 'adhityan_hr_staff_portal_notifications_v1';
const HISTORY_KEY = 'hr_payroll_audit_events';
const LOCAL_HISTORY_KEY = 'adhityan_hr_payroll_audit_events_v1';

export type StaffPortalNotificationType = 'salary_credited' | 'leave_decision' | 'bank_verified';

export interface StaffPortalNotification {
  id: string;
  userId: string;
  employeeCode?: string;
  type: StaffPortalNotificationType;
  title: string;
  message: string;
  amount?: number;
  monthYear?: string;
  reference?: string;
  read: boolean;
  createdAt: string;
}

export interface HRPayrollHistoryEvent {
  id: string;
  category: 'salary_setup' | 'bank_verification' | 'fund_request' | 'disbursement';
  employeeCode?: string;
  employeeName?: string;
  summary: string;
  actorEmail?: string;
  createdAt: string;
}

function readLocal<T>(key: string): T[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocal<T>(key: string, items: T[]): void {
  try {
    localStorage.setItem(key, JSON.stringify(items.slice(0, 400)));
  } catch {
    // ignore storage errors
  }
}

export const hrPayrollNotificationService = {
  async getNotificationsForUser(userId: string): Promise<StaffPortalNotification[]> {
    const local = readLocal<StaffPortalNotification>(LOCAL_NOTIF_KEY);
    let remote: StaffPortalNotification[] = [];
    try {
      const { data, error } = await sb
        .from('app_settings')
        .select('value')
        .eq('key', NOTIF_KEY)
        .maybeSingle();
      if (!error && data?.value) {
        const parsed = typeof data.value === 'string' ? JSON.parse(data.value) : data.value;
        if (Array.isArray(parsed?.items)) remote = parsed.items;
      }
    } catch {
      // ignore
    }

    const merged = new Map<string, StaffPortalNotification>();
    for (const n of [...remote, ...local]) merged.set(n.id, n);
    return Array.from(merged.values())
      .filter((n) => n.userId === userId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },

  /** Only dispatches salary_credited notifications for verified successful payouts. Never for failed/pending. */
  async sendSalaryCreditedNotification(params: {
    userId: string;
    employeeCode: string;
    amount: number;
    monthYear: string;
    reference: string;
    bankStatus: 'Verified' | 'Processing' | 'Queued' | 'Failed';
    isSimulation?: boolean;
  }): Promise<void> {
    if (params.bankStatus !== 'Verified' || !params.userId) {
      return;
    }
    await this.pushNotification({
      id: `sal-${params.monthYear}-${params.employeeCode}-${Date.now()}`,
      userId: params.userId,
      employeeCode: params.employeeCode,
      type: 'salary_credited',
      title: params.isSimulation ? `[TEST SIM] Salary Credited (${params.monthYear})` : `Salary Credited (${params.monthYear})`,
      message: `₹${Math.round(params.amount).toLocaleString('en-IN')} credited to your verified bank account. Ref: ${params.reference}`,
      amount: params.amount,
      monthYear: params.monthYear,
      reference: params.reference,
      read: false,
      createdAt: new Date().toISOString(),
    });
  },

  async pushNotification(notif: StaffPortalNotification): Promise<void> {
    const local = readLocal<StaffPortalNotification>(LOCAL_NOTIF_KEY);
    const next = [notif, ...local.filter((n) => n.id !== notif.id)];
    writeLocal(LOCAL_NOTIF_KEY, next);
    await publishAppSettingIfAdmin(NOTIF_KEY, { items: next }, 'Staff Portal Payroll & Leave Notifications');
  },

  async markAllRead(userId: string): Promise<void> {
    const local = readLocal<StaffPortalNotification>(LOCAL_NOTIF_KEY);
    const next = local.map((n) => (n.userId === userId ? { ...n, read: true } : n));
    writeLocal(LOCAL_NOTIF_KEY, next);
    await publishAppSettingIfAdmin(NOTIF_KEY, { items: next }, 'Staff Portal Payroll & Leave Notifications');
  },

  async recordHistoryEvent(event: Omit<HRPayrollHistoryEvent, 'id' | 'createdAt'>): Promise<void> {
    const local = readLocal<HRPayrollHistoryEvent>(LOCAL_HISTORY_KEY);
    const entry: HRPayrollHistoryEvent = {
      ...event,
      id: `hist-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      createdAt: new Date().toISOString(),
    };
    const next = [entry, ...local];
    writeLocal(LOCAL_HISTORY_KEY, next);
    await publishAppSettingIfAdmin(HISTORY_KEY, { events: next }, 'HR Payroll Setup & Bank Verification History');
  },

  async getHistoryEvents(): Promise<HRPayrollHistoryEvent[]> {
    const local = readLocal<HRPayrollHistoryEvent>(LOCAL_HISTORY_KEY);
    let remote: HRPayrollHistoryEvent[] = [];
    try {
      const { data, error } = await sb
        .from('app_settings')
        .select('value')
        .eq('key', HISTORY_KEY)
        .maybeSingle();
      if (!error && data?.value) {
        const parsed = typeof data.value === 'string' ? JSON.parse(data.value) : data.value;
        if (Array.isArray(parsed?.events)) remote = parsed.events;
      }
    } catch {
      // ignore
    }
    const merged = new Map<string, HRPayrollHistoryEvent>();
    for (const e of [...remote, ...local]) merged.set(e.id, e);
    return Array.from(merged.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },
};
