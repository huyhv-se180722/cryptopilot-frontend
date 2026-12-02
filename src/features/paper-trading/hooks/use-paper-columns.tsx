import type { ReactNode } from 'react';
import { NumericText } from '../../../components/ui/NumericText';
import type { Column } from '../../../components/ui/Table';
import { useCopy } from '../../../hooks/use-copy';
import { formatCopy } from '../../../i18n/copy';
import type { MarketPair, PaperFill, PaperOrder } from '../../../types/domain';
import { classNames } from '../../../utils/class-names';
import {
  formatPrice,
  groupThousands,
  toFixedDecimal,
} from '../../../utils/decimal-format';
import {
  formatInstantLocal,
  formatInstantUtc,
} from '../../../utils/instant-format';
import { isPositive } from '../../../utils/decimal-math';
import { formatQuantity } from '../model/order-book';
import { orderReasonText } from '../model/order-reason';

export const timeCell = (value: string) => (
  <time dateTime={value} title={formatInstantUtc(value)}>
    {formatInstantLocal(value)}
  </time>
);

/**
 * Columns of the demo order and trade tables, shared by the trading
 * screen's bottom panel and the Orders page: prices at the pair's tick,
 * amounts at its step, sides coloured and worded, local time with UTC.
 */
export function usePaperColumns(pairs: readonly MarketPair[]) {
  const copy = useCopy();
  const p = copy.paper;
  const m = copy.market;
  const pairOf = (symbol: string) =>
    pairs.find((each) => each.symbol === symbol);
  const label = (symbol: string) => {
    const known = pairOf(symbol);
    return known
      ? `${known.baseAsset ?? symbol}/${known.quoteAsset ?? ''}`
      : symbol;
  };
  const price = (symbol: string, value: string | null) =>
    value ? (
      <NumericText
        value={formatPrice(value, pairOf(symbol)?.tickSize ?? null)}
      />
    ) : (
      m.noValue
    );
  const quantity = (symbol: string, value: string | null) =>
    value ? (
      <NumericText
        value={formatQuantity(value, pairOf(symbol)?.stepSize ?? null)}
      />
    ) : (
      m.noValue
    );
  const side = (value: 'BUY' | 'SELL') => (
    <span className={value === 'BUY' ? 'text-positive' : 'text-negative'}>
      {value === 'BUY' ? p.sideBUY : p.sideSELL}
    </span>
  );
  const money = (value: string) => (
    <NumericText value={groupThousands(toFixedDecimal(value, 2))} />
  );

  /**
   * How the order ended, with why in words when the backend says (R1-11:
   * "Cancelled: the pair stopped trading on the exchange.").
   */
  const statusColumn: Column<PaperOrder> = {
    id: 'status',
    header: p.colStatus,
    render: (row) => {
      const reason = orderReasonText(copy, row.statusReason);
      return (
        <span className="inline-flex flex-col">
          <span
            className={classNames(
              row.status === 'FILLED' && 'text-positive',
              (row.status === 'REJECTED' || row.status === 'EXPIRED') &&
                'text-warning',
            )}
          >
            {p[`status${row.status}`]}
          </span>
          {reason && <span className="text-xs text-muted-dim">{reason}</span>}
        </span>
      );
    },
  };

  /**
   * An order's price: its own when it has one; a MARKET order has none (the
   * backend sends 0), so it shows what it filled at on average, or "Market"
   * before anything filled (R1-11).
   */
  const orderPrice = (row: PaperOrder) => {
    if (row.price && isPositive(row.price)) return price(row.symbol, row.price);
    if (row.avgPrice && isPositive(row.avgPrice))
      return price(row.symbol, row.avgPrice);
    return row.type === 'MARKET' ? p.typeMARKET : m.noValue;
  };

  /**
   * With `action`, the last column acts on the row (cancel, fills); else
   * status. `withStatus` keeps the status before the action (order history).
   */
  const orderColumns = (
    action?: (row: PaperOrder) => ReactNode,
    { withStatus = false }: { withStatus?: boolean } = {},
  ): Column<PaperOrder>[] => [
    { id: 'time', header: p.colTime, render: (row) => timeCell(row.placedAt) },
    { id: 'pair', header: p.colPair, render: (row) => label(row.symbol) },
    {
      id: 'type',
      header: p.colType,
      render: (row) => {
        const name = `type${row.type}`;
        return name in p ? p[name as keyof typeof p] : row.type;
      },
    },
    {
      id: 'trigger',
      header: p.colTrigger,
      numeric: true,
      render: (row) => {
        const stop = row.stopPrice ? price(row.symbol, row.stopPrice) : null;
        if (!row.trailingDelta) return stop ?? copy.market.noValue;
        return (
          <>
            {stop}
            {stop ? ' · ' : ''}
            {formatCopy(p.triggerTrailing, {
              delta: String(row.trailingDelta / 100),
            })}
          </>
        );
      },
    },
    { id: 'side', header: p.colSide, render: (row) => side(row.side) },
    {
      id: 'price',
      header: p.colOrderPrice,
      numeric: true,
      render: orderPrice,
    },
    {
      id: 'amount',
      header: p.colOrderAmount,
      numeric: true,
      render: (row) =>
        row.quantity
          ? quantity(row.symbol, row.quantity)
          : formatCopy(p.byTotalAmount, {
              total: groupThousands(row.quoteOrderQty ?? ''),
              asset: pairOf(row.symbol)?.quoteAsset ?? '',
            }),
    },
    {
      id: 'filled',
      header: p.colFilled,
      numeric: true,
      render: (row) => quantity(row.symbol, row.executedQuantity),
    },
    {
      id: 'total',
      header: p.colTotal,
      numeric: true,
      render: (row) => money(row.cumQuote),
    },
    ...(action && withStatus ? [statusColumn] : []),
    action
      ? {
          id: 'action',
          header: '',
          // The pending part of an OTO or OTOCO waits for its working order.
          render: (row) =>
            row.status === 'PENDING_NEW' ? (
              <span className="inline-flex items-center gap-2">
                <span className="text-xs text-muted-dim">
                  {p.statusPENDING_NEW}
                </span>
                {action(row)}
              </span>
            ) : (
              action(row)
            ),
        }
      : statusColumn,
  ];

  const fillColumns: Column<PaperFill>[] = [
    { id: 'time', header: p.colTime, render: (row) => timeCell(row.tradedAt) },
    { id: 'pair', header: p.colPair, render: (row) => label(row.symbol) },
    { id: 'side', header: p.colSide, render: (row) => side(row.side) },
    {
      id: 'price',
      header: p.colOrderPrice,
      numeric: true,
      render: (row) => price(row.symbol, row.price),
    },
    {
      id: 'amount',
      header: p.colOrderAmount,
      numeric: true,
      render: (row) => quantity(row.symbol, row.quantity),
    },
    {
      id: 'total',
      header: p.colTotal,
      numeric: true,
      render: (row) => money(row.quoteAmount),
    },
    {
      id: 'fee',
      header: p.colFee,
      numeric: true,
      render: (row) => <NumericText value={`${row.fee} ${row.feeAsset}`} />,
    },
    {
      id: 'role',
      header: p.colRole,
      render: (row) => p[`role${row.liquidity}`],
    },
  ];

  return { orderColumns, fillColumns, money };
}
