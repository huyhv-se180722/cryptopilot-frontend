import type {
  MarketType,
  PaperAccount,
  PaperBalance,
  PaperBalanceUpdate,
  PaperEquity,
  PaperHistoryExport,
  PaperPnlAnalysis,
  PaperReplacedOrder,
  CoinPnl,
  SpotPnl,
  PaperFill,
  PaperLedgerEntry,
  PaperOrder,
  PaperOrderList,
  PaperPage,
  PaperResetQuota,
  PaperTransfer,
  PaperWalletReset,
  PaperWallet,
  PaperWalletType,
} from '../../types/domain';
import {
  decimal,
  flag,
  instant,
  integer,
  list,
  nullableDecimal,
  nullableInstant,
  nullableText,
  oneOf,
  record,
  text,
} from './decode';

/**
 * Decoders of the backend's demo trading DTOs (`com.cryptopilot.paper`,
 * TR-04, TR-06, TR-07 on its paper branch). Enums keep the backend's
 * names; decimals stay strings; anything else is refused.
 */
const WALLETS = ['SPOT', 'FUTURES'] as const;
const SIDES = ['BUY', 'SELL'] as const;
const TYPES = [
  'MARKET',
  'LIMIT',
  'LIMIT_MAKER',
  'STOP_LOSS',
  'STOP_LOSS_LIMIT',
  'TAKE_PROFIT',
  'TAKE_PROFIT_LIMIT',
  'STOP',
  'STOP_MARKET',
  'TAKE_PROFIT_MARKET',
  'TRAILING_STOP_MARKET',
] as const;
const STATUSES = [
  'NEW',
  'PENDING_NEW',
  'PARTIALLY_FILLED',
  'FILLED',
  'CANCELED',
  'EXPIRED',
  'REJECTED',
] as const;
const TIF = ['GTC', 'IOC', 'FOK', 'GTX'] as const;
const LEDGER_TYPES = [
  'INITIAL_GRANT',
  'TRADE',
  'FEE',
  'REALIZED_PNL',
  'FUNDING_FEE',
  'TRANSFER',
  'LIQUIDATION_FEE',
  'INSURANCE_COVER',
  'RESET',
] as const;
const REF_TYPES = [
  'ORDER',
  'FILL',
  'TRANSFER',
  'USER',
  'POSITION',
  'FUNDING',
  'RESET',
  'ACCOUNT',
] as const;
/** A server before D-117 names the opening grant's cause ACCOUNT; it is the Trader's (USER) now. */
const refTypeOf = (value: unknown): PaperLedgerEntry['refType'] => {
  const type = oneOf(REF_TYPES, value, 'refType');
  return type === 'ACCOUNT' ? 'USER' : type;
};

const marketOf = (value: unknown): MarketType =>
  oneOf(['SPOT', 'FUTURES'] as const, value, 'market') === 'SPOT'
    ? 'spot'
    : 'futures';
const walletOf = (value: unknown, name: string): PaperWalletType =>
  oneOf(WALLETS, value, name);

export function decodeAccount(body: unknown): PaperAccount {
  const value = record(body);
  // The account is the Trader's own (D-117): fields an earlier server sent beside openedAt are ignored.
  return { openedAt: instant(value.openedAt, 'openedAt') };
}

function decodeBalance(item: unknown): PaperBalance {
  const value = record(item, 'balance');
  return {
    coinId: text(value.coinId, 'coinId'),
    asset: text(value.asset, 'asset'),
    free: decimal(value.free, 'free'),
    locked: decimal(value.locked, 'locked'),
    total: decimal(value.total, 'total'),
    usdtValue: nullableDecimal(value.usdtValue, 'usdtValue'),
  };
}

