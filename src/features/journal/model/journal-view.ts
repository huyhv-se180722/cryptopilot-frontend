import type {
  MarketType,
  PerformanceSource,
  PositionStatus,
} from '../../../types/domain';
import { addDays, isDay } from '../../../utils/business-day';
import { marketOfParam, type MarketChoice } from './performance-view';
import type { TradeResult } from './trade-result';

export const JOURNAL_STATUSES: readonly PositionStatus[] = ['OPEN', 'CLOSED'];
/** The sources a trade comes from; absent from the URL means all of them. */
export const JOURNAL_SOURCES: readonly Exclude<PerformanceSource, 'ALL'>[] = [
  'SIMULATED',
  'DEMO_ORDER',
  'MANUAL',
];
export const JOURNAL_RESULTS: readonly TradeResult[] = [
  'WIN',
  'LOSS',
  'BREAKEVEN',
];

/**
 * The filters of SCR-20 as the Trader sees them, kept in the URL as the
 * Performance page keeps its own (R1-05): `status`, `market`, `pair`,
 * `source`, `from` and `to` (days, both shown), `result`, `strategy`,
 * `page`. A value the page does not offer is read as no filter.
 */
export interface JournalView {
  status: PositionStatus | '';
  market: MarketChoice;
  pairId: string;
  source: Exclude<PerformanceSource, 'ALL'> | '';
  from: string;
  to: string;
  result: TradeResult | '';
  strategyId: string;
  page: number;
}

const oneOf = <T extends string>(
  values: readonly T[],
  value: string | null,
): T | '' => values.find((each) => each === value) ?? '';

export function readJournalView(params: URLSearchParams): JournalView {
  const day = (value: string | null) =>
    value !== null && isDay(value) ? value : '';
  return {
    status: oneOf(JOURNAL_STATUSES, params.get('status')),
    market: marketOfParam(params.get('market')),
    pairId: params.get('pair') ?? '',
    source: oneOf(JOURNAL_SOURCES, params.get('source')),
    from: day(params.get('from')),
    to: day(params.get('to')),
    result: oneOf(JOURNAL_RESULTS, params.get('result')),
    strategyId: params.get('strategy') ?? '',
    page: Math.max(1, Math.trunc(Number(params.get('page'))) || 1),
  };
}

/** What `GET /journal` is asked: only the filters set. */
export interface JournalQuery {
  page: number;
  status?: PositionStatus;
  market?: MarketType;
  pairId?: string;
  source?: Exclude<PerformanceSource, 'ALL'>;
  /** First day counted. */
  from?: string;
  /** First day no longer counted: the API's `to`, one after the last shown. */
  to?: string;
  result?: TradeResult;
  strategyId?: string;
}

export function journalQuery(view: JournalView): JournalQuery {
  return {
    page: view.page,
    ...(view.status ? { status: view.status } : {}),
    ...(view.market === 'all' ? {} : { market: view.market }),
    ...(view.pairId ? { pairId: view.pairId } : {}),
    ...(view.source ? { source: view.source } : {}),
    ...(view.from ? { from: view.from } : {}),
    ...(view.to ? { to: addDays(view.to, 1) } : {}),
    ...(view.result ? { result: view.result } : {}),
    ...(view.strategyId ? { strategyId: view.strategyId } : {}),
  };
}
