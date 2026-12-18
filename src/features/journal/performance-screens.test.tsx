// @vitest-environment jsdom
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { PerformancePage } from '../../pages/trader/PerformancePage';
import { ServiceError } from '../../services/api/errors';
import type { PerformanceService } from '../../services/api/contracts';
import type {
  PerformanceReview,
  InsightGroup,
  PerformanceAdvanced,
  PerformanceInsights,
  Session,
} from '../../types/domain';
import type {
  PerformanceBreakdownRow,
  PerformanceSummary,
} from '../../types/domain';
import { page, renderRoutes, fakeAuth, testTrader } from '../../test/render';

const line = vi.hoisted(() => ({
  setData: vi.fn(),
  createPriceLine: vi.fn(),
  options: [] as Record<string, unknown>[],
  panes: [] as number[],
  markers: vi.fn(),
  paneHeight: vi.fn(),
  scale: vi.fn(),
  priceScale: () => ({ applyOptions: line.scale }),
}));
vi.mock('lightweight-charts', () => ({
  ColorType: { Solid: 'solid' },
  CrosshairMode: { Normal: 0 },
  LineStyle: { Dashed: 2, Solid: 0 },
  LineSeries: {},
  BaselineSeries: {},
  HistogramSeries: {},
  createSeriesMarkers: line.markers,
  createChart: () => ({
    addSeries: (_type: unknown, options: Record<string, unknown>, pane = 0) => {
      line.options.push(options);
      line.panes.push(pane);
      return line;
    },
    panes: () => [
      { setHeight: vi.fn(), getHTMLElement: () => null },
      { setHeight: line.paneHeight, getHTMLElement: () => null },
    ],
    subscribeCrosshairMove: vi.fn(),
    timeScale: () => ({ fitContent: vi.fn() }),
    remove: vi.fn(),
  }),
}));

const session = (features: readonly string[]): Session => ({
  ...testTrader,
  entitlements: {
    tier: features.length ? 'PRO' : 'FREE',
    features,
    limits: {},
  } as unknown as Session['entitlements'],
});
const FREE = session([]);
const PRO = session(['ADVANCED_PERFORMANCE']);
const PREMIUM = session(['ADVANCED_PERFORMANCE', 'AI_PERFORMANCE_CONTEXT']);

const SUMMARY: PerformanceSummary = {
  from: null,
  to: '2026-11-07',
  trades: 4,
  wins: 2,
  losses: 1,
  breakeven: 1,
  winRate: '0.66666667',
  totalNetPnl: '1234.50000000',
  provisionalTrades: 0,
  totalFees: '3.20000000',
  totalFunding: '-0.75000000',
  advanced: null,
};
const ADVANCED: PerformanceAdvanced = {
  averageWin: '20.00000000',
  averageLoss: '-10.00000000',
  profitFactor: null,
  averagePlannedRiskReward: '2.50000000',
  averageRealizedR: null,
  tradesWithR: 0,
  largestWin: '30.00000000',
  largestLoss: '-10.00000000',
  maxConsecutiveLosses: 1,
  maxDrawdown: '10.00000000',
  averageEntryDeviationR: null,
  costOfLateEntryR: null,
  averageMaeR: null,
  averageMfeR: null,
};
const ROW: PerformanceBreakdownRow = {
  key: null,
  label: 'Unassigned',
  trades: 2,
  wins: 1,
  losses: 1,
  breakeven: 0,
  winRate: null,
  netPnl: '-5.00000000',
  profitFactor: null,
  averageRealizedR: null,
};

