// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nProvider } from '../../i18n/I18nProvider';
import { JournalEntryPage } from '../../pages/trader/JournalEntryPage';
import { PlanDetailPage } from '../../pages/trader/PlanDetailPage';
import { PostEditorPage } from '../../pages/trader/PostEditorPage';
import { createPendingCommunityService } from '../../services/api/community';
import type {
  CommunityService,
  MarketService,
  TradingPlanService,
} from '../../services/api/contracts';
import { ServiceError } from '../../services/api/errors';
import type {
  MarketPair,
  MarketType,
  PostDetail,
  PostSummary,
  SharedPlan,
  TradingPlan,
} from '../../types/domain';
import { fakeAuth, page, renderRoutes, testTrader } from '../../test/render';
import {
  ENTRY_TRADE,
  SIMULATED_ENTRY,
  fakeJournal,
  openEntry,
} from '../../test/journal';
import { SharedPlanCard } from './components/SharedPlanCard';

const revoked = vi.fn();

/** The chart picture: a canvas whose PNG the share hands to the editor. */
const shots: number[] = [];
const built = { charts: 0 };
vi.mock('lightweight-charts', () => ({
  createSeriesMarkers: () => ({ setMarkers: vi.fn() }),
  CandlestickSeries: { name: 'candles' },
  LineSeries: { name: 'line' },
  HistogramSeries: { name: 'histogram' },
  ColorType: { Solid: 'solid' },
  createChart: () => {
    built.charts += 1;
    return {
      addSeries: () => ({
        setData: vi.fn(),
        priceScale: () => ({ applyOptions: vi.fn() }),
        priceToCoordinate: vi.fn(() => null),
        createPriceLine: vi.fn((line: unknown) => line),
        removePriceLine: vi.fn(),
      }),
      panes: () => [0, 1, 2, 3].map(() => ({ setStretchFactor: vi.fn() })),
      timeScale: () => ({
        fitContent: vi.fn(),
        getVisibleLogicalRange: () => null,
        setVisibleLogicalRange: vi.fn(),
        subscribeVisibleLogicalRangeChange: vi.fn(),
        unsubscribeVisibleLogicalRangeChange: vi.fn(),
      }),
      takeScreenshot: () => {
        shots.push(Date.now());
        return {
          toBlob: (done: (blob: Blob | null) => void) =>
            done(new Blob(['png'], { type: 'image/png' })),
        };
      },
      applyOptions: vi.fn(),
      subscribeCrosshairMove: vi.fn(),
      unsubscribeCrosshairMove: vi.fn(),
      remove: vi.fn(),
    };
  },
}));

beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.removeAttribute('open');
  };
  URL.createObjectURL = () => 'blob:chart';
  URL.revokeObjectURL = revoked;
});

const PAIR_ID = '0199a0f0-1111-7aaa-8bbb-000000000001';
const PLAN_ID = '0199a2c4-0000-7000-8000-00000000a1b2';

const PLAN: TradingPlan = {
  id: PLAN_ID,
  pairId: PAIR_ID,
  market: 'spot',
  direction: 'LONG',
  entryType: 'LIMIT',
  entryPrice: '62000.000000000000',
  expectedFillPrice: null,
  stopLoss: '61000.000000000000',
  takeProfit: '64000.000000000000',
  capital: '1000',
  riskPercent: '1',
  leverage: null,
  marginMode: null,
  expiresAt: null,
  note: null,
  plannedEntryPrice: '62000.000000000000',
  invalidationPrice: null,
  maxEntryDeviationR: null,
  analysisTimeframe: '1h',
  status: 'ACTIVE',
  invalidationReason: null,
  setupScoreAtPlan: null,
  setupScorePreset: null,
  editable: false,
  snapshot: {
    positionQuantity: '0.010000000000',
    notionalValue: '620.00000000',
    initialMargin: null,
    maintenanceMarginRateUsed: null,
    riskAmount: '10.00000000',
    rewardAmount: '20.00000000',
    riskRewardRatio: '2.00000000',
    estimatedLiquidationPrice: null,
    estimatedEntryFee: null,
    estimatedStopLossExitFee: null,
    estimatedTakeProfitExitFee: null,
    estimatedSlippage: null,
    lossAtStopLoss: null,
    feeShareOfRisk: null,
    netRiskReward: null,
  },
  warnings: [],
  blocksActivation: false,
  statusHistory: [
    { status: 'DRAFT', at: '2026-12-01T02:00:00Z' },
    { status: 'ACTIVE', at: '2026-12-01T03:00:00Z' },
  ],
  position: null,
};

