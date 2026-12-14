// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Period } from '../model/period';
import { usePeriodStart } from './use-period-start';

afterEach(() => vi.useRealTimers());

describe('usePeriodStart', () => {
  it('keeps the start while the period is unchanged, so the history query key holds still', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-15T00:00:00Z'));
    const { result, rerender } = renderHook(
      ({ period }: { period: Period }) => usePeriodStart(period),
      { initialProps: { period: '30' } },
    );
    const first = result.current;
    expect(first).toBe('2026-11-15T00:00:00.000Z');
    // Renders later in time (e.g. when the data arrives) keep the same start.
    vi.setSystemTime(new Date('2026-12-15T00:00:05Z'));
    rerender({ period: '30' });
    expect(result.current).toBe(first);
    rerender({ period: '7' });
    expect(result.current).toBe('2026-12-08T00:00:05.000Z');
    rerender({ period: 'all' });
    expect(result.current).toBeUndefined();
  });
});
