// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { Input } from './Input';
import { Select } from './Select';

describe('inline fields', () => {
  it('keep the label tied to the control and the error described', () => {
    render(
      <>
        <Input inline label="Price (USDT)" error="Enter a price" />
        <Select inline label="Time in force" defaultValue="GTC">
          <option value="GTC">GTC</option>
        </Select>
      </>,
    );
    const price = screen.getByRole('textbox', { name: 'Price (USDT)' });
    expect(price.getAttribute('aria-invalid')).toBe('true');
    const described = price.getAttribute('aria-describedby') ?? '';
    expect(document.getElementById(described)?.textContent).toBe(
      'Enter a price',
    );
    expect(
      (
        screen.getByRole('combobox', {
          name: 'Time in force',
        }) as HTMLSelectElement
      ).value,
    ).toBe('GTC');
  });
});

describe('the inline box (OBS-3)', () => {
  it('focuses the input on a press anywhere in the box, so a first click is not lost', () => {
    render(<Input inline label="Stop loss (USDT)" />);
    const input = screen.getByRole('textbox', { name: 'Stop loss (USDT)' });
    const box = input.parentElement as HTMLElement;
    expect(fireEvent.mouseDown(box)).toBe(false);
    expect(document.activeElement).toBe(input);
  });
  it('leaves a press on the input itself to the browser', () => {
    render(<Input inline label="Stop loss (USDT)" />);
    const input = screen.getByRole('textbox', { name: 'Stop loss (USDT)' });
    expect(fireEvent.mouseDown(input)).toBe(true);
  });
});

describe('filter fields (T-142)', () => {
  it('put the label outside at the left and the choice at the left of a compact box', () => {
    render(
      <>
        <Select filter label="Status" defaultValue="ALL">
          <option value="ALL">All statuses</option>
        </Select>
        <Input filter label="From" type="date" />
      </>,
    );
    const status = screen.getByRole('combobox', { name: 'Status' });
    const label = screen.getByText('Status');
    expect(label.tagName).toBe('LABEL');
    expect(status.parentElement?.contains(label)).toBe(false);
    expect(status.className.split(' ')).toEqual(
      expect.arrayContaining(['text-left', 'h-8']),
    );
    expect(status.className.split(' ')).not.toContain('text-right');
    const from = screen.getByLabelText('From');
    expect(from.className.split(' ')).toContain('h-8');
  });
});