const btc = (market: MarketType): MarketPair => ({
  pairId: PAIR_ID,
  symbol: 'BTCUSDT',
  market,
  baseAsset: 'BTC',
  quoteAsset: 'USDT',
  baseAssetName: 'Bitcoin',
  logoUrl: null,
  tickSize: '0.01',
  stepSize: '0.001',
  minNotional: '5',
  displayOrder: 1,
});

const fakeMarket = (): MarketService => ({
  listPairs: vi.fn(async (market: MarketType) => [btc(market)]),
  getChartCandles: vi.fn(async () => ({ candles: [], forming: null })),
  getCandles: vi.fn(async () =>
    [0, 1, 2].map((i) => ({
      openTime: new Date(Date.UTC(2026, 11, 1, i)).toISOString(),
      open: '62000',
      high: '62100',
      low: '61900',
      close: '62050',
      baseVolume: '10',
      quoteVolume: '620500',
    })),
  ),
  getCoinMarket: vi.fn(),
  getFuturesMetrics: vi.fn(),
  getFuturesOpenInterest: vi.fn(async () => null),
  getTicker: vi.fn(async () => null),
});

function fakePlans(plan: TradingPlan = PLAN): TradingPlanService {
  return {
    list: vi.fn(async () => ({ items: [], page: 1, pageSize: 20, total: 0 })),
    get: vi.fn(async () => plan),
    activate: vi.fn(),
    cancel: vi.fn(),
    create: vi.fn(),
    calculate: vi.fn(),
    update: vi.fn(),
    changeLevels: vi.fn(),
    closeEstimate: vi.fn(),
    closePosition: vi.fn(),
    subscribePositions: vi.fn(() => () => undefined),
  };
}

const POSTED = { id: '0199b100-0000-7000-8000-000000000009' } as PostDetail;
const SHARED_POST_ID = '0199b100-0000-7000-8000-000000000010';

/** A community where the trader's own post already shares the plan (T-166). */
function sharedAlready() {
  return fakeCommunity({
    feed: vi.fn(async (q) => ({
      items:
        q.tab === 'MINE' && q.planId === PLAN_ID
          ? [
              {
                id: SHARED_POST_ID,
                plan: { planId: PLAN_ID },
              } as PostSummary,
            ]
          : [],
      page: 1,
      pageSize: 1,
      total: q.planId === PLAN_ID ? 1 : 0,
    })),
  });
}

function fakeCommunity(overrides: Partial<CommunityService> = {}) {
  return {
    ...createPendingCommunityService(),
    create: vi.fn(async () => POSTED),
    post: vi.fn(async () => {
      throw new Error('not read here');
    }),
    upload: vi.fn(async () => ({
      publicId: 'cryptopilot/posts/u1/chart',
      kind: 'IMAGE' as const,
    })),
    ...overrides,
  } satisfies CommunityService;
}

async function open(
  path: string,
  {
    plans = fakePlans(),
    community = fakeCommunity(),
  }: { plans?: TradingPlanService; community?: CommunityService } = {},
) {
  await renderRoutes(
    [
      page('/plans/:planId', <PlanDetailPage />),
      page('/community/new', <PostEditorPage />),
      page('/community/:postId', <p>post page</p>),
    ],
    path,
    fakeAuth({ restoreSession: async () => testTrader }),
    { tradingPlan: plans, market: fakeMarket(), community },
  );
  return community;
}

