import { describe, it, expect, vi, beforeEach } from 'vitest';
import { db } from '@/services/supabase/database';
import { supabase } from '@/lib/supabase';

describe('Student & Parent Fee Payment (recordFeePayment)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(supabase.auth, 'getSession').mockResolvedValue({
      data: {
        session: {
          access_token: 'valid-token-123',
          expires_at: Math.floor(Date.now() / 1000) + 3600,
        },
      },
      error: null,
    } as any);
  });

  it('sends collect_fee_payment with student_fee_id and idempotency_key for student payment and returns receipt', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ success: true, receipt_id: 'rec-stu-1', duplicate: false }),
    } as any);

    const mockMaybeSingle = vi.fn().mockResolvedValue({
      data: { id: 'rec-stu-1', receipt_number: 'RCPT-2026-9001', amount_paid: 15000 },
      error: null,
    });
    vi.spyOn(supabase, 'from').mockReturnValue({
      select: () => ({
        eq: () => ({
          maybeSingle: mockMaybeSingle,
        }),
      }),
    } as any);

    const res = await db.recordFeePayment({
      studentId: 'stu-profile-1',
      studentName: 'Aarav Kumar',
      amount: 15000,
      paymentMethod: 'UPI',
      studentFeeId: 'fee-uuid-1',
      reference: 'TXN-UPI-123',
      idempotencyKey: 'fee-uuid-1-TXN-UPI-123',
    });

    expect(res.success).toBe(true);
    expect(res.receipt?.receipt_number).toBe('RCPT-2026-9001');
    const [url, init] = (global.fetch as any).mock.calls[0];
    expect(String(url)).toContain('/api/admin/users');
    const payload = JSON.parse(init.body);
    expect(payload.action).toBe('collect_fee_payment');
    expect(payload.payment.student_fee_id).toBe('fee-uuid-1');
    expect(payload.payment.amount).toBe(15000);
    expect(payload.payment.idempotency_key).toBe('fee-uuid-1-TXN-UPI-123');
  });

  it('surfaces backend 403 error message cleanly when fee belongs to another student', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 403,
      json: async () => ({
        error: 'Access denied: You can only pay your own allocated fees.',
        code: 'FORBIDDEN',
      }),
    } as any);

    const res = await db.recordFeePayment({
      studentId: 'other-student',
      studentName: 'Other',
      amount: 5000,
      paymentMethod: 'Card',
      studentFeeId: 'fee-other-1',
    });

    expect(res.success).toBe(false);
    expect(res.code).toBe('FORBIDDEN');
    expect(res.error).toContain('only pay your own allocated fees');
  });

  it('uses server-returned receipt directly and handles duplicate/overpayment responses', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        success: true,
        receipt_id: 'rec-fm-1',
        duplicate: true,
        receipt: { id: 'rec-fm-1', receipt_number: 'REC-2026-000099', amount_paid: 25000 },
      }),
    } as any);

    const res = await db.recordFeePayment({
      studentId: 'stu-1',
      studentName: 'Student One',
      amount: 25000,
      paymentMethod: 'Cash',
      studentFeeId: 'fee-fm-1',
      idempotencyKey: 'idem-fm-123456',
    });

    expect(res.success).toBe(true);
    expect(res.duplicate).toBe(true);
    expect(res.receipt?.receipt_number).toBe('REC-2026-000099');

    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 400,
      json: async () => ({
        error: 'Amount exceeds outstanding balance (25000).',
        code: 'OVERPAYMENT',
      }),
    } as any);

    const overRes = await db.recordFeePayment({
      studentId: 'stu-1',
      studentName: 'Student One',
      amount: 30000,
      paymentMethod: 'Cash',
      studentFeeId: 'fee-fm-1',
      idempotencyKey: 'idem-fm-999999',
    });

    expect(overRes.success).toBe(false);
    expect(overRes.code).toBe('OVERPAYMENT');
    expect(overRes.error).toContain('exceeds outstanding balance');
  });
});
