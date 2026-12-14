import { describe, expect, it, vi } from 'vitest';
import type { HttpClient } from './http-client';
import { createHttpJournalService } from './journal';
import { createHttpPerformanceService } from './performance';
import {
  decodeEquityCurve,
  decodePerformanceBreakdown,
  decodePerformanceInsights,
  decodePerformanceSummary,
} from './performance-dto';

const SUMMARY = {
  from: null,
  to: '2026-11-07',
  trades: 3,
  wins: 1,
  losses: 1,
  breakeven: 1,
  winRate: '0.50000000',
  totalNetPnl: '3.25000000',
  provisionalTrades: 1,
  totalFees: '0.75000000',
  totalFunding: '-0.10000000',
  advanced: null,
};
const ADVANCED = {
  averageWin: '5.00000000',
  averageLoss: '-1.75000000',
  profitFactor: null,
  averagePlannedRiskReward: null,
  averageRealizedR: '0.50000000',
  tradesWithR: 2,
  largestWin: '5.00000000',
  largestLoss: '-1.75000000',
  maxConsecutiveLosses: 1,
  maxDrawdown: '1.75000000',
  averageEntryDeviationR: null,
  costOfLateEntryR: null,
  averageMaeR: null,
  averageMfeR: null,
};

function client(answer: unknown = []) {
  const request = vi.fn(
    async ({ decode }: { decode: (body: unknown) => unknown }) =>
      decode(answer),
  );
  return { http: { request } as unknown as HttpClient, request };
}

describe('performance decoders', () => {
  it('keeps decimals as strings and a null `advanced` for FREE', () => {
    const summary = decodePerformanceSummary(SUMMARY);
    expect(summary.totalNetPnl).toBe('3.25000000');
    expect(summary.from).toBeNull();
    expect(summary.advanced).toBeNull();
  });

  it('reads the advanced block with its null ratios', () => {
    const { advanced } = decodePerformanceSummary({
      ...SUMMARY,
      advanced: ADVANCED,
    });
    expect(advanced).toMatchObject({
      profitFactor: null,
      averageMaeR: null,
      tradesWithR: 2,
    });
  });

  it('accepts null where the OpenAPI promises a value', () => {
    expect(
      decodePerformanceSummary({ ...SUMMARY, totalNetPnl: null, winRate: null })
        .totalNetPnl,
    ).toBeNull();
  });

  it('refuses a decimal sent as a number', () => {
    expect(() =>
      decodePerformanceSummary({ ...SUMMARY, totalNetPnl: 3.25 }),
    ).toThrow();
  });

  it('reads the Unassigned row with its null key', () => {
    const [row] = decodePerformanceBreakdown([
      {
        key: null,
        label: 'Unassigned',
        trades: 1,
        wins: 0,
        losses: 1,
        breakeven: 0,
        winRate: '0.00000000',
        netPnl: '-1.00000000',
        profitFactor: null,
        averageRealizedR: null,
      },
    ]);
    expect(row).toMatchObject({ key: null, label: 'Unassigned' });
  });

  it('names a pair by its id when by-coin has no label for it', () => {
    const [row] = decodePerformanceBreakdown([
      {
        key: 'pair-gone',
        label: null,
        trades: 1,
        wins: 1,
        losses: 0,
        breakeven: 0,
        winRate: '1.00000000',
        netPnl: '1.00000000',
        profitFactor: null,
        averageRealizedR: null,
      },
    ]);
    expect(row).toMatchObject({ key: 'pair-gone', label: 'pair-gone' });
  });

  it('reads the points of the curve', () => {
    expect(
      decodeEquityCurve([
        {
          day: '2026-11-01',
          trades: 2,
          netPnl: '1.00000000',
          cumulativeNetPnl: '1.00000000',
        },
      ])[0],
    ).toMatchObject({ day: '2026-11-01', cumulativeNetPnl: '1.00000000' });
  });
});

