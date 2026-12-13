import { Link } from 'react-router-dom';
import { ClipboardList } from 'lucide-react';
import { Badge, type Tone } from '../../../components/ui/Badge';
import { useCopy } from '../../../hooks/use-copy';
import { formatCopy } from '../../../i18n/copy';
import type { SharedPlan, SharedPlanState } from '../../../types/domain';
import { classNames } from '../../../utils/class-names';
import { compareDecimal } from '../../../utils/decimal-format';
import { pairLabel } from '../../../utils/pair-label';
import { DirectionText } from '../../trading-plan/components/PlanBadges';
import {
  planPrice,
  planRatio,
} from '../../trading-plan/components/plan-format';

const STATE_TONE: Record<SharedPlanState, Tone> = {
  WAITING: 'info',
  OPEN: 'warning',
  CLOSED: 'neutral',
  CANCELLED: 'neutral',
  EXPIRED: 'neutral',
  INVALIDATED: 'neutral',
};

/** "+1.90" or "-1.00": the sign is always written, so it never rests on colour. */
function signedR(value: string) {
  return compareDecimal(value, '0') > 0 ? `+${value}` : value;
}

/**
 * The plan a post shares (D-165, UC-27): its levels and ratios as they were
 * when it was shared, never an amount or a quantity, and its outcome now
 * (waiting, open, closed with its R after costs, or ended without a fill),
 * with when it was shared and whether its levels moved after the fill, so a
 * reader can tell a call made in advance from one told after the fact.
 * `compact` is the feed card's single line of levels; `linkToPlan` is for
 * the author, who can open the plan itself.
 */
export function SharedPlanCard({
  plan,
  compact = false,
  linkToPlan = false,
}: {
  plan: SharedPlan;
  compact?: boolean;
  linkToPlan?: boolean;
}) {
  const copy = useCopy();
  const s = copy.community.sharedPlan;
  const { outcome } = plan;
  const market =
    plan.market === 'futures'
      ? `${copy.market.futures}${plan.leverage ? ` · ${plan.leverage}x` : ''}`
      : copy.market.spot;
  const r = outcome.realizedR;
  const levels: [string, string][] = [
    [s.entry, planPrice(plan.entryPrice)],
    [s.stopLoss, planPrice(plan.stopLoss)],
    [s.takeProfit, planPrice(plan.takeProfit)],
    [s.rr, planRatio(plan.riskRewardRatio)],
  ];
  const extra: [string, string][] = compact
    ? []
    : [
        ...(plan.netRiskReward
          ? [[s.netRr, planRatio(plan.netRiskReward)] as [string, string]]
          : []),
        ...(plan.invalidationPrice
          ? [
              [s.invalidation, planPrice(plan.invalidationPrice)] as [
                string,
                string,
              ],
            ]
          : []),
        ...(plan.riskPercent
          ? [[s.risk, `${planRatio(plan.riskPercent)}%`] as [string, string]]
          : []),
        ...(plan.analysisTimeframe
          ? [[s.timeframe, plan.analysisTimeframe] as [string, string]]
          : []),
        ...(plan.setupScoreAtPlan
          ? [
              [
                s.setupScore,
                `${planRatio(plan.setupScoreAtPlan)}${
                  plan.setupScorePreset ? ` · ${plan.setupScorePreset}` : ''
                }`,
              ] as [string, string],
            ]
          : []),
      ];

  return (
    <section
      aria-label={s.label}
      data-testid="shared-plan"
      className="flex flex-col gap-2 rounded-xl border border-line bg-raised p-3"
    >
      <header className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <ClipboardList size={14} aria-hidden="true" className="text-muted" />
        <span className="text-sm font-semibold text-fg">
          {pairLabel(plan.symbol)}
        </span>
        <span className="rounded border border-line px-1.5 text-xs font-semibold text-muted">
          {market}
        </span>
        <DirectionText direction={plan.direction} />
        <span className="ml-auto flex flex-wrap items-center gap-1.5">
          <Badge tone={STATE_TONE[outcome.state]} withDot>
            {s.states[outcome.state]}
          </Badge>
          {r !== null && (
            <span
              className={classNames(
                'font-mono text-xs font-semibold',
                compareDecimal(r, '0') > 0
                  ? 'text-positive'
                  : compareDecimal(r, '0') < 0
                    ? 'text-negative'
                    : 'text-muted',
              )}
            >
              {formatCopy(s.result, { r: signedR(r) })}
            </span>
          )}
        </span>
      </header>
      <dl
        className={classNames(
          'grid gap-x-4 gap-y-1 text-xs',
          compact ? 'grid-cols-4' : 'grid-cols-2 sm:grid-cols-4',
        )}
      >
        {[...levels, ...extra].map(([label, value]) => (
          <div key={label} className="min-w-0">
            <dt className="text-muted">{label}</dt>
            <dd className="truncate font-mono text-fg-2">{value}</dd>
          </div>
        ))}
      </dl>
      <footer className="flex flex-wrap items-center gap-1.5 text-xs">
        <Badge tone={outcome.sharedWhen === 'AFTER_CLOSE' ? 'warning' : 'info'}>
          {s.when[outcome.sharedWhen]}
        </Badge>
        {outcome.closeReason && (
          <Badge tone="neutral">{s.reasons[outcome.closeReason]}</Badge>
        )}
        {outcome.stopWidened && <Badge tone="danger">{s.stopWidened}</Badge>}
        {outcome.levelsChanged && !outcome.stopWidened && (
          <Badge tone="warning">{s.levelsChanged}</Badge>
        )}
        {linkToPlan && (
          <Link to={`/plans/${plan.planId}`} className="ml-auto font-medium">
            {s.open}
          </Link>
        )}
      </footer>
    </section>
  );
}