const GROUP: InsightGroup = {
  trades: 0,
  wins: 0,
  losses: 0,
  winRate: null,
  netPnl: '0',
  tradesWithR: 0,
  expectancyR: null,
};
/** What FREE gets (D-169): the verdict and the costliest lesson. */
const INSIGHTS: PerformanceInsights = {
  from: null,
  to: '2026-11-07',
  verdict: {
    trades: 4,
    tradesWithR: 3,
    minTrades: 20,
    enoughTrades: false,
    winRate: '0.66666667',
    averageWinR: '1.20000000',
    averageLossR: '-1.00000000',
    expectancyR: '0.40000000',
    totalNetPnl: '1234.50000000',
  },
  leaks: null,
  discipline: null,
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
  lessonsHidden: 2,
  previous: null,
  afterLoss: null,
  edges: null,
};
/** The repository's worked example: net −17, leaks 1, 5 and 7, fees 1. */
const FULL_INSIGHTS: PerformanceInsights = {
  ...INSIGHTS,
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
    asPlanned: {
      ...GROUP,
      trades: 2,
      wins: 1,
      losses: 1,
      winRate: '0.50000000',
      netPnl: '4.00000000',
      tradesWithR: 2,
      expectancyR: '0.40000000',
    },
    offPlan: { ...GROUP, trades: 4, netPnl: '-21.00000000' },
    breaches: [
      { breach: 'NO_STOP_LOSS', figures: GROUP },
      {
        breach: 'STOP_WIDENED',
        figures: {
          ...GROUP,
          trades: 1,
          losses: 1,
          netPnl: '-10.00000000',
          tradesWithR: 1,
          expectancyR: '-2.00000000',
        },
      },
      { breach: 'LATE_ENTRY', figures: GROUP },
      { breach: 'MANUAL_CLOSE', figures: GROUP },
    ],
  },
  lessons: [
    {
      code: 'STOP_WIDENED',
      trades: 5,
      expectancyR: '-1.50000000',
      baseline: 'AS_PLANNED',
      baselineR: '0.50000000',
      impactR: '10.00000000',
      impactAmount: '100.00000000',
    },
  ],
  lessonsHidden: 0,
  previous: {
    from: '2026-10-01',
    to: '2026-10-31',
    verdict: {
      trades: 10,
      tradesWithR: 10,
      minTrades: 20,
      enoughTrades: false,
      winRate: '0.40000000',
      averageWinR: '1.00000000',
      averageLossR: '-1.00000000',
      expectancyR: '-0.20000000',
      totalNetPnl: '-20.00000000',
    },
  },
  afterLoss: {
    windowMinutes: 60,
    soonAfterLoss: {
      ...GROUP,
      trades: 3,
      losses: 3,
      winRate: '0',
      netPnl: '-15.00000000',
      tradesWithR: 3,
      expectancyR: '-1.00000000',
    },
    otherTrades: { ...GROUP, trades: 3, netPnl: '-2.00000000' },
    averageRiskAfterLoss: '7.50000000',
    averageRiskOtherwise: '5.00000000',
    riskRatio: '1.50000000',
  },
  edges: {
    setupScore: [
      {
        key: '60-79',
        figures: {
          ...GROUP,
          trades: 5,
          wins: 3,
          losses: 2,
          winRate: '0.60000000',
          netPnl: '12.00000000',
          tradesWithR: 5,
          expectancyR: '0.50000000',
        },
      },
      { key: '0-39', figures: { ...GROUP, trades: 1, netPnl: '-5.00000000' } },
    ],
    direction: [
      { key: 'LONG', figures: { ...GROUP, trades: 6, netPnl: '-17.00000000' } },
    ],
    timeframe: [],
    hour: [],
  },
};

const REVIEW: PerformanceReview = {
  summary: 'Your expectancy is negative, mostly from widened stops.',
  strengths: [
    { text: 'You keep a stop on most trades.', evidence: ['TRADES'] },
  ],
  weaknesses: [
    {
      text: 'Widening the stop cost 24 USDT.',
      evidence: ['LESSON_STOP_WIDENED_AMOUNT'],
    },
  ],
  actions: [
    { text: 'Never move a stop further away.', evidence: ['EXPECTANCY_R'] },
    { text: 'Note why before any change.', evidence: ['TRADES'] },
    { text: 'Check the expectancy weekly.', evidence: ['EXPECTANCY_R'] },
  ],
  disclaimer: 'For information only, not investment advice.',
  trades: 6,
  currentTrades: 6,
  language: 'en',
  createdAt: '2026-12-14T08:00:00Z',
  cached: false,
  stale: false,
  quota: {
    limit: 100,
    used: 1,
    remaining: 99,
    resetsAt: '2026-12-14T17:00:00Z',
    canAsk: true,
    performanceContext: true,
  },
};

function service(overrides: Partial<PerformanceService> = {}) {
  return {
    summary: vi.fn(async () => SUMMARY),
    breakdown: vi.fn(async () => [ROW]),
    equityCurve: vi.fn(async () => [
      {
        day: '2026-11-01',
        trades: 1,
        netPnl: '5.00000000',
        cumulativeNetPnl: '5.00000000',
      },
    ]),
    insights: vi.fn(async () => INSIGHTS),
    review: vi.fn(async () => null),
    writeReview: vi.fn(async () => REVIEW),
    ...overrides,
  } satisfies PerformanceService;
}

