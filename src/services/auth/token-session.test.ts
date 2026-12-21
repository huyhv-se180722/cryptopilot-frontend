import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ServiceError } from '../api/errors';
import { REFRESH_LEAD_MS, TokenSession, type TokenPair } from './token-session';

const NOW = Date.parse('2026-10-08T10:00:00Z');

function pair(n: number, accessMinutes = 15): TokenPair {
  return {
    accessToken: 'access-' + n,
    accessTokenExpiresAt: new Date(NOW + accessMinutes * 60_000).toISOString(),
    refreshTokenExpiresAt: new Date(NOW + 7 * 86_400_000).toISOString(),
  };
}

describe('TokenSession', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });
  afterEach(() => vi.useRealTimers());

  it('runs one refresh for concurrent callers and keeps the new access token', async () => {
    const renew = vi.fn(async () => pair(2));
    const session = new TokenSession(renew);
    session.set(pair(1));
    const outcomes = await Promise.all([
      session.refresh(),
      session.refresh(),
      session.refresh(),
    ]);
    expect(outcomes).toEqual(['renewed', 'renewed', 'renewed']);
    expect(renew).toHaveBeenCalledTimes(1);
    expect(session.accessToken()).toBe('access-2');
  });

  it('runs the refreshes of two tabs one after the other behind the lock (D-174)', async () => {
    // A lock shared by two sessions, like Web Locks shared by two tabs.
    let held: Promise<unknown> = Promise.resolve();
    const lock = <T>(run: () => Promise<T>): Promise<T> => {
      const next = held.then(run, run);
      held = next.catch(() => undefined);
      return next;
    };
    const log: string[] = [];
    const renewOf = (tab: string, n: number) => async () => {
      log.push(tab + ' start');
      await Promise.resolve();
      log.push(tab + ' end');
      return pair(n);
    };
    const tabA = new TokenSession(renewOf('A', 2), undefined, lock);
    const tabB = new TokenSession(renewOf('B', 3), undefined, lock);
    tabA.set(pair(1));
    tabB.set(pair(1));
    expect(await Promise.all([tabA.refresh(), tabB.refresh()])).toEqual([
      'renewed',
      'renewed',
    ]);
    expect(log).toEqual(['A start', 'A end', 'B start', 'B end']);
  });

  it('does not come back when signed out while the refresh waited', async () => {
    let release: (value: TokenPair) => void = () => undefined;
    const session = new TokenSession(
      () => new Promise<TokenPair>((resolve) => (release = resolve)),
    );
    session.set(pair(1));
    const outcome = session.refresh();
    session.clear();
    release(pair(2));
    expect(await outcome).toBe('ended');
    expect(session.hasTokens()).toBe(false);
  });

  it('leaves, without MSG44, when the shared cookie renews another account (D-174)', async () => {
    const token = (sub: string) =>
      'eyJhbGciOiJIUzI1NiJ9.' +
      btoa(JSON.stringify({ sub })).replace(/=+$/, '') +
      '.signature';
    const of = (sub: string): TokenPair => ({
      ...pair(1),
      accessToken: token(sub),
    });
    // Another tab signed in as A: the cookie this tab presents is now A's.
    const session = new TokenSession(async () => of('account-a'));
    const switched = vi.fn();
    const ended = vi.fn();
    session.onAccountSwitched(switched);
    session.onEnded(ended);
    session.set(of('account-b'));
    expect(await session.refresh()).toBe('ended');
    expect(session.hasTokens()).toBe(false);
    expect(switched).toHaveBeenCalledTimes(1);
    expect(ended).not.toHaveBeenCalled();

    // The same account renewed: kept.
    const same = new TokenSession(async () => of('account-b'));
    same.onAccountSwitched(switched);
    same.set(of('account-b'));
    expect(await same.refresh()).toBe('renewed');
    expect(switched).toHaveBeenCalledTimes(1);
  });

  it('ends the session and notifies when the server refuses the refresh', async () => {
    const session = new TokenSession(async () => {
      throw new ServiceError('refused', 'HTTP_ERROR', 401);
    });
    const ended = vi.fn();
    session.onEnded(ended);
    session.set(pair(1));
    expect(await session.refresh()).toBe('ended');
    expect(session.hasTokens()).toBe(false);
    expect(ended).toHaveBeenCalledTimes(1);
  });

  it('keeps the session when the refresh cannot reach the server', async () => {
    const session = new TokenSession(async () => {
      throw new ServiceError('offline', 'NETWORK_ERROR');
    });
    const ended = vi.fn();
    session.onEnded(ended);
    session.set(pair(1));
    expect(await session.refresh()).toBe('unavailable');
    expect(session.accessToken()).toBe('access-1');
    expect(ended).not.toHaveBeenCalled();
  });

  it.each([429, 502])('keeps the session on a %i', async (status) => {
    const session = new TokenSession(async () => {
      throw new ServiceError('later', 'HTTP_ERROR', status);
    });
    session.set(pair(1));
    expect(await session.refresh()).toBe('unavailable');
    expect(session.accessToken()).toBe('access-1');
  });

  it('renews about a minute before the access token expires', async () => {
    const renew = vi.fn(async () => pair(2, 30));
    const session = new TokenSession(renew);
    session.set(pair(1, 15));
    await vi.advanceTimersByTimeAsync(15 * 60_000 - REFRESH_LEAD_MS - 1);
    expect(renew).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(renew).toHaveBeenCalledTimes(1);
    expect(session.accessToken()).toBe('access-2');
  });

  it('hands a valid access token, renewing one about to expire first', async () => {
    const renew = vi.fn(async () => pair(2, 30));
    const session = new TokenSession(renew);
    expect(await session.validAccessToken()).toBeNull();
    session.set(pair(1, 15));
    expect(await session.validAccessToken()).toBe('access-1');
    expect(renew).not.toHaveBeenCalled();
    // Woken up after the expiry, before the scheduled renewal ran.
    vi.setSystemTime(NOW + 15 * 60_000);
    expect(await session.validAccessToken()).toBe('access-2');
    expect(renew).toHaveBeenCalledTimes(1);
  });

  it('forgets tokens on local sign-out without reporting an expiry', async () => {
    const renew = vi.fn(async () => pair(2));
    const session = new TokenSession(renew);
    const ended = vi.fn();
    session.onEnded(ended);
    session.set(pair(1));
    session.clear();
    await vi.advanceTimersByTimeAsync(20 * 60_000);
    expect(renew).not.toHaveBeenCalled();
    expect(ended).not.toHaveBeenCalled();
    expect(await session.refresh()).toBe('ended');
  });
});
