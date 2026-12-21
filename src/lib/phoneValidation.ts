export const MOBILE_VALIDATION_ERROR = 'Please enter a valid 10-digit mobile number.';
export const DRIVER_PHONE_VALIDATION_ERROR = 'Driver phone number must be exactly 10 digits.';

/** Strip all non-numeric characters and cap at 10 digits. */
export function sanitizeMobileInput(value: string): string {
  return String(value ?? '').replace(/\D/g, '').slice(0, 10);
}

/** Validate that the trimmed value is exactly 10 numeric digits. */
export function isValidMobile10(value: string | null | undefined): boolean {
  return /^\d{10}$/.test(String(value ?? '').trim());
}
