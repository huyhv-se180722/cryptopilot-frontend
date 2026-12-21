import { isRefused, isTransient, rateLimitWaitMs } from '../api/errors';
import type { HttpClient } from '../api/http-client';
import type { Session } from '../../types/domain';
import type { AuthService } from './contracts';
import {
  decodeMessage,
  decodeProfileIdentity,
  decodeSession,
  subjectOf,
  type DecodedSession,
} from './auth-dto';
import { noRefreshLock, type RefreshLock } from './refresh-lock';
import { memorySessionStore, type SessionStore } from './session-store';
import { accountOf, type TokenSession } from './token-session';

const AUTH = 'auth/';
/**
 * Selects the backend's cookie transport (D-174): the refresh token is set
 * and read as an `HttpOnly` cookie and never appears in a body.
 */
const COOKIE_TRANSPORT = { 'X-Session-Transport': 'cookie' } as const;
/** How many times a resume or a sign-out waits for a new rate-limit window. */
const RESUME_WAITS = 3;

const pause = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * What one tab tells the others. Every tab shares the one cookie, so a
 * sign-in or sign-out in one changes the session of all (D-174).
 */
export type AuthAnnouncement =
  { kind: 'signed-out' } | { kind: 'signed-in'; account: string };

/** Tells the other tabs of the site that this one signed in or out. */
export interface AuthChannel {
  announce(announcement: AuthAnnouncement): void;
  listen(listener: (announcement: AuthAnnouncement) => void): () => void;
}

export const silentChannel: AuthChannel = {
  announce: () => undefined,
  listen: () => () => undefined,
};

function isAnnouncement(value: unknown): value is AuthAnnouncement {
  if (typeof value !== 'object' || value === null) return false;
  const message = value as Record<string, unknown>;
  return (
    message.kind === 'signed-out' ||
    (message.kind === 'signed-in' && typeof message.account === 'string')
  );
}

/** A `BroadcastChannel`, or nothing where the browser has none. */
export function browserAuthChannel(): AuthChannel {
  if (typeof BroadcastChannel === 'undefined') return silentChannel;
  const channel = new BroadcastChannel('cp-auth');
  return {
    announce: (announcement) => channel.postMessage(announcement),
    listen(listener) {
      const onMessage = (event: MessageEvent) => {
        if (isAnnouncement(event.data)) listener(event.data);
      };
      channel.addEventListener('message', onMessage);
      return () => channel.removeEventListener('message', onMessage);
    },
  };
}

/** Calls the listener each time the browser is back on the network. */
export type OnlineSignal = (listener: () => void) => void;

export const browserOnline: OnlineSignal = (listener) => {
  if (typeof window === 'undefined') return;
  window.addEventListener('online', listener);
};

/** A call on the cookie transport: no bearer, the cookie goes with it. */
function cookieRequest<T>(
  path: string,
  decode: (raw: unknown) => T,
  body?: unknown,
) {
  return {
    path: AUTH + path,
    method: 'POST' as const,
    ...(body === undefined ? {} : { body }),
    decode,
    anonymous: true,
    headers: COOKIE_TRANSPORT,
    credentials: 'include' as const,
  };
}

/**
 * HTTP adapter for the backend auth module (`/api/v1/auth/*`, `/me/password`;
 * `/me/profile` for the signed-in identity).
 * The access token stays in memory (`TokenSession`). The refresh token is
 * the backend's `HttpOnly` cookie (D-174): script never sees it, and a new
 * page resumes the session with one `POST /auth/refresh` that the cookie
 * authorises. `store` keeps only the email.
 */
