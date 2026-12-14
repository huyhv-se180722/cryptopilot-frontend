// @vitest-environment jsdom
import type { PropsWithChildren } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { createQueryClient } from '../../../app/providers/query-client';
import { ServicesContext } from '../../../app/providers/services-context';
import type { PerformanceService } from '../../../services/api/contracts';
import type { Services } from '../../../services/api/services';
import type {
  PerformanceFilter,
  PerformanceReview,
} from '../../../types/domain';
import { useWritePerformanceReview } from './use-performance';

const REVIEW = {
  summary: 'Written for the Spot trades.',
  strengths: [],
  weaknesses: [],
  actions: [],
  disclaimer: null,
  trades: 6,
  language: 'en',
  createdAt: '2026-12-15T00:00:00Z',
  cached: false,
  quota: { used: 1, limit: 10 },
} as unknown as PerformanceReview;

describe('useWritePerformanceReview', () => {
  it('stores the review under the filters it was written for, though they changed meanwhile', async () => {
    let finish: (review: PerformanceReview) => void = () => undefined;
    const performance = {
      writeReview: vi.fn(
        () =>
          new Promise<PerformanceReview>((resolve) => {
            finish = resolve;
          }),
      ),
    } as unknown as PerformanceService;
    const client = createQueryClient();
    const services = { performance } as unknown as Services;
    const wrapper = ({ children }: PropsWithChildren) => (
      <ServicesContext.Provider value={services}>
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      </ServicesContext.Provider>
    );
    const spot: PerformanceFilter = { source: 'SIMULATED', market: 'spot' };
    const futures: PerformanceFilter = {
      source: 'SIMULATED',
      market: 'futures',
    };
    const { result, rerender } = renderHook(() => useWritePerformanceReview(), {
      wrapper,
    });
    act(() => result.current.mutate({ filter: spot, language: 'en' }));
    // The Trader picks other filters while the review is being written.
    await waitFor(() => expect(performance.writeReview).toHaveBeenCalled());
    rerender();
    await act(async () => finish(REVIEW));
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(performance.writeReview).toHaveBeenCalledWith(spot, 'en');
    expect(client.getQueryData(['performance-review', spot, 'en'])).toBe(
      REVIEW,
    );
    expect(
      client.getQueryData(['performance-review', futures, 'en']),
    ).toBeUndefined();
  });
});
