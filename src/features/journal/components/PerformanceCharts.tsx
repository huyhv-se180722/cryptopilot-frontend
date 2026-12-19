import { useMemo, useState, type ReactNode } from 'react';
import { ErrorState } from '../../../components/feedback/States';
import { NumericText } from '../../../components/ui/NumericText';
import { Pagination } from '../../../components/ui/Pagination';
import { SegmentedControl } from '../../../components/ui/SegmentedControl';
import { Skeleton } from '../../../components/ui/Skeleton';
import { Table, type Column } from '../../../components/ui/Table';
import { useCopy } from '../../../hooks/use-copy';
import { formatCopy } from '../../../i18n/copy';
import { errorText, messageText } from '../../../i18n/messages';
import type {
  Decimal,
  PerformanceBreakdownKind,
  PerformanceBreakdownRow,
  PerformanceFilter,
} from '../../../types/domain';
import {
  MetricChart,
  type MetricLine,
} from '../../chart/components/MetricChart';
import {
  planAmount,
  planRatio,
} from '../../trading-plan/components/plan-format';
import {
  useEquityCurve,
  usePerformanceBreakdown,
} from '../hooks/use-performance';
import { pairLabel } from '../../../utils/pair-label';
import { withSign } from '../../../utils/decimal-sign';
import { curveSummary, equityCurve } from '../model/equity-curve';
import { PerformanceLock } from './PerformanceLock';
import { AmountValue, PercentValue, RatioValue } from './PerformanceValues';
import { lockedTier } from './performance-errors';

/** A day `yyyy-MM-dd` as `dd/MM`. */
const shortDay = (day: string) => day.slice(8, 10) + '/' + day.slice(5, 7);

function Figure({
  label,
  value,
  note,
}: {
  label: string;
  value: ReactNode;
  note?: string;
}) {
  return (
    <div className="min-w-0">
      <p className="text-xs text-muted">{label}</p>
      <p className="text-xl font-semibold">{value}</p>
      {note && <p className="text-xs text-muted-dim">{note}</p>}
    </div>
  );
}

/**
 * The cumulative net P/L, filled green above 0 and red below, with its
 * highest point and the low of its deepest fall marked; under it, how far
 * it stands below its peak each day (an underwater chart). The figures on
 * top say the same in three numbers. Everything is within the period of
 * the filter.
 */
