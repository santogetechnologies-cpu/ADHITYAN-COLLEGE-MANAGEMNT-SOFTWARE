export const OTP_RESEND_COOLDOWN_SECONDS = 60;
export const OTP_EXPIRY_SECONDS = 600; // 10 minutes UI countdown for recovery OTP
export const MAX_OTP_RESENDS = 5;
export const MAX_OTP_VERIFY_ATTEMPTS = 5;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const OTP_RE = /^\d{6,8}$/;

export function validateResetEmail(email: string): string | null {
  const clean = email.trim().toLowerCase();
  if (!clean) return 'Please enter your registered email address.';
  if (!EMAIL_RE.test(clean)) return 'Please enter a valid email address.';
  return null;
}

export function validateResetOtpCode(otp: string): string | null {
  const clean = otp.trim();
  if (!clean) return 'Please enter the verification code from your email.';
  if (!OTP_RE.test(clean)) return 'Verification code must be 6 to 8 digits.';
  return null;
}

export function validateNewResetPassword(password: string, confirmPassword: string): string | null {
  if (!password || password.length < 8) {
    return 'Password must be at least 8 characters long.';
  }
  if (password.length > 72) {
    return 'Password must be 72 characters or fewer.';
  }
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    return 'Password must include both letters and numbers.';
  }
  if (password !== confirmPassword) {
    return 'Passwords do not match.';
  }
  return null;
}

export function validateChangePassword(
  currentPassword: string,
  newPassword: string,
  confirmPassword: string
): string | null {
  if (!currentPassword) {
    return 'Please enter your current password.';
  }
  const newErr = validateNewResetPassword(newPassword, confirmPassword);
  if (newErr) return newErr;
  if (currentPassword === newPassword) {
    return 'New password must be different from your current password.';
  }
  return null;
}

export function formatAuthResetError(message?: string): string {
  const raw = (message || '').trim();
  const lower = raw.toLowerCase();
  if (!raw) return 'Unable to complete the request. Please try again.';
  if (lower.includes('rate limit') || lower.includes('too many') || lower.includes('429') || lower.includes('after')) {
    return 'Too many requests. Please wait a minute before requesting another code.';
  }
  if (lower.includes('expired') || lower.includes('invalid')) {
    return 'Invalid or expired verification code. Please check the code or request a new one.';
  }
  if (lower.includes('same_password') || lower.includes('different from the old')) {
    return 'New password must be different from your previous password.';
  }
  return raw;
}
