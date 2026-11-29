import { useCallback, useEffect, useSyncExternalStore } from 'react';
import {
  keepPreviousData,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { useMutation } from '../../../hooks/use-mutation';
import { useServices } from '../../../hooks/use-services';
import type {
  OrderSide,
  PaperAccountEvent,
  PaperLedgerQuery,
  PaperOrderStatus,
  PaperOrderType,
  PaperWalletType,
  PlacePaperOrder,
  PlacePaperOrderList,
} from '../../../types/domain';
import { usePaperAccount } from './use-paper-account';

export const PAPER_KEY = ['paper', 'data'] as const;
/** CR-04: 20 rows per page. */
export const PAPER_PAGE_SIZE = 20;
/**
 * While the account's pushes do not arrive (TR-08: connecting, no socket,
 * the development exchange) the open data is read again on this rhythm.
 */
export const PAPER_REFRESH_MS = 3_000;
/** Pushes this close together are read in one go (one fill moves 3 rows). */
export const PUSH_SETTLE_MS = 150;

/** Reads run once the demo account is open (the backend answers MSG41 before). */
function useAccountReady() {
  return usePaperAccount().isSuccess;
}

/** The reads a push makes stale, by what it changed. */
const STALE: Record<PaperAccountEvent['kind'], readonly string[]> = {
  order: ['open', 'orders'],
  fill: ['fills', 'ledger', 'pnl', 'equity'],
  balance: ['wallet', 'ledger', 'pnl', 'equity'],
};

/** The read rhythm: none while the pushes arrive, else `PAPER_REFRESH_MS`. */
function useRefresh(): number | false {
  const { paperTrading } = useServices();
  const status = useSyncExternalStore(
    paperTrading.onAccountFeedStatus,
    paperTrading.accountFeedStatus,
    paperTrading.accountFeedStatus,
  );
  return status === 'open' ? false : PAPER_REFRESH_MS;
}

/**
 * Follows the account's pushes on a demo trading screen (TR-08): each push
 * reads again what it changed, pushes close together in one go, and every
 * read once the connection opens again, for what was missed meanwhile.
 */
export function usePaperPush() {
  const { paperTrading } = useServices();
  const client = useQueryClient();
  const ready = useAccountReady();
  useEffect(() => {
    if (!ready) return;
    let stale = new Set<string>();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const flush = () => {
      timer = undefined;
      const parts = stale;
      stale = new Set();
      parts.forEach(
        (part) =>
          void client.invalidateQueries({ queryKey: [...PAPER_KEY, part] }),
      );
    };
    const stop = paperTrading.subscribeAccount((event) => {
      STALE[event.kind].forEach((part) => stale.add(part));
      timer ??= setTimeout(flush, PUSH_SETTLE_MS);
    });
    let open = paperTrading.accountFeedStatus() === 'open';
    const stopStatus = paperTrading.onAccountFeedStatus(() => {
      const now = paperTrading.accountFeedStatus() === 'open';
      if (now && !open) void client.invalidateQueries({ queryKey: PAPER_KEY });
      open = now;
    });
    return () => {
      stop();
      stopStatus();
      if (timer) clearTimeout(timer);
    };
  }, [ready, paperTrading, client]);
}

/** One wallet with its balances (TR-04), kept fresh while shown. */
export function usePaperWallet(wallet: PaperWalletType) {
  const { paperTrading } = useServices();
  return useQuery({
    queryKey: [...PAPER_KEY, 'wallet', wallet],
    queryFn: ({ signal }) => paperTrading.getWallet(wallet, signal),
    enabled: useAccountReady(),
    refetchInterval: useRefresh(),
  });
}

/** The demo wallet resets left in the current paid period (D-86, Q-T5 revised). */
export function useResetQuota(enabled = true) {
  const { paperTrading } = useServices();
  return useQuery({
    queryKey: [...PAPER_KEY, 'resets'],
    queryFn: ({ signal }) => paperTrading.resetQuota(signal),
    enabled: useAccountReady() && enabled,
  });
}

/** Working orders of one pair, or of every pair with null (TR-07). */
export function useOpenOrders(pairId: string | null) {
  const { paperTrading } = useServices();
  return useQuery({
    queryKey: [...PAPER_KEY, 'open', pairId],
    queryFn: ({ signal }) => paperTrading.openOrders(pairId, signal),
    enabled: useAccountReady(),
    refetchInterval: useRefresh(),
  });
}

/** Filters of the order and trade histories; absent means every value. */
export interface HistoryFilter {
  pairId: string | null;
  /** Order history only. */
  status?: PaperOrderStatus | undefined;
  /** Order history only: one order type (B6). */
  type?: PaperOrderType | undefined;
  /** BUY or SELL (B6). */
  side?: OrderSide | undefined;
  /** Trade history only: the fills of one order (B5). */
  orderId?: string | undefined;
  /** Placed / traded at or after, ISO 8601 UTC. */
  from?: string | undefined;
}

/** The filters as the API takes them, without a page (also the CSV exports, B7). */
export const historyFilters = (filter: HistoryFilter) => ({
  ...(filter.pairId ? { pairId: filter.pairId } : {}),
  ...(filter.status ? { status: filter.status } : {}),
  ...(filter.type ? { type: filter.type } : {}),
  ...(filter.side ? { side: filter.side } : {}),
  ...(filter.orderId ? { orderId: filter.orderId } : {}),
  ...(filter.from ? { from: filter.from } : {}),
});

const historyQuery = (filter: HistoryFilter, page: number) => ({
  ...historyFilters(filter),
  page,
  pageSize: PAPER_PAGE_SIZE,
});

/** One page of the order history, newest first (read while it shows). */
export function useOrderHistory(
  filter: HistoryFilter,
  page: number,
  enabled: boolean,
) {
  const { paperTrading } = useServices();
  return useQuery({
    queryKey: [...PAPER_KEY, 'orders', filter, page],
    queryFn: ({ signal }) =>
      paperTrading.orders(historyQuery(filter, page), signal),
    enabled: useAccountReady() && enabled,
    refetchInterval: useRefresh(),
    placeholderData: keepPreviousData,
  });
}

/** One page of the fills (trade history), newest first. */
export function useFillHistory(
  filter: HistoryFilter,
  page: number,
  enabled: boolean,
) {
  const { paperTrading } = useServices();
  return useQuery({
    queryKey: [...PAPER_KEY, 'fills', filter, page],
    queryFn: ({ signal }) =>
      paperTrading.fills(
        historyQuery({ ...filter, status: undefined, type: undefined }, page),
        signal,
      ),
    enabled: useAccountReady() && enabled,
    refetchInterval: useRefresh(),
    placeholderData: keepPreviousData,
  });
}

/** One page of the transaction history (every balance change), newest first. */
export function useLedger(query: PaperLedgerQuery, enabled: boolean) {
  const { paperTrading } = useServices();
  return useQuery({
    queryKey: [...PAPER_KEY, 'ledger', query],
    queryFn: ({ signal }) => paperTrading.ledger(query, signal),
    enabled: useAccountReady() && enabled,
    refetchInterval: useRefresh(),
    placeholderData: keepPreviousData,
  });
}

/** One page of the transfers between the wallets, newest first. */
export function useTransfers(page: number, enabled: boolean) {
  const { paperTrading } = useServices();
  return useQuery({
    queryKey: [...PAPER_KEY, 'transfers', page],
    queryFn: ({ signal }) =>
      paperTrading.transfers({ page, pageSize: PAPER_PAGE_SIZE }, signal),
    enabled: useAccountReady() && enabled,
    placeholderData: keepPreviousData,
  });
}

/**
 * Placing, cancelling and transferring. Never optimistic: balances and
 * order statuses come from the server, read again after each write.
 */
export function usePaperActions() {
  const { paperTrading } = useServices();
  const client = useQueryClient();
  const refresh = useCallback(
    () => client.invalidateQueries({ queryKey: PAPER_KEY }),
    [client],
  );
  /**
   * A transfer or a reset changes the Futures wallet too, whose account and
   * positions live under their own key (['paper', 'futures']): read every
   * paper query again, not only the Spot ones.
   */
  const refreshAll = useCallback(
    () => client.invalidateQueries({ queryKey: PAPER_KEY.slice(0, 1) }),
    [client],
  );
  const place = useMutation(
    useCallback(
      async (order: PlacePaperOrder) => {
        const placed = await paperTrading.placeOrder(order);
        await refresh();
        return placed;
      },
      [paperTrading, refresh],
    ),
  );
  const placeList = useMutation(
    useCallback(
      async (list: PlacePaperOrderList) => {
        const placed = await paperTrading.placeOrderList(list);
        await refresh();
        return placed;
      },
      [paperTrading, refresh],
    ),
  );
  const cancel = useMutation(
    useCallback(
      async (orderId: string) => {
        try {
          return await paperTrading.cancelOrder(orderId);
        } finally {
          await refresh();
        }
      },
      [paperTrading, refresh],
    ),
  );
  /** B4: a working LIMIT or LIMIT_MAKER at a new price, as one step. */
  const replace = useMutation(
    useCallback(
      async (orderId: string, price: string, quantity?: string) => {
        try {
          return await paperTrading.replaceOrder(
            orderId,
            quantity === undefined ? { price } : { price, quantity },
          );
        } finally {
          await refresh();
        }
      },
      [paperTrading, refresh],
    ),
  );
  const cancelAll = useMutation(
    useCallback(
      async (pairId: string) => {
        try {
          return await paperTrading.cancelAll(pairId);
        } finally {
          await refresh();
        }
      },
      [paperTrading, refresh],
    ),
  );
  const transfer = useMutation(
    useCallback(
      async (
        from: PaperWalletType,
        amount: string,
        clientTransferId: string,
      ) => {
        const done = await paperTrading.transfer({
          asset: 'USDT',
          from,
          amount,
          clientTransferId,
        });
        await refreshAll();
        return done;
      },
      [paperTrading, refreshAll],
    ),
  );
  /** A wallet back to its opening grant; the balances are read again after. */
  const reset = useMutation(
    useCallback(
      async (wallet: PaperWalletType) => {
        try {
          return await paperTrading.resetWallet(wallet);
        } finally {
          await refreshAll();
        }
      },
      [paperTrading, refreshAll],
    ),
  );
  /** B7: the order or trade history of the filters as a CSV file. */
  const exportHistory = useMutation(
    useCallback(
      (kind: 'orders' | 'fills', filter: HistoryFilter) =>
        kind === 'orders'
          ? paperTrading.exportOrders(
              historyFilters({ ...filter, orderId: undefined }),
            )
          : paperTrading.exportFills(
              historyFilters({ ...filter, status: undefined, type: undefined }),
            ),
      [paperTrading],
    ),
  );
  return {
    place,
    placeList,
    cancel,
    replace,
    cancelAll,
    transfer,
    reset,
    exportHistory,
  };
}
