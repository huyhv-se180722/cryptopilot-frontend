import { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { BookOpen } from 'lucide-react';
import { EmptyState, ErrorState } from '../../components/feedback/States';
import { PageHeader } from '../../components/layout/PageHeader';
import { buttonClassName } from '../../components/ui/button-styles';
import { Skeleton } from '../../components/ui/Skeleton';
import {
  PerformanceAdvancedCard,
  PerformanceCards,
} from '../../features/journal/components/PerformanceCards';
import {
  EquityCurveCard,
  PerformanceBreakdowns,
} from '../../features/journal/components/PerformanceCharts';
import { PerformanceFilters } from '../../features/journal/components/PerformanceFilters';
import {
  InsightAfterLossCard,
  InsightDisciplineCard,
  InsightEdgesCard,
  InsightLeaksCard,
  InsightLessonsCard,
  InsightVerdictCard,
} from '../../features/journal/components/PerformanceInsights';
import {
  leakTradesPath,
  lessonTradesPath,
} from '../../features/journal/model/journal-view';
import { PerformanceAiReviewCard } from '../../features/journal/components/PerformanceAiReview';
import { PerformanceLock } from '../../features/journal/components/PerformanceLock';
import { filterErrors } from '../../features/journal/components/performance-errors';
import { usePairOptions } from '../../features/journal/hooks/use-pair-options';
import {
  usePerformanceBreakdown,
  usePerformanceInsights,
  usePerformanceSummary,
} from '../../features/journal/hooks/use-performance';
import {
  readView,
  viewFilter,
  viewParams,
  type PerformanceView,
} from '../../features/journal/model/performance-view';
import { useCopy } from '../../hooks/use-copy';
import { useFeature } from '../../hooks/use-entitlement';
import { errorText, messageText } from '../../i18n/messages';
import { businessDay } from '../../utils/business-day';

/**
 * Performance dashboard (SCR-23, UC-25, BR-41, BR-42, BR-62), in the order
 * a trader asks: what came out (the key figures, then the curve), why (the
 * AI review), what to fix (D-169: the edge, what to fix first, where the
 * money went, as planned vs off plan, after a loss, where the edge is), and
 * last what to look up (the breakdowns, every metric behind a toggle). FREE
 * sees the verdict and one lesson, and never calls the four reads its plan
 * does not open.
 */
export function PerformancePage() {
  const copy = useCopy();
  const p = copy.performance;
  const [params, setParams] = useSearchParams();
  const view = readView(params);
  const today = businessDay();
  const access = useFeature('ADVANCED_PERFORMANCE');
  const filter = viewFilter(view, today, access !== 'locked');
  const summary = usePerformanceSummary(filter);
  const insights = usePerformanceInsights(filter);
  const advanced = summary.data?.advanced;
  // An unknown plan waits for the server's answer on `advanced`.
  const advancedOn =
    access === 'allowed' ? advanced !== null : advanced != null;
  const pairs = usePairOptions(view.market);

  const strategyRows = usePerformanceBreakdown(
    'strategy',
    viewFilter(view, today, false),
    advancedOn,
  );
  const strategies = useMemo(
    () =>
      strategyRows.data?.flatMap((row) =>
        row.key === null ? [] : [{ id: row.key, label: row.label }],
      ) ?? [],
    [strategyRows.data],
  );

  const change = (next: Partial<PerformanceView>) => {
    const merged = { ...view, ...next };
    // Another market may not list the chosen pair.
    if (next.market !== undefined && next.market !== view.market)
      merged.pairId = '';
    setParams(viewParams(merged), { replace: true });
  };

  const errors = summary.isError
    ? filterErrors(copy, summary.error, view.to || today)
    : {};
  const journalQuery = new URLSearchParams();
  if (view.market !== 'all') journalQuery.set('market', view.market);
  if (view.pairId) journalQuery.set('pair', view.pairId);
  const journalSearch = journalQuery.toString();

  return (
    <div className="w-full">
      <PageHeader
        title={p.title}
        description={p.subtitle}
        actions={
          <Link
            to={'/journal' + (journalSearch ? '?' + journalSearch : '')}
            className={buttonClassName('secondary', 'sm', 'no-underline')}
          >
            <BookOpen size={13} aria-hidden="true" />
            {p.openJournal}
          </Link>
        }
      />
      <PerformanceFilters
        view={view}
        pairs={pairs}
        strategies={advancedOn ? strategies : null}
        errors={errors}
        onChange={change}
      />
      {summary.isPending ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
          {[0, 1, 2, 3, 4].map((n) => (
            <Skeleton key={n} className="h-20 w-full" />
          ))}
        </div>
      ) : summary.isError ? (
        Object.keys(errors).length === 0 && (
          <ErrorState
            message={errorText(copy, summary.error)}
            onRetry={() => void summary.refetch()}
          />
        )
      ) : summary.data.trades === 0 ? (
        <EmptyState title={messageText(copy, 'MSG41')} />
      ) : (
        <div className="flex flex-col gap-4">
          {/* What came out, and how it went over time. */}
          <PerformanceCards summary={summary.data} />
          {advancedOn ? (
            <EquityCurveCard
              filter={filter}
              from={filter.from ?? summary.data.from}
            />
          ) : (
            <PerformanceLock title={p.curveTitle} />
          )}
          {/* Why: the AI's reading of everything below. */}
          <PerformanceAiReviewCard filter={filter} />
          {/* What to fix. */}
          <section aria-label={p.insightsLabel} className="flex flex-col gap-4">
            {insights.isPending ? (
              <Skeleton className="h-40 w-full" />
            ) : insights.isError ? (
              <ErrorState
                message={errorText(copy, insights.error)}
                onRetry={() => void insights.refetch()}
              />
            ) : (
              <>
                {/*
                 * Two columns that stack on their own, so a taller card never
                 * leaves a hole beside a shorter one; a card is never
                 * stretched past its content. One column below xl, in reading
                 * order: the most to act on first.
                 */}
                <div className="flex flex-col gap-4 xl:grid xl:grid-cols-2 xl:items-start">
                  <div className="contents xl:flex xl:flex-col xl:gap-4">
                    <div className="order-1 xl:order-none">
                      <InsightVerdictCard
                        verdict={insights.data.verdict}
                        previous={insights.data.previous}
                      />
                    </div>
                    {insights.data.leaks && (
                      <div className="order-3 xl:order-none">
                        <InsightLeaksCard
                          leaks={insights.data.leaks}
                          tradesOf={(leak) => leakTradesPath(filter, leak)}
                        />
                      </div>
                    )}
                    {insights.data.afterLoss && (
                      <div className="order-5 xl:order-none">
                        <InsightAfterLossCard
                          afterLoss={insights.data.afterLoss}
                        />
                      </div>
                    )}
                  </div>
                  <div className="contents xl:flex xl:flex-col xl:gap-4">
                    <div className="order-2 xl:order-none">
                      <InsightLessonsCard
                        lessons={insights.data.lessons}
                        hidden={insights.data.lessonsHidden}
                        minTrades={insights.data.lessonMinTrades}
                        tradesOf={(code) => lessonTradesPath(filter, code)}
                      />
                    </div>
                    {insights.data.discipline && (
                      <div className="order-4 xl:order-none">
                        <InsightDisciplineCard
                          discipline={insights.data.discipline}
                        />
                      </div>
                    )}
                    {insights.data.edges && (
                      <div className="order-6 xl:order-none">
                        <InsightEdgesCard
                          edges={insights.data.edges}
                          minTrades={insights.data.lessonMinTrades}
                        />
                      </div>
                    )}
                  </div>
                </div>
                {!insights.data.afterLoss || !insights.data.edges ? (
                  <PerformanceLock title={p.insightsLockTitle} />
                ) : null}
              </>
            )}
          </section>
          {/* To look things up. */}
          {advancedOn ? (
            <PerformanceBreakdowns filter={filter} />
          ) : (
            <PerformanceLock title={p.breakdownTitle} />
          )}
          {summary.data.advanced ? (
            <details className="group">
              <summary className="mb-2 cursor-pointer text-sm font-medium text-fg-2">
                {p.detailsToggle}
              </summary>
              <PerformanceAdvancedCard advanced={summary.data.advanced} />
            </details>
          ) : (
            <PerformanceLock title={p.advancedTitle} />
          )}
        </div>
      )}
    </div>
  );
}
