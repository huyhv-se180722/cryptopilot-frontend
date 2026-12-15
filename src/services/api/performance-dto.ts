import type {
  EquityPoint,
  InsightAfterLoss,
  InsightEdge,
  InsightEdges,
  InsightGroup,
  InsightLeak,
  InsightLeaks,
  InsightLesson,
  InsightDiscipline,
  InsightPrevious,
  InsightVerdict,
  PerformanceAdvanced,
  PerformanceBreach,
  PerformanceBreakdownRow,
  PerformanceInsights,
  PerformanceLessonCode,
  PerformanceReview,
  PerformanceReviewLanguage,
  PerformanceReviewPoint,
  PerformanceSummary,
} from '../../types/domain';
import { decodeAiQuota } from './ai-dto';
import {
  decimal,
  flag,
  instant,
  integer,
  list,
  nullableDecimal,
  nullableText,
  oneOf,
  record,
  text,
} from './decode';

/**
 * Decoders for `/journal/performance/*` (SCR-23), checked against T-051.
 * The OpenAPI does not mark what is nullable: every ratio, mean and amount
 * is read as nullable and shown as a dash.
 */

function advanced(body: unknown): PerformanceAdvanced | null {
  if (body === null || body === undefined) return null;
  const value = record(body, 'advanced');
  return {
    averageWin: nullableDecimal(value.averageWin, 'averageWin'),
    averageLoss: nullableDecimal(value.averageLoss, 'averageLoss'),
    profitFactor: nullableDecimal(value.profitFactor, 'profitFactor'),
    averagePlannedRiskReward: nullableDecimal(
      value.averagePlannedRiskReward,
      'averagePlannedRiskReward',
    ),
    averageRealizedR: nullableDecimal(
      value.averageRealizedR,
      'averageRealizedR',
    ),
    tradesWithR: integer(value.tradesWithR, 'tradesWithR'),
    largestWin: nullableDecimal(value.largestWin, 'largestWin'),
    largestLoss: nullableDecimal(value.largestLoss, 'largestLoss'),
    maxConsecutiveLosses: integer(
      value.maxConsecutiveLosses,
      'maxConsecutiveLosses',
    ),
    maxDrawdown: nullableDecimal(value.maxDrawdown, 'maxDrawdown'),
    averageEntryDeviationR: nullableDecimal(
      value.averageEntryDeviationR,
      'averageEntryDeviationR',
    ),
    costOfLateEntryR: nullableDecimal(
      value.costOfLateEntryR,
      'costOfLateEntryR',
    ),
    averageMaeR: nullableDecimal(value.averageMaeR, 'averageMaeR'),
    averageMfeR: nullableDecimal(value.averageMfeR, 'averageMfeR'),
  };
}

export function decodePerformanceSummary(body: unknown): PerformanceSummary {
  const value = record(body);
  return {
    from: nullableText(value.from, 'from'),
    to: nullableText(value.to, 'to'),
    trades: integer(value.trades, 'trades'),
    wins: integer(value.wins, 'wins'),
    losses: integer(value.losses, 'losses'),
    breakeven: integer(value.breakeven, 'breakeven'),
    winRate: nullableDecimal(value.winRate, 'winRate'),
    totalNetPnl: nullableDecimal(value.totalNetPnl, 'totalNetPnl'),
    provisionalTrades: integer(value.provisionalTrades, 'provisionalTrades'),
    totalFees: nullableDecimal(value.totalFees, 'totalFees'),
    totalFunding: nullableDecimal(value.totalFunding, 'totalFunding'),
    advanced: advanced(value.advanced),
  };
}

function breakdownRow(item: unknown, index: number): PerformanceBreakdownRow {
  const value = record(item, 'rows[' + index + ']');
  return {
    key: nullableText(value.key, 'key'),
    // by-coin has no label for a pair it no longer finds: its id stands in.
    label: text(value.label ?? value.key, 'label'),
    trades: integer(value.trades, 'trades'),
    wins: integer(value.wins, 'wins'),
    losses: integer(value.losses, 'losses'),
    breakeven: integer(value.breakeven, 'breakeven'),
    winRate: nullableDecimal(value.winRate, 'winRate'),
    netPnl: nullableDecimal(value.netPnl, 'netPnl'),
    profitFactor: nullableDecimal(value.profitFactor, 'profitFactor'),
    averageRealizedR: nullableDecimal(
      value.averageRealizedR,
      'averageRealizedR',
    ),
  };
}

export function decodePerformanceBreakdown(
  body: unknown,
): readonly PerformanceBreakdownRow[] {
  return list(body, 'body').map(breakdownRow);
}

