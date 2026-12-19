import { useMemo } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { BarChart2, Plus } from 'lucide-react';
import { ErrorState } from '../../components/feedback/States';
import { PageHeader } from '../../components/layout/PageHeader';
import { Badge, type Tone } from '../../components/ui/Badge';
import { buttonClassName } from '../../components/ui/button-styles';
import { Pagination } from '../../components/ui/Pagination';
import { Select } from '../../components/ui/Select';
import { Input } from '../../components/ui/Input';
import { Skeleton } from '../../components/ui/Skeleton';
import { Table, type Column } from '../../components/ui/Table';
import { AmountValue } from '../../features/journal/components/PerformanceValues';
import {
  JOURNAL_PAGE_SIZE,
  useJournal,
} from '../../features/journal/hooks/use-journal';
import { useStrategies } from '../../features/journal/hooks/use-journal-entry';
import { usePairOptions } from '../../features/journal/hooks/use-pair-options';
import {
  JOURNAL_RESULTS,
  JOURNAL_SOURCES,
  JOURNAL_STATUSES,
  journalQuery,
  readJournalView,
} from '../../features/journal/model/journal-view';
import {
  MARKET_CHOICES,
  type MarketChoice,
} from '../../features/journal/model/performance-view';
import {
  tradeResult,
  type TradeResult,
} from '../../features/journal/model/trade-result';
import { usePairLookup } from '../../features/market/hooks/use-market-data';
import { DirectionText } from '../../features/trading-plan/components/PlanBadges';
import { planPrice } from '../../features/trading-plan/components/plan-format';
import { useCopy } from '../../hooks/use-copy';
import { formatCopy } from '../../i18n/copy';
import { errorText, messageText } from '../../i18n/messages';
import type { JournalTrade } from '../../types/domain';
import { formatInstantLocal } from '../../utils/instant-format';
import { pairLabel } from '../../utils/pair-label';

const RESULT_TONE: Record<TradeResult, Tone> = {
  WIN: 'success',
  LOSS: 'danger',
  BREAKEVEN: 'neutral',
};

/**
 * Trading journal (SCR-20, UC-22): every filter `GET /journal` takes —
 * status, market, pair, source, period, result and strategy — kept in the
 * URL as the Performance page keeps its own (R1-05). A row opens its facts
 * (SCR-21).
 */
