// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createDevelopmentPaperTrading } from '../../dev/dev-paper-trading';
import { DEV_PAIR_IDS } from '../../dev/fixtures/market';
import { TradeOrdersPage } from '../../pages/trader/TradeOrdersPage';
import { TradeWalletPage } from '../../pages/trader/TradeWalletPage';
import { TransferDialog } from './components/TransferDialog';
import type { FuturesTradingService } from '../../services/api/futures';
import type {
  MarketService,
  WatchlistService,
} from '../../services/api/contracts';
import type {
  MarketPair,
  MarketTicker,
  WatchlistItem,
} from '../../types/domain';
import { fakeAuth, page, renderRoutes, testTrader } from '../../test/render';

// jsdom has no modal dialog; the component only needs open/close.
beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.removeAttribute('open');
  };
});

const BTC_ID = DEV_PAIR_IDS.BTCUSDT!;
const BTC: MarketPair = {
  pairId: BTC_ID,
  symbol: 'BTCUSDT',
  market: 'spot',
  baseAsset: 'BTC',
  quoteAsset: 'USDT',
  baseAssetName: 'Bitcoin',
  logoUrl: null,
  tickSize: '0.01',
  stepSize: '0.00001',
  minNotional: '5',
  displayOrder: 1,
};
const PRICES: Record<string, string> = {
  BTCUSDT: '60000',
  ETHUSDT: '2500',
  BNBUSDT: '580',
};

async function setup(
  element: React.ReactElement,
  path: string,
  pairs: readonly MarketPair[] = [BTC],
) {
  const market: MarketService = {
    listPairs: vi.fn(async () => pairs),
    getChartCandles: vi.fn(async () => ({ candles: [], forming: null })),
    getCandles: vi.fn(async () => []),
    getCoinMarket: vi.fn(),
    getFuturesMetrics: vi.fn(),
    getFuturesOpenInterest: vi.fn(async () => null),
    getTicker: vi.fn(
      async (_m, symbol) =>
        ({ lastPrice: PRICES[symbol] ?? '1' }) as MarketTicker,
    ),
  };
  const watched: WatchlistItem = {
    id: 'w-1',
    pairId: BTC_ID,
    symbol: 'BTCUSDT',
    spotListed: true,
    futuresListed: true,
    label: null,
    note: null,
    sortOrder: 0,
    activeAlerts: 0,
    addedAt: '2026-10-01T00:00:00Z',
  };
  const watchlist: WatchlistService = {
    get: vi.fn(async () => ({ items: [watched], limit: null })),
    add: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
  };
  const { paperTrading } = createDevelopmentPaperTrading(
    async () => testTrader,
    market,
  );
  await paperTrading.openAccount();
  await renderRoutes(
    [page(path, element)],
    path,
    fakeAuth({ restoreSession: async () => testTrader }),
    { market, watchlist, paperTrading },
  );
  return { paperTrading, user: userEvent.setup() };
}