export function decodeEquityCurve(body: unknown): readonly EquityPoint[] {
  return list(body, 'body').map((item, index) => {
    const value = record(item, 'points[' + index + ']');
    return {
      day: text(value.day, 'day'),
      trades: integer(value.trades, 'trades'),
      netPnl: decimal(value.netPnl, 'netPnl'),
      cumulativeNetPnl: decimal(value.cumulativeNetPnl, 'cumulativeNetPnl'),
    };
  });
}

const BREACHES: readonly PerformanceBreach[] = [
  'NO_STOP_LOSS',
  'STOP_WIDENED',
  'LATE_ENTRY',
  'MANUAL_CLOSE',
];
const LESSONS: readonly PerformanceLessonCode[] = [
  ...BREACHES,
  'LOSS_BEYOND_STOP',
  'AFTER_LOSS',
];

function insightLeak(body: unknown, name: string): InsightLeak {
  const value = record(body, name);
  return {
    trades: integer(value.trades, name + '.trades'),
    amount: decimal(value.amount, name + '.amount'),
    r: decimal(value.r, name + '.r'),
  };
}

function insightLeaks(body: unknown): InsightLeaks | null {
  if (body === null || body === undefined) return null;
  const value = record(body, 'leaks');
  return {
    netPnl: decimal(value.netPnl, 'leaks.netPnl'),
    lateEntry: insightLeak(value.lateEntry, 'lateEntry'),
    lossBeyondStop: insightLeak(value.lossBeyondStop, 'lossBeyondStop'),
    givebackBeforeManualClose: insightLeak(
      value.givebackBeforeManualClose,
      'givebackBeforeManualClose',
    ),
    fees: decimal(value.fees, 'leaks.fees'),
    funding: decimal(value.funding, 'leaks.funding'),
  };
}

function insightGroup(body: unknown, name: string): InsightGroup {
  const value = record(body, name);
  return {
    trades: integer(value.trades, name + '.trades'),
    wins: integer(value.wins, name + '.wins'),
    losses: integer(value.losses, name + '.losses'),
    winRate: nullableDecimal(value.winRate, name + '.winRate'),
    netPnl: decimal(value.netPnl, name + '.netPnl'),
    tradesWithR: integer(value.tradesWithR, name + '.tradesWithR'),
    expectancyR: nullableDecimal(value.expectancyR, name + '.expectancyR'),
  };
}

function insightDiscipline(body: unknown): InsightDiscipline | null {
  if (body === null || body === undefined) return null;
  const value = record(body, 'discipline');
  return {
    asPlanned: insightGroup(value.asPlanned, 'asPlanned'),
    offPlan: insightGroup(value.offPlan, 'offPlan'),
    breaches: list(value.breaches, 'breaches').map((item, index) => {
      const breach = record(item, 'breaches[' + index + ']');
      return {
        breach: oneOf(BREACHES, breach.breach, 'breach'),
        figures: insightGroup(breach.figures, 'figures'),
      };
    }),
  };
}

function insightLesson(item: unknown, index: number): InsightLesson {
  const value = record(item, 'lessons[' + index + ']');
  return {
    code: oneOf(LESSONS, value.code, 'code'),
    trades: integer(value.trades, 'trades'),
    expectancyR: nullableDecimal(value.expectancyR, 'expectancyR'),
    baseline:
      value.baseline === null || value.baseline === undefined
        ? null
        : oneOf(
            ['AS_PLANNED', 'BREAKEVEN'] as const,
            value.baseline,
            'baseline',
          ),
    baselineR: nullableDecimal(value.baselineR, 'baselineR'),
    impactR: nullableDecimal(value.impactR, 'impactR'),
    impactAmount: decimal(value.impactAmount, 'impactAmount'),
  };
}

/** `GET /journal/performance/insights` (D-169). */
export function decodePerformanceInsights(body: unknown): PerformanceInsights {
  const value = record(body);
  return {
    from: nullableText(value.from, 'from'),
    to: nullableText(value.to, 'to'),
    verdict: insightVerdict(value.verdict, 'verdict'),
    leaks: insightLeaks(value.leaks),
    discipline: insightDiscipline(value.discipline),
    lessons: list(value.lessons, 'lessons').map(insightLesson),
    lessonMinTrades: integer(value.lessonMinTrades, 'lessonMinTrades'),
    lessonsHidden: integer(value.lessonsHidden, 'lessonsHidden'),
    previous: insightPrevious(value.previous),
    afterLoss: insightAfterLoss(value.afterLoss),
    edges: insightEdges(value.edges),
  };
}