export function JournalPage() {
  const copy = useCopy();
  const j = copy.journal;
  const p = copy.performance;
  const [params, setParams] = useSearchParams();
  const view = readJournalView(params);
  const { status, market, pairId, page } = view;
  const journal = useJournal(journalQuery(view));
  const pairs = usePairOptions(market);
  const strategies = useStrategies();
  const pairOf = usePairLookup();
  const navigate = useNavigate();

  const symbolOf = useMemo(
    () => (trade: JournalTrade) => {
      const pair = pairOf(trade.pairId, trade.market);
      return pair ? pairLabel(pair.symbol) : copy.market.noValue;
    },
    [pairOf, copy.market.noValue],
  );

  const update = (change: Record<string, string>) => {
    const next = new URLSearchParams(params);
    for (const [name, value] of Object.entries(change))
      if (value) next.set(name, value);
      else next.delete(name);
    setParams(next, { replace: true });
  };

  const columns = useMemo<readonly Column<JournalTrade>[]>(
    () => [
      {
        id: 'pair',
        header: j.columnPair,
        render: (trade) => {
          const symbol = symbolOf(trade);
          return (
            <Link
              to={`/journal/${trade.id}`}
              aria-label={formatCopy(j.openTrade, { symbol })}
              className="font-semibold text-fg no-underline hover:text-primary"
            >
              {symbol}
            </Link>
          );
        },
      },
      {
        id: 'market',
        header: j.columnMarket,
        render: (trade) => copy.market[trade.market],
      },
      {
        id: 'direction',
        header: j.columnDirection,
        render: (trade) => <DirectionText direction={trade.direction} />,
      },
      {
        id: 'entry',
        header: j.columnEntry,
        numeric: true,
        render: (trade) => planPrice(trade.entryPrice),
      },
      {
        id: 'exit',
        header: j.columnExit,
        numeric: true,
        render: (trade) =>
          trade.exitPrice === null
            ? copy.market.noValue
            : planPrice(trade.exitPrice),
      },
      {
        id: 'net',
        header: j.columnNetPnl,
        numeric: true,
        render: (trade) => (
          <span title={trade.provisional ? copy.plan.journalProvisional : ''}>
            <AmountValue value={trade.netPnl} />
            {trade.provisional ? '*' : ''}
          </span>
        ),
      },
      {
        id: 'result',
        header: j.columnResult,
        render: (trade) => {
          const result = tradeResult(trade);
          return result ? (
            <Badge tone={RESULT_TONE[result]}>{j[`result${result}`]}</Badge>
          ) : (
            copy.market.noValue
          );
        },
      },
      {
        id: 'source',
        header: j.columnSource,
        render: (trade) => p[`source${trade.source}`],
      },
      {
        id: 'status',
        header: j.columnStatus,
        render: (trade) => copy.plan[`position${trade.status}`],
      },
      {
        id: 'entryTime',
        header: j.columnEntryTime,
        render: (trade) => formatInstantLocal(trade.entryTime),
      },
    ],
    [copy, j, p, symbolOf],
  );

  const performanceQuery = new URLSearchParams();
  if (market !== 'all') performanceQuery.set('market', market);
  if (pairId) performanceQuery.set('pair', pairId);
  const performanceSearch = performanceQuery.toString();
  const pairListed = pairs.some((pair) => pair.pairId === pairId);

  return (
    <div className="w-full">
      <PageHeader
        title={j.title}
        description={j.subtitle}
        actions={
          <>
            <Link
              to={
                '/performance' +
                (performanceSearch ? '?' + performanceSearch : '')
              }
              className={buttonClassName('secondary', 'sm', 'no-underline')}
            >
              <BarChart2 size={13} aria-hidden="true" />
              {j.openPerformance}
            </Link>
            <Link
              to="/journal/new"
              className={buttonClassName('primary', 'sm', 'no-underline')}
            >
              <Plus size={13} aria-hidden="true" />
              {j.recordTrade}
            </Link>
          </>
        }
      />
      {view.leak && (
        <p
          role="status"
          className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-primary-line bg-primary-soft px-4 py-2 text-sm text-fg"
        >
          {formatCopy(j.leakFilter, { leak: p.leakNames[view.leak] })}
          <button
            type="button"
            onClick={() => update({ leak: '', page: '' })}
            className="text-xs font-semibold text-primary"
          >
            {j.lessonFilterClear}
          </button>
        </p>
      )}
      {view.lesson && (
        <p
          role="status"
          className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-primary-line bg-primary-soft px-4 py-2 text-sm text-fg"
        >
          {formatCopy(j.lessonFilter, { lesson: p.lessonNames[view.lesson] })}
          <button
            type="button"
            onClick={() => update({ lesson: '', page: '' })}
            className="text-xs font-semibold text-primary"
          >
            {j.lessonFilterClear}
          </button>
        </p>
      )}
      <section
        aria-label={j.filtersLabel}
        className="mb-4 flex flex-wrap items-center gap-x-6 gap-y-2 rounded-xl border border-line bg-surface px-4 py-2.5"
      >
        <Select
          filter
          label={j.status}
          value={status}
          onChange={(event) => update({ status: event.target.value, page: '' })}
        >
          <option value="">{j.statusAll}</option>
          {JOURNAL_STATUSES.map((each) => (
            <option key={each} value={each}>
              {copy.plan[`position${each}`]}
            </option>
          ))}
        </Select>
        <Select
          filter
          label={p.market}
          value={market}
          onChange={(event) =>
            update({
              market:
                (event.target.value as MarketChoice) === 'all'
                  ? ''
                  : event.target.value,
              pair: '',
              page: '',
            })
          }
        >
          {MARKET_CHOICES.map((each) => (
            <option key={each} value={each}>
              {p[`market${each}`]}
            </option>
          ))}
        </Select>
        <Select
          filter
          label={p.pair}
          value={pairId}
          onChange={(event) => update({ pair: event.target.value, page: '' })}
        >
          <option value="">{p.pairAll}</option>
          {pairId && !pairListed && (
            <option value={pairId}>{copy.market.noValue}</option>
          )}
          {pairs.map((pair) => (
            <option key={pair.pairId} value={pair.pairId}>
              {pair.label}
            </option>
          ))}
        </Select>
        <Select
          filter
          label={p.source}
          value={view.source}
          onChange={(event) => update({ source: event.target.value, page: '' })}
        >
          <option value="">{p.sourceALL}</option>
          {JOURNAL_SOURCES.map((each) => (
            <option key={each} value={each}>
              {p[`source${each}`]}
            </option>
          ))}
        </Select>
        <Input
          filter
          label={p.from}
          type="date"
          value={view.from}
          max={view.to || undefined}
          onChange={(event) => update({ from: event.target.value, page: '' })}
        />
        <Input
          filter
          label={p.to}
          type="date"
          value={view.to}
          min={view.from || undefined}
          onChange={(event) => update({ to: event.target.value, page: '' })}
        />
        <Select
          filter
          label={j.columnResult}
          value={view.result}
          onChange={(event) => update({ result: event.target.value, page: '' })}
        >
          <option value="">{j.resultAll}</option>
          {JOURNAL_RESULTS.map((each) => (
            <option key={each} value={each}>
              {j[`result${each}`]}
            </option>
          ))}
        </Select>
        <Select
          filter
          label={p.strategy}
          value={view.strategyId}
          onChange={(event) =>
            update({ strategy: event.target.value, page: '' })
          }
        >
          <option value="">{p.strategyAll}</option>
          {view.strategyId &&
            !strategies.data?.some((each) => each.id === view.strategyId) && (
              <option value={view.strategyId}>{copy.market.noValue}</option>
            )}
          {strategies.data?.map((each) => (
            <option key={each.id} value={each.id}>
              {each.name}
            </option>
          ))}
        </Select>
      </section>
      {journal.isPending ? (
        <Skeleton className="h-56 w-full" />
      ) : journal.isError ? (
        <ErrorState
          message={errorText(copy, journal.error)}
          onRetry={() => void journal.refetch()}
        />
      ) : (
        <>
          <Table
            cards
            caption={j.tableCaption}
            columns={columns}
            rows={journal.data.items}
            rowKey={(trade) => trade.id}
            onRowClick={(trade) => navigate(`/journal/${trade.id}`)}
            emptyMessage={messageText(copy, 'MSG41')}
          />
          <div className="mt-3">
            <Pagination
              page={page}
              total={journal.data.total}
              pageSize={JOURNAL_PAGE_SIZE}
              onChange={(next) =>
                update({ page: next > 1 ? String(next) : '' })
              }
            />
          </div>
        </>
      )}
    </div>
  );
}
