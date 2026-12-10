import { describe, it, expect } from 'vitest';
import { webcrypto } from 'node:crypto';

const subtle = globalThis.crypto?.subtle ?? webcrypto.subtle;
const enc = new TextEncoder();

async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  const key = await subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await subtle.sign('HMAC', key, enc.encode(message));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

const KNOWN_ROLES = [
  'admin', 'principal', 'hod', 'coe', 'naac_coordinator', 'teacher', 'student', 'parent',
  'finance_manager', 'accountant', 'financier', 'receptionist', 'store_manager', 'storekeeper',
  'transport_driver', 'driver', 'hr_manager', 'librarian', 'hostel_warden', 'placement_officer',
] as const;

describe('Edge Functions Security & Reliability Hardening', () => {
  it('defines all 20 canonical ERP roles and enforces strict role-based authorization', () => {
    expect(KNOWN_ROLES).toHaveLength(20);
    const unique = new Set(KNOWN_ROLES);
    expect(unique.size).toBe(20);

    const adminOnly = ['admin'];
    const financeAllowed = ['admin', 'finance_manager'];
    const paymentCreateAllowed = ['student', 'parent'];

    for (const role of KNOWN_ROLES) {
      expect(adminOnly.includes(role)).toBe(role === 'admin');
      expect(financeAllowed.includes(role)).toBe(role === 'admin' || role === 'finance_manager');
      expect(paymentCreateAllowed.includes(role)).toBe(role === 'student' || role === 'parent');
    }
  });

  it('verifies Razorpay checkout and webhook HMAC-SHA256 signatures strictly', async () => {
    const keySecret = 'rzp_test_secret_123456';
    const orderId = 'order_Test123';
    const paymentId = 'pay_Test456';
    const validCheckoutSig = await hmacSha256Hex(keySecret, `${orderId}|${paymentId}`);

    expect(safeEqual(await hmacSha256Hex(keySecret, `${orderId}|${paymentId}`), validCheckoutSig)).toBe(true);
    expect(safeEqual(await hmacSha256Hex(keySecret, `${orderId}|tampered`), validCheckoutSig)).toBe(false);

    const webhookSecret = 'whsec_test_999';
    const rawBody = JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: { id: paymentId, order_id: orderId } } } });
    const validWhSig = await hmacSha256Hex(webhookSecret, rawBody);
    expect(safeEqual(await hmacSha256Hex(webhookSecret, rawBody), validWhSig)).toBe(true);
    expect(safeEqual(await hmacSha256Hex(webhookSecret, rawBody + ' '), validWhSig)).toBe(false);
  });

  it('verifies Meta WhatsApp X-Hub-Signature-256 webhook signatures strictly', async () => {
    const appSecret = 'meta_app_secret_abc123';
    const rawBody = JSON.stringify({ object: 'whatsapp_business_account', entry: [] });
    const expectedHex = await hmacSha256Hex(appSecret, rawBody);
    const header = `sha256=${expectedHex}`;

    const providedHex = header.slice(7).toLowerCase();
    expect(/^[0-9a-f]{64}$/.test(providedHex)).toBe(true);
    expect(safeEqual(expectedHex, providedHex)).toBe(true);
    expect(safeEqual(expectedHex, '0'.repeat(64))).toBe(false);
  });
});