describe('D-165 sharing a plan in a post (T-155)', () => {
  it('offers no share on a draft plan', async () => {
    await open(`/plans/${PLAN_ID}`, {
      plans: fakePlans({ ...PLAN, status: 'DRAFT', editable: true }),
    });
    expect(
      await screen.findByRole('button', { name: 'Activate' }),
    ).toBeTruthy();
    expect(
      screen.queryByRole('button', { name: 'Share to community' }),
    ).toBeNull();
  });

  it('captures the chart, opens a prefilled post with the plan attached and publishes it with planId', async () => {
    const user = userEvent.setup();
    const community = await open(`/plans/${PLAN_ID}`);
    shots.length = 0;
    // The chart is drawn once its candles have come.
    await screen.findByRole('button', { name: 'Cancel plan' });
    await waitFor(() => expect(built.charts).toBeGreaterThan(0));
    await user.click(
      await screen.findByRole('button', { name: 'Share to community' }),
    );

    const attached = await screen.findByRole('region', {
      name: 'This post shares your plan',
    });
    expect(within(attached).getByText('BTC/USDT')).toBeTruthy();
    expect(attached.textContent).toContain('Entry 62,000.00');
    expect(attached.textContent).toContain('R:R 2.00');
    expect(shots).toHaveLength(1);
    expect((screen.getByLabelText('Title') as HTMLInputElement).value).toBe(
      'BTC/USDT Long plan',
    );
    expect(
      (screen.getByLabelText('Content') as HTMLTextAreaElement).value,
    ).toContain('Stop loss 61,000.00, take profit 64,000.00, R:R 2.00');
    // The picture is previewed, and React's second mount does not release it.
    expect(
      document.querySelector('img[src="blob:chart"]'),
      'the chart preview',
    ).not.toBeNull();
    expect(revoked).not.toHaveBeenCalledWith('blob:chart');
    // The chart picture is uploaded as the post opens.
    await waitFor(() => expect(community.upload).toHaveBeenCalled());
    const [file, kind] = vi.mocked(community.upload).mock.calls.at(-1) ?? [];
    expect(kind).toBe('IMAGE');
    expect((file as File).name).toBe('BTCUSDT-long.png');

    await user.click(screen.getByRole('button', { name: 'Publish' }));
    await waitFor(() => expect(community.create).toHaveBeenCalledTimes(1));
    expect(vi.mocked(community.create).mock.calls[0]?.[0]).toMatchObject({
      planId: PLAN_ID,
      market: 'spot',
      sentiment: 'BULLISH',
      coins: ['BTC'],
      media: [{ publicId: 'cryptopilot/posts/u1/chart', kind: 'IMAGE' }],
    });
    expect(await screen.findByText('post page')).toBeTruthy();
  });

  it('publishes without the plan once the author removes it', async () => {
    const user = userEvent.setup();
    const community = await open(`/community/new?plan=${PLAN_ID}`);
    await user.click(
      await screen.findByRole('button', { name: 'Do not share the plan' }),
    );
    expect(
      screen.queryByRole('region', { name: 'This post shares your plan' }),
    ).toBeNull();
    await user.type(screen.getByLabelText('Title'), 'Only my thoughts');
    await user.type(screen.getByLabelText('Content'), 'No plan here');
    await user.click(screen.getByRole('button', { name: 'Publish' }));
    await waitFor(() => expect(community.create).toHaveBeenCalledTimes(1));
    expect(vi.mocked(community.create).mock.calls[0]?.[0].planId).toBeFalsy();
  });

  it('keeps what was written when the plan is removed', async () => {
    const user = userEvent.setup();
    await open(`/community/new?plan=${PLAN_ID}`);
    const title = (await screen.findByLabelText('Title')) as HTMLInputElement;
    await user.clear(title);
    await user.type(title, 'My own title');
    await user.type(screen.getByLabelText('Content'), ' and my notes');
    await user.click(
      screen.getByRole('button', { name: 'Do not share the plan' }),
    );
    expect(
      screen.queryByRole('region', { name: 'This post shares your plan' }),
    ).toBeNull();
    expect((screen.getByLabelText('Title') as HTMLInputElement).value).toBe(
      'My own title',
    );
    expect(
      (screen.getByLabelText('Content') as HTMLTextAreaElement).value,
    ).toContain('and my notes');
  });

  it('shows MSG66 when the server refuses the share', async () => {
    const user = userEvent.setup();
    await open(`/community/new?plan=${PLAN_ID}`, {
      community: fakeCommunity({
        create: vi.fn(async () => {
          throw new ServiceError('refused', 'HTTP_ERROR', 409, {
            status: 409,
            code: 'PLAN_ALREADY_SHARED',
            messageCode: 'MSG66',
            messageArgs: [],
            fieldErrors: {},
          });
        }),
      }),
    });
    await user.click(await screen.findByRole('button', { name: 'Publish' }));
    expect(
      await screen.findByText(/a plan is shared by one post only/),
    ).toBeTruthy();
  });

  it('says the plan is not found when the address names another trader’s plan', async () => {
    await open(`/community/new?plan=${PLAN_ID}`, {
      plans: {
        ...fakePlans(),
        get: vi.fn(async () => {
          throw new ServiceError('missing', 'HTTP_ERROR', 404, {
            status: 404,
            code: 'RESOURCE_NOT_FOUND',
            messageCode: 'MSG41',
            messageArgs: [],
            fieldErrors: {},
          });
        }),
      },
    });
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.queryByLabelText('Title')).toBeNull();
  });
});

