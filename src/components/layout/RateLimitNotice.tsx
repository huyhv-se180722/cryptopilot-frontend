import { Hourglass } from 'lucide-react';
import { useCopy } from '../../hooks/use-copy';
import { useRateLimitWait } from '../../hooks/use-rate-limit-wait';

/**
 * Shown while a read waits for a new rate-limit window (MSG50, ADR-014): the
 * data loads by itself, so there is nothing to press.
 */
export function RateLimitNotice() {
  const copy = useCopy();
  if (!useRateLimitWait()) return null;
  return (
    <div
      role="status"
      className="flex items-center gap-2 border-b border-warning-line bg-warning-soft px-4 py-2 text-xs text-warning sm:px-6"
    >
      <Hourglass size={12} aria-hidden="true" className="shrink-0" />
      {copy.errors.rateLimitWaiting}
    </div>
  );
}
