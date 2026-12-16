import { QueryClient } from '@tanstack/react-query';
import { rateLimitWaitMs } from '../../services/api/errors';

/** Waits for a new window this many times before the refusal is shown. */
const RATE_LIMIT_RETRIES = 5;
/** Spreads the reads that waited for the same window over this long. */
const RATE_LIMIT_SPREAD_MS = 1_000;

/**
 * Server-state cache (ADR-016). The failures the API answers (MSG41,
 * NOT_CONFIGURED) do not change on a retry, so none is retried, except a
 * rate-limit refusal (MSG50, ADR-014): the read waits the time the refusal
 * names and asks again by itself, and keeps what it had meanwhile. Writes
 * are never repeated. Screens refetch on their own schedule, not on window
 * focus.
 */
export function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: (failures, error) =>
          rateLimitWaitMs(error) !== null && failures < RATE_LIMIT_RETRIES,
        retryDelay: (_, error) =>
          (rateLimitWaitMs(error) ?? 0) + Math.random() * RATE_LIMIT_SPREAD_MS,
        refetchOnWindowFocus: false,
      },
      mutations: { retry: false },
    },
  });
}
