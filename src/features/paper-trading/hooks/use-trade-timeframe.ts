import { useCallback, useState } from 'react';
import type { ChartTimeframe, MarketType } from '../../../types/domain';
import { chartTimeframesOf } from '../../../utils/chart-timeframe';

const STORAGE_KEY = 'cp-trade-timeframe';

function read(): string | null {
  try {
    return window.localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

function write(timeframe: string) {
  try {
    window.localStorage.setItem(STORAGE_KEY, timeframe);
  } catch {
    // Not remembered; the chart still switches.
  }
}

/**
 * The trading chart's timeframe, remembered on this device for every pair
 * as an exchange does (plan section 5): any of the sixteen of TR-35, 1s on
 * Spot only. Without storage (private window,
 * blocked site data) the choice lasts for the page only.
 *
 * `requested`: a timeframe the link asked for (`/chart/spot/BTCUSDT?tf=4h`,
 * "Open in Chart" of an analysis page, R1-01). One of the market's wins
 * over the remembered one and becomes it; any other is ignored.
 */
export function useTradeTimeframe(
  market: MarketType,
  requested: string | null = null,
) {
  const timeframes = chartTimeframesOf(market);
  const [chosen, setTimeframe] = useState<string | null>(() => {
    if (requested !== null && timeframes.some((each) => each === requested)) {
      write(requested);
      return requested;
    }
    return read();
  });
  // 1s is Spot only: a Futures chart opened after it shows 1m.
  const timeframe: ChartTimeframe =
    timeframes.find((each) => each === chosen) ??
    (chosen === '1s' ? '1m' : '1h');
  const choose = useCallback(
    (next: ChartTimeframe) => {
      setTimeframe(next);
      write(next);
    },
    [setTimeframe],
  );
  return [timeframe, choose, timeframes] as const;
}
