import { supabase } from '@/lib/supabase';
import { db } from '@/services/supabase/database';
import { collegeDataService } from '@/services/collegeDataService';

const sb: any = supabase;
const SETTINGS_KEY = 'alumni_config';

export interface AlumniCustomField {
  key: string;
  label: string;
  required: boolean;
}

export interface AlumniConfig {
  institutionName: string;
  contactEmail: string;
  contactPhone: string;
  courses: string[];
  departments: string[];
  batches: string[];
  graduationYears: string[];
  eventCategories: string[];
  eventTypes: string[];
  eventLocations: string[];
  donationCategories: string[];
  sponsorshipTypes: string[];
  paymentMethods: string[];
  mentorshipDomains: string[];
  sessionTypes: string[];
  requireVerification: boolean;
  requireEventApproval: boolean;
  requireDonationApproval: boolean;
  requireMentorshipApproval: boolean;
  allowSelfRegistration: boolean;
  customProfileFields: AlumniCustomField[];
}

export const DEFAULT_ALUMNI_CONFIG: AlumniConfig = {
  institutionName: '',
  contactEmail: '',
  contactPhone: '',
  courses: [],
  departments: [],
  batches: ['2020-2024', '2021-2025', '2022-2026'],
  graduationYears: ['2022', '2023', '2024', '2025', '2026'],
  eventCategories: ['Networking', 'Workshop', 'Reunion', 'Career Fair', 'Seminar'],
  eventTypes: ['In-Person', 'Virtual', 'Hybrid'],
  eventLocations: ['Main Auditorium', 'Conference Hall', 'Online (Video Call)'],
  donationCategories: ['Scholarship Fund', 'Infrastructure', 'Research Grant', 'Student Welfare', 'Library Fund'],
  sponsorshipTypes: ['Event Sponsor', 'Scholarship Sponsor', 'Equipment Sponsor'],
  paymentMethods: ['UPI', 'Bank Transfer', 'Card', 'Cheque', 'Online Gateway'],
  mentorshipDomains: ['Career Guidance', 'Higher Studies', 'Clinical / Industry Skills', 'Entrepreneurship', 'Research'],
  sessionTypes: ['1-on-1 Video', 'In-Person', 'Group Workshop'],
  requireVerification: true,
  requireEventApproval: false,
  requireDonationApproval: false,
  requireMentorshipApproval: true,
  allowSelfRegistration: true,
  customProfileFields: [],
};

export const alumniConfigService = {
  async getConfig(): Promise<AlumniConfig> {
    try {
      const [settingsRes, deptsRes, coursesRes, instSettings] = await Promise.all([
        sb.from('app_settings').select('value').eq('key', SETTINGS_KEY).maybeSingle(),
        db.getDepartments().catch(() => []),
        collegeDataService.getCourses(undefined, true).catch(() => []),
        db.getInstitutionalSettings().catch(() => null),
      ]);

      const stored = (settingsRes?.data?.value && typeof settingsRes.data.value === 'object')
        ? settingsRes.data.value
        : {};

      const liveDepts = Array.from(
        new Set([
          ...((deptsRes || []).map((d: any) => d?.name).filter(Boolean) as string[]),
          ...(Array.isArray(stored.departments) ? stored.departments : []),
        ])
      ).sort();

      const liveCourses = Array.from(
        new Set([
          ...((coursesRes || []).map((c: any) => c?.name).filter(Boolean) as string[]),
          ...(Array.isArray(stored.courses) ? stored.courses : []),
        ])
      ).sort();

      return {
        ...DEFAULT_ALUMNI_CONFIG,
        ...stored,
        institutionName: stored.institutionName || (instSettings as any)?.institution_name || '',
        departments: liveDepts,
        courses: liveCourses,
      };
    } catch {
      return { ...DEFAULT_ALUMNI_CONFIG };
    }
  },

  async saveConfig(config: AlumniConfig): Promise<void> {
    const { error } = await sb
      .from('app_settings')
      .upsert({ key: SETTINGS_KEY, value: config, updated_at: new Date().toISOString() }, { onConflict: 'key' });
    if (error) throw new Error(error.message);
  },
};
