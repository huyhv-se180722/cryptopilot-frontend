import type { Copy } from './locales/en';
import { formatCopy } from './copy';
import { ServiceError } from '../services/api/errors';
import type { ApiProblem } from '../services/api/problem';
import { formatInstantLocal } from '../utils/instant-format';

export type MessageId = keyof Copy['messages'];

export function isMessageId(copy: Copy, id: string): id is MessageId {
  return Object.hasOwn(copy.messages, id);
}

/**
 * Fills placeholders: named values first, then positional `messageArgs`
 * in the order the placeholders appear (backend D-25 convention).
 */
export function messageText(
  copy: Copy,
  id: string,
  args: readonly string[] = [],
  named: Readonly<Record<string, string | number>> = {},
): string {
  const template = isMessageId(copy, id)
    ? copy.messages[id]
    : copy.messages.MSG43;
  const names = [
    ...new Set(
      [...template.matchAll(/\{(\w+)\}/g)].map((match) => match[1] ?? ''),
    ),
  ].filter((name) => !(name in named));
  const positional: Record<string, string> = {};
  names.forEach((name, index) => {
    const value = args[index];
    if (value !== undefined) positional[name] = value;
  });
  return formatCopy(template, {
    code: copy.errors.unknownReference,
    ...positional,
    ...named,
  });
}

/** Text for a field error id, filling {field} with the visible label. */
export function fieldErrorText(copy: Copy, id: string, fieldLabel: string) {
  return messageText(copy, id, [], { field: fieldLabel.toLowerCase() });
}

/**
 * True when `errorText` falls back to MSG43 (unexpected error). SRS 5.3
 * shows MSG43 as a toast; every other failure keeps its own placement.
 */
export function isUnexpectedError(copy: Copy, error: unknown): boolean {
  if (!(error instanceof ServiceError)) return true;
  const problem = error.problem;
  if (problem) {
    if (
      problem.code === 'RATE_LIMITED' ||
      problem.code === 'ACCOUNT_NOT_ACTIVE'
    )
      return false;
    return (
      !isMessageId(copy, problem.messageCode) || problem.messageCode === 'MSG43'
    );
  }
  return !['NOT_CONFIGURED', 'NETWORK_ERROR', 'TIMEOUT'].includes(error.code);
}

/** MSG63 (TRADING_PAUSED): market, state and since come as body members. */
function pausedValues(copy: Copy, problem: ApiProblem): Record<string, string> {
  const ext = problem.extensions ?? {};
  const market =
    typeof ext.market === 'string' ? ext.market : problem.messageArgs[0];
  const state = typeof ext.state === 'string' ? ext.state : '';
  const states: Record<string, string> = copy.marketHealthAdmin.states;
  return {
    market: market ?? copy.errors.unknownReference,
    state: states[state] ?? (state || copy.errors.unknownReference),
    since:
      typeof ext.since === 'string'
        ? formatInstantLocal(ext.since)
        : copy.errors.unknownReference,
  };
}

/** User-facing text for any service failure; never backend developer text. */
export function errorText(copy: Copy, error: unknown): string {
  if (error instanceof ServiceError) {
    const problem = error.problem;
    if (problem) {
      if (problem.code === 'RATE_LIMITED')
        return formatCopy(copy.errors.rateLimited, {
          seconds: problem.messageArgs[0] ?? '60',
        });
      if (problem.code === 'ACCOUNT_NOT_ACTIVE')
        return messageText(copy, 'MSG10', [], {
          status:
            problem.messageArgs[0] === 'BANNED'
              ? copy.blocked.statusBanned
              : copy.blocked.statusLocked,
        });
      // R1-03: the SRS borrows MSG01 for a balance an order lacks (BR-77),
      // with the asset where the field would go; the stable code says which
      // text it really is, on every screen (an order, a plan's activation).
      if (
        problem.code === 'PAPER_INSUFFICIENT_BALANCE' ||
        problem.code === 'PAPER_INSUFFICIENT_MARGIN'
      )
        return copy.paper.insufficientServer;
      const text = messageText(
        copy,
        problem.messageCode,
        problem.messageArgs,
        problem.messageCode === 'MSG63'
          ? pausedValues(copy, problem)
          : problem.messageCode === 'MSG46' && problem.messageArgs[0]
            ? // TC_VER_007: the wait comes as bare seconds ("43"); say the unit.
              {
                time: formatCopy(copy.errors.waitSeconds, {
                  seconds: problem.messageArgs[0],
                }),
              }
            : problem.traceId
              ? { code: problem.traceId }
              : {},
      );
      // A field message (MSG01, MSG15…) shown away from the form that
      // would name its field has nothing to fill {field} with: never show
      // the placeholder itself.
      return /\{\w+\}/.test(text) ? copy.errors.invalidRequest : text;
    }
    if (error.code === 'NOT_CONFIGURED') return copy.errors.notConfigured;
    if (error.code === 'NETWORK_ERROR') return copy.errors.network;
    if (error.code === 'TIMEOUT') return copy.errors.timeout;
  }
  return messageText(copy, 'MSG43');
}
