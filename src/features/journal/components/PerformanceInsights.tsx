import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge } from '../../../components/ui/Badge';
import { NumericText } from '../../../components/ui/NumericText';
import { useCopy } from '../../../hooks/use-copy';
import { formatCopy } from '../../../i18n/copy';
import type {
  InsightAfterLoss,
  InsightEdges,
  InsightGroup,
  InsightLesson,
  InsightLeaks,
  InsightDiscipline,
  InsightPrevious,
  InsightVerdict,
  PerformanceLessonCode,
} from '../../../types/domain';
import { classNames } from '../../../utils/class-names';
import { fractionToPercent } from '../../../utils/decimal-format';
import { add, compare, divide, subtract } from '../../../utils/decimal-math';
import { addDays } from '../../../utils/business-day';
import { signOf, withSign } from '../../../utils/decimal-sign';
import {
  planAmount,
  planRatio,
} from '../../trading-plan/components/plan-format';
import { AmountValue, PercentValue, RatioValue } from './PerformanceValues';

const card = 'overflow-hidden rounded-xl border border-line bg-surface';
const title = 'text-sm font-semibold text-fg';
const hint = 'mt-0.5 text-xs text-muted-x';

const r = (value: string | null) =>
  value === null ? '—' : withSign(planRatio(value));
const percent = (value: string | null) =>
  value === null ? '—' : fractionToPercent(value, 0) + '%';

/**
 * "Do you have an edge?" (D-169 (1)): the expectancy in R, how it splits into
 * how often and how much the trades win and lose, and whether there are
 * enough trades to judge. Every plan sees it.
 */
export function InsightVerdictCard({
  verdict,
  previous = null,
}: {
  verdict: InsightVerdict;
  /** The period of the same length just before, PRO and PREMIUM (D-169 (1)). */
  previous?: InsightPrevious | null;
}) {
  const p = useCopy().performance;
  const expectancy = verdict.expectancyR;
  const meaning =
    expectancy === null
      ? p.verdictNoR
      : {
          positive: p.verdictMeaningPositive,
          negative: p.verdictMeaningNegative,
          zero: p.verdictMeaningZero,
        }[signOf(expectancy)];
  return (
    <section aria-labelledby="insight-verdict-title" className={card + ' p-4'}>
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <h2 id="insight-verdict-title" className={title}>
          {p.verdictTitle}
        </h2>
        <Badge tone={verdict.enoughTrades ? 'success' : 'warning'} withDot>
          {verdict.enoughTrades
            ? formatCopy(p.verdictEnough, { trades: verdict.trades })
            : formatCopy(p.verdictNotEnough, {
                trades: verdict.trades,
                min: verdict.minTrades,
              })}
        </Badge>
      </div>
      <p className="text-xs text-muted-dim">{p.verdictExpectancy}</p>
      <p className="mt-0.5 text-2xl font-semibold">
        {expectancy === null ? (
          <span className="text-muted-dim">—</span>
        ) : (
          <NumericText signed value={planRatio(expectancy)} suffix="R" />
        )}
      </p>
      {expectancy !== null && (
        <p className="mt-2 text-sm text-fg-2">
          {formatCopy(p.verdictSentence, {
            winRate: percent(verdict.winRate),
            winR: r(verdict.averageWinR),
            lossR: r(verdict.averageLossR),
            expectancy: r(expectancy),
          })}
        </p>
      )}
      <p className="mt-1 text-sm text-fg-2">{meaning}</p>
      <p className={hint}>
        {p.verdictRMeaning}{' '}
        {formatCopy(p.verdictNet, {
          value:
            verdict.totalNetPnl === null
              ? '—'
              : withSign(planAmount(verdict.totalNetPnl)) + ' USDT',
        })}
      </p>
      {previous && <PreviousLine previous={previous} now={expectancy} />}
    </section>
  );
}

