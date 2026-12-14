import type { ApiProblem } from './problem';

export type ErrorCode =
  | 'NOT_CONFIGURED'
  | 'HTTP_ERROR'
  | 'NETWORK_ERROR'
  | 'TIMEOUT'
  | 'INVALID_RESPONSE'
  | 'UNSUPPORTED_OPERATION';

export class ServiceError extends Error {
  constructor(
    message: string,
    public readonly code: ErrorCode,
    public readonly status?: number,
    /** Decoded backend problem detail, when the response carried one. */
    public readonly problem?: ApiProblem,
  ) {
    super(message);
    this.name = 'ServiceError';
  }
}

export function integrationPending(): never {
  throw new ServiceError(
    'Backend integration is not configured for this operation.',
    'NOT_CONFIGURED',
  );
}

/** Longest wait a refusal may ask for: the backend counts in one-minute windows. */
const MAX_RATE_LIMIT_WAIT_S = 60;

/**
 * How long to wait before asking again, in ms, when the backend refused a
 * request for its rate limit (429 `RATE_LIMITED`, the seconds as its
 * argument); null for every other failure.
 */
export function rateLimitWaitMs(error: unknown): number | null {
  const problem = problemOf(error);
  if (problem?.code !== 'RATE_LIMITED') return null;
  const seconds = Number(problem.messageArgs[0]);
  const wait = Number.isFinite(seconds) && seconds > 0 ? seconds : 5;
  return Math.min(wait, MAX_RATE_LIMIT_WAIT_S) * 1_000;
}

/**
 * Whether a failure says nothing about the caller's rights: rate limited,
 * the server failing or out of reach. Such a failure never ends a session.
 */
export function isTransient(error: unknown): boolean {
  if (!(error instanceof ServiceError)) return false;
  if (error.code === 'NETWORK_ERROR' || error.code === 'TIMEOUT') return true;
  return (
    error.code === 'HTTP_ERROR' &&
    (error.status === 429 || (error.status ?? 0) >= 500)
  );
}

/** Whether the server itself refused the request, for good. */
export function isRefused(error: unknown): boolean {
  return (
    error instanceof ServiceError &&
    error.code === 'HTTP_ERROR' &&
    !isTransient(error)
  );
}

/** Problem detail carried by an error, if any. */
export function problemOf(error: unknown): ApiProblem | undefined {
  return error instanceof ServiceError ? error.problem : undefined;
}
