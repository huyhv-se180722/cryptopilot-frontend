// @vitest-environment jsdom
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { JournalPage } from '../../pages/trader/JournalPage';
import type { JournalService } from '../../services/api/contracts';
import type { JournalTrade } from '../../types/domain';
import { page, renderRoutes } from '../../test/render';

beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.open = false;
  };
});

const TRADE: JournalTrade = {
  id: 'j-1',
  planId: 'plan-1',
  pairId: 'pair-1',
  market: 'futures',
  direction: 'SHORT',
  source: 'SIMULATED',
  status: 'CLOSED',
  leverage: 5,
  entryPrice: '100.000000000000',
  quantity: '2.000000000000',
  entryTime: '2026-10-20T08:00:00Z',
  entryFee: '0.10000000',
  stopLoss: '110.000000000000',
  takeProfit: '90.000000000000',
  exitPrice: '90.000000000000',
  exitTime: '2026-10-20T09:00:00Z',
  closeReason: 'TAKE_PROFIT',
  realizedPnl: '20.00000000',
  feeAmount: '0.21000000',
  fundingFeeAmount: '-0.50000000',
  netPnl: '19.29000000',
  provisional: true,
};

function service(items: readonly JournalTrade[] = [TRADE], total = 1) {
  return {
    list: vi.fn(async ({ page: number, pageSize }) => ({
      items,
      page: number,
      pageSize,
      total,
    })),
    get: vi.fn(),
    record: vi.fn(),
    edit: vi.fn(),
    remove: vi.fn(),
    review: vi.fn(),
    uploadChartImage: vi.fn(),
    strategies: vi.fn(async () => [{ id: 's-1', name: 'Breakout' }]),
  } satisfies JournalService;
}

const open = (journal: JournalService, path = '/journal') =>
  renderRoutes([page('/journal', <JournalPage />)], path, undefined, {
    journal,
  });

