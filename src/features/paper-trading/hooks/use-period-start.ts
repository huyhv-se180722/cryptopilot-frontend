import { useMemo } from 'react';
import { periodStart, type Period } from '../model/period';

/**
 * The start of a history period, fixed while the period is unchanged.
 * Read afresh on each render it would move with the clock, change the
 * history query's key on every render and fetch it again and again (429).
 */
export function usePeriodStart(period: Period): string | undefined {
  return useMemo(() => periodStart(period), [period]);
}
