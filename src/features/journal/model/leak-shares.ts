import { fractionToPercent } from '../../../utils/decimal-format';
import { add, divide } from '../../../utils/decimal-math';
import { signOf } from '../../../utils/decimal-sign';

/**
 * Each amount's share of their total as whole percents that add up to 100
 * (largest remainder): rounding each on its own can make 101 or 99. The bar's
 * widths use the same.
 */
export function shares(amounts: readonly string[]): string[] {
  const total = amounts.reduce((sum, amount) => add(sum, amount), '0');
  if (signOf(total) !== 'positive') return amounts.map(() => '0');
  const exact = amounts.map((amount) =>
    Number(fractionToPercent(divide(amount, total, 10), 8)),
  );
  const whole = exact.map(Math.floor);
  let left = 100 - whole.reduce((sum, value) => sum + value, 0);
  exact
    .map((value, index) => ({ index, rest: value - Math.floor(value) }))
    .sort((a, b) => b.rest - a.rest || a.index - b.index)
    .forEach(({ index }) => {
      if (left > 0) {
        whole[index] = (whole[index] ?? 0) + 1;
        left -= 1;
      }
    });
  return whole.map(String);
}
