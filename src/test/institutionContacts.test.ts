import { describe, it, expect } from 'vitest';
import {
  EMPTY_INSTITUTION_CONTACTS,
  formatTelHref,
  formatMailtoHref,
  hasContactDetails,
  normalizeDepartmentContactKey,
  resolveDepartmentContact,
  InstitutionContactsConfig,
} from '@/services/institutionContactService';

describe('institutionContactService', () => {
  it('starts with empty defaults and never provides hardcoded fallback contacts', () => {
    expect(hasContactDetails(EMPTY_INSTITUTION_CONTACTS.principalOffice)).toBe(false);
    expect(hasContactDetails(EMPTY_INSTITUTION_CONTACTS.receptionistDesk)).toBe(false);
    expect(Object.keys(EMPTY_INSTITUTION_CONTACTS.departmentOffices)).toHaveLength(0);
    expect(EMPTY_INSTITUTION_CONTACTS.otherOffices).toHaveLength(0);
  });

  it('generates valid tel: and mailto: links and rejects blank/invalid values', () => {
    expect(formatTelHref('+91 98765 43210')).toBe('tel:+919876543210');
    expect(formatTelHref('')).toBeNull();
    expect(formatMailtoHref('principal@college.edu')).toBe('mailto:principal@college.edu');
    expect(formatMailtoHref('not-an-email')).toBeNull();
  });

  it('resolves department office contacts dynamically across semester/class strings', () => {
    const config: InstitutionContactsConfig = {
      ...EMPTY_INSTITUTION_CONTACTS,
      departmentOffices: {
        [normalizeDepartmentContactKey('B.VOC Medical Lab Technology (MLT)')]: {
          departmentName: 'B.VOC Medical Lab Technology (MLT)',
          officeName: 'MLT Department Office',
          mobile: '+91 90000 11111',
          email: 'mlt.office@college.edu',
        },
      },
    };

    const resolved = resolveDepartmentContact(config, 'B.VOC Medical Lab Technology (MLT) (Semester 4)');
    expect(resolved?.officeName).toBe('MLT Department Office');
    expect(resolved?.mobile).toBe('+91 90000 11111');
    expect(resolved?.email).toBe('mlt.office@college.edu');
    expect(resolveDepartmentContact(config, 'Cardiac Technology')).toBeNull();
  });
});
