import type {
  MarketType,
  PerformanceFilter,
  PerformanceLessonCode,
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
  /** Only the trades of a lesson of the Performance page (D-172). */
  lesson: PerformanceLessonCode | '';
  page: number;
}

export const JOURNAL_LESSONS: readonly PerformanceLessonCode[] = [
  'NO_STOP_LOSS',
  'STOP_WIDENED',
  'LATE_ENTRY',
  'MANUAL_CLOSE',
  'LOSS_BEYOND_STOP',
  'AFTER_LOSS',
];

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
    lesson: oneOf(JOURNAL_LESSONS, params.get('lesson')),
    page: Math.max(1, Math.trunc(Number(params.get('page'))) || 1),
  };
}

/** What `GET /journal` is asked: only the filters set. */
export interface JournalQuery {
  page: number;
  status?: PositionStatus;
  market?: MarketType;
  pairId?: string;
  source?: PerformanceSource;
  /** First day counted. */
  from?: string;
  /** First day no longer counted: the API's `to`, one after the last shown. */
  to?: string;
  result?: TradeResult;
  strategyId?: string;
  lesson?: PerformanceLessonCode;
}

export function journalQuery(view: JournalView): JournalQuery {
  return {
    page: view.page,
    ...(view.status ? { status: view.status } : {}),
    ...(view.market === 'all' ? {} : { market: view.market }),
    ...(view.pairId ? { pairId: view.pairId } : {}),
    // With a lesson the API reads no source as SIMULATED; the page means all.
    ...(view.source
      ? { source: view.source }
      : view.lesson
        ? { source: 'ALL' as const }
        : {}),
    ...(view.from ? { from: view.from } : {}),
    ...(view.to ? { to: addDays(view.to, 1) } : {}),
    ...(view.result ? { result: view.result } : {}),
    ...(view.strategyId ? { strategyId: view.strategyId } : {}),
    ...(view.lesson ? { lesson: view.lesson } : {}),
  };
}

/**
 * The journal address listing the trades of a lesson for a Performance
 * filter: its `to` is the first day not counted, the journal's the last one
 * shown; a source of ALL is the journal's default.
 */
export function lessonTradesPath(
  filter: PerformanceFilter,
  lesson: PerformanceLessonCode,
): string {
  const params = new URLSearchParams({ lesson });
  if (filter.source !== 'ALL') params.set('source', filter.source);
  if (filter.market) params.set('market', filter.market);
  if (filter.pairId) params.set('pair', filter.pairId);
  if (filter.strategyId) params.set('strategy', filter.strategyId);
  if (filter.from) params.set('from', filter.from);
  if (filter.to) params.set('to', addDays(filter.to, -1));
  return '/journal?' + params.toString();
}