const refusal = (fieldErrors: Record<string, string>, status = 400) =>
  new ServiceError('refused', 'HTTP_ERROR', status, {
    status,
    code: status === 403 ? 'PLAN_FEATURE_NOT_INCLUDED' : 'VALIDATION_FAILED',
    messageCode: status === 403 ? 'MSG29' : 'MSG01',
    messageArgs: status === 403 ? ['PREMIUM'] : [],
    fieldErrors,
  });

function open(
  performance: PerformanceService,
  who: Session,
  path = '/performance',
) {
  return renderRoutes(
    [page('/performance', <PerformancePage />)],
    path,
    fakeAuth({ restoreSession: async () => who }),
    { performance },
  );
}

describe('SCR-23 performance dashboard', () => {
  it('shows FREE its fields and locks, and never calls the paid reads', async () => {
    const performance = service();
    await open(performance, FREE);
    expect(await screen.findByText('Total net P/L')).toBeTruthy();
    expect(screen.getByText('+1,234.50 USDT')).toBeTruthy();
    expect(screen.getByText('66.67%')).toBeTruthy();
    expect(screen.getByText('Wins 2 · Losses 1 · Breakeven 1')).toBeTruthy();
    const strip = screen.getByRole('region', { name: 'Key figures' });
    expect(
      within(strip).getByRole('img', {
        name: '2 wins, 1 losses, 1 breakeven',
      }),
    ).toBeTruthy();
    // BR-42: no PRO figure on the strip of FREE.
    expect(within(strip).queryByText('Profit factor')).toBeNull();
    expect(within(strip).queryByText('Max drawdown')).toBeNull();
    expect(strip.textContent).toContain('Funding -0.75 (+ received, − paid)');
    // The insights' second row, the AI review, the curve, the metrics and
    // the breakdowns.
    expect(screen.getAllByRole('link', { name: 'View plans' })).toHaveLength(5);
    expect(performance.review).not.toHaveBeenCalled();
    expect(screen.queryByLabelText('Strategy')).toBeNull();
    expect(performance.breakdown).not.toHaveBeenCalled();
    expect(performance.equityCurve).not.toHaveBeenCalled();
  });

  it('T-142: names a coin row as a pair, BTC/USDT', async () => {
    const performance = service({
      summary: vi.fn(async () => ({ ...SUMMARY, advanced: ADVANCED })),
      breakdown: vi.fn(async () => [
        { ...ROW, key: 'BTCUSDT', label: 'BTCUSDT' },
      ]),
    });
    await open(performance, PRO);
    const coins = await screen.findByRole('region', { name: 'By coin' });
    expect(await within(coins).findByText('BTC/USDT')).toBeTruthy();
    expect(within(coins).queryByText('BTCUSDT')).toBeNull();
  });

  it('names the market rows from the copy, not the API', async () => {
    const performance = service({
      summary: vi.fn(async () => ({ ...SUMMARY, advanced: ADVANCED })),
      breakdown: vi.fn(async () => [{ ...ROW, key: 'SPOT', label: 'SPOT' }]),
    });
    await open(performance, PRO);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('radio', { name: 'By market' }));
    const markets = await screen.findByRole('region', { name: 'By market' });
    expect(await within(markets).findByText('Spot')).toBeTruthy();
    expect(within(markets).queryByText('SPOT')).toBeNull();
  });

  it('shows PRO the metrics, curve and breakdowns, a dash for each null', async () => {
    const performance = service({
      summary: vi.fn(async () => ({ ...SUMMARY, advanced: ADVANCED })),
      insights: vi.fn(async () => FULL_INSIGHTS),
    });
    await open(performance, PRO);
    expect(await screen.findByText('Advanced metrics')).toBeTruthy();
    const strip = screen.getByRole('region', { name: 'Key figures' });
    expect(within(strip).getByText('Profit factor')).toBeTruthy();
    expect(within(strip).getByText('Max drawdown')).toBeTruthy();
    expect(strip.textContent).toContain('Longest losing streak 1');
    const metrics = screen.getByRole('heading', { name: 'Advanced metrics' })
      .parentElement as HTMLElement;
    const factor = within(metrics).getByText('Profit factor');
    expect(factor.parentElement?.textContent).toBe('Profit factor—');
    const coins = await screen.findByRole('region', { name: 'By coin' });
    expect(await within(coins).findByText('Unassigned')).toBeTruthy();
    // Only the AI review is PREMIUM's (D-169 (5)).
    expect(screen.getAllByRole('link', { name: 'View plans' })).toHaveLength(1);
    // Only the group shown is read (T-139); the strategies also fill the
    // strategy filter.
    const kinds = () =>
      new Set(
        vi.mocked(performance.breakdown).mock.calls.map(([kind]) => kind),
      );
    expect(kinds()).toEqual(new Set(['coin', 'strategy']));
    await userEvent
      .setup()
      .click(screen.getByRole('radio', { name: 'By market' }));
    await waitFor(() =>
      expect(kinds()).toEqual(new Set(['coin', 'strategy', 'market'])),
    );
    await waitFor(() => expect(line.setData).toHaveBeenCalled());
    // The curve's days are the backend's UTC+7 business days (D-138).
    expect(
      screen.getByText('Each point is a day with an exit · days in UTC+7'),
    ).toBeTruthy();
    expect(screen.queryByText('Times in UTC')).toBeNull();
    // The two lines end on one value: no labels on the scale to overlap.
    expect(line.options.at(-1)).toMatchObject({ lastValueVisible: false });
    expect(line.setData.mock.calls[0]?.[0]).toHaveLength(2);
    expect(line.setData.mock.calls[0]?.[0][0]).toMatchObject({ value: 0 });
    // The P/L filled around 0 on top, the fall from the peak in a pane below.
    expect(line.options.at(-2)).toMatchObject({
      baseValue: { type: 'price', price: 0 },
    });
    expect(line.panes.slice(-2)).toEqual([0, 1]);
    expect(line.paneHeight).toHaveBeenCalledWith(90);
    // The pane below keeps its own numbers, but in its own colour (and on a
    // shaded pane) so they do not read as the upper scale going on.
    expect(line.scale).toHaveBeenCalledWith({
      scaleMargins: { top: 0.3, bottom: 0.25 },
    });
    expect(line.scale).toHaveBeenCalledWith({
      textColor: expect.any(String),
    });
    expect(line.createPriceLine).toHaveBeenCalledWith(
      expect.objectContaining({ price: 0 }),
    );
    // 0 then +5: the peak is the last day, and nothing ever fell.
    const curve = screen.getByRole('region', { name: 'Equity curve' });
    expect(curve.textContent).toContain('Highest point+5.00');
    expect(curve.textContent).toContain('on 01/11');
    expect(curve.textContent).toContain('Deepest daily fall—');
    expect(within(curve).getByText('Below the peak')).toBeTruthy();
    expect(line.markers.mock.calls.at(-1)?.[1]).toEqual([
      expect.objectContaining({ position: 'aboveBar', text: 'Peak +5.00' }),
    ]);
  });

  it('shows the lock when the server refuses a paid read', async () => {
    const performance = service({
      summary: vi.fn(async () => ({ ...SUMMARY, advanced: ADVANCED })),
      breakdown: vi.fn(async () => {
        throw refusal({}, 403);
      }),
    });
    await open(performance, PRO);
    expect(
      (await screen.findAllByText(/available on the PREMIUM plan/)).length,
    ).toBeGreaterThan(0);
  });

  it('answers an empty result with MSG41 and no error', async () => {
    const performance = service({
      summary: vi.fn(async () => ({
        ...SUMMARY,
        trades: 0,
        wins: 0,
        losses: 0,
        breakeven: 0,
        winRate: null,
      })),
    });
    await open(performance, FREE);
    expect(await screen.findByText('No results found.')).toBeTruthy();
    expect(screen.queryByText('Total net P/L')).toBeNull();
  });

  it('badges provisional trades', async () => {
    await open(
      service({
        summary: vi.fn(async () => ({ ...SUMMARY, provisionalTrades: 2 })),
      }),
      FREE,
    );
    expect(
      await screen.findByText('Includes provisional trades: 2'),
    ).toBeTruthy();
  });

  it('places 400 MSG15 under From, its limits filled by the client', async () => {
    const performance = service({
      summary: vi.fn(async () => {
        throw refusal({ from: 'MSG15' });
      }),
    });
    await open(
      performance,
      FREE,
      '/performance?period=custom&from=2026-11-05&to=2026-11-01',
    );
    expect(
      await screen.findByText(
        'From must be between the first trade and 2026-11-01.',
      ),
    ).toBeTruthy();
    expect(performance.summary).toHaveBeenCalledWith(
      {
        from: '2026-11-05',
        to: '2026-11-02',
        source: 'SIMULATED',
      },
      expect.anything(),
    );
  });

  it('shows no raw server text on a failure', async () => {
    await open(
      service({
        summary: vi.fn(async () => {
          throw new ServiceError('raw stack', 'NETWORK_ERROR');
        }),
      }),
      FREE,
    );
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.queryByText('raw stack')).toBeNull();
  });

  it('reads the filters of the address and sends a new period', async () => {
    const user = userEvent.setup();
    const performance = service();
    await open(
      performance,
      FREE,
      '/performance?market=futures&source=ALL&pair=p-9',
    );
    await screen.findByText('Total net P/L');
    expect(performance.summary).toHaveBeenLastCalledWith(
      { market: 'futures', source: 'ALL', pairId: 'p-9' },
      expect.anything(),
    );
    await user.click(screen.getByRole('radio', { name: '7D' }));
    await waitFor(() =>
      expect(
        vi.mocked(performance.summary).mock.calls.at(-1)?.[0],
      ).toHaveProperty('from'),
    );
  });
  describe('D-169 AI review', () => {
    it('lets PREMIUM write a review for one question and shows each point with its figures', async () => {
      const performance = service({
        summary: vi.fn(async () => ({ ...SUMMARY, advanced: ADVANCED })),
        insights: vi.fn(async () => FULL_INSIGHTS),
      });
      await open(performance, PREMIUM);
      // The banner takes the place of the card while the review loads.
      await screen.findByRole('button', { name: 'Analyse now' });
      let card = screen.getByRole('region', { name: 'AI review' });
      // The banner: what the review holds and what it costs.
      expect(
        await within(card).findByText(
          'Let AI analyse the trades you have made',
        ),
      ).toBeTruthy();
      expect(within(card).getByText('Repeated mistakes')).toBeTruthy();
      expect(
        within(card).getByText('Uses 1 AI question of today'),
      ).toBeTruthy();
      expect(performance.review).toHaveBeenCalledWith(
        expect.objectContaining({ source: 'SIMULATED' }),
        'en',
        expect.anything(),
      );
      const user = userEvent.setup();
      await user.click(
        await within(card).findByRole('button', { name: 'Analyse now' }),
      );
      // The written review takes the banner's place.
      await screen.findByText(
        'Your expectancy is negative, mostly from widened stops.',
      );
      card = screen.getByRole('region', { name: 'AI review' });
      expect(
        await within(card).findByText(
          'Your expectancy is negative, mostly from widened stops.',
        ),
      ).toBeTruthy();
      expect(performance.writeReview).toHaveBeenCalledTimes(1);
      const actions = within(card).getByRole('region', {
        name: 'For the next two weeks',
      });
      expect(within(actions).getAllByRole('listitem')).toHaveLength(3);
      // At the top of the page only the summary and the actions show; what
      // works and what costs you open on demand.
      const more = within(card).getByRole('button', {
        name: 'Show what works and what costs you',
      });
      expect(more.getAttribute('aria-expanded')).toBe('false');
      expect(
        within(card).queryByRole('region', { name: 'What costs you' }),
      ).toBeNull();
      await user.click(more);
      expect(
        within(card).getByRole('region', { name: 'What costs you' }),
      ).toBeTruthy();
      // D-173 (5): a cited figure reads as words, not as its code.
      expect(
        within(card).getByText('Lesson: stop loss widened · cost'),
      ).toBeTruthy();
      expect(within(card).queryByText(/LESSON_STOP_WIDENED/)).toBeNull();
      expect(
        within(card).getByText('For information only, not investment advice.'),
      ).toBeTruthy();
      expect(
        within(card).getByRole('link', { name: 'Ask the AI more' }),
      ).toHaveProperty('href', expect.stringContaining('/ai/my-trading'));
      expect(
        within(card).queryByRole('button', { name: 'Analyse now' }),
      ).toBeNull();
    });

    it('shows a review already written free, saying so', async () => {
      const performance = service({
        summary: vi.fn(async () => ({ ...SUMMARY, advanced: ADVANCED })),
        insights: vi.fn(async () => FULL_INSIGHTS),
        review: vi.fn(async () => ({ ...REVIEW, cached: true })),
      });
      await open(performance, PREMIUM);
      const card = await screen.findByRole('region', { name: 'AI review' });
      expect(
        await within(card).findByText(/over 6 trades; shown again free\./),
      ).toBeTruthy();
      expect(performance.writeReview).not.toHaveBeenCalled();
    });

    it('D-173 shows a review whose figures changed as stale, with a button to write it again', async () => {
      const performance = service({
        summary: vi.fn(async () => ({ ...SUMMARY, advanced: ADVANCED })),
        insights: vi.fn(async () => FULL_INSIGHTS),
        review: vi.fn(async () => ({
          ...REVIEW,
          cached: true,
          stale: true,
          currentTrades: 8,
        })),
      });
      await open(performance, PREMIUM);
      const card = await screen.findByRole('region', { name: 'AI review' });
      expect(
        await within(card).findByText(/\(6 trades then, 8 now\)/),
      ).toBeTruthy();
      expect(
        within(card).getByText(
          'Your expectancy is negative, mostly from widened stops.',
        ),
      ).toBeTruthy();
      const user = userEvent.setup();
      await user.click(
        within(card).getByRole('button', { name: 'Write it again' }),
      );
      expect(performance.writeReview).toHaveBeenCalledTimes(1);
    });

    it('D-173 says only that the figures changed when the trade count did not', async () => {
      const performance = service({
        summary: vi.fn(async () => ({ ...SUMMARY, advanced: ADVANCED })),
        insights: vi.fn(async () => FULL_INSIGHTS),
        review: vi.fn(async () => ({ ...REVIEW, cached: true, stale: true })),
      });
      await open(performance, PREMIUM);
      const card = await screen.findByRole('region', { name: 'AI review' });
      expect(
        await within(card).findByText(
          'Your figures have changed since this review was written. Write it again to see what they say now.',
        ),
      ).toBeTruthy();
      expect(within(card).queryByText(/trades then/)).toBeNull();
    });

    it('shows the reason when the review is refused, and keeps the button', async () => {
      const performance = service({
        summary: vi.fn(async () => ({ ...SUMMARY, advanced: ADVANCED })),
        insights: vi.fn(async () => FULL_INSIGHTS),
        writeReview: vi.fn(async () => {
          throw new ServiceError('refused', 'HTTP_ERROR', 503, {
            status: 503,
            code: 'AI_REVIEW_UNAVAILABLE',
            messageCode: 'MSG31',
            messageArgs: [],
            fieldErrors: {},
          });
        }),
      });
      await open(performance, PREMIUM);
      await screen.findByRole('button', { name: 'Analyse now' });
      const card = screen.getByRole('region', { name: 'AI review' });
      const user = userEvent.setup();
      await user.click(
        await within(card).findByRole('button', { name: 'Analyse now' }),
      );
      expect(await within(card).findByRole('alert')).toBeTruthy();
      expect(
        within(card).getByRole('button', { name: 'Analyse now' }),
      ).toBeTruthy();
    });
  });

  describe('D-169 insights', () => {
    it('tells FREE whether there is an edge, its costliest lesson and how many more PRO shows', async () => {
      const performance = service();
      await open(performance, FREE);
      const verdict = await screen.findByRole('region', {
        name: 'Do you have an edge?',
      });
      expect(within(verdict).getByText('+0.40R')).toBeTruthy();
      expect(
        within(verdict).getByText('Too few trades to judge: 4 of 20'),
      ).toBeTruthy();
      // No "so" between the win rate and the expectancy: the win rate counts
      // every trade, the expectancy only those with R, and here 3 of 4 have it.
      expect(verdict.textContent).toContain(
        'Win rate 67%; a win averages +1.20R and a loss -1.00R.',
      );
      expect(verdict.textContent).toContain(
        'The expectancy counts the 3 of 4 trades with a stop loss; a trade without one has no R.',
      );
      const lessons = screen.getByRole('region', { name: 'What to fix first' });
      expect(within(lessons).getAllByRole('listitem')).toHaveLength(1);
      expect(
        within(lessons).getByText(
          '5 trades without a stop loss lost money together.',
        ),
      ).toBeTruthy();
      expect(within(lessons).getByText('Cost 40.00 USDT')).toBeTruthy();
      expect(
        within(lessons).getByRole('link', { name: '2 more lessons with PRO' }),
      ).toBeTruthy();
      expect(
        screen.getByRole('region', {
          name: 'Where the money went and as planned vs off plan',
        }),
      ).toBeTruthy();
      expect(performance.insights).toHaveBeenCalledWith(
        expect.objectContaining({ source: 'SIMULATED' }),
        expect.anything(),
      );
    });

    it('shows PRO what was lost as shares, the largest first, and the missed profit apart', async () => {
      await open(
        service({
          summary: vi.fn(async () => ({ ...SUMMARY, advanced: ADVANCED })),
          insights: vi.fn(async () => FULL_INSIGHTS),
        }),
        PRO,
      );
      const leaks = await screen.findByRole('region', {
        name: 'Where did the money go?',
      });
      // Lost 5 + 1 + 1 = 7; the 7 given back is a missed profit, not a loss.
      expect(leaks.textContent).toContain(
        'You lost 7.00 USDT through 3 leaks.',
      );
      expect(leaks.textContent).toContain(
        'The largest is Losses beyond the stop, at 72%.',
      );
      const shares = within(leaks).getByRole('list', {
        name: 'Share of each leak',
      });
      // 5, 1 and 1 of 7: 71 + 14 + 14 would make 99; the shares add up to 100.
      expect(
        within(shares)
          .getAllByRole('listitem')
          .map((item) => item.getAttribute('aria-label')),
      ).toEqual([
        'Losses beyond the stop 72%',
        'Fees 14%',
        'Worse fills than planned 14%',
      ]);
      const rows = within(
        within(leaks).getByRole('list', { name: 'Where did the money go?' }),
      ).getAllByRole('listitem');
      expect(rows).toHaveLength(3);
      expect(rows[0]?.textContent).toContain('-5.00 USDT');
      expect(rows[0]?.textContent).toContain('1 trades · 1.00R');
      expect(
        within(rows[0]!).getByRole('link', { name: 'See 1 trades' }),
      ).toHaveProperty(
        'href',
        expect.stringContaining('/journal?leak=LOSS_BEYOND_STOP'),
      );
      expect(rows[2]?.textContent).toContain('estimate');
      expect(
        within(rows[2]!).getByRole('link', { name: 'See 1 trades' }),
      ).toHaveProperty(
        'href',
        expect.stringContaining('/journal?leak=LATE_ENTRY'),
      );
      expect(leaks.textContent).toContain(
        'Missed profit · not counted as a loss',
      );
      expect(leaks.textContent).toContain(
        '1 manual closes had been up 7.00 USDT more than where you closed (1.40R).',
      );
      expect(
        within(leaks).getAllByRole('link', { name: 'See 1 trades' }).at(-1),
      ).toHaveProperty(
        'href',
        expect.stringContaining('/journal?leak=GIVEBACK'),
      );
    });

    it('pages the lessons five at a time, numbered across pages', async () => {
      const user = userEvent.setup();
      const lesson = (
        code: PerformanceInsights['lessons'][number]['code'],
        amount: string,
      ) => ({
        code,
        trades: 5,
        expectancyR: null,
        baseline: null,
        baselineR: null,
        impactR: null,
        impactAmount: amount,
      });
      await open(
        service({
          summary: vi.fn(async () => ({ ...SUMMARY, advanced: ADVANCED })),
          insights: vi.fn(async () => ({
            ...FULL_INSIGHTS,
            lessonsHidden: 0,
            lessons: [
              lesson('AFTER_LOSS', '60.00000000'),
              lesson('STOP_WIDENED', '50.00000000'),
              lesson('MANUAL_CLOSE', '40.00000000'),
              lesson('LATE_ENTRY', '30.00000000'),
              lesson('LOSS_BEYOND_STOP', '20.00000000'),
              lesson('NO_STOP_LOSS', '10.00000000'),
            ],
          })),
        }),
        PRO,
      );
      const lessons = await screen.findByRole('region', {
        name: 'What to fix first',
      });
      expect(within(lessons).getAllByRole('listitem')).toHaveLength(5);
      await user.click(within(lessons).getByRole('button', { name: 'Page 2' }));
      const rest = within(lessons).getAllByRole('listitem');
      expect(rest).toHaveLength(1);
      expect(rest[0]?.textContent).toContain('6');
      expect(rest[0]?.textContent).toContain('10.00 USDT');
    });

    it('keeps funding received out of what was lost and says when nothing leaked', async () => {
      const zero = { trades: 0, amount: '0.00000000', r: '0.00000000' };
      await open(
        service({
          summary: vi.fn(async () => ({ ...SUMMARY, advanced: ADVANCED })),
          insights: vi.fn(async () => ({
            ...FULL_INSIGHTS,
            leaks: {
              netPnl: '3.00000000',
              lateEntry: zero,
              lossBeyondStop: zero,
              givebackBeforeManualClose: zero,
              fees: '0.00000000',
              funding: '3.00000000',
            },
          })),
        }),
        PRO,
      );
      const leaks = await screen.findByRole('region', {
        name: 'Where did the money go?',
      });
      expect(leaks.textContent).toContain('Nothing leaked this period.');
      expect(
        within(leaks).queryByRole('list', { name: 'Share of each leak' }),
      ).toBeNull();
      const rows = within(
        within(leaks).getByRole('list', { name: 'Where did the money go?' }),
      ).getAllByRole('listitem');
      expect(rows).toHaveLength(1);
      expect(rows[0]?.textContent).toContain('Funding received');
      expect(rows[0]?.textContent).toContain('+3.00 USDT');
      expect(leaks.textContent).not.toContain('Missed profit');
    });

    it('compares PRO trades as planned with those off plan and words the lesson against the baseline', async () => {
      await open(
        service({
          summary: vi.fn(async () => ({ ...SUMMARY, advanced: ADVANCED })),
          insights: vi.fn(async () => FULL_INSIGHTS),
        }),
        PRO,
      );
      const discipline = await screen.findByRole('region', {
        name: 'As planned vs off plan',
      });
      expect(
        within(discipline).getByText('2 of 6 trades kept as planned'),
      ).toBeTruthy();
      const widened = within(discipline).getByRole('row', {
        name: /Stop loss widened/,
      });
      expect(widened.textContent).toContain('-2.00');
      expect(widened.textContent).toContain('-10.00 USDT');
      const lessons = screen.getByRole('region', { name: 'What to fix first' });
      expect(lessons.textContent).toContain(
        '5 trades with a widened stop loss averaged -1.50R, against +0.50R on your trades kept as planned.',
      );
      expect(
        within(lessons).getByText('Cost 100.00 USDT (10.00R)'),
      ).toBeTruthy();
      expect(
        within(lessons).getByText(
          'Rule to try: never move the stop loss further away after the entry.',
        ),
      ).toBeTruthy();
    });

    it('D-172: shows PRO the period before, the trades after a loss and where the edge is', async () => {
      const user = userEvent.setup();
      await open(
        service({
          summary: vi.fn(async () => ({ ...SUMMARY, advanced: ADVANCED })),
          insights: vi.fn(async () => FULL_INSIGHTS),
        }),
        PRO,
      );
      expect(
        await screen.findByText(
          'Previous period (2026-10-01 – 2026-10-30): -0.20R over 10 trades',
        ),
      ).toBeTruthy();
      expect(screen.getByText('· better')).toBeTruthy();
      const afterLoss = screen.getByRole('region', { name: 'After a loss' });
      expect(afterLoss.textContent).toContain('within 60 minutes');
      expect(
        within(afterLoss).getByText(
          'Average risk 7.50 USDT after a loss against 5.00 USDT otherwise (1.50×).',
        ),
      ).toBeTruthy();
      const edges = screen.getByRole('region', { name: 'Where is your edge?' });
      expect(
        within(edges).getByRole('row', { name: /60-79/ }).textContent,
      ).toContain('+0.50');
      expect(
        within(edges).getByRole('row', { name: /0-39/ }).textContent,
      ).toContain('few trades');
      await user.click(within(edges).getByRole('tab', { name: 'Direction' }));
      expect(within(edges).getByRole('row', { name: /Long/ })).toBeTruthy();
      await user.click(within(edges).getByRole('tab', { name: 'Timeframe' }));
      expect(within(edges).getByText(/No trade has this value/)).toBeTruthy();
      const lessons = screen.getByRole('region', { name: 'What to fix first' });
      expect(
        within(lessons)
          .getByRole('link', { name: 'View these trades' })
          .getAttribute('href'),
      ).toBe('/journal?lesson=STOP_WIDENED&source=SIMULATED');
    });

    it('keeps the rest of the page when the insights fail', async () => {
      await open(
        service({
          insights: vi.fn(async () => {
            throw new ServiceError('raw stack', 'NETWORK_ERROR');
          }),
        }),
        FREE,
      );
      expect(await screen.findByRole('alert')).toBeTruthy();
      expect(screen.getByText('Total net P/L')).toBeTruthy();
      expect(screen.queryByText('raw stack')).toBeNull();
    });
  });
});
