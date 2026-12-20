import { describe, expect, it, vi } from 'vitest';
import { createHttpClient, type HttpClient } from '../api/http-client';
import {
  createHttpAuthService,
  createRefresher,
  type AuthAnnouncement,
  type AuthChannel,
  type OnlineSignal,
} from './http-auth';
import type { RefreshLock } from './refresh-lock';
import {
  browserSessionStore,
  LEGACY_KEY,
  type SessionStore,
} from './session-store';
import { TokenSession } from './token-session';
import { decodeSession, subjectOf } from './auth-dto';

/** Test-only token: header.payload.signature with a base64url payload. */
function jwt(sub: string) {
  const payload = btoa(JSON.stringify({ sub, role: 'TRADER' }))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  return 'eyJhbGciOiJIUzI1NiJ9.' + payload + '.signature';
}
const LATER = '2099-01-01T00:00:00Z';
function sessionBody(n: number, role = 'TRADER') {
  return {
    accessToken: jwt('0199a1b2-0000-7000-8000-00000000000' + n),
    accessTokenExpiresAt: LATER,
    // The cookie transport (D-174): the token is in the cookie, never here.
    refreshToken: null,
    refreshTokenExpiresAt: LATER,
    role,
  };
}
const json = (status: number, body?: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), { status });

type Route = (init: RequestInit) => Response | Promise<Response>;

/** A Storage over a map, standing in for the tab's sessionStorage. */
function fakeStorage(): Storage {
  const items = new Map<string, string>();
  return {
    get length() {
      return items.size;
    },
    clear: () => items.clear(),
    getItem: (key) => items.get(key) ?? null,
    key: (index) => [...items.keys()][index] ?? null,
    removeItem: (key) => void items.delete(key),
    setItem: (key, value) => void items.set(key, value),
  };
}

interface Options {
  store?: SessionStore;
  lock?: RefreshLock;
  channel?: AuthChannel;
  online?: OnlineSignal;
}

function setup(routes: Record<string, Route>, options: Options = {}) {
  const calls: { path: string; init: RequestInit }[] = [];
  const fetcher = vi.fn<typeof fetch>(async (input, init = {}) => {
    const path = new URL(String(input)).pathname.replace('/api/v1/', '');
    calls.push({ path, init });
    const route = routes[path];
    return route
      ? route(init)
      : json(404, { code: 'RESOURCE_NOT_FOUND', messageCode: 'MSG41' });
  });
  const holder: { http?: HttpClient } = {};
  const tokens = new TokenSession(
    createRefresher(() => holder.http as HttpClient),
    undefined,
    options.lock,
  );
  const http = createHttpClient({
    baseUrl: 'https://api.example.test/api/v1',
    fetcher,
    session: tokens,
  });
  holder.http = http;
  return {
    auth: createHttpAuthService(
      http,
      tokens,
      options.store,
      options.lock,
      options.channel,
      options.online,
    ),
    tokens,
    calls,
  };
}
const body = (init: RequestInit) =>
  JSON.parse(String(init.body)) as Record<string, unknown>;
const bearer = (init: RequestInit) =>
  (init.headers as Record<string, string>).Authorization;
/** A call on the cookie transport: the header, the cookie sent, no token in the body. */
const onCookie = (init: RequestInit) =>
  (init.headers as Record<string, string>)['X-Session-Transport'] ===
    'cookie' && init.credentials === 'include';

describe('auth decoders', () => {
  it('maps the backend role and rejects unknown shapes', () => {
    expect(decodeSession(sessionBody(1, 'ADMIN')).role).toBe('Admin');
    expect(() => decodeSession({ ...sessionBody(1), role: 'ROOT' })).toThrow();
    expect(() =>
      decodeSession({ ...sessionBody(1), accessTokenExpiresAt: 'soon' }),
    ).toThrow();
  });
  it('reads the account id from the token subject', () => {
    expect(subjectOf(jwt('abc'))).toBe('abc');
    expect(() => subjectOf('not-a-token')).toThrow();
  });
});

