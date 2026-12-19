import { describe, expect, it } from 'vitest';
import { shares } from './leak-shares';

describe('leak shares', () => {
  it('adds up to 100 where rounding each would make 101', () => {
    // 57.69 / 22.53 / 13.19 / 6.59: rounded one by one, 58 + 23 + 13 + 7.
    const result = shares(['105', '41', '24', '12']);
    expect(result).toEqual(['58', '22', '13', '7']);
    expect(result.reduce((sum, value) => sum + Number(value), 0)).toBe(100);
  });

  it('adds up to 100 where rounding each would make 99', () => {
    expect(shares(['1', '1', '1'])).toEqual(['34', '33', '33']);
  });

  it('keeps an exact split as it is', () => {
    expect(shares(['50', '25', '25'])).toEqual(['50', '25', '25']);
  });

  it('gives nothing a share of nothing', () => {
    expect(shares(['0', '0'])).toEqual(['0', '0']);
  });
});
