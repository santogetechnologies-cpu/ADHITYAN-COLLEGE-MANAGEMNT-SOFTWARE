import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import TransportAdminDesk from '@/components/transport/TransportAdminDesk';
import { campusOpsService } from '@/services/campusOpsService';
import { db } from '@/services/supabase/database';
import { isValidMobile10, sanitizeMobileInput, DRIVER_PHONE_VALIDATION_ERROR } from '@/lib/phoneValidation';

const { mockFrom, mockRpc, mockToast } = vi.hoisted(() => ({
  mockFrom: vi.fn(),
  mockRpc: vi.fn(),
  mockToast: vi.fn(),
}));

vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: mockFrom,
    rpc: mockRpc,
  },
}));

vi.mock('@/services/supabase/client', () => ({
  supabase: {
    from: mockFrom,
    rpc: mockRpc,
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: null } }),
    },
  },
  getAdminClient: vi.fn().mockResolvedValue(null),
}));

vi.mock('@/hooks/use-toast', () => ({
  useToast: () => ({ toast: mockToast }),
}));

vi.mock('@/components/dashboards/TransportDriverDashboard', () => ({
  default: () => <div data-testid="driver-desk" />,
}));

describe('Transport Driver Phone Validation (10 digits)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRpc.mockResolvedValue({
      data: {
        ok: true,
        vehicles: [
          {
            id: 'veh-1',
            vehicle_number: '987',
            route_name: 'mardhandam',
            driver_name: 'raj',
            driver_phone: '86217353528131287128',
            driver_id: null,
            capacity: 40,
            status: 'delayed',
            riders: 0,
            stops: [],
            roster: [],
          },
        ],
      },
      error: null,
    });
    mockFrom.mockImplementation(() => ({
      insert: vi.fn().mockResolvedValue({ error: null }),
      update: vi.fn(() => ({
        eq: vi.fn().mockResolvedValue({ error: null }),
      })),
    }));
  });

  it('validates 10-digit edge cases via helper and service', async () => {
    expect(isValidMobile10('9876543210')).toBe(true);
    expect(isValidMobile10('  9876543210  ')).toBe(true);
    expect(isValidMobile10('987654321')).toBe(false);
    expect(isValidMobile10('98765432101')).toBe(false);
    expect(isValidMobile10('86217353528131287128')).toBe(false);
    expect(isValidMobile10('98765abc10')).toBe(false);
    expect(isValidMobile10('+919876543210')).toBe(false);
    expect(isValidMobile10('')).toBe(false);

    expect(sanitizeMobileInput('abc98-7654 3210xyz999')).toBe('9876543210');

    for (const invalid of ['', '987654321', '98765432101', '86217353528131287128', '98765abc10', '98765-4321']) {
      await expect(
        campusOpsService.transportSaveVehicle({
          vehicle_number: 'TN-01',
          route_name: 'Route A',
          driver_name: 'Raj',
          driver_phone: invalid,
          capacity: 40,
          status: 'active',
        })
      ).rejects.toThrow(DRIVER_PHONE_VALIDATION_ERROR);
    }

    await expect(
      campusOpsService.transportSaveVehicle({
        vehicle_number: 'TN-01',
        route_name: 'Route A',
        driver_name: 'Raj',
        driver_phone: '  9876543210  ',
        capacity: 40,
        status: 'active',
      })
    ).resolves.toBeUndefined();

    expect(
      await db.createTransportVehicle({
        vehicle_number: 'TN-02',
        vehicle_type: 'Bus',
        route_name: 'Route B',
        driver_name: 'Ravi',
        driver_phone: '12345',
        capacity: 40,
        occupied_seats: 0,
        status: 'active',
      })
    ).toBeNull();

    expect(await db.updateTransportVehicle('veh-1', { driver_phone: '12345678901' })).toBe(false);
  });

  it('prevents invalid input and blocks Save in Edit vehicle and Add vehicle modals', async () => {
    render(<TransportAdminDesk />);

    const editBtn = await screen.findByLabelText('Edit 987');
    fireEvent.click(editBtn);

    await waitFor(() => {
      expect(screen.getByText('Edit vehicle')).toBeInTheDocument();
    });

    // Existing 20-digit number is rejected on Save until corrected
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText(DRIVER_PHONE_VALIDATION_ERROR)).toBeInTheDocument();
    expect(mockFrom).not.toHaveBeenCalled();

    const phoneInput = screen.getByPlaceholderText('10-digit phone number') as HTMLInputElement;

    // Letters, special chars, and >10 digits are stripped/capped to 10 digits
    fireEvent.change(phoneInput, { target: { value: 'ab98765-43210999' } });
    expect(phoneInput.value).toBe('9876543210');

    // 9 digits shows validation error on Save
    fireEvent.change(phoneInput, { target: { value: '987654321' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText(DRIVER_PHONE_VALIDATION_ERROR)).toBeInTheDocument();
    expect(mockFrom).not.toHaveBeenCalled();

    // Valid 10 digits saves cleanly
    fireEvent.change(phoneInput, { target: { value: '9876543210' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(mockFrom).toHaveBeenCalledWith('transport_vehicles');
    });
  });
});