function insightVerdict(body: unknown, name: string): InsightVerdict {
  const verdict = record(body, name);
  return {
    trades: integer(verdict.trades, name + '.trades'),
    tradesWithR: integer(verdict.tradesWithR, name + '.tradesWithR'),
    minTrades: integer(verdict.minTrades, name + '.minTrades'),
    enoughTrades: flag(verdict.enoughTrades, name + '.enoughTrades'),
    winRate: nullableDecimal(verdict.winRate, name + '.winRate'),
    averageWinR: nullableDecimal(verdict.averageWinR, name + '.averageWinR'),
    averageLossR: nullableDecimal(verdict.averageLossR, name + '.averageLossR'),
    expectancyR: nullableDecimal(verdict.expectancyR, name + '.expectancyR'),
    totalNetPnl: nullableDecimal(verdict.totalNetPnl, name + '.totalNetPnl'),
  };
}

function insightPrevious(body: unknown): InsightPrevious | null {
  if (body === null || body === undefined) return null;
  const value = record(body, 'previous');
  return {
    from: text(value.from, 'previous.from'),
    to: text(value.to, 'previous.to'),
    verdict: insightVerdict(value.verdict, 'previous.verdict'),
  };
}

function insightAfterLoss(body: unknown): InsightAfterLoss | null {
  if (body === null || body === undefined) return null;
  const value = record(body, 'afterLoss');
  return {
    windowMinutes: integer(value.windowMinutes, 'afterLoss.windowMinutes'),
    soonAfterLoss: insightGroup(value.soonAfterLoss, 'soonAfterLoss'),
    otherTrades: insightGroup(value.otherTrades, 'otherTrades'),
    averageRiskAfterLoss: nullableDecimal(
      value.averageRiskAfterLoss,
      'averageRiskAfterLoss',
    ),
    averageRiskOtherwise: nullableDecimal(
      value.averageRiskOtherwise,
      'averageRiskOtherwise',
    ),
    riskRatio: nullableDecimal(value.riskRatio, 'riskRatio'),
  };
}

function insightEdgeList(body: unknown, name: string): readonly InsightEdge[] {
  return list(body, name).map((item, index) => {
    const edge = record(item, `${name}[${index}]`);
    return {
      key: text(edge.key, `${name}[${index}].key`),
      figures: insightGroup(edge.figures, `${name}[${index}].figures`),
    };
  });
}

function insightEdges(body: unknown): InsightEdges | null {
  if (body === null || body === undefined) return null;
  const value = record(body, 'edges');
  return {
    setupScore: insightEdgeList(value.setupScore, 'edges.setupScore'),
    direction: insightEdgeList(value.direction, 'edges.direction'),
    timeframe: insightEdgeList(value.timeframe, 'edges.timeframe'),
    hour: insightEdgeList(value.hour, 'edges.hour'),
  };
}

const REVIEW_LANGUAGES: readonly PerformanceReviewLanguage[] = ['vi', 'en'];

function decodeReviewPoints(
  value: unknown,
  name: string,
): readonly PerformanceReviewPoint[] {
  return list(value ?? [], name).map((item, index) => {
    const point = record(item, `${name}[${index}]`);
    return {
      text: text(point.text, `${name}[${index}].text`),
      evidence: list(point.evidence ?? [], `${name}[${index}].evidence`).map(
        (code, at) => text(code, `${name}[${index}].evidence[${at}]`),
      ),
    };
  });
}

/** `/ai/performance-review` (D-169 (5), D-173), checked against T-165. */
export function decodePerformanceReview(body: unknown): PerformanceReview {
  const value = record(body, 'review');
  const trades = integer(value.trades, 'trades');
  if (trades < 1) throw new Error('trades must be at least 1');
  return {
    summary: text(value.summary, 'summary'),
    strengths: decodeReviewPoints(value.strengths, 'strengths'),
    weaknesses: decodeReviewPoints(value.weaknesses, 'weaknesses'),
    actions: decodeReviewPoints(value.actions, 'actions'),
    disclaimer: nullableText(value.disclaimer, 'disclaimer'),
    trades,
    currentTrades: integer(value.currentTrades, 'currentTrades'),
    language: oneOf(REVIEW_LANGUAGES, value.language, 'language'),
    createdAt: instant(value.createdAt, 'createdAt'),
    cached: flag(value.cached, 'cached'),
    stale: flag(value.stale, 'stale'),
    quota: decodeAiQuota(value.quota),
  };
}

/** The 204 of `GET /ai/performance-review` is no review yet. */
export function decodeOptionalPerformanceReview(
  body: unknown,
): PerformanceReview | null {
  return body === undefined || body === null || body === ''
    ? null
    : decodePerformanceReview(body);
}
