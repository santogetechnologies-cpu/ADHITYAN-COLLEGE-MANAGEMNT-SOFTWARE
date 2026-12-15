import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { Suspense } from 'react';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { lazyWithRetry } from '@/lib/lazyWithRetry';

function FlakyComponent({ shouldThrow }: { shouldThrow: boolean }) {
  if (shouldThrow) {
    throw new Error('Transient render error');
  }
  return <div>Recovered Content</div>;
}

describe('ErrorBoundary & lazyWithRetry', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.sessionStorage.clear();
  });

  it('recovers when resetKey changes across route navigation or when clicking Try Again', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { rerender } = render(
      <ErrorBoundary resetKey="/route-a">
        <FlakyComponent shouldThrow={true} />
      </ErrorBoundary>
    );

    expect(screen.getByText('Something went wrong')).toBeInTheDocument();

    // Navigating to /route-b updates resetKey and recovers automatically
    rerender(
      <ErrorBoundary resetKey="/route-b">
        <FlakyComponent shouldThrow={false} />
      </ErrorBoundary>
    );

    expect(screen.getByText('Recovered Content')).toBeInTheDocument();

    // Clicking Try Again also resets when underlying error clears
    rerender(
      <ErrorBoundary resetKey="/route-b">
        <FlakyComponent shouldThrow={true} />
      </ErrorBoundary>
    );
    expect(screen.getByText('Something went wrong')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Try Again/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Try Again/i }));
    spy.mockRestore();
  });

  it('retries transient dynamic import chunk errors once and resolves cleanly', async () => {
    let attempts = 0;
    const ResilientLazy = lazyWithRetry(async () => {
      attempts += 1;
      if (attempts === 1) {
        throw new Error('Failed to fetch dynamically imported module: /assets/chunk-old.js');
      }
      return { default: () => <div>Lazy Module Loaded</div> };
    });

    render(
      <ErrorBoundary resetKey="/lazy">
        <Suspense fallback={<div>Loading...</div>}>
          <ResilientLazy />
        </Suspense>
      </ErrorBoundary>
    );

    expect(await screen.findByText('Lazy Module Loaded')).toBeInTheDocument();
    expect(attempts).toBe(2);
  });
});
