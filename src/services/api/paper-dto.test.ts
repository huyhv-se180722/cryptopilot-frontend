import { describe, expect, it } from 'vitest';
import {
  decodeLedgerEntry,
  decodePnlAnalysis,
  decodeWalletReset,
} from './paper-dto';

const analysis = (market: unknown) => ({
  market,
  days: 7,
  todayPnl: null,
  cumulativePnl: '0.00000000',
  maxDrawdown: '0.00000000',
  maxDrawdownPercent: null,
  complete: false,
  daily: [],
  trades: {
    closed: 0,
    wins: 0,
    losses: 0,
    winRate: null,
    totalPnl: '0.00000000',
    averageWin: null,
    averageLoss: null,
    profitFactor: null,
  },
});

describe('PnL analysis (TR-28)', () => {
  it('reads the two wallets together, sent as ALL, as no market', () => {
    expect(decodePnlAnalysis(analysis('ALL')).market).toBeNull();
    expect(decodePnlAnalysis(analysis('SPOT')).market).toBe('SPOT');
    expect(decodePnlAnalysis(analysis('FUTURES')).market).toBe('FUTURES');
  });

  it('still refuses a market it does not know', () => {
    expect(() => decodePnlAnalysis(analysis('MARGIN'))).toThrow();
  });
});

const entry = (type: string, refType: string | null) => ({
  entryId: 'e-1',
  wallet: 'FUTURES',
  asset: 'USDT',
  type,
  amount: '-1.00000000',
  balanceAfter: '4999.00000000',
  refType,
  refId: refType === null ? null : 'r-1',
  createdAt: '2026-11-28T00:00:00Z',
});

describe('Ledger entries of the Futures wallet and resets', () => {
  it('reads a funding fee, an insurance cover and a reset', () => {
    expect(decodeLedgerEntry(entry('FUNDING_FEE', 'FUNDING')).refType).toBe(
      'FUNDING',
    );
    expect(decodeLedgerEntry(entry('INSURANCE_COVER', 'POSITION')).type).toBe(
      'INSURANCE_COVER',
    );
    expect(decodeLedgerEntry(entry('RESET', 'RESET')).type).toBe('RESET');
  });

  it('reads a reset of both wallets with the quota left', () => {
    const reset = decodeWalletReset({
      spot: {
        wallet: 'SPOT',
        balances: [],
        estimatedUsdt: '10000.00000000',
        estimatedBtc: null,
        complete: true,
      },
      futures: {
        wallet: 'FUTURES',
        balances: [],
        estimatedUsdt: '5000.00000000',
        estimatedBtc: null,
        complete: true,
      },
      quota: {
        tier: 'PRO',
        allowed: 5,
        used: 1,
        remaining: 4,
        periodStart: '2026-11-01T00:00:00Z',
      },
    });
    expect(reset.spot.wallet).toBe('SPOT');
    expect(reset.futures.wallet).toBe('FUTURES');
    expect(reset.quota.remaining).toBe(4);
  });
});
