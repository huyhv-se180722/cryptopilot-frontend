import { useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ChevronLeft,
  Loader2,
  LogOut,
  Share2,
  SlidersHorizontal,
} from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { buttonClassName } from '../../components/ui/button-styles';
import { ErrorState } from '../../components/feedback/States';
import { Skeleton } from '../../components/ui/Skeleton';
import { useCopy } from '../../hooks/use-copy';
import { errorText } from '../../i18n/messages';
import { usePairLookup } from '../../features/market/hooks/use-market-data';
import { PlanActions } from '../../features/trading-plan/components/PlanActions';
import {
  DirectionText,
  PlanStatusBadge,
} from '../../features/trading-plan/components/PlanBadges';
import {
  PlanHistoryPanel,
  PlanInputsPanel,
  PlanSnapshotPanel,
  PlanWarningsPanel,
} from '../../features/trading-plan/components/PlanDetailPanels';
import { PlanPositionPanel } from '../../features/trading-plan/components/PlanPosition';
import { PlanSummary } from '../../features/trading-plan/components/PlanSummary';
import { PositionLevelsDialog } from '../../features/trading-plan/components/PositionLevelsDialog';
import { ClosePositionDialog } from '../../features/trading-plan/components/ClosePositionDialog';
import { planLines } from '../../features/trading-plan/components/plan-lines';
import {
  usePlan,
  usePositionUpdates,
} from '../../features/trading-plan/hooks/use-plans';
import { pairLabel } from '../../utils/pair-label';
import { useMySharedPlanPost } from '../../features/community/hooks/use-community';
import { SharedPlanPostLink } from '../../features/community/components/SharedPlanPostLink';
import type { ChartCapture } from '../../features/chart/components/AnalysisChart';
import {
  canvasFile,
  planSharePath,
  planShareState,
} from '../../features/community/components/plan-share';
import { PlanChart } from './plan-chart';

/**
 * SCR-18 Trading Plan Detail (SRS 3.5.3, UC-18, UC-19): a summary card
 * (the pair, named from the market lists by the plan's pair id (FEQ-01),
 * its status, the actions, the price ladder and key figures), the chart of that
 * market with the plan's entry, stop loss, take profit and estimated
 * liquidation, the inputs, calculation snapshot, warnings, status history
 * and the actions; an executed plan shows its position, drawn on the chart
 * at its fill and current levels, whose stop loss and take profit can be
 * moved while it is open (D-124). A plan past its draft can be shared in
 * a community post with a picture of this chart (D-165). The MSG42
 * disclaimer is in the shell footer.
 */
