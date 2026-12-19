import { describe, expect, it, vi } from 'vitest';
import { createHttpAiAdminService, createHttpAiService } from './ai';
import {
  decodeAiAnswerPush,
  decodeAiConfiguration,
  decodeAiKeyOverview,
  decodeAiMessage,
  decodeAiQuota,
} from './ai-dto';
import { createHttpClient } from './http-client';

/** Shapes of the backend branch feature/UC-50 (T-073 to T-075, UC-50). */
const MESSAGE = {
  id: 'm1',
  conversationId: 'c1',
  role: 'USER',
  content: 'RSI 72 nghĩa là gì?',
  status: 'PENDING',
  createdAt: '2026-11-02T03:00:00Z',
};
const QUOTA = {
  limit: 30,
  used: 3,
  remaining: 27,
  resetsAt: '2026-11-02T17:00:00Z',
  canAsk: true,
  performanceContext: false,
};
const CONFIGURATION = {
  id: 'v1',
  modelName: 'gemini-3.5-flash-lite',
  systemPrompt: 'Explain, never advise.',
  temperature: '0.30',
  maxOutputTokens: 1024,
  disclaimer: 'Chỉ để tham khảo.',
  active: true,
  createdAt: '2026-11-01T00:00:00Z',
  updatedAt: '2026-11-01T00:00:00Z',
  updatedBy: null,
};

function setup(reply: unknown, status = 200) {
  const calls: { url: URL; method: string; body: unknown }[] = [];
  const http = createHttpClient({
    baseUrl: 'https://api.example.test/api/v1',
    fetcher: vi.fn<typeof fetch>(async (input, init) => {
      calls.push({
        url: new URL(String(input)),
        method: init?.method ?? 'GET',
        body: init?.body ? JSON.parse(String(init.body)) : undefined,
      });
      return new Response(status === 204 ? null : JSON.stringify(reply), {
        status,
      });
    }),
    session: { accessToken: () => null, refresh: async () => 'ended' },
  });
  return {
    ai: createHttpAiService(http),
    admin: createHttpAiAdminService(http),
    calls,
  };
}

describe('AI assistant adapter (UC-35, UC-36, BR-50)', () => {
  it('decodes a failed answer without text, and refuses an unknown status', () => {
    expect(
      decodeAiMessage({
        ...MESSAGE,
        role: 'ASSISTANT',
        status: 'FAILED',
        content: null,
      }).content,
    ).toBe('');
    expect(() => decodeAiMessage({ ...MESSAGE, status: 'LOST' })).toThrow(
      'status',
    );
  });

  it('decodes the cited sources of an answer, keeping only http(s) links (T-074)', () => {
    const answer = decodeAiMessage({
      ...MESSAGE,
      role: 'ASSISTANT',
      status: 'COMPLETED',
      sources: [
        {
          ref: 2,
          origin: 'SYSTEM',
          headline: 'Sàn bị hack',
          outlet: 'Cointelegraph',
          publishedAt: '2026-11-12T08:00:00Z',
          url: 'https://ct.example/hack',
        },
        { ref: 3, headline: 'Script', url: 'javascript:alert(1)' },
        { ref: 0, url: 'https://zero.example' },
        { ref: 4, url: 'https://ok.example', publishedAt: 'soon' },
        null,
        'text',
      ],
    });
    expect(answer.sources).toEqual([
      {
        ref: 2,
        origin: 'SYSTEM',
        headline: 'Sàn bị hack',
        outlet: 'Cointelegraph',
        publishedAt: '2026-11-12T08:00:00Z',
        url: 'https://ct.example/hack',
      },
      {
        ref: 4,
        origin: 'SYSTEM',
        headline: null,
        outlet: null,
        publishedAt: null,
        url: 'https://ok.example',
      },
    ]);
    expect(decodeAiMessage(MESSAGE).sources).toEqual([]);
  });

  it('decodes an unlimited quota and a push without an answer', () => {
    expect(
      decodeAiQuota({ ...QUOTA, limit: null, remaining: null }).limit,
    ).toBeNull();
    expect(
      decodeAiAnswerPush({
        conversationId: 'c1',
        questionId: 'm1',
        status: 'FAILED',
        answer: null,
      }).answer,
    ).toBeNull();
  });

  it('asks with the market in capitals and only the chosen context', async () => {
    const { ai, calls } = setup({ question: MESSAGE, quota: QUOTA });

    const result = await ai.ask('c1', {
      question: 'RSI 72 nghĩa là gì?',
      pairId: 'p1',
      market: 'futures',
      timeframe: '4h',
    });

    expect(result.quota.remaining).toBe(27);
    expect(calls[0]?.method).toBe('POST');
    expect(calls[0]?.url.pathname).toBe('/api/v1/ai/conversations/c1/messages');
    expect(calls[0]?.body).toEqual({
      question: 'RSI 72 nghĩa là gì?',
      pairId: 'p1',
      market: 'FUTURES',
      timeframe: '4h',
    });
  });

  it('starts, renames and deletes conversations', async () => {
    const conversation = {
      id: 'c1',
      title: 'BTC',
      topic: 'MARKET',
      pairId: null,
      createdAt: '2026-11-02T03:00:00Z',
      updatedAt: '2026-11-02T03:00:00Z',
    };
    // A new conversation has no title until its first question names it.
    const started = setup({ ...conversation, title: null });
    expect((await started.ai.start('MARKET', null)).title).toBeNull();
    expect(started.calls[0]?.body).toEqual({ topic: 'MARKET' });

    const onPair = setup(conversation);
    await onPair.ai.start('MARKET', 'p-btc');
    expect(onPair.calls[0]?.body).toEqual({ topic: 'MARKET', pairId: 'p-btc' });

    const renamed = setup(conversation);
    await renamed.ai.rename('c1', 'Mới');
    expect(renamed.calls[0]?.method).toBe('PATCH');
    expect(renamed.calls[0]?.body).toEqual({ title: 'Mới' });

    const removed = setup(null, 204);
    await removed.ai.remove('c1');
    expect(removed.calls[0]?.method).toBe('DELETE');
  });
});