export function EquityCurveCard({
  filter,
  from,
}: {
  filter: PerformanceFilter;
  /** The first day of the period; null when counted from the first trade. */
  from: string | null;
}) {
  const copy = useCopy();
  const p = copy.performance;
  const curve = useEquityCurve(filter, true);
  const points = useMemo(
    () => equityCurve(curve.data ?? [], from),
    [curve.data, from],
  );
  const summary = useMemo(() => curveSummary(points), [points]);
  const lines = useMemo<readonly MetricLine[]>(() => {
    const series = (value: (point: (typeof points)[number]) => Decimal) =>
      points.map((point) => ({
        time: point.day + 'T00:00:00Z',
        value: value(point),
      }));
    const markers: NonNullable<MetricLine['markers']>[number][] = [];
    if (summary?.peak)
      markers.push({
        time: summary.peak.day + 'T00:00:00Z',
        position: 'above',
        colorToken: '--cp-positive',
        text: formatCopy(p.curvePeakMark, {
          value: withSign(planAmount(summary.peak.value)),
        }),
      });
    if (summary?.deepest)
      markers.push({
        time: summary.deepest.day + 'T00:00:00Z',
        position: 'below',
        colorToken: '--cp-negative',
        text: formatCopy(p.curveTroughMark, {
          value: withSign(planAmount(summary.deepest.cumulative)),
        }),
      });
    return [
      {
        id: 'cumulative',
        colorToken: '--cp-positive',
        scale: 'right',
        format: 'usdt',
        kind: 'baseline',
        points: series((point) => point.cumulative),
        markers,
      },
      {
        id: 'drawdown',
        colorToken: '--cp-warning',
        scale: 'right',
        format: 'usdt',
        kind: 'underwater',
        pane: 1,
        // Its own numbers, in its colour and on a shaded pane: not the upper
        // scale going on below zero a second time.
        scaleColorToken: '--cp-warning',
        title: p.curveUnderwater,
        points: series((point) => point.drawdown),
        ...(summary?.deepest
          ? {
              markers: [
                {
                  time: summary.deepest.day + 'T00:00:00Z',
                  position: 'value' as const,
                  colorToken: '--cp-warning',
                  text: withSign(planAmount(summary.deepest.drawdown)),
                },
              ],
            }
          : {}),
      },
    ];
  }, [points, summary, p]);

  const tier = curve.isError ? lockedTier(curve.error) : undefined;
  if (tier) return <PerformanceLock title={p.curveTitle} tier={tier} />;
  return (
    <section
      aria-labelledby="performance-curve-title"
      className="min-w-0 rounded-xl border border-line bg-surface p-4"
    >
      <div className="mb-3 flex flex-wrap items-start justify-between gap-x-8 gap-y-3">
        <div className="min-w-0">
          <h2
            id="performance-curve-title"
            className="text-sm font-semibold text-fg"
          >
            {p.curveTitle}
          </h2>
          <p className="mt-0.5 text-xs text-muted-x">{p.curveHint}</p>
        </div>
        {summary && (
          <div className="flex flex-wrap gap-x-8 gap-y-2">
            <Figure
              label={p.curveLast}
              value={<AmountValue value={summary.last} />}
            />
            <Figure
              label={p.curvePeak}
              value={
                summary.peak ? (
                  <NumericText signed value={planAmount(summary.peak.value)} />
                ) : (
                  '—'
                )
              }
              {...(summary.peak
                ? {
                    note: formatCopy(p.curveOn, {
                      day: shortDay(summary.peak.day),
                    }),
                  }
                : {})}
            />
            <Figure
              label={p.curveDeepest}
              value={
                summary.deepest ? (
                  <NumericText
                    signed
                    value={planAmount(summary.deepest.drawdown)}
                  />
                ) : (
                  '—'
                )
              }
              {...(summary.deepest
                ? {
                    note: formatCopy(p.curveFrom, {
                      day: shortDay(summary.deepest.day),
                      peak: shortDay(summary.deepest.fromDay),
                    }),
                  }
                : {})}
            />
          </div>
        )}
      </div>
      {curve.isPending ? (
        <Skeleton className="h-[380px] w-full" />
      ) : curve.isError ? (
        <ErrorState
          message={errorText(copy, curve.error)}
          onRetry={() => void curve.refetch()}
        />
      ) : summary ? (
        <>
          <MetricChart
            label={formatCopy(p.curveLabel, {
              value: planAmount(summary.last),
            })}
            lines={lines}
            daily
            note={p.curveDays}
            lastValues={false}
            lowerPaneHeight={90}
            className="h-[380px] w-full"
          />
        </>
      ) : (
        <p className="py-8 text-center text-xs text-muted-dim">
          {messageText(copy, 'MSG41')}
        </p>
      )}
    </section>
  );
}

/** The API's names are English: the ones the app has copy for use it. */
function rowName(
  copy: ReturnType<typeof useCopy>,
  kind: PerformanceBreakdownKind,
  row: PerformanceBreakdownRow,
): string {
  const p = copy.performance;
  if (row.key === null) return p.unassigned;
  // A coin row is named by its symbol; it reads BTC/USDT as everywhere else.
  if (kind === 'coin') return pairLabel(row.label);
  if (kind !== 'market') return row.label;
  if (row.key === 'SPOT') return p.marketspot;
  return row.key === 'FUTURES' ? p.marketfutures : row.label;
}

