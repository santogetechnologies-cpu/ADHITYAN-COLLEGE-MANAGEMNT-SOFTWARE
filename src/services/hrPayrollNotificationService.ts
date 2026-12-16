import { saveHrAppSetting } from '@/lib/appSettingsClient';
import { supabase } from '@/lib/supabase';

const sb = supabase as any;
const NOTIF_KEY = 'hr_staff_portal_notifications';
const HISTORY_KEY = 'hr_payroll_audit_events';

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

async function readRemoteNotifs(): Promise<StaffPortalNotification[]> {
  const { data, error } = await sb
    .from('app_settings')
    .select('value')
    .eq('key', NOTIF_KEY)
    .maybeSingle();
  if (error) {
    throw new Error(`Could not load staff notifications from Supabase: ${error.message}`);
  }
  if (data?.value) {
    const parsed = typeof data.value === 'string' ? JSON.parse(data.value) : data.value;
    if (Array.isArray(parsed?.items)) return parsed.items;
  }
  return [];
}

async function readRemoteHistory(): Promise<HRPayrollHistoryEvent[]> {
  const { data, error } = await sb
    .from('app_settings')
    .select('value')
    .eq('key', HISTORY_KEY)
    .maybeSingle();
  if (error) {
    throw new Error(`Could not load HR payroll history from Supabase: ${error.message}`);
  }
  if (data?.value) {
    const parsed = typeof data.value === 'string' ? JSON.parse(data.value) : data.value;
    if (Array.isArray(parsed?.events)) return parsed.events;
  }
  return [];
}

export const hrPayrollNotificationService = {
  async getNotificationsForUser(userId: string): Promise<StaffPortalNotification[]> {
    const remote = await readRemoteNotifs();
    return remote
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
    const existing = await readRemoteNotifs();
    const next = [notif, ...existing.filter((n) => n.id !== notif.id)].slice(0, 400);
    await saveHrAppSetting(NOTIF_KEY, { items: next }, 'Staff Portal Payroll & Leave Notifications');
  },

  async markAllRead(_userId: string): Promise<void> {
    await saveHrAppSetting(NOTIF_KEY, {}, 'Staff Portal Payroll & Leave Notifications', {
      markReadForSelf: true,
    });
  },

  async recordHistoryEvent(event: Omit<HRPayrollHistoryEvent, 'id' | 'createdAt'>): Promise<void> {
    const existing = await readRemoteHistory();
    const entry: HRPayrollHistoryEvent = {
      ...event,
      id: `hist-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      createdAt: new Date().toISOString(),
    };
    const next = [entry, ...existing].slice(0, 400);
    await saveHrAppSetting(HISTORY_KEY, { events: next }, 'HR Payroll Setup & Bank Verification History');
  },

  async getHistoryEvents(): Promise<HRPayrollHistoryEvent[]> {
    const remote = await readRemoteHistory();
    return [...remote].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },
};
