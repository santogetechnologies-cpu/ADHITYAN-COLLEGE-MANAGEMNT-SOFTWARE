import { supabase } from '@/lib/supabase';

const sb: any = supabase;
const ADMISSION_CONFIG_KEY = 'admission_config';

export interface AdmissionGeneralConfig {
  academicYear: string;
  cycleStatus: 'Open' | 'Upcoming' | 'Closed';
  applicationStartDate: string;
  applicationEndDate: string;
  minEligibilityPercent: number;
  entranceTestMaxMarks: number;
  entranceTestPassMarks: number;
  studentIdPrefix: string;
  requireDocVerificationBeforeApproval: boolean;
  requireFeePaymentBeforeEnrollment: boolean;
  autoGenerateStudentId: boolean;
  instructions: string;
}

export interface CourseFeeRule {
  id: string;
  courseName: string;
  academicYear: string;
  applicationFee: number;
  tuitionFee: number;
  admissionFee: number;
  labFee: number;
  allowInstallments: boolean;
  scholarshipEligible: boolean;
}

export interface AdmissionSetupConfigPayload {
  general: AdmissionGeneralConfig;
  feeRules: CourseFeeRule[];
}

export const DEFAULT_ADMISSION_CONFIG: AdmissionSetupConfigPayload = {
  general: {
    academicYear: '2026-27',
    cycleStatus: 'Open',
    applicationStartDate: '2026-04-01',
    applicationEndDate: '2026-09-30',
    minEligibilityPercent: 50,
    entranceTestMaxMarks: 100,
    entranceTestPassMarks: 40,
    studentIdPrefix: 'ADH',
    requireDocVerificationBeforeApproval: true,
    requireFeePaymentBeforeEnrollment: false,
    autoGenerateStudentId: true,
    instructions: 'Ensure all academic transcripts and identity proofs are verified prior to final seat allotment.',
  },
  feeRules: [],
};

export const admissionConfigService = {
  async getConfig(): Promise<AdmissionSetupConfigPayload> {
    try {
      const { data, error } = await sb
        .from('app_settings')
        .select('value')
        .eq('key', ADMISSION_CONFIG_KEY)
        .maybeSingle();
      if (error || !data?.value || typeof data.value !== 'object') {
        return {
          general: { ...DEFAULT_ADMISSION_CONFIG.general },
          feeRules: [],
        };
      }
      const val = data.value as Partial<AdmissionSetupConfigPayload>;
      return {
        general: { ...DEFAULT_ADMISSION_CONFIG.general, ...(val.general || {}) },
        feeRules: Array.isArray(val.feeRules) ? val.feeRules : [],
      };
    } catch {
      return {
        general: { ...DEFAULT_ADMISSION_CONFIG.general },
        feeRules: [],
      };
    }
  },

  async saveConfig(payload: AdmissionSetupConfigPayload): Promise<void> {
    const { error } = await sb.rpc('app_settings_publish', {
      p_key: ADMISSION_CONFIG_KEY,
      p_value: payload,
      p_summary: 'Admission configuration and course fee rules updated',
    });
    if (error) {
      const draft = await sb.rpc('app_settings_draft_save', {
        p_key: ADMISSION_CONFIG_KEY,
        p_value: payload,
      });
      if (draft.error) throw new Error(draft.error.message || error.message);
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('admission_setup_updated', { detail: payload }));
    }
  },
};
