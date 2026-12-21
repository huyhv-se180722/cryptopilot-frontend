/**
 * Runs one call that writes the refresh cookie (refresh, sign-in, sign-out)
 * at a time across every tab of the site (D-174). Not reentrant.
 *
 * All tabs share the one refresh cookie. Two tabs refreshing at the same
 * moment would both present the same token; the second is a reuse, and the
 * server then revokes the whole session (TECHNICAL_DESIGN 7.15). Behind the
 * Web Locks API the waiting tab starts only after the first has finished,
 * when the browser already holds the rotated cookie, so it simply refreshes
 * with the new one. A browser without Web Locks runs the call directly (one
 * tab is still safe: refreshes are single-flight inside a tab).
 */
export type RefreshLock = <T>(run: () => Promise<T>) => Promise<T>;

export const REFRESH_LOCK_NAME = 'cp-auth-refresh';

export const browserRefreshLock: RefreshLock = (run) => {
  const locks = typeof navigator === 'undefined' ? undefined : navigator.locks;
  // `request` resolves with what `run` resolves with.
  return locks
    ? (locks.request(REFRESH_LOCK_NAME, run) as Promise<
        Awaited<ReturnType<typeof run>>
      >)
    : run();
};

/** No lock: tests and a single page. */
export const noRefreshLock: RefreshLock = (run) => run();
