import { publishAppSettingIfAdmin } from '@/lib/appSettingsClient';
import { supabase } from '@/lib/supabase';

const sb = supabase as any;
const SETTING_KEY = 'hr_staff_bank_verifications';
const LOCAL_KEY = 'adhityan_hr_staff_bank_verifications_v1';

export type BankVerificationMethod =
  | 'Unverified'
  | 'Pending HR Verification'
  | 'HR Verified (Manual)'
  | 'Bank API Verified';

export interface StaffBankVerification {
  userId: string;
  employeeCode: string;
  accountHolderName: string;
  bankName?: string;
  bankAccountNo?: string;
  bankIfsc?: string;
  verified: boolean;
  method: BankVerificationMethod;
  submittedByStaff?: boolean;
  submittedAt?: string;
  verifiedBy?: string;
  verifiedAt?: string;
  remarks?: string;
}

function readLocalMap(): Record<string, StaffBankVerification> {
  try {
    const raw = localStorage.getItem(LOCAL_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeLocalMap(map: Record<string, StaffBankVerification>): void {
  try {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota errors
  }
}

export const hrBankVerificationService = {
  async getAll(): Promise<Record<string, StaffBankVerification>> {
    const local = readLocalMap();
    let remote: Record<string, StaffBankVerification> = {};
    try {
      const { data, error } = await sb
        .from('app_settings')
        .select('value')
        .eq('key', SETTING_KEY)
        .maybeSingle();
      if (!error && data?.value) {
        const parsed = typeof data.value === 'string' ? JSON.parse(data.value) : data.value;
        if (parsed?.records && typeof parsed.records === 'object') {
          remote = parsed.records;
        }
      }
    } catch {
      // ignore
    }
    return { ...remote, ...local };
  },

  async upsert(entry: StaffBankVerification): Promise<Record<string, StaffBankVerification>> {
    const current = await this.getAll();
    const key = entry.userId || entry.employeeCode;
    const next = { ...current, [key]: entry };
    writeLocalMap(next);

    await publishAppSettingIfAdmin(
      SETTING_KEY,
      { records: next },
      'HR Staff Bank Account Holder & Verification Registry'
    );
    return next;
  },
};
