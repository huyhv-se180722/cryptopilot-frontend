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
import { memorySessionStore, type SessionStore } from './session-store';
import type { TokenSession } from './token-session';

const AUTH = 'auth/';
/** How many times a resume waits for a new rate-limit window. */
const RESUME_WAITS = 3;

const pause = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * HTTP adapter for the backend auth module (`/api/v1/auth/*`, `/me/password`;
 * `/me/profile` for the signed-in identity).
 * Tokens stay in memory (`TokenSession`); the refresh token and the email
 * are also kept in `store` (the tab's sessionStorage, D-109), so a reload
 * resumes the session with one `POST /auth/refresh`.
 */
export function createHttpAuthService(
  http: HttpClient,
  tokens: TokenSession,
  store: SessionStore = memorySessionStore,
): AuthService {
  let current: Session | null = null;
  // One resume at a time: two starts presenting the same refresh token
  // would look like reuse to the server, which then ends the session.
  let resuming: Promise<Session | null> | null = null;
  tokens.onEnded(() => {
    current = null;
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

  /** `POST /auth/refresh`, waiting out a rate limit: the session is still good. */
  async function refreshSaved(refreshToken: string): Promise<DecodedSession> {
    for (let waits = 0; ; waits++) {
      try {
        return await post('refresh', { refreshToken }, decodeSession);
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
    store.saveEmail(email);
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

  /** A reload: resume from the refresh token this tab kept (D-109). */
  async function resume(): Promise<Session | null> {
    const saved = store.read();
    if (!saved) return null;
    if (!(Date.parse(saved.refreshTokenExpiresAt) > Date.now())) {
      store.clear();
      return null;
    }
    let decoded: DecodedSession;
    try {
      decoded = await refreshSaved(saved.refreshToken);
    } catch (error) {
      // Refused (revoked, reused): forget it. Unreachable, failing or
      // limiting the rate: keep it for the next start and report that
      // restoring failed.
      if (isRefused(error)) {
        store.clear();
        return null;
      }
      throw error;
    }
    return openSession(decoded, saved.email);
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
      const decoded = await post(
        'login',
        { email: email.trim(), password, rememberMe },
        decodeSession,
      );
      return openSession(decoded, email.trim());
    },
    async logout() {
      const refreshToken = tokens.refreshToken();
      current = null;
      tokens.clear();
      if (refreshToken) await post('logout', { refreshToken }, () => undefined);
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
  };
}

/** Renewal call used by `TokenSession` (`POST /auth/refresh`). */
export function createRefresher(http: () => HttpClient) {
  return async (refreshToken: string) =>
    (
      await http().request({
        path: AUTH + 'refresh',
        method: 'POST',
        body: { refreshToken },
        decode: decodeSession,
        anonymous: true,
      })
    ).tokens;
}