export function PlanDetailPage() {
  const copy = useCopy();
  const p = copy.plan;
  const { planId = '' } = useParams();
  const query = usePlan(planId);
  const plan = query.data;
  const missing = query.missing;
  const pairOf = usePairLookup();
  const pair = plan ? pairOf(plan.pairId, plan.market) : undefined;
  const [editingLevels, setEditingLevels] = useState(false);
  const [closing, setClosing] = useState(false);
  // An exit by the engine shows here without a reload (T-048b).
  usePositionUpdates();
  // The chart reads the candles of the plan's own market.
  const charted = pair && plan && pair.market === plan.market ? pair : null;
  const navigate = useNavigate();
  const capture = useRef<ChartCapture | null>(null);
  const [capturing, setCapturing] = useState(false);
  // T-166: a shared plan opens its post instead of being shared again.
  const sharedPost = useMySharedPlanPost(
    plan && plan.status !== 'DRAFT' ? plan.id : null,
  );

  async function share() {
    if (!plan) return;
    setCapturing(true);
    const canvas = capture.current?.() ?? null;
    const name = `${pair?.symbol ?? 'plan'}-${plan.direction.toLowerCase()}.png`;
    const image = canvas ? await canvasFile(canvas, name) : null;
    setCapturing(false);
    navigate(planSharePath(plan.id), { state: planShareState(image) });
  }

  return (
    <div className="w-full">
      <Link
        to="/plans"
        className="mb-3 inline-flex items-center gap-1 text-xs text-muted no-underline hover:text-fg-2"
      >
        <ChevronLeft size={13} aria-hidden="true" />
        {p.backToList}
      </Link>
      {query.isPending ? (
        <Skeleton className="h-96 w-full" />
      ) : missing ? (
        <p
          role="alert"
          className="rounded-xl border border-line bg-surface p-6 text-sm text-muted"
        >
          {p.notFound}
        </p>
      ) : query.isError || !plan ? (
        <ErrorState
          message={errorText(copy, query.error)}
          onRetry={() => void query.refetch()}
        />
      ) : (
        <>
          <section
            aria-labelledby="plan-detail-title"
            className="mb-4 flex flex-col gap-4 rounded-xl border border-line bg-surface p-4"
          >
            <header className="flex flex-wrap items-center gap-x-3 gap-y-3">
              <h1
                id="plan-detail-title"
                className="text-xl font-semibold text-fg"
              >
                {pair && `${pairLabel(pair.symbol)} `}
                <span className={pair ? 'font-normal text-muted' : undefined}>
                  {p.detailTitle}
                </span>
              </h1>
              <span className="rounded border border-line px-1.5 text-xs font-semibold text-muted">
                {plan.market === 'futures'
                  ? `${copy.market.futures}${plan.leverage ? ` · ${plan.leverage}x` : ''}`
                  : copy.market.spot}
              </span>
              <DirectionText direction={plan.direction} />
              <PlanStatusBadge status={plan.status} />
              <div className="ml-auto flex flex-wrap items-center gap-2">
                {plan.status !== 'DRAFT' && sharedPost.data && (
                  <SharedPlanPostLink postId={sharedPost.data} />
                )}
                {plan.status !== 'DRAFT' && !sharedPost.data && (
                  <Button
                    variant="secondary"
                    onClick={() => void share()}
                    disabled={capturing || sharedPost.isPending}
                    title={copy.community.sharedPlan.shareHint}
                  >
                    {capturing ? (
                      <Loader2
                        size={14}
                        className="animate-spin"
                        aria-hidden="true"
                      />
                    ) : (
                      <Share2 size={14} aria-hidden="true" />
                    )}
                    {capturing
                      ? copy.community.sharedPlan.capturing
                      : copy.community.sharedPlan.share}
                  </Button>
                )}
                <PlanActions plan={plan} />
              </div>
            </header>
            <PlanSummary plan={plan} />
          </section>
          {/* Chart and position on the left, the figures, warnings and
              history beside them (SCR-18, T-142). */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_360px] xl:grid-cols-[minmax(0,1fr)_400px]">
            <div className="flex min-w-0 flex-col gap-4">
              {charted ? (
                <PlanChart
                  pair={charted}
                  captureRef={capture}
                  lines={planLines(plan, {
                    entry: p.colEntry,
                    stopLoss: p.colStopLoss,
                    takeProfit: p.colTakeProfit,
                    liquidation: p.lineLiquidation,
                    invalidation: p.invalidationPrice,
                  })}
                />
              ) : pair ? (
                <p className="rounded-xl border border-line bg-surface p-4 text-xs text-muted">
                  {p.chartUnlisted}
                </p>
              ) : null}
              {plan.status === 'EXECUTED' && (
                <PlanPositionPanel
                  plan={plan}
                  actions={
                    <>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => setEditingLevels(true)}
                      >
                        <SlidersHorizontal size={13} aria-hidden="true" />
                        {p.levelsEdit}
                      </Button>
                      {/* RF-33: the position is the demo account's, also shown on the trading screen. */}
                      {plan.position?.onDemoAccount && pair && (
                        <Link
                          to={`/trade/${plan.market}/${pair.symbol}`}
                          className={buttonClassName(
                            'secondary',
                            'sm',
                            'no-underline',
                          )}
                        >
                          {p.manageOnTrade}
                        </Link>
                      )}
                    </>
                  }
                  closeAction={
                    <Button
                      variant="danger"
                      size="sm"
                      onClick={() => setClosing(true)}
                    >
                      <LogOut size={13} aria-hidden="true" />
                      {p.closeOpen}
                    </Button>
                  }
                />
              )}
            </div>
            <div className="flex min-w-0 flex-col gap-4">
              <PlanWarningsPanel
                warnings={plan.warnings}
                blocked={plan.blocksActivation && plan.status === 'DRAFT'}
                feeShareOfRisk={plan.snapshot.feeShareOfRisk}
              />
              <PlanInputsPanel plan={plan} single />
              <PlanSnapshotPanel plan={plan} single />
              <PlanHistoryPanel plan={plan} />
            </div>
          </div>
          <PositionLevelsDialog
            plan={plan}
            open={editingLevels}
            onClose={() => setEditingLevels(false)}
          />
          <ClosePositionDialog
            plan={plan}
            open={closing}
            onClose={() => setClosing(false)}
          />
        </>
      )}
    </div>
  );
}