describe('Demo wallet page (TR-F3)', () => {
  it('shows the estimated balance, each wallet and the coins', async () => {
    const { user } = await setup(<TradeWalletPage />, '/trade/wallet');
    // Spot 10,000 + 0.1 × 60,000 + 1 × 2,500 + 10 × 580; Futures 5,000.
    await waitFor(() =>
      expect(
        screen.getByText('Estimated balance').parentElement?.textContent,
      ).toContain('29,300.00 USDT'),
    );
    expect(screen.getByText(/0\.48833333 BTC/)).toBeTruthy();
    const spot = await screen.findByRole('region', { name: 'Spot wallet' });
    expect(within(spot).getAllByRole('row')).toHaveLength(5);
    await user.type(
      screen.getByRole('searchbox', { name: 'Search coin' }),
      'et',
    );
    expect(within(spot).getAllByRole('row')).toHaveLength(2);
    expect(
      screen.getByRole('navigation', { name: 'Demo trading' }),
    ).toBeTruthy();
  });

  it('lists the transaction history with signed changes and filters it', async () => {
    const { paperTrading, user } = await setup(
      <TradeWalletPage />,
      '/trade/wallet',
    );
    await paperTrading.transfer({
      asset: 'USDT',
      from: 'SPOT',
      amount: '100',
      clientTransferId: 't-1',
    });
    await user.click(
      await screen.findByRole('tab', { name: 'Transaction history' }),
    );
    const ledger = await screen.findByRole('region', {
      name: 'Transaction history',
    });
    await waitFor(() => expect(ledger.textContent).toContain('-100'));
    expect(ledger.textContent).toContain('+100');
    expect(ledger.textContent).toContain('Initial grant');
    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Type' }),
      'TRANSFER',
    );
    await waitFor(() =>
      expect(within(ledger).getAllByRole('row')).toHaveLength(3),
    );
    await user.click(screen.getByRole('tab', { name: 'Transfers' }));
    const transfers = await screen.findByRole('region', { name: 'Transfers' });
    await waitFor(() => expect(transfers.textContent).toContain('100'));
  });

  it('resets both wallets to their opening funds and counts one reset (D-86, Q-T5 revised)', async () => {
    const { paperTrading, user } = await setup(
      <TradeWalletPage />,
      '/trade/wallet',
    );
    await paperTrading.transfer({
      asset: 'USDT',
      from: 'SPOT',
      amount: '1000',
      clientTransferId: 't-reset',
    });
    await user.click(await screen.findByRole('button', { name: 'Reset' }));
    const dialog = await screen.findByRole('dialog', {
      name: 'Reset the demo wallets',
    });
    await waitFor(() =>
      expect(within(dialog).getByTestId('reset-left').textContent).toBe(
        '5 of 5 resets left in this paid period.',
      ),
    );
    await user.click(
      within(dialog).getByRole('button', { name: 'Reset wallets' }),
    );

    await waitFor(async () => {
      const spot = await paperTrading.getWallet('SPOT');
      expect(
        spot.balances.find((balance) => balance.asset === 'USDT')?.total,
      ).toBe('10000');
    });
    expect((await paperTrading.resetQuota()).remaining).toBe(4);
    const futures = await paperTrading.getWallet('FUTURES');
    expect(
      futures.balances.find((balance) => balance.asset === 'USDT')?.total,
    ).toBe('5000');
    const ledger = await paperTrading.ledger({ page: 1, pageSize: 20 });
    expect(ledger.items[0]?.type).toBe('RESET');
  });

  it('names the wallet whose working orders block the reset of both', async () => {
    const { paperTrading, user } = await setup(
      <TradeWalletPage />,
      '/trade/wallet',
    );
    await paperTrading.placeOrder({
      pairId: BTC_ID,
      market: 'spot',
      side: 'BUY',
      type: 'LIMIT',
      timeInForce: 'GTC',
      price: '50000',
      quantity: '0.01',
      clientOrderId: 'o-reset',
    });
    await user.click(await screen.findByRole('button', { name: 'Reset' }));
    const dialog = await screen.findByRole('dialog', {
      name: 'Reset the demo wallets',
    });
    await waitFor(() =>
      expect(within(dialog).getByTestId('reset-left')).toBeTruthy(),
    );
    await user.click(
      within(dialog).getByRole('button', { name: 'Reset wallets' }),
    );

    await waitFor(() =>
      expect(dialog.textContent).toContain(
        'The Spot wallet has working orders. Cancel them first; neither wallet was reset.',
      ),
    );
    expect((await paperTrading.resetQuota()).used).toBe(0);
  });
});