const SHARED: SharedPlan = {
  planId: PLAN_ID,
  symbol: 'BTCUSDT',
  market: 'futures',
  direction: 'SHORT',
  entryType: 'LIMIT',
  entryPrice: '62000.000000000000',
  stopLoss: '63000.000000000000',
  takeProfit: '59000.000000000000',
  invalidationPrice: null,
  riskPercent: '1.000000',
  leverage: 5,
  analysisTimeframe: '4h',
  setupScoreAtPlan: null,
  setupScorePreset: null,
  riskRewardRatio: '3.00000000',
  netRiskReward: '2.71000000',
  statusAtShare: 'ACTIVE',
  activatedAt: '2026-12-01T03:00:00Z',
  sharedAt: '2026-12-01T04:00:00Z',
  outcome: {
    state: 'WAITING',
    closeReason: null,
    realizedR: null,
    stopWidened: false,
    levelsChanged: false,
    sharedWhen: 'BEFORE_FILL',
    filledAt: null,
    closedAt: null,
  },
};

function card(plan: SharedPlan, props: { linkToPlan?: boolean } = {}) {
  return render(
    <I18nProvider>
      <MemoryRouter>
        <SharedPlanCard plan={plan} {...props} />
      </MemoryRouter>
    </I18nProvider>,
  );
}

describe('D-165 the shared plan card (T-155)', () => {
  it('shows a waiting plan with its levels, ratios and no result', () => {
    card(SHARED);
    const region = screen.getByRole('region', { name: 'Shared plan' });
    expect(region.textContent).toContain('BTC/USDT');
    expect(region.textContent).toContain('Futures · 5x');
    expect(region.textContent).toContain('Waiting for entry');
    expect(region.textContent).toContain('Shared before entry');
    expect(region.textContent).toContain('63,000.00');
    expect(region.textContent).toContain('2.71');
    expect(region.textContent).not.toMatch(/Result/);
    // Never an amount or a quantity.
    expect(region.textContent).not.toMatch(/USDT\s*\d|Quantity|Capital/);
  });

  it('shows a closed win with its signed R and the close reason', () => {
    card({
      ...SHARED,
      outcome: {
        ...SHARED.outcome,
        state: 'CLOSED',
        closeReason: 'TAKE_PROFIT',
        realizedR: '1.90',
        sharedWhen: 'WHILE_OPEN',
      },
    });
    expect(screen.getByText('Result +1.90R')).toBeTruthy();
    expect(screen.getByText('Take profit hit')).toBeTruthy();
    expect(screen.getByText('Shared while open')).toBeTruthy();
  });

  it('flags a loss shared after the close and a widened stop', () => {
    card(
      {
        ...SHARED,
        outcome: {
          ...SHARED.outcome,
          state: 'CLOSED',
          closeReason: 'STOP_LOSS',
          realizedR: '-1.00',
          stopWidened: true,
          levelsChanged: true,
          sharedWhen: 'AFTER_CLOSE',
        },
      },
      { linkToPlan: true },
    );
    expect(screen.getByText('Result -1.00R')).toBeTruthy();
    expect(screen.getByText('Shared after close')).toBeTruthy();
    expect(screen.getByText('Stop loss widened')).toBeTruthy();
    // The wider flag says it all; the general one is not repeated.
    expect(screen.queryByText('Levels changed after entry')).toBeNull();
    expect(
      screen.getByRole('link', { name: 'View plan' }).getAttribute('href'),
    ).toBe(`/plans/${PLAN_ID}`);
  });
});