/** The previous period's expectancy, and whether this period did better. */
function PreviousLine({
  previous,
  now,
}: {
  previous: InsightPrevious;
  now: string | null;
}) {
  const p = useCopy().performance;
  const before = previous.verdict.expectancyR;
  const days = { from: previous.from, to: addDays(previous.to, -1) };
  if (before === null)
    return (
      <p className="mt-2 border-t border-line pt-2 text-xs text-muted">
        {formatCopy(p.verdictPreviousNoR, days)}
      </p>
    );
  const change = now === null ? 0 : compare(now, before);
  return (
    <p className="mt-2 border-t border-line pt-2 text-xs text-muted">
      {formatCopy(p.verdictPrevious, {
        ...days,
        r: r(before),
        trades: previous.verdict.trades,
      })}
      {change !== 0 && (
        <span
          className={classNames(
            'ml-1 font-semibold',
            change > 0 ? 'text-positive' : 'text-negative',
          )}
        >
          · {change > 0 ? p.verdictBetter : p.verdictWorse}
        </span>
      )}
    </p>
  );
}

function lessonText(
  p: ReturnType<typeof useCopy>['performance'],
  lesson: InsightLesson,
): string {
  const baseline =
    lesson.baseline === 'AS_PLANNED'
      ? formatCopy(p.lessonBaselineAsPlanned, { r: r(lesson.baselineR) })
      : p.lessonBaselineBreakeven;
  return formatCopy(p[`lesson${lesson.code}`], {
    trades: lesson.trades,
    r: r(lesson.expectancyR),
    baseline,
  });
}

/**
 * "What to fix first" (D-169 (3)): the server's lessons, costliest first,
 * each with its cost and a rule to try. FREE sees the first and how many
 * more the plan would show.
 */
export function InsightLessonsCard({
  lessons,
  hidden,
  minTrades,
  tradesOf,
}: {
  lessons: readonly InsightLesson[];
  hidden: number;
  minTrades: number;
  /** The journal address listing the trades of a lesson (D-172). */
  tradesOf?: (code: PerformanceLessonCode) => string;
}) {
  const p = useCopy().performance;
  return (
    <section aria-labelledby="insight-lessons-title" className={card}>
      <div className="border-b border-line px-4 py-3">
        <h2 id="insight-lessons-title" className={title}>
          {p.lessonsTitle}
        </h2>
        <p className={hint}>{p.lessonsHint}</p>
      </div>
      {lessons.length === 0 ? (
        <p className="px-4 py-3 text-sm text-muted">
          {formatCopy(p.lessonsEmpty, { min: minTrades })}
        </p>
      ) : (
        <ol className="m-0 list-none p-0">
          {lessons.map((lesson, index) => (
            <li
              key={lesson.code}
              className="flex gap-3 border-b border-line px-4 py-3 last:border-b-0"
            >
              <span
                aria-hidden="true"
                className="flex size-6 shrink-0 items-center justify-center rounded-full bg-raised text-xs font-semibold text-fg-2"
              >
                {index + 1}
              </span>
              <div className="min-w-0">
                <p className="text-sm text-fg">{lessonText(p, lesson)}</p>
                <p className="mt-0.5 text-xs font-semibold text-negative">
                  {lesson.impactR === null
                    ? formatCopy(p.lessonCost, {
                        amount: planAmount(lesson.impactAmount),
                      })
                    : formatCopy(p.lessonCostR, {
                        amount: planAmount(lesson.impactAmount),
                        r: planRatio(lesson.impactR),
                      })}
                </p>
                <p className={hint}>{p[`rule${lesson.code}`]}</p>
                {tradesOf && (
                  <Link
                    to={tradesOf(lesson.code)}
                    className="mt-1 inline-block text-xs font-medium"
                  >
                    {p.lessonTrades}
                  </Link>
                )}
              </div>
            </li>
          ))}
        </ol>
      )}
      {hidden > 0 && (
        <p className="border-t border-line px-4 py-2 text-xs">
          <Link to="/subscription" className="font-medium">
            {formatCopy(p.lessonsHidden, { count: hidden })}
          </Link>
        </p>
      )}
    </section>
  );
}

interface Step {
  id: string;
  label: string;
  note?: string;
  /** Signed: what the step adds to the running total. */
  amount: string;
  total?: boolean;
}

/** A bar as wide as the step against the largest one; for layout only. */
function width(amount: string, largest: string): string {
  if (compare(largest, '0') === 0) return '0%';
  const share = divide(amount.replace('-', ''), largest, 4, 'half-up');
  return Math.max(Number(share) * 100, 1) + '%';
}

/**
 * "Where did the money go?" (D-169 (2)): from the result the plans allowed,
 * each measured leak, down to the net P/L. The start is the server's figures
 * added back: net + leaks + fees − funding.
 */
