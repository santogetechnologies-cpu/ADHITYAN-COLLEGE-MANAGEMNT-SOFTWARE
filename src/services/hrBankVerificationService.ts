import { saveHrAppSetting } from '@/lib/appSettingsClient';
import { supabase } from '@/lib/supabase';

const sb = supabase as any;
const SETTING_KEY = 'hr_staff_bank_verifications';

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

export const hrBankVerificationService = {
  async getAll(): Promise<Record<string, StaffBankVerification>> {
    const { data, error } = await sb
      .from('app_settings')
      .select('value')
      .eq('key', SETTING_KEY)
      .maybeSingle();
    if (error) {
      throw new Error(`Could not load bank verification records from Supabase: ${error.message}`);
    }
    if (data?.value) {
      const parsed = typeof data.value === 'string' ? JSON.parse(data.value) : data.value;
      if (parsed?.records && typeof parsed.records === 'object') {
        return parsed.records;
      }
    }
    return {};
  },

  async upsert(entry: StaffBankVerification): Promise<Record<string, StaffBankVerification>> {
    const current = await this.getAll();
    const key = entry.userId || entry.employeeCode;
    const next = { ...current, [key]: entry };

    await saveHrAppSetting(
      SETTING_KEY,
      { records: next },
      'HR Staff Bank Account Holder & Verification Registry'
    );
    return next;
  },
};
