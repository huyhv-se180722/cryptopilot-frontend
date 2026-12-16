import { describe, expect, it } from 'vitest';
import { resolveCopy } from './copy';
import { errorText, fieldErrorText, messageText } from './messages';
import { ServiceError } from '../services/api/errors';
import { decodeProblem } from '../services/api/problem';
import { formatInstantLocal } from '../utils/instant-format';

const copy = resolveCopy('en');

function httpError(body: unknown, status: number) {
  return new ServiceError(
    'x',
    'HTTP_ERROR',
    status,
    decodeProblem(body, status),
  );
}

describe('messageText', () => {
  it('fills positional backend arguments in placeholder order', () => {
    expect(messageText(copy, 'MSG27', ['5', 'watchlist items', 'FREE'])).toBe(
      'You have reached the limit of 5 watchlist items of the FREE plan. Upgrade to increase the limit?',
    );
  });
  it('lets named values override positional ones', () => {
    expect(messageText(copy, 'MSG05', [], { email: 'a@b.test' })).toBe(
      'Account created. Please check a@b.test to verify your account.',
    );
  });
  it('falls back to MSG43 for unknown ids', () => {
    expect(messageText(copy, 'MSG99')).toBe(
      'Something went wrong. Please try again. (Ref: —)',
    );
  });
  it('labels field errors', () => {
    expect(fieldErrorText(copy, 'MSG01', 'Display name')).toBe(
      'The display name field is required.',
    );
  });
});

describe('errorText', () => {
  it('shows the SRS message of a problem with its arguments', () => {
    expect(
      errorText(
        copy,
        httpError(
          {
            code: 'LOGIN_TEMPORARILY_LOCKED',
            messageCode: 'MSG09',
            messageArgs: ['12'],
            detail: 'internal text that must never show',
          },
          429,
        ),
      ),
    ).toBe('Too many failed attempts. Please try again after 12 minutes.');
  });
  // R1-03 matrix: {balance, margin, other MSG01 code} × MSG01 with the asset
  // as its argument.
  it.each(['PAPER_INSUFFICIENT_BALANCE', 'PAPER_INSUFFICIENT_MARGIN'])(
    'shows a lacking balance (%s), not "The USDT field is required."',
    (code) => {
      const error = httpError(
        { code, messageCode: 'MSG01', messageArgs: ['USDT', '500', '20'] },
        400,
      );
      expect(errorText(copy, error)).toBe(
        'Not enough available balance for this order.',
      );
      expect(errorText(resolveCopy('vi'), error)).toBe(
        'Số dư khả dụng không đủ cho lệnh này.',
      );
    },
  );
  it('keeps MSG01 for a field another code names', () => {
    expect(
      errorText(
        copy,
        httpError(
          {
            code: 'VALIDATION_FAILED',
            messageCode: 'MSG01',
            messageArgs: ['email'],
          },
          400,
        ),
      ),
    ).toBe('The email field is required.');
  });
  it('never shows a placeholder the problem leaves unfilled', () => {
    expect(
      errorText(
        copy,
        httpError(
          { code: 'VALIDATION_FAILED', messageCode: 'MSG01', messageArgs: [] },
          400,
        ),
      ),
    ).toBe(
      'The server could not accept this request: a value is missing or not valid.',
    );
  });

  it('maps account status arguments to words', () => {
    expect(
      errorText(
        copy,
        httpError(
          {
            code: 'ACCOUNT_NOT_ACTIVE',
            messageCode: 'MSG10',
            messageArgs: ['BANNED'],
          },
          403,
        ),
      ),
    ).toBe('Your account has been banned. Please contact support.');
  });
  it('puts the trace id into MSG43', () => {
    expect(
      errorText(
        copy,
        httpError(
          { code: 'INTERNAL_ERROR', messageCode: 'MSG43', traceId: 'abc-123' },
          500,
        ),
      ),
    ).toBe('Something went wrong. Please try again. (Ref: abc-123)');
  });
  it('explains rate limiting with the wait time', () => {
    expect(
      errorText(
        copy,
        httpError(
          { code: 'RATE_LIMITED', messageCode: 'MSG50', messageArgs: ['30'] },
          429,
        ),
      ),
    ).toBe('Too many requests. Please wait 30 seconds and try again.');
  });
  it('says the unit of the MSG46 resend wait (TC_VER_007)', () => {
    expect(
      errorText(
        copy,
        httpError(
          {
            code: 'VERIFICATION_RESEND_LIMITED',
            messageCode: 'MSG46',
            messageArgs: ['43'],
          },
          429,
        ),
      ),
    ).toBe(
      'Please wait 43 seconds before requesting another verification email.',
    );
  });
  it('shows MSG61 with the pending order code', () => {
    expect(
      errorText(
        copy,
        httpError(
          {
            code: 'ORDER_ALREADY_PENDING',
            messageCode: 'MSG61',
            messageArgs: ['CP-0001'],
          },
          409,
        ),
      ),
    ).toBe(
      'You already have an order awaiting payment (CP-0001). Finish it or wait until it expires.',
    );
  });
  it('shows MSG62 and MSG64 as plain refusals', () => {
    expect(messageText(copy, 'MSG62')).toBe(
      'An administrator account cannot be banned from a moderation decision.',
    );
    expect(messageText(copy, 'MSG64')).toBe(
      'This account status change is not allowed.',
    );
  });
  it('shows MSG67 for a pair whose symbol the system cannot store', () => {
    expect(messageText(copy, 'MSG67')).toBe(
      'CryptoPilot does not support this pair yet: its symbol or coin uses characters other than Latin letters and digits.',
    );
  });
  it('fills MSG63 from the market, state and since of the body', () => {
    const since = '2026-11-19T07:32:05Z';
    expect(
      errorText(
        copy,
        httpError(
          {
            code: 'TRADING_PAUSED',
            messageCode: 'MSG63',
            messageArgs: ['SPOT'],
            market: 'SPOT',
            state: 'PAUSED',
            since,
          },
          503,
        ),
      ),
    ).toBe(
      `Trading on SPOT is paused since ${formatInstantLocal(since)} (Paused). Try again when it reopens.`,
    );
  });
  it('covers transport failures without a problem body', () => {
    expect(errorText(copy, new ServiceError('x', 'NOT_CONFIGURED'))).toBe(
      copy.errors.notConfigured,
    );
    expect(errorText(copy, new ServiceError('x', 'NETWORK_ERROR'))).toBe(
      copy.errors.network,
    );
    expect(errorText(copy, new Error('boom'))).toContain('(Ref: —)');
  });
});