export function InsightLeaksCard({ leaks }: { leaks: InsightLeaks }) {
  const p = useCopy().performance;
  const start = [
    leaks.lateEntry.amount,
    leaks.lossBeyondStop.amount,
    leaks.givebackBeforeManualClose.amount,
    leaks.fees,
  ].reduce(
    (sum, value) => add(sum, value),
    subtract(leaks.netPnl, leaks.funding),
  );
  const detail = (trades: number, value: string) =>
    formatCopy(p.leaksTrades, { count: trades, r: planRatio(value) });
  const steps: Step[] = [
    { id: 'start', label: p.leaksStart, amount: start, total: true },
    {
      id: 'late',
      label: p.leaksLateEntry,
      note:
        p.leaksLateEntryHint +
        ' · ' +
        detail(leaks.lateEntry.trades, leaks.lateEntry.r),
      amount: subtract('0', leaks.lateEntry.amount),
    },
    {
      id: 'beyond',
      label: p.leaksBeyondStop,
      note:
        p.leaksBeyondStopHint +
        ' · ' +
        detail(leaks.lossBeyondStop.trades, leaks.lossBeyondStop.r),
      amount: subtract('0', leaks.lossBeyondStop.amount),
    },
    {
      id: 'giveback',
      label: p.leaksGiveback,
      note:
        p.leaksGivebackHint +
        ' · ' +
        detail(
          leaks.givebackBeforeManualClose.trades,
          leaks.givebackBeforeManualClose.r,
        ),
      amount: subtract('0', leaks.givebackBeforeManualClose.amount),
    },
    { id: 'fees', label: p.leaksFees, amount: subtract('0', leaks.fees) },
    {
      id: 'funding',
      label: p.leaksFunding,
      note: p.leaksFundingHint,
      amount: leaks.funding,
    },
    { id: 'end', label: p.leaksEnd, amount: leaks.netPnl, total: true },
  ];
  const largest = steps
    .map((step) => step.amount.replace('-', ''))
    .reduce((max, value) => (compare(value, max) > 0 ? value : max), '0');
  return (
    <section aria-labelledby="insight-leaks-title" className={card}>
      <div className="border-b border-line px-4 py-3">
        <h2 id="insight-leaks-title" className={title}>
          {p.leaksTitle}
        </h2>
        <p className={hint}>{p.leaksHint}</p>
      </div>
      <ul
        aria-label={formatCopy(p.leaksChart, {
          start: planAmount(start),
          end: planAmount(leaks.netPnl),
        })}
        className="m-0 list-none p-0"
      >
        {steps.map((step) => {
          const sign = signOf(step.amount);
          const bar = step.total
            ? 'bg-fg-2'
            : sign === 'negative'
              ? 'bg-negative'
              : 'bg-positive';
          return (
            <li
              key={step.id}
              className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 border-b border-line px-4 py-2 last:border-b-0"
            >
              <div className="min-w-0">
                <p
                  className={
                    'text-sm ' +
                    (step.total ? 'font-semibold text-fg' : 'text-fg-2')
                  }
                >
                  {step.label}
                </p>
                {step.note && <p className={hint}>{step.note}</p>}
                <span className="mt-1 block h-1.5 rounded-full bg-raised">
                  <span
                    className={'block h-1.5 rounded-full ' + bar}
                    style={{ width: width(step.amount, largest) }}
                  />
                </span>
              </div>
              <span className="text-sm font-semibold">
                <AmountValue value={step.amount} plain={step.total === true} />
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function GroupColumn({ label, group }: { label: string; group: InsightGroup }) {
  const p = useCopy().performance;
  return (
    <div className="min-w-0 px-4 py-3">
      <h3 className="mb-2 text-xs font-semibold text-fg-2">{label}</h3>
      <dl className="m-0 grid grid-cols-2 gap-x-3 gap-y-1.5 text-sm">
        <dt className="text-xs text-muted-dim">{p.disciplineTrades}</dt>
        <dd className="m-0 text-right font-mono">{group.trades}</dd>
        <dt className="text-xs text-muted-dim">{p.disciplineWinRate}</dt>
        <dd className="m-0 text-right">
          <PercentValue value={group.winRate} />
        </dd>
        <dt className="text-xs text-muted-dim">{p.disciplineExpectancy}</dt>
        <dd className="m-0 text-right">
          {group.expectancyR === null ? (
            <RatioValue value={null} />
          ) : (
            <NumericText signed value={planRatio(group.expectancyR)} />
          )}
        </dd>
        <dt className="text-xs text-muted-dim">{p.disciplineNet}</dt>
        <dd className="m-0 text-right">
          <AmountValue value={group.netPnl} />
        </dd>
      </dl>
    </div>
  );
}

/**
 * As planned against off plan (D-169 (3)), then each way of leaving the plan
 * on its own; a trade may count in several of them.
 */
export function InsightDisciplineCard({
  discipline,
}: {
  discipline: InsightDiscipline;
}) {
  const p = useCopy().performance;
  const total = discipline.asPlanned.trades + discipline.offPlan.trades;
  return (
    <section aria-labelledby="insight-discipline-title" className={card}>
      <div className="border-b border-line px-4 py-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <h2 id="insight-discipline-title" className={title}>
            {p.disciplineTitle}
          </h2>
          <Badge tone="info">
            {formatCopy(p.disciplineRate, {
              kept: discipline.asPlanned.trades,
              total,
            })}
          </Badge>
        </div>
        <p className={hint}>{p.disciplineHint}</p>
      </div>
      <div className="grid grid-cols-2 divide-x divide-line border-b border-line">
        <GroupColumn
          label={p.disciplineAsPlanned}
          group={discipline.asPlanned}
        />
        <GroupColumn label={p.disciplineOffPlan} group={discipline.offPlan} />
      </div>
      <table className="w-full text-sm">
        <caption className="px-4 pt-3 text-left text-xs font-semibold text-fg-2">
          {p.disciplineBreach}
        </caption>
        <thead>
          <tr className="text-xs text-muted-dim">
            <th scope="col" className="px-4 py-1.5 text-left font-normal">
              <span className="sr-only">{p.disciplineBreach}</span>
            </th>
            <th scope="col" className="px-2 py-1.5 text-right font-normal">
              {p.disciplineTrades}
            </th>
            <th scope="col" className="px-2 py-1.5 text-right font-normal">
              {p.disciplineExpectancy}
            </th>
            <th scope="col" className="px-4 py-1.5 text-right font-normal">
              {p.disciplineNet}
            </th>
          </tr>
        </thead>
        <tbody>
          {discipline.breaches.map(({ breach, figures }) => (
            <tr key={breach} className="border-t border-line">
              <th scope="row" className="px-4 py-2 text-left font-normal">
                {p[`breach${breach}`]}
              </th>
              <td className="px-2 py-2 text-right font-mono">
                {figures.trades}
              </td>
              <td className="px-2 py-2 text-right">
                {figures.expectancyR === null ? (
                  <RatioValue value={null} />
                ) : (
                  <NumericText signed value={planRatio(figures.expectancyR)} />
                )}
              </td>
              <td className="px-4 py-2 text-right">
                <AmountValue value={figures.netPnl} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

/**
 * After a loss (D-172): the trades entered soon after one of the Trader's
 * losing trades closed against the others, and whether more was risked.
 */
export function InsightAfterLossCard({
  afterLoss,
}: {
  afterLoss: InsightAfterLoss;
}) {
  const p = useCopy().performance;
  const { averageRiskAfterLoss: after, averageRiskOtherwise: other } =
    afterLoss;
  return (
    <section aria-labelledby="insight-after-loss-title" className={card}>
      <div className="border-b border-line px-4 py-3">
        <h2 id="insight-after-loss-title" className={title}>
          {p.afterLossTitle}
        </h2>
        <p className={hint}>
          {formatCopy(p.afterLossHint, { minutes: afterLoss.windowMinutes })}
        </p>
      </div>
      <div className="grid grid-cols-2 divide-x divide-line border-b border-line">
        <GroupColumn label={p.afterLossSoon} group={afterLoss.soonAfterLoss} />
        <GroupColumn label={p.afterLossOther} group={afterLoss.otherTrades} />
      </div>
      <p
        className={classNames(
          'px-4 py-3 text-xs',
          afterLoss.riskRatio !== null && compare(afterLoss.riskRatio, '1') > 0
            ? 'font-semibold text-negative'
            : 'text-muted',
        )}
      >
        {after === null || other === null || afterLoss.riskRatio === null
          ? p.afterLossRiskNone
          : formatCopy(p.afterLossRisk, {
              after: planAmount(after),
              other: planAmount(other),
              ratio: planRatio(afterLoss.riskRatio),
            })}
      </p>
    </section>
  );
}

const EDGE_DIMENSIONS = [
  'setupScore',
  'direction',
  'timeframe',
  'hour',
] as const;
type EdgeDimension = (typeof EDGE_DIMENSIONS)[number];

/**
 * Where the edge is (D-169 (1), D-172): the trades split by setup score
 * band, direction, timeframe and hour of entry, one split at a time; a group
 * smaller than the lesson minimum is marked as too small to read.
 */
export function InsightEdgesCard({
  edges,
  minTrades,
}: {
  edges: InsightEdges;
  minTrades: number;
}) {
  const p = useCopy().performance;
  const [dimension, setDimension] = useState<EdgeDimension>('setupScore');
  const labels: Record<EdgeDimension, string> = {
    setupScore: p.edgesSetupScore,
    direction: p.edgesDirection,
    timeframe: p.edgesTimeframe,
    hour: p.edgesHour,
  };
  const label = (key: string) =>
    dimension === 'direction' && (key === 'LONG' || key === 'SHORT')
      ? p[`edges${key}`]
      : key;
  const rows = edges[dimension];
  return (
    <section aria-labelledby="insight-edges-title" className={card}>
      <div className="border-b border-line px-4 py-3">
        <h2 id="insight-edges-title" className={title}>
          {p.edgesTitle}
        </h2>
        <p className={hint}>{formatCopy(p.edgesHint, { min: minTrades })}</p>
        <div
          role="tablist"
          aria-label={p.edgesTabsLabel}
          className="mt-2 flex flex-wrap gap-1"
        >
          {EDGE_DIMENSIONS.map((each) => (
            <button
              key={each}
              type="button"
              role="tab"
              aria-selected={dimension === each}
              onClick={() => setDimension(each)}
              className={classNames(
                'h-7 rounded-md px-2.5 text-xs font-semibold',
                dimension === each
                  ? 'bg-raised text-fg'
                  : 'text-muted-x hover:text-fg-2',
              )}
            >
              {labels[each]}
            </button>
          ))}
        </div>
      </div>
      {rows.length === 0 ? (
        <p className="px-4 py-3 text-sm text-muted">{p.edgesEmpty}</p>
      ) : (
        <table className="w-full text-sm">
          <caption className="sr-only">{labels[dimension]}</caption>
          <thead>
            <tr className="text-xs text-muted-dim">
              <th scope="col" className="px-4 py-1.5 text-left font-normal">
                {p.edgesGroup}
              </th>
              <th scope="col" className="px-2 py-1.5 text-right font-normal">
                {p.disciplineTrades}
              </th>
              <th scope="col" className="px-2 py-1.5 text-right font-normal">
                {p.disciplineWinRate}
              </th>
              <th scope="col" className="px-2 py-1.5 text-right font-normal">
                {p.disciplineExpectancy}
              </th>
              <th scope="col" className="px-4 py-1.5 text-right font-normal">
                {p.disciplineNet}
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ key, figures }) => {
              const few = figures.trades < minTrades;
              return (
                <tr
                  key={key}
                  className={classNames(
                    'border-t border-line',
                    few && 'text-muted',
                  )}
                >
                  <th scope="row" className="px-4 py-2 text-left font-normal">
                    {label(key)}
                    {few && (
                      <span className="ml-1.5 text-xs text-muted-dim">
                        ({p.edgesFew})
                      </span>
                    )}
                  </th>
                  <td className="px-2 py-2 text-right font-mono">
                    {figures.trades}
                  </td>
                  <td className="px-2 py-2 text-right">
                    <PercentValue value={figures.winRate} />
                  </td>
                  <td className="px-2 py-2 text-right">
                    {figures.expectancyR === null ? (
                      <RatioValue value={null} />
                    ) : (
                      <NumericText
                        signed
                        value={planRatio(figures.expectancyR)}
                      />
                    )}
                  </td>
                  <td className="px-4 py-2 text-right">
                    <AmountValue value={figures.netPnl} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </section>
  );
}