describe('performance requests', () => {
  it('sends every filter on the wire spelling', async () => {
    const { http, request } = client(SUMMARY);
    await createHttpPerformanceService(http).summary({
      from: '2026-10-01',
      to: '2026-11-01',
      market: 'futures',
      source: 'ALL',
      pairId: 'p',
      strategyId: 's',
    });
    expect(request.mock.calls[0]?.[0]).toMatchObject({
      path: 'journal/performance/summary?source=ALL&from=2026-10-01&to=2026-11-01&market=FUTURES&pairId=p&strategyId=s',
    });
  });

  it('names each breakdown and the curve', async () => {
    const { http, request } = client([]);
    const service = createHttpPerformanceService(http);
    const filter = { source: 'SIMULATED' } as const;
    await service.breakdown('coin', filter);
    await service.breakdown('strategy', filter);
    await service.breakdown('market', filter);
    await service.equityCurve(filter);
    expect(request.mock.calls.map(([call]) => (call as never)['path'])).toEqual(
      [
        'journal/performance/by-coin?source=SIMULATED',
        'journal/performance/by-strategy?source=SIMULATED',
        'journal/performance/by-market?source=SIMULATED',
        'journal/performance/equity-curve?source=SIMULATED',
      ],
    );
  });

  it('sends the market of the journal list', async () => {
    const { http, request } = client({
      items: [],
      page: 1,
      pageSize: 10,
      total: 0,
    });
    await createHttpJournalService(http).list({
      page: 1,
      pageSize: 10,
      market: 'spot',
    });
    expect(request.mock.calls[0]?.[0]).toMatchObject({
      path: 'journal?page=1&pageSize=10&market=SPOT',
    });
  });

  it('sends the source, period, result and strategy of the journal list (R1-05)', async () => {
    const { http, request } = client({
      items: [],
      page: 1,
      pageSize: 10,
      total: 0,
    });
    await createHttpJournalService(http).list({
      page: 1,
      pageSize: 10,
      source: 'DEMO_ORDER',
      from: '2026-11-01',
      to: '2026-12-01',
      result: 'BREAKEVEN',
      strategyId: 's-1',
    });
    expect(request.mock.calls[0]?.[0]).toMatchObject({
      path: 'journal?page=1&pageSize=10&source=DEMO_ORDER&from=2026-11-01&to=2026-12-01&result=BREAKEVEN&strategyId=s-1',
    });
  });
});

/** The body `GET /journal/performance/insights` answers PRO (D-169). */
const GROUP = {
  trades: 1,
  wins: 0,
  losses: 1,
  winRate: '0.00000000',
  netPnl: '-10.00000000',
  tradesWithR: 1,
  expectancyR: '-2.00000000',
};
const INSIGHTS = {
  from: '2026-10-01',
  to: '2026-11-07',
  verdict: {
    trades: 6,
    tradesWithR: 5,
    minTrades: 20,
    enoughTrades: false,
    winRate: '0.33333333',
    averageWinR: '1.20000000',
    averageLossR: '-1.40000000',
    expectancyR: '-0.36000000',
    totalNetPnl: '-17.00000000',
  },
  leaks: {
    netPnl: '-17.00000000',
    lateEntry: { trades: 1, amount: '1.00000000', r: '0.20000000' },
    lossBeyondStop: { trades: 1, amount: '5.00000000', r: '1.00000000' },
    givebackBeforeManualClose: {
      trades: 1,
      amount: '7.00000000',
      r: '1.40000000',
    },
    fees: '1.00000000',
    funding: '0.00000000',
  },
  discipline: {
    asPlanned: GROUP,
    offPlan: GROUP,
    breaches: [{ breach: 'STOP_WIDENED', figures: GROUP }],
  },
  lessons: [
    {
      code: 'NO_STOP_LOSS',
      trades: 5,
      expectancyR: null,
      baseline: null,
      baselineR: null,
      impactR: null,
      impactAmount: '40.00000000',
    },
  ],
  lessonMinTrades: 5,
  lessonsHidden: 0,
};

describe('performance insights (D-169)', () => {
  it('reads every block and keeps decimals as strings', () => {
    const insights = decodePerformanceInsights(INSIGHTS);
    expect(insights.verdict.expectancyR).toBe('-0.36000000');
    expect(insights.leaks?.givebackBeforeManualClose.amount).toBe('7.00000000');
    expect(insights.discipline?.breaches[0]?.breach).toBe('STOP_WIDENED');
    expect(insights.lessons[0]?.baseline).toBeNull();
  });

  it('reads FREE with no leaks and no discipline', () => {
    const insights = decodePerformanceInsights({
      ...INSIGHTS,
      leaks: null,
      discipline: null,
      lessonsHidden: 2,
    });
    expect(insights.leaks).toBeNull();
    expect(insights.discipline).toBeNull();
    expect(insights.lessonsHidden).toBe(2);
  });

  it('refuses a lesson code it does not know', () => {
    expect(() =>
      decodePerformanceInsights({
        ...INSIGHTS,
        lessons: [{ ...INSIGHTS.lessons[0], code: 'BUY_MORE' }],
      }),
    ).toThrow(/code/);
  });

  it('asks the insights with the dashboard filters', async () => {
    const { http, request } = client(INSIGHTS);
    await createHttpPerformanceService(http).insights({
      source: 'ALL',
      from: '2026-10-01',
      market: 'futures',
    });
    expect(request.mock.calls[0]?.[0]).toMatchObject({
      path: 'journal/performance/insights?source=ALL&from=2026-10-01&market=FUTURES',
    });
  });
});