describe('Demo orders page (TR-F3)', () => {
  it('lists open orders, cancels one and shows the history by status', async () => {
    const { paperTrading, user } = await setup(
      <TradeOrdersPage />,
      '/trade/orders',
    );
    await paperTrading.placeOrder({
      pairId: BTC_ID,
      market: 'spot',
      side: 'BUY',
      type: 'LIMIT',
      price: '50000',
      quantity: '0.01',
      clientOrderId: 'o-1',
    });
    await paperTrading.placeOrder({
      pairId: BTC_ID,
      market: 'spot',
      side: 'BUY',
      type: 'MARKET',
      quantity: '0.01',
      clientOrderId: 'o-2',
    });
    const open = await screen.findByRole('region', { name: 'Open orders' });
    await waitFor(() =>
      expect(within(open).getAllByRole('row')).toHaveLength(2),
    );
    await user.click(
      within(open).getByRole('button', { name: /Cancel order/ }),
    );
    await waitFor(() => expect(open.textContent).toContain('No open orders.'));
    await user.click(screen.getByRole('tab', { name: 'Order history' }));
    const history = await screen.findByRole('region', {
      name: 'Order history',
    });
    await waitFor(() =>
      expect(within(history).getAllByRole('row')).toHaveLength(3),
    );
    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Status' }),
      'FILLED',
    );
    await waitFor(() =>
      expect(within(history).getAllByRole('row')).toHaveLength(2),
    );
    await user.click(screen.getByRole('tab', { name: 'Trade history' }));
    const fills = await screen.findByRole('region', { name: 'Trade history' });
    await waitFor(() => expect(fills.textContent).toContain('Taker'));
  });

  // R1-11 (TC_SOD_032), matrix of the history's status and price cells:
  // {LIMIT cancelled by a pair stop, MARKET filled with price 0, MARKET not
  // filled with price 0} → status with its reason, average price, "Market".
  it('says why an order ended and never shows a market order at price 0', async () => {
    const { paperTrading, user } = await setup(
      <TradeOrdersPage />,
      '/trade/orders',
    );
    await paperTrading.placeOrder({
      pairId: BTC_ID,
      market: 'spot',
      side: 'BUY',
      type: 'LIMIT',
      price: '50000',
      quantity: '0.01',
      clientOrderId: 'r111-limit',
    });
    await paperTrading.placeOrder({
      pairId: BTC_ID,
      market: 'spot',
      side: 'BUY',
      type: 'MARKET',
      quantity: '0.01',
      clientOrderId: 'r111-market',
    });
    const listed = paperTrading.orders.bind(paperTrading);
    paperTrading.orders = async (query, signal) => {
      const page = await listed(query, signal);
      const items = page.items.map((order) =>
        order.type === 'LIMIT'
          ? {
              ...order,
              status: 'CANCELED' as const,
              statusReason: 'PAIR_NOT_TRADING',
            }
          : { ...order, price: '0' },
      );
      const unfilled = {
        ...items.find((order) => order.type === 'MARKET')!,
        orderId: 'r111-unfilled',
        status: 'EXPIRED' as const,
        statusReason: 'NOT_FILLABLE_ON_ARRIVAL',
        avgPrice: '0',
        executedQuantity: '0',
      };
      return { ...page, items: [...items, unfilled] };
    };

    await user.click(screen.getByRole('tab', { name: 'Order history' }));
    const history = await screen.findByRole('region', {
      name: 'Order history',
    });
    await waitFor(() =>
      expect(within(history).getAllByRole('row')).toHaveLength(4),
    );
    expect(
      within(history).getByRole('columnheader', { name: 'Status' }),
    ).toBeTruthy();
    const headers = within(history)
      .getAllByRole('columnheader')
      .map((cell) => cell.textContent);
    const priceAt = headers.indexOf('Price');
    const statusAt = headers.indexOf('Status');
    const rows = within(history)
      .getAllByRole('row')
      .slice(1)
      .map((row) =>
        within(row)
          .getAllByRole('cell')
          .map((cell) => cell.textContent ?? ''),
      );
    const limit = rows.find((cells) => cells.includes('Limit'))!;
    expect(limit[statusAt]).toBe(
      'CancelledCancelled: the pair stopped trading on the exchange.',
    );
    const markets = rows.filter((cells) => cells.includes('Market'));
    expect(markets.map((cells) => cells[priceAt]).sort()).toEqual([
      '60,000.00',
      'Market',
    ]);
  });

  it('filters the history by type and side, opens the fills of one order and exports CSV (B5-B7)', async () => {
    const { paperTrading, user } = await setup(
      <TradeOrdersPage />,
      '/trade/orders',
    );
    const exportOrders = vi.spyOn(paperTrading, 'exportOrders');
    const exportFills = vi.spyOn(paperTrading, 'exportFills');
    const save = vi.spyOn(HTMLAnchorElement.prototype, 'click');
    save.mockImplementation(() => {});
    URL.createObjectURL = vi.fn(() => 'blob:csv');
    URL.revokeObjectURL = vi.fn();
    const bought = await paperTrading.placeOrder({
      pairId: BTC_ID,
      market: 'spot',
      side: 'BUY',
      type: 'MARKET',
      quantity: '0.02',
      clientOrderId: 'h-1',
    });
    await paperTrading.placeOrder({
      pairId: BTC_ID,
      market: 'spot',
      side: 'SELL',
      type: 'MARKET',
      quantity: '0.01',
      clientOrderId: 'h-2',
    });
    await paperTrading.placeOrder({
      pairId: BTC_ID,
      market: 'spot',
      side: 'BUY',
      type: 'LIMIT',
      price: '50000',
      quantity: '0.01',
      clientOrderId: 'h-3',
    });

    await user.click(await screen.findByRole('tab', { name: 'Order history' }));
    const history = await screen.findByRole('region', {
      name: 'Order history',
    });
    await waitFor(() =>
      expect(within(history).getAllByRole('row')).toHaveLength(4),
    );
    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Side' }),
      'SELL',
    );
    await waitFor(() =>
      expect(within(history).getAllByRole('row')).toHaveLength(2),
    );
    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Side' }),
      '',
    );
    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Type' }),
      'LIMIT',
    );
    await waitFor(() =>
      expect(within(history).getAllByRole('row')).toHaveLength(2),
    );

    await user.click(screen.getByRole('button', { name: 'Export CSV' }));
    await waitFor(() =>
      expect(exportOrders).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'LIMIT' }),
      ),
    );
    expect(await screen.findByText('CSV file saved.')).toBeTruthy();
    expect(save).toHaveBeenCalled();

    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Type' }),
      '',
    );
    await user.click(
      await within(history).findByRole('button', {
        name: 'Fills of order ' + bought.orderId.slice(-8),
      }),
    );
    const fills = await screen.findByRole('region', { name: 'Trade history' });
    expect(
      screen.getByText('Fills of order ' + bought.orderId.slice(-8)),
    ).toBeTruthy();
    await waitFor(() =>
      expect(within(fills).getAllByRole('row')).toHaveLength(2),
    );
    await user.click(screen.getByRole('button', { name: 'Export CSV' }));
    await waitFor(() =>
      expect(exportFills).toHaveBeenCalledWith(
        expect.objectContaining({ orderId: bought.orderId }),
      ),
    );
    await user.click(
      screen.getByRole('button', { name: 'Show the fills of every order' }),
    );
    await waitFor(() =>
      expect(within(fills).getAllByRole('row')).toHaveLength(3),
    );
    save.mockRestore();
  });

  it('offers every Spot pair of the market list (FEQ-01)', async () => {
    const ETH: MarketPair = {
      ...BTC,
      pairId: DEV_PAIR_IDS.ETHUSDT!,
      symbol: 'ETHUSDT',
      baseAsset: 'ETH',
      baseAssetName: 'Ethereum',
      displayOrder: 2,
    };
    await setup(<TradeOrdersPage />, '/trade/orders', [BTC, ETH]);
    const select = await screen.findByRole('combobox', { name: 'Pair' });
    await waitFor(() =>
      expect(
        within(select)
          .getAllByRole('option')
          .map((option) => option.textContent),
      ).toEqual(['All', 'BTCUSDT', 'ETHUSDT']),
    );
  });
});