describe('SCR-20 trading journal', () => {
  it('lists a trade with its net P/L and result', async () => {
    await open(service());
    const table = await screen.findByRole('table');
    expect(within(table).getByText(/\+19\.29 USDT/)).toBeTruthy();
    expect(within(table).getByText('Win')).toBeTruthy();
    expect(within(table).getByText('Plan')).toBeTruthy();
  });

  it('sends the filters of the address and links the dashboard', async () => {
    const journal = service();
    await open(journal, '/journal?status=CLOSED&market=spot&pair=p-1&page=2');
    await screen.findByRole('table');
    expect(journal.list).toHaveBeenLastCalledWith(
      {
        page: 2,
        pageSize: 10,
        status: 'CLOSED',
        market: 'spot',
        pairId: 'p-1',
      },
      expect.anything(),
    );
    expect(
      screen.getByRole('link', { name: 'Performance' }).getAttribute('href'),
    ).toBe('/performance?market=spot&pair=p-1');
  });

  // R1-05 (TC_JRN_005): source, period, result and strategy reach the API
  // from the address; the period's last day is included (API `to` + 1 day).
  it('sends the source, period, result and strategy of the address', async () => {
    const journal = service();
    await open(
      journal,
      '/journal?source=MANUAL&from=2026-11-01&to=2026-11-30&result=LOSS&strategy=s-1',
    );
    await screen.findByRole('table');
    expect(journal.list).toHaveBeenLastCalledWith(
      {
        page: 1,
        pageSize: 10,
        source: 'MANUAL',
        from: '2026-11-01',
        to: '2026-12-01',
        result: 'LOSS',
        strategyId: 's-1',
      },
      expect.anything(),
    );
    const filters = screen.getByRole('region', { name: 'Journal filters' });
    expect(
      (within(filters).getByLabelText('Source') as HTMLSelectElement).value,
    ).toBe('MANUAL');
    expect(
      (within(filters).getByLabelText('Result') as HTMLSelectElement).value,
    ).toBe('LOSS');
    await waitFor(() =>
      expect(
        (within(filters).getByLabelText('Strategy') as HTMLSelectElement)
          .selectedOptions[0]?.textContent,
      ).toBe('Breakout'),
    );
  });

  it('keeps each filter chosen on the page in the address', async () => {
    const user = userEvent.setup();
    const journal = service();
    await open(journal, '/journal?page=2');
    await screen.findByRole('table');
    const filters = screen.getByRole('region', { name: 'Journal filters' });
    await user.selectOptions(
      within(filters).getByLabelText('Source'),
      'DEMO_ORDER',
    );
    await user.selectOptions(within(filters).getByLabelText('Result'), 'WIN');
    await waitFor(() =>
      expect(within(filters).getByLabelText('Strategy').textContent).toContain(
        'Breakout',
      ),
    );
    await user.selectOptions(within(filters).getByLabelText('Strategy'), 's-1');
    await user.type(within(filters).getByLabelText('From'), '2026-10-01');
    await waitFor(() =>
      expect(journal.list.mock.calls.at(-1)?.[0]).toEqual({
        page: 1,
        pageSize: 10,
        source: 'DEMO_ORDER',
        result: 'WIN',
        strategyId: 's-1',
        from: '2026-10-01',
      }),
    );
  });

  it('D-172: lists the trades of a lesson, every source unless one is chosen, and clears it', async () => {
    const user = userEvent.setup();
    const journal = service();
    await open(
      journal,
      '/journal?lesson=AFTER_LOSS&from=2026-11-01&to=2026-11-30',
    );
    await screen.findByRole('table');
    expect(journal.list).toHaveBeenLastCalledWith(
      {
        page: 1,
        pageSize: 10,
        source: 'ALL',
        from: '2026-11-01',
        to: '2026-12-01',
        lesson: 'AFTER_LOSS',
      },
      expect.anything(),
    );
    expect(screen.getByRole('status').textContent).toContain(
      'Trades of the lesson "Soon after a loss"',
    );
    await user.click(screen.getByRole('button', { name: 'Show every trade' }));
    await waitFor(() =>
      expect(journal.list).toHaveBeenLastCalledWith(
        { page: 1, pageSize: 10, from: '2026-11-01', to: '2026-12-01' },
        expect.anything(),
      ),
    );
  });

  it('lists exactly the trades of a leak, never with a lesson, and clears it', async () => {
    const user = userEvent.setup();
    const journal = service();
    await open(journal, '/journal?leak=GIVEBACK&from=2026-11-01');
    await screen.findByRole('table');
    expect(journal.list).toHaveBeenLastCalledWith(
      {
        page: 1,
        pageSize: 10,
        source: 'ALL',
        from: '2026-11-01',
        leak: 'GIVEBACK',
      },
      expect.anything(),
    );
    expect(screen.getByRole('status').textContent).toContain(
      'Trades behind "Missed profit"',
    );
    await user.click(screen.getByRole('button', { name: 'Show every trade' }));
    await waitFor(() =>
      expect(journal.list).toHaveBeenLastCalledWith(
        { page: 1, pageSize: 10, from: '2026-11-01' },
        expect.anything(),
      ),
    );
  });

  it('reads a lesson over a leak, as the API takes only one', async () => {
    const journal = service();
    await open(journal, '/journal?lesson=LATE_ENTRY&leak=LATE_ENTRY');
    await screen.findByRole('table');
    expect(journal.list).toHaveBeenLastCalledWith(
      { page: 1, pageSize: 10, source: 'ALL', lesson: 'LATE_ENTRY' },
      expect.anything(),
    );
  });

  it('ignores filter values the page does not offer', async () => {
    const journal = service();
    await open(journal, '/journal?source=ALL&result=MAYBE&from=yesterday');
    await screen.findByRole('table');
    expect(journal.list).toHaveBeenLastCalledWith(
      { page: 1, pageSize: 10 },
      expect.anything(),
    );
  });

  it('goes back to the first page on a new filter', async () => {
    const user = userEvent.setup();
    const journal = service();
    await open(journal, '/journal?page=3');
    await screen.findByRole('table');
    await user.selectOptions(screen.getByLabelText('Status'), 'OPEN');
    await waitFor(() =>
      expect(journal.list.mock.calls.at(-1)?.[0]).toMatchObject({
        page: 1,
        status: 'OPEN',
      }),
    );
  });

  it('answers an empty page with MSG41', async () => {
    await open(service([], 0));
    expect(await screen.findByText('No results found.')).toBeTruthy();
  });

  it('opens the trade page of a row (SCR-21)', async () => {
    await open(service());
    const link = await screen.findByRole('link', { name: /Open the/ });
    expect(link.getAttribute('href')).toBe('/journal/' + TRADE.id);
  });
});
