import { isRefused } from '../api/errors';
import { subjectOf } from './auth-dto';
import { noRefreshLock, type RefreshLock } from './refresh-lock';

/** The token's account, or null for a token this client cannot read. */
export function accountOf(accessToken: string): string | null {
  try {
    return subjectOf(accessToken);
  } catch {
    return null;
  }
}

/**
 * Whether two access tokens name the same account. A token that cannot be
 * read proves nothing either way and is not treated as a switch.
 */
function sameAccount(held: string, renewed: string): boolean {
  const before = accountOf(held);
  const after = accountOf(renewed);
  return before === null || after === null || before === after;
}

/**
 * What the client holds of one sign-in. The refresh token itself is not
 * here: it travels only in the backend's `HttpOnly` cookie (D-174).
 */
export interface TokenPair {
  accessToken: string;
  accessTokenExpiresAt: string;
  refreshTokenExpiresAt: string;
}

export type RefreshOutcome = 'renewed' | 'ended' | 'unavailable';

interface Timers {
  now(): number;
  setTimeout(callback: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

const browserTimers: Timers = {
  now: () => Date.now(),
  setTimeout: (callback, ms) => globalThis.setTimeout(callback, ms),
  clearTimeout: (handle) =>
    globalThis.clearTimeout(handle as ReturnType<typeof setTimeout>),
};

/** Renew about a minute before the access token expires, not after a 401. */
export const REFRESH_LEAD_MS = 60_000;

/**
 * Holds the access token of the current session in memory and renews it
 * through the refresh cookie. Refresh is single-flight in the tab and, behind
 * `lock`, one at a time across tabs: presenting a refresh token twice makes
 * the server revoke the session (TECHNICAL_DESIGN 7.15).
 */
export class TokenSession {
  private tokens: TokenPair | null = null;
  private refreshing: Promise<RefreshOutcome> | null = null;
  private timer: unknown;
  private readonly endedListeners = new Set<() => void>();
  private readonly switchedListeners = new Set<() => void>();

  constructor(
    private readonly renew: () => Promise<TokenPair>,
    private readonly timers: Timers = browserTimers,
    private readonly lock: RefreshLock = noRefreshLock,
  ) {}

  accessToken(): string | null {
    return this.tokens?.accessToken ?? null;
  }

  hasTokens(): boolean {
    return this.tokens !== null;
  }

  /**
   * The access token, renewed first when it expires within `margin` (a
   * laptop that slept past the scheduled renewal); null when signed out or
   * when the session could not be renewed.
   */
  async validAccessToken(margin = 5_000): Promise<string | null> {
    const current = this.tokens;
    if (!current) return null;
    if (Date.parse(current.accessTokenExpiresAt) - this.timers.now() > margin)
      return current.accessToken;
    return (await this.refresh()) === 'renewed' ? this.accessToken() : null;
  }

  /** Keep a new access token (sign-in or rotation) and schedule the next renewal. */
  set(pair: TokenPair): void {
    this.tokens = pair;
    this.schedule();
  }

  /**
   * One refresh at a time; concurrent callers share the same outcome.
   * A refused refresh ends the session; a server that cannot be reached,
   * fails or limits the rate keeps it.
   */
  refresh(): Promise<RefreshOutcome> {
    if (!this.tokens) return Promise.resolve('ended');
    this.refreshing ??= this.lock(() => this.renew())
      .then(
        (pair): RefreshOutcome => {
          // Signed out while the refresh waited: do not come back.
          if (!this.tokens) return 'ended';
          // Every tab shares the one cookie: after a sign-in in another tab
          // it renews that tab's account. This tab must not go on as it.
          if (!sameAccount(this.tokens.accessToken, pair.accessToken)) {
            this.clear();
            this.switchedListeners.forEach((listener) => listener());
            return 'ended';
          }
          this.set(pair);
          return 'renewed';
        },
        (error: unknown): RefreshOutcome => {
          if (!isRefused(error)) return 'unavailable';
          this.end();
          return 'ended';
        },
      )
      .finally(() => {
        this.refreshing = null;
      });
    return this.refreshing;
  }

  /** Local sign-out: forget the access token without reporting an expiry. */
  clear(): void {
    this.tokens = null;
    this.cancelTimer();
  }

  /** The server no longer accepts this session (MSG44). */
  end(): void {
    const hadTokens = this.tokens !== null;
    this.clear();
    if (hadTokens) this.endedListeners.forEach((listener) => listener());
  }

  onEnded(listener: () => void): () => void {
    this.endedListeners.add(listener);
    return () => {
      this.endedListeners.delete(listener);
    };
  }

  /**
   * A renewal came back for another account (signed in in another tab):
   * the tokens are already forgotten. Not an expiry, so no MSG44.
   */
  onAccountSwitched(listener: () => void): () => void {
    this.switchedListeners.add(listener);
    return () => {
      this.switchedListeners.delete(listener);
    };
  }

  private schedule(): void {
    this.cancelTimer();
    if (!this.tokens) return;
    const expiresAt = Date.parse(this.tokens.accessTokenExpiresAt);
    if (Number.isNaN(expiresAt)) return;
    const delay = Math.max(0, expiresAt - this.timers.now() - REFRESH_LEAD_MS);
    this.timer = this.timers.setTimeout(() => void this.refresh(), delay);
  }

  private cancelTimer(): void {
    if (this.timer !== undefined) this.timers.clearTimeout(this.timer);
    this.timer = undefined;
  }
}
