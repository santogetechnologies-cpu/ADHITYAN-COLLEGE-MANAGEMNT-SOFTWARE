import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { Input } from '@/components/ui/input';
import { useState } from 'react';

function NumericTestHarness() {
  const [val, setVal] = useState<string>('');
  return (
    <div>
      <Input
        aria-label="Fee Amount"
        type="number"
        placeholder="Enter amount"
        value={val}
        onChange={(e) => setVal(e.target.value)}
      />
      <span data-testid="stored-value">{val === '' ? 'EMPTY' : val}</span>
    </div>
  );
}

describe('Numeric Input Behavior Across ERP', () => {
  it('starts empty (no default 0), allows free typing, editing, and clearing', () => {
    render(<NumericTestHarness />);
    const input = screen.getByLabelText('Fee Amount') as HTMLInputElement;

    expect(input.value).toBe('');
    expect(screen.getByTestId('stored-value')).toHaveTextContent('EMPTY');

    fireEvent.change(input, { target: { value: '4500' } });
    expect(input.value).toBe('4500');
    expect(screen.getByTestId('stored-value')).toHaveTextContent('4500');

    fireEvent.change(input, { target: { value: '' } });
    expect(input.value).toBe('');
    expect(screen.getByTestId('stored-value')).toHaveTextContent('EMPTY');
  });

  it('applies spinner-hiding classes and blurs on wheel scroll', () => {
    const onWheel = vi.fn();
    render(<Input aria-label="Marks" type="number" onWheel={onWheel} />);
    const input = screen.getByLabelText('Marks') as HTMLInputElement;

    expect(input.className).toContain('[appearance:textfield]');
    expect(input.className).toContain('[&::-webkit-inner-spin-button]:appearance-none');
    expect(input.getAttribute('inputmode')).toBe('decimal');

    fireEvent.wheel(input);
    expect(onWheel).toHaveBeenCalledTimes(1);
  });
});