export function createHttpAuthService(
  http: HttpClient,
  tokens: TokenSession,
  store: SessionStore = memorySessionStore,
  lock: RefreshLock = noRefreshLock,
  channel: AuthChannel = silentChannel,
  online: OnlineSignal = () => undefined,
): AuthService {
  let current: Session | null = null;
  // One resume at a time in the tab (React's strict mode starts it twice),
  // and across tabs behind `lock`: two refreshes presenting the same cookie
  // would look like reuse to the server, which then ends the session.
  // Every call that writes the cookie takes `lock`, sign-in and sign-out too:
  // a late answer to one must not overwrite the cookie another has just set.
  // Only the call itself is held, never what follows it: reading the profile
  // may renew the token, which waits for this same lock.
  let resuming: Promise<Session | null> | null = null;
  const signedOutListeners = new Set<() => void>();
  /** This tab's session is no longer the cookie's: leave it, as a sign-out. */
  const leave = () => {
    current = null;
    tokens.clear();
    signedOutListeners.forEach((listener) => listener());
  };
  tokens.onEnded(() => {
    current = null;
    store.clear();
  });
  // The cookie renewed another account (a sign-in in another tab that this
  // tab did not hear of): the tokens are already gone.
  tokens.onAccountSwitched(() => {
    current = null;
    signedOutListeners.forEach((listener) => listener());
  });
  channel.listen((announcement) => {
    if (!tokens.hasTokens()) return;
    // Another tab signed in as this account: the cookie still serves it.
    // Read from the token held, which is set before the session is built.
    const held = tokens.accessToken();
    if (
      announcement.kind === 'signed-in' &&
      held !== null &&
      accountOf(held) === announcement.account
    )
      return;
    leave();
  });

  const post = <T>(path: string, body: unknown, decode: (raw: unknown) => T) =>
    http.request({
      path: AUTH + path,
      method: 'POST',
      body,
      decode,
      anonymous: true,
    });

  /**
   * The Trader's identity. The tokens are already good, so a profile that
   * cannot be read for now (rate limit, server down) names the Trader by
   * their email instead of ending the session; the top bar reads it later.
   */
  async function readIdentity(
    email: string,
  ): Promise<ReturnType<typeof decodeProfileIdentity>> {
    try {
      return await http.request({
        path: 'me/profile',
        decode: decodeProfileIdentity,
      });
    } catch (error) {
      if (!isTransient(error) || !email) throw error;
      return { email, displayName: email };
    }
  }

  /**
   * `POST /auth/refresh` by cookie, waiting out a rate limit: the session may
   * be good. The lock is free during the wait, so a sign-in is not held up.
   * Null when another tab signed out meanwhile, before the call or during it:
   * that session is not opened again, even if the server has yet to hear.
   */
  async function refreshByCookie(): Promise<DecodedSession | null> {
    for (let waits = 0; ; waits++) {
      try {
        return await lock(async () => {
          if (store.signOutPending()) return null;
          const renewed = await http.request(
            cookieRequest('refresh', decodeSession),
          );
          return store.signOutPending() ? null : renewed;
        });
      } catch (error) {
        const wait = rateLimitWaitMs(error);
        if (wait === null || waits >= RESUME_WAITS) throw error;
        await pause(wait);
      }
    }
  }

  /**
   * `POST /auth/logout`: ends the session and deletes the cookie; 204 with or
   * without one. Once the server has answered for good, nothing is pending.
   */
  async function sendSignOut(): Promise<void> {
    try {
      await http.request(cookieRequest('logout', () => undefined));
    } catch (error) {
      if (!isTransient(error)) store.setSignOutPending(false);
      throw error;
    }
    store.setSignOutPending(false);
  }

  /**
   * Sends a sign-out that did not reach the server, waiting out a rate limit
   * first. Asked again behind the lock whether it is still wanted: a sign-in
   * meanwhile replaced the cookie, and that session must not be ended.
   * Still failing, it stays pending for the next page or the network.
   */
  async function finishSignOut(firstWait: number | null = null) {
    let wait = firstWait;
    for (let waits = 0; waits <= RESUME_WAITS; waits++) {
      if (wait !== null) await pause(wait);
      try {
        await lock(async () => {
          if (store.signOutPending()) await sendSignOut();
        });
        return;
      } catch (error) {
        wait = rateLimitWaitMs(error);
        if (wait === null) return;
      }
    }
  }
  online(() => {
    if (store.signOutPending()) void finishSignOut();
  });

  async function openSession(
    decoded: DecodedSession,
    email: string,
  ): Promise<Session> {
    tokens.set(decoded.tokens);
    try {
      const id = subjectOf(decoded.tokens.accessToken);
      // `/me/profile` is Trader-only (403 for an Admin, SRS 3.1.3).
      const { profile, ...identity } =
        decoded.role === 'Trader'
          ? await readIdentity(email)
          : { email, displayName: email, profile: undefined };
      current = {
        user: { id, ...identity, role: decoded.role, status: 'active' },
        // No endpoint reports the plan yet (FEQ-02): gate nothing up front.
        entitlements: 'unknown',
        ...(profile ? { profile: { data: profile, readAt: Date.now() } } : {}),
      };
      return current;
    } catch (error) {
      tokens.clear();
      throw error;
    }
  }

  /**
   * A new page, tab or browser start: the cookie, if the browser kept one,
   * signs the account in again (D-174). A refusal only means "signed out"
   * here (no cookie, or a session that is over): no MSG44. Unreachable,
   * failing or limiting the rate: report that restoring failed.
   * A browser that kept no account since its last sign-out holds no
   * session: a guest's page does not call the server at all.
   * After a sign-out the server has not heard of, the cookie is not used
   * again: the page is a guest's, and the sign-out is sent behind it.
   */
  async function resume(): Promise<Session | null> {
    if (store.signOutPending()) {
      void finishSignOut();
      return null;
    }
    if (!store.maybeSignedIn()) return null;
    let decoded: DecodedSession | null;
    try {
      decoded = await refreshByCookie();
    } catch (error) {
      if (isRefused(error)) {
        store.clear();
        return null;
      }
      throw error;
    }
    if (!decoded) {
      void finishSignOut();
      return null;
    }
    return openSession(decoded, store.readEmail());
  }

  return {
    async restoreSession() {
      if (tokens.hasTokens()) return current;
      resuming ??= resume().finally(() => {
        resuming = null;
      });
      return resuming;
    },
    async login({ email, password, rememberMe }) {
      const decoded = await lock(async () => {
        const opened = await http.request(
          cookieRequest('login', decodeSession, {
            email: email.trim(),
            password,
            rememberMe,
          }),
        );
        // The cookie is this session's now: an older sign-out must not end it.
        store.setSignOutPending(false);
        return opened;
      });
      store.saveEmail(email.trim());
      const session = await openSession(decoded, email.trim());
      channel.announce({ kind: 'signed-in', account: session.user.id });
      return session;
    },
    async logout() {
      current = null;
      tokens.clear();
      store.clear();
      // Kept before the call: the page may be closed before it is answered.
      store.setSignOutPending(true);
      // Storage that keeps nothing cannot tell of a later sign-in: send anyway.
      const kept = store.signOutPending();
      channel.announce({ kind: 'signed-out' });
      try {
        await lock(async () => {
          // A sign-in in another tab was answered while this one waited: the
          // cookie is that session's now, and must not be ended.
          if (kept && !store.signOutPending()) return;
          await sendSignOut();
        });
      } catch (error) {
        const wait = rateLimitWaitMs(error);
        if (wait !== null) void finishSignOut(wait);
        throw error;
      }
    },
    register: (request) => post('register', request, decodeMessage),
    verifyEmail: (token, signal) =>
      http.request({
        path: AUTH + 'verify-email',
        method: 'POST',
        body: { token },
        decode: decodeMessage,
        anonymous: true,
        ...(signal ? { signal } : {}),
      }),
    resendVerification: (email) =>
      post('resend-verification', { email }, decodeMessage),
    forgotPassword: (email) =>
      post('forgot-password', { email }, decodeMessage),
    async resetPassword(request) {
      const result = await post('reset-password', request, decodeMessage);
      // A reset revokes every session of the account (TECHNICAL_DESIGN 7.15).
      current = null;
      tokens.clear();
      return result;
    },
    changePassword: (request) =>
      http.request({
        path: 'me/password',
        method: 'PUT',
        body: request,
        decode: decodeMessage,
      }),
    onSessionEnded: (listener) => tokens.onEnded(listener),
    /** Another tab signed out, or signed in as another account. */
    onSignedOutElsewhere(listener) {
      signedOutListeners.add(listener);
      return () => {
        signedOutListeners.delete(listener);
      };
    },
  };
}

/** Renewal call used by `TokenSession` (`POST /auth/refresh` by cookie). */
export function createRefresher(http: () => HttpClient) {
  return async () =>
    (await http().request(cookieRequest('refresh', decodeSession))).tokens;
}