describe('Transfer dialog (TR-04, TR-18)', () => {
  it('fills Max out of Futures with what may leave it, not the whole free balance', async () => {
    const market = {
      listPairs: vi.fn(async () => [BTC]),
      getTicker: vi.fn(
        async (_m: unknown, symbol: string) =>
          ({ lastPrice: PRICES[symbol] ?? '1' }) as MarketTicker,
      ),
    } as unknown as MarketService;
    const { paperTrading } = createDevelopmentPaperTrading(
      async () => testTrader,
      market,
    );
    await paperTrading.openAccount();
    // The Futures wallet holds 5,000 USDT; margin in use keeps 3,800 in.
    const futuresTrading = {
      account: vi.fn(async () => ({ maxWithdrawAmount: '1200' })),
    } as unknown as FuturesTradingService;
    await renderRoutes(
      [
        page(
          '/trade/wallet',
          <TransferDialog open onOpenChange={() => undefined} />,
        ),
      ],
      '/trade/wallet',
      fakeAuth({ restoreSession: async () => testTrader }),
      { market, paperTrading, futuresTrading },
    );
    const user = userEvent.setup();
    await user.click(
      await screen.findByRole('button', { name: 'Swap the wallets' }),
    );
    await waitFor(() => expect(futuresTrading.account).toHaveBeenCalled());
    await waitFor(() =>
      expect(screen.getByText(/Available: 1,200\.00 USDT/)).toBeTruthy(),
    );
    await user.click(screen.getByRole('button', { name: 'Max' }));
    expect(
      (screen.getByLabelText('Amount (USDT)') as HTMLInputElement).value,
    ).toBe('1,200');
  });
});
