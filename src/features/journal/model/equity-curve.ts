import type { Decimal, EquityPoint } from '../../../types/domain';
import { addDays } from '../../../utils/business-day';
import { compare, subtract } from '../../../utils/decimal-math';

export interface CurvePoint {
  day: string;
  cumulative: Decimal;
  /** At or below 0: how far under its highest point so far. */
  drawdown: Decimal;
}

/**
 * The API sends only days with an exit: the curve gets its 0 at `from`, or
 * the day before the first exit when that day is `from` itself or there is
 * no `from`, as the chart needs one point per day. The peak starts at that
 * 0, like the backend's maximum drawdown.
 */
export function equityCurve(
  points: readonly EquityPoint[],
  from: string | null | undefined,
): readonly CurvePoint[] {
  const first = points[0];
  if (!first) return [];
  const start = from && from < first.day ? from : addDays(first.day, -1);
  let peak = '0';
  return [
    { day: start, cumulative: '0', drawdown: '0' },
    ...points.map((point) => {
      if (compare(point.cumulativeNetPnl, peak) > 0)
        peak = point.cumulativeNetPnl;
      return {
        day: point.day,
        cumulative: point.cumulativeNetPnl,
        drawdown: subtract(point.cumulativeNetPnl, peak),
      };
    }),
  ];
}

/** What the curve comes to: its last value, highest point and deepest fall. */
export interface CurveSummary {
  last: Decimal;
  /** The highest cumulative net P/L above 0, first day reached; null if never above 0. */
  peak: { day: string; value: Decimal } | null;
  /**
   * The deepest drawdown, below 0: its day, the cumulative net P/L that day
   * and the day of the peak it fell from; null when it never fell.
   */
  deepest: {
    day: string;
    drawdown: Decimal;
    cumulative: Decimal;
    fromDay: string;
  } | null;
}

/** Read from the points of {@link equityCurve}, in the same period. */
export function curveSummary(
  points: readonly CurvePoint[],
): CurveSummary | null {
  const first = points[0];
  if (!first) return null;
  let peak: CurveSummary['peak'] = null;
  let peakDay = first.day;
  let deepest: CurveSummary['deepest'] = null;
  for (const point of points) {
    if (compare(point.drawdown, '0') === 0) peakDay = point.day;
    if (
      compare(point.cumulative, '0') > 0 &&
      (!peak || compare(point.cumulative, peak.value) > 0)
    )
      peak = { day: point.day, value: point.cumulative };
    if (
      compare(point.drawdown, '0') < 0 &&
      (!deepest || compare(point.drawdown, deepest.drawdown) < 0)
    )
      deepest = {
        day: point.day,
        drawdown: point.drawdown,
        cumulative: point.cumulative,
        fromDay: peakDay,
      };
  }
  return { last: points.at(-1)!.cumulative, peak, deepest };
}
