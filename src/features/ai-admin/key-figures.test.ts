import { describe, expect, it } from 'vitest';
import { compactCount, creditLeft, fullCount, usd } from './key-figures';

describe('AI key figures (SCR-42, UC-50)', () => {
  it('writes dollars with two places, and a fraction of a cent to its first digits', () => {
    expect(usd('3.42000000')).toBe('$3.42');
    expect(usd('1234.5')).toBe('$1,234.50');
    expect(usd('0.00030000')).toBe('$0.0003');
    expect(usd('0E-8')).toBe('$0');
    expect(usd('0')).toBe('$0');
  });

  it('writes a count in full, or short from a thousand up', () => {
    expect(fullCount(1912)).toBe('1,912');
    expect(compactCount(64)).toBe('64');
    expect(compactCount(212_700)).toBe('212.7K');
    expect(compactCount(18_400_000)).toBe('18.4M');
    expect(compactCount(2000)).toBe('2K');
  });

  it('works out the credit left and the share used, never below nothing', () => {
    const credit = creditLeft('10.00000000', '3.42000000');
    expect(credit?.left).toBe('6.58000000');
    expect(credit?.usedPercent).toBeCloseTo(34.2);
    expect(creditLeft('5', '5.2')).toEqual({ left: '0', usedPercent: 100 });
    expect(creditLeft('0', '0')).toEqual({ left: '0', usedPercent: 100 });
    expect(creditLeft(null, '1')).toBeNull();
    expect(creditLeft('1', null)).toBeNull();
  });
});
