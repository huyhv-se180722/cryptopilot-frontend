import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { useServices } from '../../../hooks/use-services';
import type {
  PerformanceBreakdownKind,
  PerformanceFilter,
  PerformanceReviewLanguage,
} from '../../../types/domain';

/**
 * Under the plan list's key, as the journal: closing a position, which
 * invalidates `['plans', 'list']`, reads the statistics again too.
 */
const KEY = ['plans', 'list', 'performance'] as const;

export function usePerformanceSummary(filter: PerformanceFilter) {
  const { performance } = useServices();
  return useQuery({
    queryKey: [...KEY, 'summary', filter],
    queryFn: ({ signal }) => performance.summary(filter, signal),
    placeholderData: keepPreviousData,
  });
}

/** `enabled` keeps FREE away from the endpoints its plan does not open. */
export function usePerformanceBreakdown(
  kind: PerformanceBreakdownKind,
  filter: PerformanceFilter,
  enabled: boolean,
) {
  const { performance } = useServices();
  return useQuery({
    queryKey: [...KEY, 'breakdown', kind, filter],
    queryFn: ({ signal }) => performance.breakdown(kind, filter, signal),
    enabled,
    placeholderData: keepPreviousData,
  });
}

export function useEquityCurve(filter: PerformanceFilter, enabled: boolean) {
  const { performance } = useServices();
  return useQuery({
    queryKey: [...KEY, 'equity-curve', filter],
    queryFn: ({ signal }) => performance.equityCurve(filter, signal),
    enabled,
    placeholderData: keepPreviousData,
  });
}

/** Every plan reads it; the server trims it for FREE (D-169). */
export function usePerformanceInsights(filter: PerformanceFilter) {
  const { performance } = useServices();
  return useQuery({
    queryKey: [...KEY, 'insights', filter],
    queryFn: ({ signal }) => performance.insights(filter, signal),
    placeholderData: keepPreviousData,
  });
}

/**
 * The AI review already written for these filters (D-169 (5)): free, and
 * read only on a plan with the review. Not under the plan list's key, so
 * closing a position does not read it again; a new trade changes its key on
 * the server, which then has no review for it.
 */
export function usePerformanceReview(
  filter: PerformanceFilter,
  language: PerformanceReviewLanguage,
  enabled: boolean,
) {
  const { performance } = useServices();
  return useQuery({
    queryKey: ['performance-review', filter, language],
    queryFn: ({ signal }) => performance.review(filter, language, signal),
    enabled,
  });
}

/** The filters and language a review is written for. */
export interface ReviewTarget {
  filter: PerformanceFilter;
  language: PerformanceReviewLanguage;
}

/**
 * Writes the review for one AI question, then shows it and the new quota.
 * The filters travel with the call: the review is stored under the ones it
 * was written for, even when the Trader changed them while it was written
 * (the options of a pending mutation follow the latest render).
 */
export function useWritePerformanceReview() {
  const { performance } = useServices();
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ filter, language }: ReviewTarget) =>
      performance.writeReview(filter, language),
    onSuccess: (review, { filter, language }) => {
      client.setQueryData(['performance-review', filter, language], review);
      // D-173: the same review was written in the other language too; drop
      // what that language showed so switching reads the new one, free.
      client.removeQueries({
        queryKey: [
          'performance-review',
          filter,
          language === 'vi' ? 'en' : 'vi',
        ],
        exact: true,
      });
      client.setQueryData(['ai', 'quota'], review.quota);
    },
  });
}
