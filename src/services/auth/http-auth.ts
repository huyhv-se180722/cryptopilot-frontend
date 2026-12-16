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
import type { TokenSession } from './token-session';

const AUTH = 'auth/';
/**
 * Selects the backend's cookie transport (D-174): the refresh token is set
 * and read as an `HttpOnly` cookie and never appears in a body.
 */
const COOKIE_TRANSPORT = { 'X-Session-Transport': 'cookie' } as const;
/** How many times a resume waits for a new rate-limit window. */
const RESUME_WAITS = 3;

const pause = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Tells the other tabs of the site that this one signed out. */
export interface SignOutChannel {
  announce(): void;
  listen(listener: () => void): () => void;
}

export const silentChannel: SignOutChannel = {
  announce: () => undefined,
  listen: () => () => undefined,
};

/** A `BroadcastChannel`, or nothing where the browser has none. */
export function browserSignOutChannel(): SignOutChannel {
  if (typeof BroadcastChannel === 'undefined') return silentChannel;
  const channel = new BroadcastChannel('cp-auth');
  return {
    announce: () => channel.postMessage('signed-out'),
    listen(listener) {
      const onMessage = (event: MessageEvent) => {
        if (event.data === 'signed-out') listener();
      };
      channel.addEventListener('message', onMessage);
      return () => channel.removeEventListener('message', onMessage);
    },
  };
}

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
  channel: SignOutChannel = silentChannel,
): AuthService {
  let current: Session | null = null;
  // One resume at a time in the tab (React's strict mode starts it twice),
  // and across tabs behind `lock`: two refreshes presenting the same cookie
  // would look like reuse to the server, which then ends the session.
  let resuming: Promise<Session | null> | null = null;
  const signedOutListeners = new Set<() => void>();
  tokens.onEnded(() => {
    current = null;
    store.clear();
  });
  channel.listen(() => {
    if (!tokens.hasTokens()) return;
    current = null;
    tokens.clear();
    signedOutListeners.forEach((listener) => listener());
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

  /** `POST /auth/refresh` by cookie, waiting out a rate limit: the session may be good. */
  async function refreshByCookie(): Promise<DecodedSession> {
    for (let waits = 0; ; waits++) {
      try {
        return await http.request(cookieRequest('refresh', decodeSession));
      } catch (error) {
        const wait = rateLimitWaitMs(error);
        if (wait === null || waits >= RESUME_WAITS) throw error;
        await pause(wait);
      }
    }
  }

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
   */
  async function resume(): Promise<Session | null> {
    let decoded: DecodedSession;
    try {
      decoded = await lock(refreshByCookie);
    } catch (error) {
      if (isRefused(error)) {
        store.clear();
        return null;
      }
      throw error;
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
      const decoded = await http.request(
        cookieRequest('login', decodeSession, {
          email: email.trim(),
          password,
          rememberMe,
        }),
      );
      store.saveEmail(email.trim(), rememberMe);
      return openSession(decoded, email.trim());
    },
    async logout() {
      current = null;
      tokens.clear();
      store.clear();
      channel.announce();
      // Ends the session and deletes the cookie; 204 with or without one.
      await http.request(cookieRequest('logout', () => undefined));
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
