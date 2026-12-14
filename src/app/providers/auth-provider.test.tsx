// @vitest-environment jsdom
import { QueryClientProvider } from '@tanstack/react-query';
import { act, render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useAuth } from '../../hooks/use-auth';
import type { Services } from '../../services/api/services';
import { fakeAuth, testTrader } from '../../test/render';
import { AuthProvider } from './AuthProvider';
import { createQueryClient } from './query-client';
import { ServicesContext } from './services-context';

describe('what an account read', () => {
  it('is gone when another account signs in, kept for the same one', async () => {
    let next = testTrader;
    const auth = fakeAuth({ login: async () => next });
    const client = createQueryClient();
    let store!: ReturnType<typeof useAuth>;
    function Probe() {
      store = useAuth();
      return null;
    }
    render(
      <ServicesContext.Provider value={{ auth } as unknown as Services}>
        <QueryClientProvider client={client}>
          <AuthProvider>
            <Probe />
          </AuthProvider>
        </QueryClientProvider>
      </ServicesContext.Provider>,
    );
    const signIn = () =>
      act(() => store.login({ email: 'a', password: 'b', rememberMe: false }));
    await signIn();
    client.setQueryData(['paper', 'data', 'wallet'], 'mine');
    await act(() => store.logout());
    await signIn();
    expect(client.getQueryData(['paper', 'data', 'wallet'])).toBe('mine');

    await act(() => store.logout());
    next = { ...testTrader, user: { ...testTrader.user, id: 'someone-else' } };
    await signIn();
    expect(client.getQueryData(['paper', 'data', 'wallet'])).toBeUndefined();
  });
});
