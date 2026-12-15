import type {
  PerformanceBreakdownKind,
  PerformanceFilter,
} from '../../types/domain';
import type { PerformanceService } from './contracts';
import { integrationPending } from './errors';
import type { HttpClient } from './http-client';
import {
  decodeEquityCurve,
  decodePerformanceBreakdown,
  decodeOptionalPerformanceReview,
  decodePerformanceInsights,
  decodePerformanceReview,
  decodePerformanceSummary,
} from './performance-dto';

const BREAKDOWN_PATHS: Record<PerformanceBreakdownKind, string> = {
  coin: 'by-coin',
  strategy: 'by-strategy',
  market: 'by-market',
};

/** The AI review of the performance (D-169 (5)), under `/ai`. */
const REVIEW = 'ai/performance-review';
/**
 * Writing a review waits for the AI Service: 60 seconds a call and the
 * backend's client allows up to 130 seconds with its retry. Under the
 * default 15 seconds the page would give up while the review was still
 * being written (and its question counted), and a second click would pay
 * for another one.
 */
const WRITE_REVIEW_TIMEOUT_MS = 140_000;

/** Used while no API base URL is configured. */
export function createPendingPerformanceService(): PerformanceService {
  return {
    summary: async () => integrationPending(),
    breakdown: async () => integrationPending(),
    equityCurve: async () => integrationPending(),
    insights: async () => integrationPending(),
    review: async () => integrationPending(),
    writeReview: async () => integrationPending(),
  };
}

function query({
  from,
  to,
  market,
  source,
  pairId,
  strategyId,
}: PerformanceFilter): string {
  const params = new URLSearchParams({ source });
  if (from) params.set('from', from);
  if (to) params.set('to', to);
  if (market) params.set('market', market.toUpperCase());
  if (pairId) params.set('pairId', pairId);
  if (strategyId) params.set('strategyId', strategyId);
  return '?' + params.toString();
}

/** `/journal/performance/*` with the bearer token (Trader only). */
export function createHttpPerformanceService(
  http: HttpClient,
): PerformanceService {
  return {
    summary: (filter, signal) =>
      http.request({
        path: 'journal/performance/summary' + query(filter),
        decode: decodePerformanceSummary,
        ...(signal ? { signal } : {}),
      }),
    breakdown: (kind, filter, signal) =>
      http.request({
        path: `journal/performance/${BREAKDOWN_PATHS[kind]}${query(filter)}`,
        decode: decodePerformanceBreakdown,
        ...(signal ? { signal } : {}),
      }),
    equityCurve: (filter, signal) =>
      http.request({
        path: 'journal/performance/equity-curve' + query(filter),
        decode: decodeEquityCurve,
        ...(signal ? { signal } : {}),
      }),
    insights: (filter, signal) =>
      http.request({
        path: 'journal/performance/insights' + query(filter),
        decode: decodePerformanceInsights,
        ...(signal ? { signal } : {}),
      }),
    review: (filter, language, signal) =>
      http.request({
        path: REVIEW + query(filter) + '&language=' + language,
        decode: decodeOptionalPerformanceReview,
        ...(signal ? { signal } : {}),
      }),
    writeReview: (filter, language) =>
      http.request({
        path: REVIEW + query(filter) + '&language=' + language,
        method: 'POST',
        decode: decodePerformanceReview,
        timeoutMs: WRITE_REVIEW_TIMEOUT_MS,
      }),
  };
}
