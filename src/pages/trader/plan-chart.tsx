import { useState } from 'react';
import {
  AnalysisChart,
  type ChartCapture,
  type ChartPriceLine,
} from '../../features/chart/components/AnalysisChart';
import type { CandleTimeframe, MarketPair } from '../../types/domain';

/**
 * The chart of a plan's pair on its own market with the plan's lines
 * (SCR-17, SCR-18), on the analysis chart's 1h by default; `captureRef`
 * takes a picture of it for sharing the plan (D-165).
 */
export function PlanChart({
  pair,
  lines,
  captureRef,
}: {
  pair: MarketPair;
  lines: readonly ChartPriceLine[];
  captureRef?: { current: ChartCapture | null };
}) {
  const [timeframe, setTimeframe] = useState<CandleTimeframe>('1h');
  return (
    <AnalysisChart
      market={pair.market}
      symbol={pair.symbol}
      tickSize={pair.tickSize}
      timeframe={timeframe}
      onTimeframeChange={setTimeframe}
      priceLines={lines}
      {...(captureRef ? { captureRef } : {})}
    />
  );
}
