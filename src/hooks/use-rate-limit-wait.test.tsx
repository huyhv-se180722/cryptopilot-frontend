// @vitest-environment jsdom
import { useQuery } from '@tanstack/react-query';
import { screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ServiceError } from '../services/api/errors';
import { page, renderRoutes } from '../test/render';
import { RateLimitNotice } from '../components/layout/RateLimitNotice';

const refusal = (status: number, code: string) =>
  new ServiceError('refused', 'HTTP_ERROR', status, {
    status,
    code,
    messageCode: 'MSG50',
    messageArgs: ['20'],
    fieldErrors: {},
  });

function Screen({ read }: { read: () => Promise<string> }) {
  const query = useQuery({ queryKey: ['probe'], queryFn: read });
  return (
    <>
      <RateLimitNotice />
      <p>{query.isError ? 'failed' : (query.data ?? 'loading')}</p>
    </>
  );
}

describe('a read over the rate limit (MSG50, ADR-014)', () => {
  beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }));
  afterEach(() => vi.useRealTimers());

  it('waits the time the refusal names, then loads by itself', async () => {
    const read = vi
      .fn(async () => 'wallet')
      .mockRejectedValueOnce(refusal(429, 'RATE_LIMITED'));
    await renderRoutes([page('/', <Screen read={read} />)], '/');
    expect(await screen.findByText(/load by itself/)).toBeTruthy();
    expect(screen.getByText('loading')).toBeTruthy();
    await vi.advanceTimersByTimeAsync(19_000);
    expect(read).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(3_000);
    expect(await screen.findByText('wallet')).toBeTruthy();
    expect(read).toHaveBeenCalledTimes(2);
    expect(screen.queryByText(/load by itself/)).toBeNull();
  });

  it('shows any other failure at once, asked once', async () => {
    const read = vi.fn(async (): Promise<string> => {
      throw refusal(409, 'SOMETHING_ELSE');
    });
    await renderRoutes([page('/', <Screen read={read} />)], '/');
    expect(await screen.findByText('failed')).toBeTruthy();
    expect(read).toHaveBeenCalledTimes(1);
  });
});