describe('decodeProblem', () => {
  it('rejects bodies without a stable code and message id', () => {
    expect(decodeProblem({ title: 'Bad Request' }, 400)).toBeUndefined();
    expect(decodeProblem('oops', 500)).toBeUndefined();
    expect(
      decodeProblem({ code: 'X', messageCode: 'hello' }, 400),
    ).toBeUndefined();
  });
  it('keeps the plain data members of a refusal, never developer text', () => {
    const problem = decodeProblem(
      {
        type: 'about:blank',
        title: 'Bad Request',
        detail: 'the MARKET entry moved 0.5R and needs confirmation',
        code: 'ENTRY_DEVIATION_CONFIRMATION_REQUIRED',
        messageCode: 'MSG51',
        messageArgs: ['0.50000000', '0.033300000000', '1.66666667'],
        deviationR: '0.50000000',
        takeProfitReached: false,
        nested: { not: 'kept' },
      },
      400,
    );
    expect(problem?.extensions).toEqual({
      deviationR: '0.50000000',
      takeProfitReached: false,
    });
  });

  it('keeps field message ids and turns binding notes into MSG01', () => {
    const problem = decodeProblem(
      {
        code: 'VALIDATION_FAILED',
        messageCode: 'MSG01',
        errors: {
          email: 'MSG02',
          confirmPasswordMatching: 'MSG03',
          body: 'is not readable',
        },
      },
      400,
    );
    expect(problem?.fieldErrors).toEqual({
      email: 'MSG02',
      confirmPasswordMatching: 'MSG03',
      body: 'MSG01',
    });
  });
});