describe('D-165 sharing from the journal (T-155)', () => {
  it('links a trade with a plan to the editor with that plan, and a trade without one to nothing', async () => {
    const journal = fakeJournal({
      ...SIMULATED_ENTRY,
      trade: { ...ENTRY_TRADE, planId: PLAN_ID },
    });
    await openEntry(journal);
    expect(
      (
        await screen.findByRole('link', { name: 'Share to community' })
      ).getAttribute('href'),
    ).toBe(`/community/new?plan=${PLAN_ID}`);
  });

  it('offers no share on a manual trade without a plan', async () => {
    await openEntry(
      fakeJournal({
        ...SIMULATED_ENTRY,
        trade: { ...ENTRY_TRADE, planId: null, source: 'MANUAL' },
      }),
    );
    expect(
      await screen.findByRole('link', { name: 'Edit trade' }),
    ).toBeTruthy();
    expect(
      screen.queryByRole('link', { name: 'Share to community' }),
    ).toBeNull();
  });
});

describe('D-165 a plan already shared opens its post (T-166)', () => {
  it('links the plan page to the post instead of offering to share again', async () => {
    const community = sharedAlready();
    await open(`/plans/${PLAN_ID}`, { community });
    const link = await screen.findByRole('link', { name: 'View shared post' });
    expect(link.getAttribute('href')).toBe(`/community/${SHARED_POST_ID}`);
    expect(
      screen.queryByRole('button', { name: 'Share to community' }),
    ).toBeNull();
    expect(community.feed).toHaveBeenCalledWith(
      expect.objectContaining({ tab: 'MINE', planId: PLAN_ID }),
      expect.anything(),
    );
  });

  it('ignores a post of another plan, as a server without the filter answers', async () => {
    await open(`/plans/${PLAN_ID}`, {
      community: fakeCommunity({
        feed: vi.fn(async () => ({
          items: [
            { id: SHARED_POST_ID, plan: { planId: 'other' } } as PostSummary,
          ],
          page: 1,
          pageSize: 1,
          total: 1,
        })),
      }),
    });
    expect(
      await screen.findByRole('button', { name: 'Share to community' }),
    ).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'View shared post' })).toBeNull();
  });

  it('still offers the share when no post of the trader holds the plan', async () => {
    await open(`/plans/${PLAN_ID}`, {
      community: fakeCommunity({
        feed: vi.fn(async () => ({
          items: [],
          page: 1,
          pageSize: 1,
          total: 0,
        })),
      }),
    });
    expect(
      await screen.findByRole('button', { name: 'Share to community' }),
    ).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'View shared post' })).toBeNull();
  });

  it('links a journal trade whose plan is shared to that post', async () => {
    await renderRoutes(
      [page('/journal/:entryId', <JournalEntryPage />)],
      '/journal/j-1',
      undefined,
      {
        journal: fakeJournal({
          ...SIMULATED_ENTRY,
          trade: { ...ENTRY_TRADE, planId: PLAN_ID },
        }),
        market: fakeMarket(),
        community: sharedAlready(),
      },
    );
    const link = await screen.findByRole('link', { name: 'View shared post' });
    expect(link.getAttribute('href')).toBe(`/community/${SHARED_POST_ID}`);
    expect(
      screen.queryByRole('link', { name: 'Share to community' }),
    ).toBeNull();
  });

  it('brings the refusal of the post into view and focuses it', async () => {
    const user = userEvent.setup();
    const scrolled = vi.fn();
    Element.prototype.scrollIntoView = scrolled;
    await open(`/community/new?plan=${PLAN_ID}`, {
      community: fakeCommunity({
        create: vi.fn(async () => {
          throw new ServiceError('refused', 'HTTP_ERROR', 409, {
            status: 409,
            code: 'PLAN_NOT_SHAREABLE',
            messageCode: 'MSG66',
            messageArgs: [],
            fieldErrors: {},
          });
        }),
      }),
    });
    await user.click(await screen.findByRole('button', { name: 'Publish' }));
    const banner = await screen.findByRole('alert');
    await waitFor(() =>
      expect(banner.parentElement).toBe(document.activeElement),
    );
    expect(scrolled).toHaveBeenCalled();
  });
});