function decodeCoinPnl(item: unknown): CoinPnl {
  const value = record(item, 'coin');
  return {
    coinId: text(value.coinId, 'coinId'),
    asset: text(value.asset, 'asset'),
    quantity: decimal(value.quantity, 'quantity'),
    averageCost: nullableDecimal(value.averageCost, 'averageCost'),
    costBasis: nullableDecimal(value.costBasis, 'costBasis'),
    lastPrice: nullableDecimal(value.lastPrice, 'lastPrice'),
    value: nullableDecimal(value.value, 'value'),
    unrealizedPnl: nullableDecimal(value.unrealizedPnl, 'unrealizedPnl'),
    unrealizedPnlPercent: nullableDecimal(
      value.unrealizedPnlPercent,
      'unrealizedPnlPercent',
    ),
  };
}

/** `GET /paper/spot/pnl` (TR-13). */
export function decodeSpotPnl(body: unknown): SpotPnl {
  const value = record(body);
  return {
    coins: list(value.coins, 'coins').map(decodeCoinPnl),
    totalValue: decimal(value.totalValue, 'totalValue'),
    totalUnrealizedPnl: decimal(value.totalUnrealizedPnl, 'totalUnrealizedPnl'),
    complete: flag(value.complete, 'complete'),
  };
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** `GET /paper/equity` (TR-13); history days as `YYYY-MM-DD` (UTC). */
export function decodeEquity(body: unknown): PaperEquity {
  const value = record(body);
  return {
    spotEquity: decimal(value.spotEquity, 'spotEquity'),
    futuresEquity: decimal(value.futuresEquity, 'futuresEquity'),
    totalEquity: decimal(value.totalEquity, 'totalEquity'),
    todayPnl: nullableDecimal(value.todayPnl, 'todayPnl'),
    todayPnlPercent: nullableDecimal(value.todayPnlPercent, 'todayPnlPercent'),
    history: list(value.history, 'history').map((item, index) => {
      const point = record(item, 'history[' + index + ']');
      const date = text(point.date, 'date');
      if (!DATE.test(date)) throw new Error('date is not YYYY-MM-DD');
      return {
        date,
        spotEquity: decimal(point.spotEquity, 'spotEquity'),
        futuresEquity: decimal(point.futuresEquity, 'futuresEquity'),
        totalEquity: decimal(point.totalEquity, 'totalEquity'),
      };
    }),
  };
}

/** `GET /paper/pnl/analysis` (TR-28); days as `YYYY-MM-DD` (UTC). */
export function decodePnlAnalysis(body: unknown): PaperPnlAnalysis {
  const value = record(body);
  const trades = record(value.trades, 'trades');
  const market = value.market;
  return {
    // The two wallets together read as ALL (PnlAnalysisResponse), null here.
    market:
      market === null || market === undefined || market === 'ALL'
        ? null
        : oneOf(['SPOT', 'FUTURES'] as const, market, 'market'),
    days: integer(value.days, 'days'),
    todayPnl: nullableDecimal(value.todayPnl, 'todayPnl'),
    cumulativePnl: decimal(value.cumulativePnl, 'cumulativePnl'),
    maxDrawdown: decimal(value.maxDrawdown, 'maxDrawdown'),
    maxDrawdownPercent: nullableDecimal(
      value.maxDrawdownPercent,
      'maxDrawdownPercent',
    ),
    complete: flag(value.complete, 'complete'),
    daily: list(value.daily, 'daily').map((item, index) => {
      const day = record(item, 'daily[' + index + ']');
      const date = text(day.date, 'date');
      if (!DATE.test(date)) throw new Error('date is not YYYY-MM-DD');
      return {
        date,
        pnl: decimal(day.pnl, 'pnl'),
        cumulativePnl: decimal(day.cumulativePnl, 'cumulativePnl'),
      };
    }),
    trades: {
      closed: integer(trades.closed, 'trades.closed'),
      wins: integer(trades.wins, 'trades.wins'),
      losses: integer(trades.losses, 'trades.losses'),
      winRate: nullableDecimal(trades.winRate, 'trades.winRate'),
      totalPnl: decimal(trades.totalPnl, 'trades.totalPnl'),
      averageWin: nullableDecimal(trades.averageWin, 'trades.averageWin'),
      averageLoss: nullableDecimal(trades.averageLoss, 'trades.averageLoss'),
      profitFactor: nullableDecimal(trades.profitFactor, 'trades.profitFactor'),
    },
  };
}

/** `POST /paper/orders/{id}/replace` (B4). */
export function decodeReplacedOrder(body: unknown): PaperReplacedOrder {
  const value = record(body);
  return {
    canceled: decodeOrder(value.canceled),
    placed: decodeOrder(value.placed),
  };
}

/** `GET /paper/orders/export`, `/paper/fills/export` (B7): the CSV text. */
export function decodeHistoryExport(
  body: unknown,
  headers?: Headers,
): PaperHistoryExport {
  if (typeof body !== 'string') throw new Error('CSV must be text');
  const total = Number(headers?.get('X-Total-Count') ?? NaN);
  return {
    csv: body,
    truncated: (headers?.get('X-Result-Truncated') ?? '')
      .split(',')
      .includes('export'),
    matched: Number.isSafeInteger(total) && total >= 0 ? total : null,
  };
}

/** A `/user/queue/balances` push (TR-08). */
export function decodeBalanceUpdate(body: unknown): PaperBalanceUpdate {
  const value = record(body, 'balance');
  return {
    wallet: walletOf(value.wallet, 'wallet'),
    coinId: text(value.coinId, 'coinId'),
    asset: text(value.asset, 'asset'),
    free: decimal(value.free, 'free'),
    locked: decimal(value.locked, 'locked'),
    total: decimal(value.total, 'total'),
  };
}

export function decodeWallet(body: unknown): PaperWallet {
  const value = record(body);
  return {
    wallet: walletOf(value.wallet, 'wallet'),
    balances: list(value.balances, 'balances').map(decodeBalance),
    estimatedUsdt: decimal(value.estimatedUsdt, 'estimatedUsdt'),
    estimatedBtc: nullableDecimal(value.estimatedBtc, 'estimatedBtc'),
    complete: flag(value.complete, 'complete'),
  };
}

export function decodeResetQuota(body: unknown): PaperResetQuota {
  const value = record(body, 'quota');
  return {
    tier: text(value.tier, 'tier'),
    allowed: integer(value.allowed, 'allowed'),
    used: integer(value.used, 'used'),
    remaining: integer(value.remaining, 'remaining'),
    periodStart: nullableInstant(value.periodStart, 'periodStart'),
  };
}

export function decodeWalletReset(body: unknown): PaperWalletReset {
  const value = record(body, 'reset');
  return {
    spot: decodeWallet(value.spot),
    futures: decodeWallet(value.futures),
    quota: decodeResetQuota(value.quota),
  };
}

export function decodeTransfer(body: unknown): PaperTransfer {
  const value = record(body, 'transfer');
  return {
    transferId: text(value.transferId, 'transferId'),
    clientTransferId: text(value.clientTransferId, 'clientTransferId'),
    asset: text(value.asset, 'asset'),
    from: walletOf(value.from, 'from'),
    to: walletOf(value.to, 'to'),
    amount: decimal(value.amount, 'amount'),
    transferredAt: instant(value.transferredAt, 'transferredAt'),
  };
}

export function decodeOrder(body: unknown): PaperOrder {
  const value = record(body, 'order');
  return {
    orderId: text(value.orderId, 'orderId'),
    clientOrderId: text(value.clientOrderId, 'clientOrderId'),
    pairId: text(value.pairId, 'pairId'),
    symbol: text(value.symbol, 'symbol'),
    market: marketOf(value.market),
    side: oneOf(SIDES, value.side, 'side'),
    type: oneOf(TYPES, value.type, 'type'),
    timeInForce:
      value.timeInForce === null || value.timeInForce === undefined
        ? null
        : oneOf(TIF, value.timeInForce, 'timeInForce'),
    price: nullableDecimal(value.price, 'price'),
    quantity: nullableDecimal(value.quantity, 'quantity'),
    quoteOrderQty: nullableDecimal(value.quoteOrderQty, 'quoteOrderQty'),
    executedQuantity: decimal(value.executedQuantity, 'executedQuantity'),
    cumQuote: decimal(value.cumQuote, 'cumQuote'),
    avgPrice: nullableDecimal(value.avgPrice, 'avgPrice'),
    status: oneOf(STATUSES, value.status, 'status'),
    statusReason: nullableText(value.statusReason, 'statusReason'),
    placedAt: instant(value.placedAt, 'placedAt'),
    closedAt: nullableInstant(value.closedAt, 'closedAt'),
    stopPrice: nullableDecimal(value.stopPrice, 'stopPrice'),
    trailingDelta:
      value.trailingDelta === null || value.trailingDelta === undefined
        ? null
        : integer(value.trailingDelta, 'trailingDelta'),
    triggeredAt: nullableInstant(value.triggeredAt, 'triggeredAt'),
    listId: nullableText(value.listId, 'listId'),
  };
}

/** A group of orders (TR-10): OCO, OTO or OTOCO with its orders. */
export function decodeOrderList(body: unknown): PaperOrderList {
  const value = record(body, 'orderList');
  return {
    listId: text(value.listId, 'listId'),
    type: oneOf(['OCO', 'OTO', 'OTOCO'] as const, value.type, 'type'),
    status: oneOf(
      ['EXECUTING', 'ALL_DONE', 'REJECTED'] as const,
      value.status,
      'status',
    ),
    pairId: text(value.pairId, 'pairId'),
    symbol: text(value.symbol, 'symbol'),
    orders: list(value.orders, 'orders').map(decodeOrder),
  };
}

export function decodeFill(body: unknown): PaperFill {
  const value = record(body, 'fill');
  return {
    fillId: text(value.fillId, 'fillId'),
    orderId: text(value.orderId, 'orderId'),
    pairId: text(value.pairId, 'pairId'),
    symbol: text(value.symbol, 'symbol'),
    market: marketOf(value.market),
    side: oneOf(SIDES, value.side, 'side'),
    price: decimal(value.price, 'price'),
    quantity: decimal(value.quantity, 'quantity'),
    quoteAmount: decimal(value.quoteAmount, 'quoteAmount'),
    fee: decimal(value.fee, 'fee'),
    feeAsset: text(value.feeAsset, 'feeAsset'),
    liquidity: oneOf(['MAKER', 'TAKER'] as const, value.liquidity, 'liquidity'),
    source: oneOf(['LIVE', 'REPLAY'] as const, value.source, 'source'),
    tradedAt: instant(value.tradedAt, 'tradedAt'),
  };
}

export function decodeLedgerEntry(body: unknown): PaperLedgerEntry {
  const value = record(body, 'entry');
  return {
    entryId: text(value.entryId, 'entryId'),
    wallet: walletOf(value.wallet, 'wallet'),
    asset: text(value.asset, 'asset'),
    type: oneOf(LEDGER_TYPES, value.type, 'type'),
    amount: decimal(value.amount, 'amount'),
    balanceAfter: decimal(value.balanceAfter, 'balanceAfter'),
    refType:
      value.refType === null || value.refType === undefined
        ? null
        : refTypeOf(value.refType),
    refId: nullableText(value.refId, 'refId'),
    createdAt: instant(value.createdAt, 'createdAt'),
  };
}

/** `PageResponse<T>`: items, page, pageSize, total. */
export function decodePage<T>(
  decodeItem: (item: unknown) => T,
): (body: unknown) => PaperPage<T> {
  return (body) => {
    const value = record(body);
    return {
      items: list(value.items, 'items').map(decodeItem),
      page: integer(value.page, 'page'),
      pageSize: integer(value.pageSize, 'pageSize'),
      total: integer(value.total, 'total'),
    };
  };
}

export const decodeOrders = (body: unknown): readonly PaperOrder[] =>
  list(body, 'orders').map(decodeOrder);
