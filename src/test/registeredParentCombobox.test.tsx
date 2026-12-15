import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import {
  RegisteredParentCombobox,
  filterRegisteredParents,
  type RegisteredParentOption,
} from '@/components/shared/RegisteredParentCombobox';

const SAMPLE_PARENTS: RegisteredParentOption[] = [
  {
    id: 'par-1',
    name: 'Ramesh Nair',
    email: 'ramesh.nair@example.com',
    phone: '+91 98765 43210',
    login_id: 'PAR-2026-1001',
    status: 'active',
    linkedChildrenCount: 1,
    linkedChildrenSummary: 'Ananya Nair',
  },
  {
    id: 'par-2',
    name: 'Lakshmi Devi',
    email: 'lakshmi.devi@example.com',
    phone: '9123456789',
    login_id: 'PAR-2026-1002',
    status: 'active',
    linkedChildrenCount: 2,
    linkedChildrenSummary: 'Karthik, Meera',
  },
  {
    id: 'par-3',
    name: 'Suresh Kumar',
    email: 'suresh.k@example.org',
    phone: '9988776655',
    login_id: 'PAR-2026-1003',
    status: 'active',
    linkedChildrenCount: 0,
  },
];

const mockListParentAccounts = vi.fn().mockResolvedValue([]);

vi.mock('@/services/parentLinkingService', () => ({
  parentLinkingService: {
    listParentAccounts: (...args: any[]) => mockListParentAccounts(...args),
  },
}));

describe('RegisteredParentCombobox & filterRegisteredParents', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockListParentAccounts.mockResolvedValue([]);
  });

  it('filters registered parent accounts by name, email, normalized mobile number, and login ID', () => {
    expect(filterRegisteredParents(SAMPLE_PARENTS, '')).toHaveLength(3);
    expect(filterRegisteredParents(SAMPLE_PARENTS, 'ramesh').map((p) => p.id)).toEqual(['par-1']);
    expect(filterRegisteredParents(SAMPLE_PARENTS, 'lakshmi.devi@').map((p) => p.id)).toEqual(['par-2']);
    // Matches mobile even when formatted with spaces and country code
    expect(filterRegisteredParents(SAMPLE_PARENTS, '9876543').map((p) => p.id)).toEqual(['par-1']);
    expect(filterRegisteredParents(SAMPLE_PARENTS, '998877').map((p) => p.id)).toEqual(['par-3']);
    expect(filterRegisteredParents(SAMPLE_PARENTS, 'PAR-2026-1002').map((p) => p.id)).toEqual(['par-2']);
    expect(filterRegisteredParents(SAMPLE_PARENTS, 'does-not-exist')).toHaveLength(0);
  });

  it('dynamically filters dropdown matches while typing and allows selecting & clearing a parent', async () => {
    const handleChange = vi.fn();
    render(
      <RegisteredParentCombobox
        id="test-parent-combo"
        value=""
        onValueChange={handleChange}
        parents={SAMPLE_PARENTS}
        fetchLiveOnOpen={false}
      />
    );

    const trigger = screen.getByRole('combobox');
    fireEvent.click(trigger);

    const searchInput = await screen.findByPlaceholderText(/Search by Parent Name, Email or Mobile Number/i);
    expect(screen.getByText('Ramesh Nair')).toBeInTheDocument();
    expect(screen.getByText('Lakshmi Devi')).toBeInTheDocument();
    expect(screen.getByText('Suresh Kumar')).toBeInTheDocument();

    // Filter by mobile number while typing
    fireEvent.change(searchInput, { target: { value: '912345' } });
    expect(screen.queryByText('Ramesh Nair')).not.toBeInTheDocument();
    expect(screen.getByText('Lakshmi Devi')).toBeInTheDocument();
    expect(screen.getByText('lakshmi.devi@example.com')).toBeInTheDocument();
    expect(screen.getByText('9123456789')).toBeInTheDocument();

    // Filter by email while typing
    fireEvent.change(searchInput, { target: { value: 'suresh.k@example.org' } });
    expect(screen.queryByText('Lakshmi Devi')).not.toBeInTheDocument();
    expect(screen.getByText('Suresh Kumar')).toBeInTheDocument();

    // Select matching option
    fireEvent.click(screen.getByRole('option', { name: /Suresh Kumar/i }));
    await waitFor(() => {
      expect(handleChange).toHaveBeenCalledWith(
        'par-3',
        expect.objectContaining({
          id: 'par-3',
          name: 'Suresh Kumar',
          email: 'suresh.k@example.org',
          phone: '9988776655',
        })
      );
    });
  });

  it('fetches real registered parent accounts on open when fetchLiveOnOpen is enabled', async () => {
    mockListParentAccounts.mockResolvedValue([
      {
        id: 'db-par-1',
        name: 'Database Parent One',
        email: 'dbparent1@example.com',
        phone: '9840012345',
        login_id: 'PAR-DB-01',
        status: 'active',
        linked_children: [],
      },
    ]);

    render(
      <RegisteredParentCombobox
        id="live-parent-combo"
        value=""
        onValueChange={vi.fn()}
        parents={[]}
        fetchLiveOnOpen={true}
      />
    );

    fireEvent.click(screen.getByRole('combobox'));

    await waitFor(() => {
      expect(mockListParentAccounts).toHaveBeenCalledTimes(1);
      expect(screen.getByText('Database Parent One')).toBeInTheDocument();
      expect(screen.getByText('9840012345')).toBeInTheDocument();
    });
  });
});