describe('HTTP auth adapter', () => {
  it('signs a trader in, loads the profile with the bearer token', async () => {
    const { auth, calls } = setup({
      'auth/login': () => json(200, sessionBody(1)),
      'me/profile': () =>
        json(200, {
          email: 'pro@example.test',
          displayName: 'Pro Trader',
          avatarUrl: null,
        }),
    });
    const session = await auth.login({
      email: ' pro@example.test ',
      password: 'Abcdef12',
      rememberMe: true,
    });
    expect(session).toEqual({
      user: {
        id: '0199a1b2-0000-7000-8000-000000000001',
        email: 'pro@example.test',
        displayName: 'Pro Trader',
        role: 'Trader',
        status: 'active',
      },
      entitlements: 'unknown',
    });
    expect(body(calls[0]!.init)).toEqual({
      email: 'pro@example.test',
      password: 'Abcdef12',
      rememberMe: true,
    });
    expect(bearer(calls[0]!.init)).toBeUndefined();
    expect(onCookie(calls[0]!.init)).toBe(true);
    expect(bearer(calls[1]!.init)).toBe('Bearer ' + sessionBody(1).accessToken);
    expect(onCookie(calls[1]!.init)).toBe(false);
  });

  it('does not call the Trader-only profile for an admin', async () => {
    const { auth, calls } = setup({
      'auth/login': () => json(200, sessionBody(1, 'ADMIN')),
    });
    const session = await auth.login({
      email: 'admin@example.test',
      password: 'x',
      rememberMe: false,
    });
    expect(session.user).toMatchObject({
      role: 'Admin',
      email: 'admin@example.test',
    });
    expect(calls.map((call) => call.path)).toEqual(['auth/login']);
  });

  it('keeps wrong credentials as MSG08 without touching the session', async () => {
    const { auth, tokens } = setup({
      'auth/login': () =>
        json(401, { code: 'INVALID_CREDENTIALS', messageCode: 'MSG08' }),
    });
    const ended = vi.fn();
    tokens.onEnded(ended);
    await expect(
      auth.login({ email: 'a@b.test', password: 'x', rememberMe: false }),
    ).rejects.toMatchObject({ problem: { messageCode: 'MSG08' } });
    expect(tokens.hasTokens()).toBe(false);
    expect(ended).not.toHaveBeenCalled();
  });

  it('renews an expired access token once and retries the profile call', async () => {
    let profileCalls = 0;
    // A rotation renews the same account: a new token, the same subject.
    const rotated = {
      ...sessionBody(1),
      accessToken: sessionBody(1).accessToken + '-rotated',
    };
    const { auth, calls } = setup({
      'auth/login': () => json(200, sessionBody(1)),
      'auth/refresh': () => json(200, rotated),
      'me/profile': () =>
        ++profileCalls === 1
          ? json(401, { code: 'AUTHENTICATION_REQUIRED', messageCode: 'MSG44' })
          : json(200, { email: 'a@b.test', displayName: 'A' }),
    });
    await auth.login({ email: 'a@b.test', password: 'x', rememberMe: false });
    const refresh = calls.find((call) => call.path === 'auth/refresh');
    expect(refresh!.init.body).toBeUndefined();
    expect(onCookie(refresh!.init)).toBe(true);
    expect(bearer(calls.at(-1)!.init)).toBe('Bearer ' + rotated.accessToken);
  });

  it('reports an ended session when the refresh token is refused', async () => {
    let profileCalls = 0;
    const { auth, tokens } = setup({
      'auth/login': () => json(200, sessionBody(1)),
      'auth/refresh': () =>
        json(401, { code: 'SESSION_EXPIRED', messageCode: 'MSG44' }),
      'me/profile': () =>
        ++profileCalls === 1
          ? json(200, { email: 'a@b.test', displayName: 'A' })
          : json(401, {
              code: 'AUTHENTICATION_REQUIRED',
              messageCode: 'MSG44',
            }),
    });
    const ended = vi.fn();
    auth.onSessionEnded?.(ended);
    await auth.login({ email: 'a@b.test', password: 'x', rememberMe: false });
    await expect(
      auth.login({ email: 'a@b.test', password: 'x', rememberMe: false }),
    ).rejects.toMatchObject({ status: 401 });
    expect(ended).toHaveBeenCalledTimes(1);
    expect(tokens.hasTokens()).toBe(false);
    expect(await auth.restoreSession()).toBeNull();
  });

  it('logs out by cookie and forgets the session even if it fails', async () => {
    const { auth, calls, tokens } = setup({
      'auth/login': () => json(200, sessionBody(1)),
      'me/profile': () => json(200, { email: 'a@b.test', displayName: 'A' }),
      'auth/logout': () => {
        throw new TypeError('offline');
      },
    });
    await auth.login({ email: 'a@b.test', password: 'x', rememberMe: false });
    await expect(auth.logout()).rejects.toMatchObject({
      code: 'NETWORK_ERROR',
    });
    expect(calls.at(-1)!.path).toBe('auth/logout');
    expect(calls.at(-1)!.init.body).toBeUndefined();
    expect(onCookie(calls.at(-1)!.init)).toBe(true);
    expect(tokens.hasTokens()).toBe(false);
  });

  describe('a sign-out the server has not heard of', () => {
    const PROFILE = () => json(200, { email: 'a@b.test', displayName: 'A' });
    const credentials = { email: 'a@b.test', password: 'x', rememberMe: true };
    const offline = () => {
      throw new TypeError('offline');
    };
    /** A browser: its storage outlives the pages opened with `page`. */
    function browser() {
      const storage = fakeStorage();
      const page = (routes: Record<string, Route>, options: Options = {}) =>
        setup(
          {
            'auth/login': () => json(200, sessionBody(1)),
            'auth/refresh': () => json(200, sessionBody(1)),
            'me/profile': PROFILE,
            ...routes,
          },
          {
            store: browserSessionStore({
              local: () => storage,
              session: fakeStorage,
            }),
            ...options,
          },
        );
      return { storage, page };
    }
    const paths = (calls: { path: string }[]) => calls.map((c) => c.path);

    it('is sent by the next page, which does not use the cookie again', async () => {
      const { storage, page } = browser();
      const first = page({ 'auth/logout': offline });
      await first.auth.login(credentials);
      await expect(first.auth.logout()).rejects.toThrow();

      // Even where the kept account is put back by hand.
      storage.setItem('cp-account', 'a@b.test');
      const next = page({ 'auth/logout': () => json(204) });
      expect(await next.auth.restoreSession()).toBeNull();
      await vi.waitFor(() => expect(storage.getItem('cp-sign-out')).toBeNull());
      expect(paths(next.calls)).toEqual(['auth/logout']);
    });

    it('stays pending while the server cannot be reached, without holding the page', async () => {
      const { storage, page } = browser();
      storage.setItem('cp-sign-out', '1');
      const next = page({ 'auth/logout': () => json(503) });
      expect(await next.auth.restoreSession()).toBeNull();
      await vi.waitFor(() => expect(next.calls).toHaveLength(1));
      const unanswered = page({ 'auth/logout': () => new Promise(() => {}) });
      expect(await unanswered.auth.restoreSession()).toBeNull();
      expect(storage.getItem('cp-sign-out')).not.toBeNull();
    });

    it('is sent again when the rate limit has passed', async () => {
      const { storage, page } = browser();
      let logouts = 0;
      const { auth, calls } = page({
        'auth/logout': () =>
          ++logouts === 1
            ? json(429, {
                code: 'RATE_LIMITED',
                messageCode: 'MSG50',
                messageArgs: ['0.01'],
              })
            : json(204),
      });
      await auth.login(credentials);
      await expect(auth.logout()).rejects.toMatchObject({ status: 429 });
      await vi.waitFor(() => expect(storage.getItem('cp-sign-out')).toBeNull());
      expect(
        paths(calls).filter((path) => path === 'auth/logout'),
      ).toHaveLength(2);
    });

    it('is sent again when the network is back', async () => {
      const { storage, page } = browser();
      let back = () => {};
      let connected = false;
      const { auth } = page(
        { 'auth/logout': () => (connected ? json(204) : offline()) },
        { online: (listener) => (back = listener) },
      );
      await auth.login(credentials);
      await expect(auth.logout()).rejects.toThrow();
      expect(storage.getItem('cp-sign-out')).not.toBeNull();
      connected = true;
      back();
      await vi.waitFor(() => expect(storage.getItem('cp-sign-out')).toBeNull());
    });

    it('never ends a session signed in meanwhile', async () => {
      const { storage, page } = browser();
      storage.setItem('cp-sign-out', '1');
      const lock = queueLock();
      // The sign-in has the lock first; the old sign-out waits behind it.
      const signIn = page({}, { lock });
      const other = page({ 'auth/logout': () => json(204) }, { lock });
      const login = signIn.auth.login(credentials);
      await other.auth.restoreSession();
      await login;
      await lock(() => Promise.resolve());
      expect(paths(other.calls)).toEqual([]);
      expect(storage.getItem('cp-sign-out')).toBeNull();
    });

    it('never ends a session signed in while the first call waits', async () => {
      const { storage, page } = browser();
      const lock = queueLock();
      const leaving = page({ 'auth/logout': () => json(204) }, { lock });
      await leaving.auth.login(credentials);
      const other = page(
        { 'auth/login': () => json(200, sessionBody(2)) },
        { lock },
      );
      const login = other.auth.login(credentials);
      await leaving.auth.logout();
      await login;
      expect(paths(leaving.calls)).not.toContain('auth/logout');
      expect(storage.getItem('cp-sign-out')).toBeNull();
      expect(other.tokens.hasTokens()).toBe(true);
    });

    it('is sent at once where the browser refuses storage', async () => {
      const { page } = browser();
      const blocked = (): Storage => {
        throw new Error('blocked');
      };
      const { auth, calls } = page(
        { 'auth/logout': () => json(204) },
        { store: browserSessionStore({ local: blocked, session: blocked }) },
      );
      await auth.login(credentials);
      await auth.logout();
      expect(paths(calls)).toContain('auth/logout');
    });

    it('keeps a page waiting for the rate limit from opening the session again', async () => {
      const { storage, page } = browser();
      storage.setItem('cp-account', 'a@b.test');
      let refreshes = 0;
      const { auth, tokens } = page({
        'auth/refresh': () => {
          refreshes++;
          // Another tab signs out during the wait, and is not heard.
          storage.setItem('cp-sign-out', '1');
          return json(429, {
            code: 'RATE_LIMITED',
            messageCode: 'MSG50',
            messageArgs: ['0.01'],
          });
        },
        'auth/logout': offline,
      });
      expect(await auth.restoreSession()).toBeNull();
      expect(refreshes).toBe(1);
      expect(tokens.hasTokens()).toBe(false);
    });

    it('keeps a page whose refresh is under way from opening the session', async () => {
      const { storage, page } = browser();
      storage.setItem('cp-account', 'a@b.test');
      const { auth, tokens, calls } = page({
        'auth/refresh': () => {
          storage.setItem('cp-sign-out', '1');
          return json(200, sessionBody(1));
        },
        'auth/logout': () => json(204),
      });
      expect(await auth.restoreSession()).toBeNull();
      expect(tokens.hasTokens()).toBe(false);
      // The renewed cookie is ended too.
      await vi.waitFor(() => expect(storage.getItem('cp-sign-out')).toBeNull());
      expect(paths(calls)).toEqual(['auth/refresh', 'auth/logout']);
    });

    it('is dropped when the server refuses it for good', async () => {
      const { storage, page } = browser();
      const { auth } = page({ 'auth/logout': () => json(404) });
      await auth.login(credentials);
      await expect(auth.logout()).rejects.toThrow();
      expect(storage.getItem('cp-sign-out')).toBeNull();
    });
  });

  it('resumes a new page from the cookie with one refresh (D-174)', async () => {
    const profile = () =>
      json(200, { email: 'a@b.test', displayName: 'A', avatarUrl: null });
    const page = setup({
      'auth/refresh': () => json(200, sessionBody(2)),
      'me/profile': profile,
    });
    const session = await page.auth.restoreSession();
    expect(session?.user.email).toBe('a@b.test');
    expect(page.calls[0]!.path).toBe('auth/refresh');
    expect(page.calls[0]!.init.body).toBeUndefined();
    expect(onCookie(page.calls[0]!.init)).toBe(true);
    expect(page.tokens.accessToken()).toBe(sessionBody(2).accessToken);

    // A start that restores twice at once (React's strict mode does)
    // refreshes once: twice would read as reuse.
    const twice = setup({
      'auth/refresh': () => json(200, sessionBody(3)),
      'me/profile': profile,
    });
    const [a, b] = await Promise.all([
      twice.auth.restoreSession(),
      twice.auth.restoreSession(),
    ]);
    expect(a).toBe(b);
    expect(
      twice.calls.filter((call) => call.path === 'auth/refresh'),
    ).toHaveLength(1);
  });

  it('resumes behind the cross-tab lock', async () => {
    let locked = 0;
    const lock: RefreshLock = (run) => {
      locked++;
      return run();
    };
    const { auth } = setup(
      {
        'auth/refresh': () => json(200, sessionBody(2)),
        'me/profile': () => json(200, { email: 'a@b.test', displayName: 'A' }),
      },
      { lock },
    );
    await auth.restoreSession();
    expect(locked).toBe(1);
  });

  /** One call at a time, in order, like Web Locks: a nested call never runs. */
  function queueLock() {
    let tail: Promise<unknown> = Promise.resolve();
    const lock: RefreshLock = (run) => {
      const result = tail.then(run);
      tail = result.catch(() => undefined);
      return result;
    };
    return lock;
  }

  it('does not sign in while a renewal of the old cookie is unanswered', async () => {
    const answered: string[] = [];
    let answerRefresh = () => {};
    const { auth, tokens, calls } = setup(
      {
        'auth/refresh': () =>
          new Promise((resolve) => {
            answerRefresh = () => {
              answered.push('refresh');
              resolve(json(200, sessionBody(1)));
            };
          }),
        'auth/login': () => {
          answered.push('login');
          return json(200, sessionBody(2));
        },
        'me/profile': () => json(200, { email: 'b@b.test', displayName: 'B' }),
      },
      { lock: queueLock() },
    );
    // Another tab's renewal, as far as the lock can tell.
    tokens.set(decodeSession(sessionBody(1)).tokens);
    const renewal = tokens.refresh();
    const login = auth.login({
      email: 'b@b.test',
      password: 'Abcdef12',
      rememberMe: false,
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(calls.map((call) => call.path)).toEqual(['auth/refresh']);

    answerRefresh();
    await renewal;
    await login;
    // The sign-in wrote the cookie last.
    expect(answered).toEqual(['refresh', 'login']);
  });

  it('does not sign out while a renewal is unanswered, but leaves at once', async () => {
    let answerRefresh = () => {};
    const { auth, tokens, calls } = setup(
      {
        'auth/refresh': () =>
          new Promise((resolve) => {
            answerRefresh = () => resolve(json(200, sessionBody(1)));
          }),
        'auth/logout': () => json(204),
      },
      { lock: queueLock() },
    );
    tokens.set(decodeSession(sessionBody(1)).tokens);
    const renewal = tokens.refresh();
    const logout = auth.logout();
    expect(tokens.hasTokens()).toBe(false);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(calls.map((call) => call.path)).toEqual(['auth/refresh']);

    answerRefresh();
    await renewal;
    await logout;
    expect(calls.map((call) => call.path)).toEqual([
      'auth/refresh',
      'auth/logout',
    ]);
    expect(tokens.hasTokens()).toBe(false);
  });

  it('frees the lock after the sign-in call, so the profile read can renew', async () => {
    let profileCalls = 0;
    const { auth } = setup(
      {
        'auth/login': () => json(200, sessionBody(1)),
        'auth/refresh': () => json(200, sessionBody(1)),
        'me/profile': () =>
          ++profileCalls === 1
            ? json(401, { code: 'UNAUTHENTICATED', messageCode: 'MSG44' })
            : json(200, { email: 'a@a.test', displayName: 'A' }),
      },
      { lock: queueLock() },
    );
    const session = await auth.login({
      email: 'a@a.test',
      password: 'Abcdef12',
      rememberMe: false,
    });
    expect(session.user.displayName).toBe('A');
    expect(profileCalls).toBe(2);
  });

  it('starts signed out without the MSG44 notice when there is no live cookie', async () => {
    const { auth } = setup({
      'auth/refresh': () =>
        json(401, { code: 'SESSION_EXPIRED', messageCode: 'MSG44' }),
    });
    const ended = vi.fn();
    auth.onSessionEnded?.(ended);
    expect(await auth.restoreSession()).toBeNull();
    expect(ended).not.toHaveBeenCalled();
  });

  it('does not ask the server on the page of a browser that kept no account', async () => {
    const local = fakeStorage();
    const store = browserSessionStore({
      local: () => local,
      session: fakeStorage,
    });
    const guest = setup(
      { 'auth/refresh': () => json(200, sessionBody(2)) },
      { store },
    );
    expect(await guest.auth.restoreSession()).toBeNull();
    expect(guest.calls).toHaveLength(0);

    // Storage that cannot be read proves nothing: the server decides.
    const blocked = () => {
      throw new DOMException('denied', 'SecurityError');
    };
    const unknown = setup(
      {
        'auth/refresh': () => json(200, sessionBody(2)),
        'me/profile': () => json(200, { email: 'a@b.test', displayName: 'A' }),
      },
      { store: browserSessionStore({ local: blocked, session: blocked }) },
    );
    expect((await unknown.auth.restoreSession())?.user.email).toBe('a@b.test');
  });

  it('forgets the kept account when the server refuses its session', async () => {
    const local = fakeStorage();
    const store = browserSessionStore({
      local: () => local,
      session: fakeStorage,
    });
    // A sign-in without Remember me whose cookie ended with the browser.
    store.saveEmail('a@b.test');
    const reopened = setup(
      {
        'auth/refresh': () =>
          json(401, { code: 'SESSION_EXPIRED', messageCode: 'MSG44' }),
      },
      { store },
    );
    expect(await reopened.auth.restoreSession()).toBeNull();
    expect(local.getItem('cp-account')).toBeNull();
    expect(await reopened.auth.restoreSession()).toBeNull();
    expect(reopened.calls).toHaveLength(1);
  });

  it('reports a failed restore when the server cannot be reached', async () => {
    const { auth } = setup({
      'auth/refresh': () => {
        throw new TypeError('offline');
      },
    });
    await expect(auth.restoreSession()).rejects.toMatchObject({
      code: 'NETWORK_ERROR',
    });
  });

  it('keeps the session when a reload meets the rate limit', async () => {
    const storage = fakeStorage();
    const limited = () =>
      json(429, {
        code: 'RATE_LIMITED',
        messageCode: 'MSG50',
        messageArgs: ['0.01'],
      });
    let refreshes = 0;
    const store = browserSessionStore({
      local: () => storage,
      session: fakeStorage,
    });
    store.saveEmail('a@b.test');
    const { auth, tokens } = setup(
      {
        'auth/refresh': () =>
          ++refreshes === 1 ? limited() : json(200, sessionBody(2)),
        'me/profile': limited,
      },
      { store },
    );
    const session = await auth.restoreSession();
    expect(refreshes).toBe(2);
    expect(session?.user).toMatchObject({
      email: 'a@b.test',
      displayName: 'a@b.test',
    });
    expect(tokens.hasTokens()).toBe(true);
  });

  it('keeps only the email, shared by every tab, and no token anywhere', async () => {
    const local = fakeStorage();
    const tab = fakeStorage();
    local.setItem(LEGACY_KEY, '{"refreshToken":"old"}');
    tab.setItem(LEGACY_KEY, '{"refreshToken":"old"}');
    tab.setItem('cp-account', 'old@b.test');
    const store = browserSessionStore({
      local: () => local,
      session: () => tab,
    });
    // What earlier versions kept is gone on the first start.
    expect(local.getItem(LEGACY_KEY)).toBeNull();
    expect(tab.getItem(LEGACY_KEY)).toBeNull();
    expect(tab.getItem('cp-account')).toBeNull();

    const admin = () => json(200, sessionBody(1, 'ADMIN'));
    const { auth } = setup({ 'auth/login': admin }, { store });
    // Without Remember me too: the cookie, and so the email, serve every tab.
    await auth.login({ email: 'ad@b.test', password: 'x', rememberMe: false });
    expect(local.getItem('cp-account')).toBe('ad@b.test');
    expect(tab.length).toBe(0);
    for (let i = 0; i < local.length; i++)
      expect(local.getItem(local.key(i)!)).not.toContain('eyJ');

    // A new tab, with its own empty sessionStorage, names the Admin.
    const newTab = setup(
      {
        'auth/refresh': () => json(200, sessionBody(2, 'ADMIN')),
        'auth/logout': () => json(204),
      },
      {
        store: browserSessionStore({
          local: () => local,
          session: fakeStorage,
        }),
      },
    );
    expect((await newTab.auth.restoreSession())?.user).toMatchObject({
      email: 'ad@b.test',
      displayName: 'ad@b.test',
    });

    await newTab.auth.logout();
    expect(local.getItem('cp-account')).toBeNull();
  });

  it('keeps nothing when the browser refuses storage', async () => {
    const blocked = () => {
      throw new DOMException('denied', 'SecurityError');
    };
    const { auth } = setup(
      {
        'auth/login': () => json(200, sessionBody(1)),
        'me/profile': () => json(200, { email: 'a@b.test', displayName: 'A' }),
      },
      { store: browserSessionStore({ local: blocked, session: blocked }) },
    );
    const session = await auth.login({
      email: 'a@b.test',
      password: 'x',
      rememberMe: true,
    });
    expect(session.user.email).toBe('a@b.test');
  });

  it('tells the other tabs on sign-in and sign-out, and follows them', async () => {
    const listeners = new Set<(announcement: AuthAnnouncement) => void>();
    const channel: AuthChannel = {
      announce: vi.fn(),
      listen(listener) {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    };
    const hear = (announcement: AuthAnnouncement) =>
      listeners.forEach((listener) => listener(announcement));
    const routes = {
      'auth/login': () => json(200, sessionBody(1)),
      'auth/logout': () => json(204),
      'me/profile': () => json(200, { email: 'a@b.test', displayName: 'A' }),
    };
    const { auth, tokens } = setup(routes, { channel });
    const elsewhere = vi.fn();
    const ended = vi.fn();
    auth.onSignedOutElsewhere?.(elsewhere);
    auth.onSessionEnded?.(ended);
    const signedIn = await auth.login({
      email: 'a@b.test',
      password: 'x',
      rememberMe: false,
    });
    expect(channel.announce).toHaveBeenLastCalledWith({
      kind: 'signed-in',
      account: signedIn.user.id,
    });

    // Another tab signed in as the same account: the cookie still serves it.
    hear({ kind: 'signed-in', account: signedIn.user.id });
    expect(tokens.hasTokens()).toBe(true);
    // As another account: this tab must not go on with the new cookie.
    hear({ kind: 'signed-in', account: 'someone-else' });
    expect(tokens.hasTokens()).toBe(false);
    expect(elsewhere).toHaveBeenCalledTimes(1);

    await auth.login({ email: 'a@b.test', password: 'x', rememberMe: false });
    hear({ kind: 'signed-out' });
    expect(tokens.hasTokens()).toBe(false);
    expect(elsewhere).toHaveBeenCalledTimes(2);
    expect(ended).not.toHaveBeenCalled();

    await auth.login({ email: 'a@b.test', password: 'x', rememberMe: false });
    await auth.logout();
    expect(channel.announce).toHaveBeenLastCalledWith({ kind: 'signed-out' });
  });

  it('leaves, without MSG44, when a renewal comes back for another account', async () => {
    // No announcement reached this tab (an older tab, no BroadcastChannel):
    // the cookie another tab's sign-in replaced renews that account.
    const { auth, tokens } = setup({
      'auth/login': () => json(200, sessionBody(1)),
      'auth/refresh': () => json(200, sessionBody(2)),
      'me/profile': () => json(200, { email: 'a@b.test', displayName: 'A' }),
    });
    const elsewhere = vi.fn();
    const ended = vi.fn();
    auth.onSignedOutElsewhere?.(elsewhere);
    auth.onSessionEnded?.(ended);
    await auth.login({ email: 'a@b.test', password: 'x', rememberMe: true });

    expect(await tokens.refresh()).toBe('ended');
    expect(tokens.hasTokens()).toBe(false);
    expect(elsewhere).toHaveBeenCalledTimes(1);
    expect(ended).not.toHaveBeenCalled();
    expect(await auth.restoreSession()).not.toBeNull();
  });

  it('changes the password with the bearer token and keeps the session', async () => {
    const { auth, tokens, calls } = setup({
      'auth/login': () => json(200, sessionBody(1, 'ADMIN')),
      'me/password': () => json(200, { messageCode: 'MSG14' }),
    });
    await auth.login({
      email: 'admin@example.test',
      password: 'Abcdef12',
      rememberMe: false,
    });
    const change = {
      currentPassword: 'Abcdef12',
      newPassword: 'Abcdef34',
      confirmPassword: 'Abcdef34',
    };
    await expect(auth.changePassword(change)).resolves.toEqual({
      messageCode: 'MSG14',
    });
    expect(calls[1]!.path).toBe('me/password');
    expect(calls[1]!.init.method).toBe('PUT');
    expect(body(calls[1]!.init)).toEqual(change);
    expect(bearer(calls[1]!.init)).toBe(
      'Bearer ' + sessionBody(1, 'ADMIN').accessToken,
    );
    expect(tokens.hasTokens()).toBe(true);
  });

  it('posts the account flows and returns their SRS message', async () => {
    const { auth, calls } = setup({
      'auth/register': () => json(201, { messageCode: 'MSG05' }),
      'auth/verify-email': () => json(200, { messageCode: 'MSG06' }),
      'auth/forgot-password': () => json(202, { messageCode: 'MSG12' }),
      'auth/reset-password': () => json(200, { messageCode: 'MSG13' }),
    });
    await expect(
      auth.register({
        email: 'n@b.test',
        displayName: 'New',
        password: 'Abcdef12',
        confirmPassword: 'Abcdef12',
        acceptsDisclaimer: true,
      }),
    ).resolves.toEqual({ messageCode: 'MSG05' });
    await expect(auth.verifyEmail('tok')).resolves.toEqual({
      messageCode: 'MSG06',
    });
    await expect(auth.forgotPassword('n@b.test')).resolves.toEqual({
      messageCode: 'MSG12',
    });
    await expect(
      auth.resetPassword({
        token: 't',
        newPassword: 'Abcdef12',
        confirmPassword: 'Abcdef12',
      }),
    ).resolves.toEqual({ messageCode: 'MSG13' });
    expect(body(calls[1]!.init)).toEqual({ token: 'tok' });
    expect(calls.every((call) => bearer(call.init) === undefined)).toBe(true);
  });
});
