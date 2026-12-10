import { describe, it, expect } from 'vitest';
import {
  formatAuthResetError,
  validateChangePassword,
  validateNewResetPassword,
  validateResetEmail,
  validateResetOtpCode,
} from '@/lib/passwordResetValidation';

describe('passwordResetValidation', () => {
  it('validates registered email format strictly', () => {
    expect(validateResetEmail('abisha152025@gmail.com')).toBeNull();
    expect(validateResetEmail('')).not.toBeNull();
    expect(validateResetEmail('invalid-email')).not.toBeNull();
  });

  it('validates 6-8 digit numeric OTP codes', () => {
    expect(validateResetOtpCode('123456')).toBeNull();
    expect(validateResetOtpCode('12345678')).toBeNull();
    expect(validateResetOtpCode('12345')).not.toBeNull();
    expect(validateResetOtpCode('12ab56')).not.toBeNull();
    expect(validateResetOtpCode('')).not.toBeNull();
  });

  it('enforces password policy (>= 8 chars, letters + numbers, matching confirm)', () => {
    expect(validateNewResetPassword('College2026', 'College2026')).toBeNull();
    expect(validateNewResetPassword('short1', 'short1')).not.toBeNull();
    expect(validateNewResetPassword('onlyletters', 'onlyletters')).not.toBeNull();
    expect(validateNewResetPassword('12345678', '12345678')).not.toBeNull();
    expect(validateNewResetPassword('College2026', 'Mismatch2026')).not.toBeNull();
  });

  it('maps Supabase Auth errors cleanly', () => {
    expect(formatAuthResetError('For security purposes, you can only request this after 60 seconds')).toContain('Too many requests');
    expect(formatAuthResetError('Token has expired or is invalid')).toContain('Invalid or expired');
    expect(formatAuthResetError('New password should be different from the old password.')).toContain('different');
  });

  it('validates change password fields across all portals', () => {
    expect(validateChangePassword('', 'College2026', 'College2026')).toContain('current password');
    expect(validateChangePassword('OldPass2025', 'short1', 'short1')).not.toBeNull();
    expect(validateChangePassword('OldPass2025', 'College2026', 'Mismatch2026')).toContain('do not match');
    expect(validateChangePassword('College2026', 'College2026', 'College2026')).toContain('different');
    expect(validateChangePassword('OldPass2025', 'College2026', 'College2026')).toBeNull();
  });
});