describe('AI configuration adapter (UC-50)', () => {
  it('decodes a version and refuses a temperature that is not a decimal', () => {
    expect(decodeAiConfiguration(CONFIGURATION).updatedBy).toBeNull();
    expect(() =>
      decodeAiConfiguration({ ...CONFIGURATION, temperature: 'hot' }),
    ).toThrow('temperature');
  });

  it('creates and activates versions', async () => {
    const created = setup({ ...CONFIGURATION, active: false });
    await created.admin.create({
      modelName: 'gemini-3.5-flash-lite',
      systemPrompt: 'Explain, never advise.',
      temperature: '0.30',
      maxOutputTokens: 1024,
      disclaimer: 'Chỉ để tham khảo.',
    });
    expect(created.calls[0]?.url.pathname).toBe(
      '/api/v1/admin/ai-configurations',
    );
    expect(created.calls[0]?.body).toMatchObject({ temperature: '0.30' });

    const activated = setup(CONFIGURATION);
    await activated.admin.activate('v1');
    expect(activated.calls[0]?.url.pathname).toBe(
      '/api/v1/admin/ai-configurations/v1/activate',
    );
  });
});

/** `AiKeyOverviewResponse` of backend `feature/ai-key-usage`, cost as a string. */
const USAGE = {
  calls: 3,
  inputTokens: 1200,
  outputTokens: 300,
  cost: '0.00150000',
};
const KEY = {
  id: 'news:x7Lp',
  group: 'NEWS',
  last4: 'x7Lp',
  state: 'RATE_LIMITED',
  lastUsedAt: '2026-12-18T07:00:00Z',
  lastErrorAt: '2026-12-18T07:05:00Z',
  lastError: '429',
  today: USAGE,
  total: USAGE,
};
const KEY_OVERVIEW = {
  checkedAt: '2026-12-18T07:32:00Z',
  serviceReachable: true,
  openRouter: {
    key: { ...KEY, id: 'openrouter:ZZZZ', group: 'OPENROUTER', state: 'OK' },
    totalCredits: '10.00000000',
    totalUsage: '3.42000000',
    keyLimit: null,
    keyLimitRemaining: null,
    keyLimitReset: null,
    keyUsageDaily: '0.21000000',
    keyUsageMonthly: null,
    keyExpiresAt: null,
    models: [
      { model: 'google/gemini-3.5-flash-lite', today: USAGE, total: USAGE },
    ],
  },
  keys: [KEY],
};

describe('AI key adapter (UC-50)', () => {
  it('reads the keys, their use and the OpenRouter credit', async () => {
    const { admin, calls } = setup(KEY_OVERVIEW);
    const overview = await admin.keys();
    expect(calls[0]?.url.pathname).toBe('/api/v1/admin/ai-keys');
    expect(overview.keys[0]).toMatchObject({
      state: 'RATE_LIMITED',
      lastError: '429',
      today: { calls: 3, cost: '0.00150000' },
    });
    expect(overview.openRouter?.totalCredits).toBe('10.00000000');
    expect(overview.openRouter?.keyLimit).toBeNull();
    expect(overview.openRouter?.models[0]?.model).toBe(
      'google/gemini-3.5-flash-lite',
    );
  });

  it('accepts no OpenRouter key, and refuses an unknown state or a negative count', () => {
    expect(
      decodeAiKeyOverview({ ...KEY_OVERVIEW, openRouter: null }).openRouter,
    ).toBeNull();
    expect(() =>
      decodeAiKeyOverview({
        ...KEY_OVERVIEW,
        keys: [{ ...KEY, state: 'ASLEEP' }],
      }),
    ).toThrow('state');
    expect(() =>
      decodeAiKeyOverview({
        ...KEY_OVERVIEW,
        keys: [{ ...KEY, today: { ...USAGE, calls: -1 } }],
      }),
    ).toThrow('today.calls');
  });

  it('reads the news backup with its switch, use and key, and none from an older backend', () => {
    const backup = decodeAiKeyOverview({
      ...KEY_OVERVIEW,
      newsBackup: {
        enabled: true,
        dailyLimit: 100,
        usedToday: 7,
        model: 'google/gemini-3.5-flash-lite',
        key: { ...KEY, id: 'news_backup:ZZZZ', group: 'NEWS_BACKUP' },
      },
    }).newsBackup;
    expect(backup).toMatchObject({
      enabled: true,
      dailyLimit: 100,
      usedToday: 7,
      model: 'google/gemini-3.5-flash-lite',
      key: { id: 'news_backup:ZZZZ', group: 'NEWS_BACKUP' },
    });
    expect(
      decodeAiKeyOverview({
        ...KEY_OVERVIEW,
        newsBackup: {
          enabled: false,
          dailyLimit: 100,
          usedToday: 0,
          model: null,
          key: null,
        },
      }).newsBackup,
    ).toMatchObject({ model: null, key: null });
    expect(decodeAiKeyOverview(KEY_OVERVIEW).newsBackup).toBeNull();
    expect(() =>
      decodeAiKeyOverview({
        ...KEY_OVERVIEW,
        newsBackup: {
          enabled: 'yes',
          dailyLimit: 100,
          usedToday: 0,
          model: null,
          key: null,
        },
      }),
    ).toThrow('enabled');
  });
});
