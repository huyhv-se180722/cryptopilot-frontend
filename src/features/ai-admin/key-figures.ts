import { formatUsd } from '../market/coin-market';
import {
  compactDecimal,
  compareDecimal,
  groupThousands,
  subtractDecimal,
  toFixedDecimal,
} from '../../utils/decimal-format';

/**
 * "$3.42", and for the cents a single call costs "$0.0003": two places
 * from one cent up, enough places below it to show the first digits.
 */
export function usd(value: string): string {
  if (compareDecimal(value, '0') === 0) return '$0';
  if (compareDecimal(value, '0.01') >= 0)
    return '$' + groupThousands(toFixedDecimal(value, 2));
  return formatUsd(value).replace(/0+$/, '');
}

/** "64", "1,912", "212.7K", "18.4M": a count of calls or tokens. */
export function compactCount(value: number): string {
  if (value < 1000) return String(value);
  return compactDecimal(String(value)).replace(/\.?0+(?=[KMBT]$)/, '');
}

/** "1,912": a count in full. */
export function fullCount(value: number): string {
  return groupThousands(String(value));
}

/**
 * The OpenRouter credit left and the share used, from what was bought and
 * what was spent; null when OpenRouter did not give both.
 */
export function creditLeft(
  totalCredits: string | null,
  totalUsage: string | null,
): { left: string; usedPercent: number } | null {
  if (totalCredits === null || totalUsage === null) return null;
  const left = subtractDecimal(totalCredits, totalUsage);
  const bought = Number(totalCredits);
  const usedPercent =
    bought > 0
      ? Math.min(100, Math.max(0, (Number(totalUsage) / bought) * 100))
      : 100;
  return { left: compareDecimal(left, '0') < 0 ? '0' : left, usedPercent };
}