function BreakdownTable({
  kind,
  filter,
}: {
  kind: PerformanceBreakdownKind;
  filter: PerformanceFilter;
}) {
  const copy = useCopy();
  const p = copy.performance;
  const rows = usePerformanceBreakdown(kind, filter, true);
  const [page, setPage] = useState(1);
  const title = p[`by${kind}`];
  const columns = useMemo<readonly Column<PerformanceBreakdownRow>[]>(
    () => [
      {
        id: 'name',
        header: p.columnName,
        render: (row) => (
          <span className="font-semibold text-fg">
            {rowName(copy, kind, row)}
          </span>
        ),
      },
      {
        id: 'trades',
        header: p.columnTrades,
        numeric: true,
        render: (row) => row.trades,
      },
      {
        id: 'split',
        header: p.columnSplit,
        numeric: true,
        render: (row) => `${row.wins} / ${row.losses} / ${row.breakeven}`,
      },
      {
        id: 'winRate',
        header: p.columnWinRate,
        numeric: true,
        render: (row) => <PercentValue value={row.winRate} />,
      },
      {
        id: 'netPnl',
        header: p.columnNetPnl,
        numeric: true,
        render: (row) => <AmountValue value={row.netPnl} />,
      },
      {
        id: 'profitFactor',
        header: p.columnProfitFactor,
        numeric: true,
        render: (row) => <RatioValue value={row.profitFactor} />,
      },
      {
        id: 'averageR',
        header: p.columnAverageR,
        numeric: true,
        render: (row) =>
          row.averageRealizedR === null ? (
            <RatioValue value={null} />
          ) : (
            <NumericText signed value={planRatio(row.averageRealizedR)} />
          ),
      },
    ],
    [copy, kind, p],
  );

  const tier = rows.isError ? lockedTier(rows.error) : undefined;
  if (tier) return <PerformanceLock title={title} tier={tier} />;
  if (rows.isPending) return <Skeleton className="m-4 h-24" />;
  if (rows.isError)
    return (
      <div className="p-4">
        <ErrorState
          variant="inline"
          message={errorText(copy, rows.error)}
          onRetry={() => void rows.refetch()}
        />
      </div>
    );
  const last = Math.max(1, Math.ceil(rows.data.length / BREAKDOWN_PAGE));
  const start = (Math.min(page, last) - 1) * BREAKDOWN_PAGE;
  return (
    <>
      <Table
        caption={title}
        columns={columns}
        rows={rows.data.slice(start, start + BREAKDOWN_PAGE)}
        rowKey={(row) => row.key ?? 'unassigned'}
        emptyMessage={messageText(copy, 'MSG41')}
        cards
      />
      <div className="px-4 pb-3">
        <Pagination
          page={page}
          total={rows.data.length}
          pageSize={BREAKDOWN_PAGE}
          onChange={setPage}
        />
      </div>
    </>
  );
}

/** Rows of a breakdown page: many coins or strategies would run on. */
const BREAKDOWN_PAGE = 10;

const KINDS: readonly PerformanceBreakdownKind[] = [
  'coin',
  'strategy',
  'market',
];

/**
 * By coin, by strategy or by market, the highest net P/L first, one at a
 * time behind tabs (T-139): only the group shown is read.
 */
export function PerformanceBreakdowns({
  filter,
}: {
  filter: PerformanceFilter;
}) {
  const p = useCopy().performance;
  const [kind, setKind] = useState<PerformanceBreakdownKind>('coin');
  return (
    <section
      aria-labelledby="performance-breakdown-title"
      className="overflow-hidden rounded-xl border border-line bg-surface"
    >
      <div className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-3">
        <h2
          id="performance-breakdown-title"
          className="text-sm font-semibold text-fg"
        >
          {p.breakdownTitle}
        </h2>
        <SegmentedControl
          label={p.breakdownGroups}
          value={kind}
          onChange={setKind}
          options={KINDS.map((value) => ({ value, label: p[`by${value}`] }))}
        />
      </div>
      <div className="p-3">
        <BreakdownTable key={kind} kind={kind} filter={filter} />
      </div>
    </section>
  );
}
