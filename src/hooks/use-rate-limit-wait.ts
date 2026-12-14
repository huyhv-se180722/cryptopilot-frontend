import { useIsFetching } from '@tanstack/react-query';
import { rateLimitWaitMs } from '../services/api/errors';

/** Whether a read waits for a new rate-limit window (MSG50, ADR-014). */
export function useRateLimitWait(): boolean {
  return (
    useIsFetching({
      predicate: (query) =>
        rateLimitWaitMs(query.state.fetchFailureReason) !== null,
    }) > 0
  );
}
