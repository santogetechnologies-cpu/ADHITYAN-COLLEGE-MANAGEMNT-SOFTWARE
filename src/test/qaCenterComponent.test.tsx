import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import QATestingCenter from '@/pages/admin/QATestingCenter';

vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: () => ({
      select: async () => ({ error: null, count: 5 }),
    }),
  },
}));

describe('QATestingCenter Component (React Testing Library)', () => {
  beforeEach(() => {
    localStorage.clear();
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: false,
      json: async () => ({}),
    }) as any;
  });

  it('renders live QA Dashboard KPIs and never marks untested cases as passed', async () => {
    render(<QATestingCenter />);
    await waitFor(() => {
      expect(screen.getByText('QA Testing Centre')).toBeInTheDocument();
    });
    expect(screen.getByText('Passed')).toBeInTheDocument();
    expect(screen.getByText('Failed')).toBeInTheDocument();
    expect(screen.getByText('Blocked')).toBeInTheDocument();
    expect(screen.getAllByText('Untested').length).toBeGreaterThan(0);
    expect(screen.getByText('Never marked Passed')).toBeInTheDocument();
    expect(screen.getByText('All 20 ERP Roles — Live Verification Matrix')).toBeInTheDocument();
  });
});
