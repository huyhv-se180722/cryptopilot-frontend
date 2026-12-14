// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AdminAiConfigPage } from '../../pages/admin/AdminAiConfigPage';
import {
  AiMarketPage,
  AiMyTradingPage,
} from '../../pages/trader/AiAssistantPage';
import { AiChatBubble, OPEN_AI_BUBBLE_EVENT } from './components/AiChatBubble';
import type {
  AiAdminService,
  AiService,
  MarketService,
  TradingPlanService,
} from '../../services/api/contracts';
import type {
  AiAnswerPush,
  AiConfiguration,
  AiConfigurationDraft,
  AiMessage,
  AiQuestion,
  AiQuota,
  MarketPair,
  Session,
} from '../../types/domain';
import { fakeAuth, page, renderRoutes } from '../../test/render';

beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.removeAttribute('open');
  };
});

const trader = fakeAuth({
  restoreSession: async () => ({
    user: {
      id: 'test-trader',
      email: 'trader@example.test',
      displayName: 'Test Trader',
      role: 'Trader',
      status: 'active',
    },
    entitlements: 'unknown',
  }),
});
const admin: Session = {
  user: {
    id: 'test-admin',
    email: 'admin@example.test',
    displayName: 'Test Admin',
    role: 'Admin',
    status: 'active',
  },
  entitlements: 'unknown',
};

const AT = '2026-11-02T03:00:00Z';
const PRO: AiQuota = {
  limit: 30,
  used: 2,
  remaining: 28,
  resetsAt: '2026-11-02T17:00:00Z',
  canAsk: true,
  performanceContext: false,
};
const BTC = {
  pairId: 'p-btc',
  symbol: 'BTCUSDT',
  market: 'spot',
} as MarketPair;

function message(
  id: string,
  role: AiMessage['role'],
  content: string,
  status: AiMessage['status'] = 'COMPLETED',
  sources: AiMessage['sources'] = [],
): AiMessage {
  return {
    id,
    conversationId: 'c1',
    role,
    content,
    status,
    createdAt: AT,
    sources,
  };
}

function aiService(
  quota: AiQuota,
  messages: { items: AiMessage[] },
  overrides: Partial<AiService> = {},
): AiService & { push: (value: AiAnswerPush) => void } {
  let listener: ((value: AiAnswerPush) => void) | null = null;
  return {
    conversations: async () => ({
      items: [
        {
          id: 'c1',
          title: 'RSI của BTC',
          topic: 'MARKET',
          pairId: null,
          createdAt: AT,
          updatedAt: AT,
        },
      ],
      page: 1,
      pageSize: 50,
      total: 1,
    }),
    start: async () => {
      throw new Error('not used');
    },
    rename: async () => {
      throw new Error('not used');
    },
    remove: async () => undefined,
    messages: async () => ({
      items: [...messages.items],
      page: 1,
      pageSize: 100,
      total: messages.items.length,
    }),
    ask: async () => {
      throw new Error('not used');
    },
    quota: async () => quota,
    subscribeAnswers: (next) => {
      listener = next;
      return () => {
        listener = null;
      };
    },
    push: (value) => listener?.(value),
    ...overrides,
  };
}

const market = {
  listPairs: async () => [BTC],
  getTicker: async () => null,
} as unknown as MarketService;
const tradingPlan = {
  list: async () => ({ items: [], page: 1, pageSize: 50, total: 0 }),
} as unknown as TradingPlanService;

async function openAssistant(
  ai: AiService,
  path = '/ai',
  plans: TradingPlanService = tradingPlan,
) {
  return renderRoutes(
    [
      page('/ai', <AiMarketPage />),
      page('/ai/market', <AiMarketPage />),
      page('/ai/my-trading', <AiMyTradingPage />),
    ],
    path,
    trader,
    {
      ai,
      market,
      tradingPlan: plans,
    },
  );
}

describe('AI assistant screen (SCR-29, UC-35, UC-36, T-076)', () => {
  it('opens the latest conversation, oldest message first, with the disclaimer on the answer', async () => {
    await openAssistant(
      aiService(PRO, {
        items: [
          message(
            'a1',
            'ASSISTANT',
            'RSI trên 70 là **vùng quá mua**.\n- Động lượng mạnh\n\nThông tin chỉ mang tính tham khảo.',
          ),
          message('q1', 'USER', 'RSI 72 nghĩa là gì?'),
        ],
      }),
    );

    const question = await screen.findByText('RSI 72 nghĩa là gì?');
    const bold = screen.getByText('vùng quá mua');
    expect(bold.tagName).toBe('STRONG');
    expect(
      question.compareDocumentPosition(bold) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(screen.getByText('Động lượng mạnh').tagName).toBe('LI');
    expect(screen.getByText('Thông tin chỉ mang tính tham khảo.')).toBeTruthy();
    expect(screen.getByTitle(/Còn 28\/30 câu hỏi hôm nay/)).toBeTruthy();
  });

  it('asks about the chosen pair, shows the typing line, then the pushed answer', async () => {
    const user = userEvent.setup();
    const thread = { items: [] as AiMessage[] };
    const asked: AiQuestion[] = [];
    let quota = PRO;
    const ai = aiService(PRO, thread, {
      quota: async () => quota,
      ask: async (_id, question) => {
        asked.push(question);
        quota = { ...PRO, used: 3, remaining: 27 };
        thread.items = [message('q1', 'USER', question.question, 'PENDING')];
        return {
          question: thread.items[0] as AiMessage,
          quota: { ...PRO, used: 3, remaining: 27 },
        };
      },
    });
    await openAssistant(ai, '/ai?symbol=BTCUSDT&market=spot');

    const box = await screen.findByRole('textbox');
    await waitFor(() =>
      expect(
        (screen.getByLabelText('Cặp coin') as HTMLSelectElement).value,
      ).toBe('p-btc'),
    );
    await user.click(
      within(screen.getByRole('group', { name: 'Khung thời gian' })).getByRole(
        'button',
        { name: '4h' },
      ),
    );
    await user.type(box, 'Setup score nói gì?');
    await user.click(screen.getByRole('button', { name: /Gửi/ }));

    expect(asked).toEqual([
      {
        question: 'Setup score nói gì?',
        pairId: 'p-btc',
        market: 'spot',
        timeframe: '4h',
      },
    ]);
    expect(await screen.findByText('Trợ lý đang trả lời…')).toBeTruthy();
    expect(screen.getByTitle(/Còn 27\/30/)).toBeTruthy();

    thread.items = [
      message('a1', 'ASSISTANT', 'Điểm 72 cho thấy xu hướng tốt.'),
      message('q1', 'USER', 'Setup score nói gì?'),
    ];
    ai.push({
      conversationId: 'c1',
      questionId: 'q1',
      status: 'COMPLETED',
      answer: thread.items[0] ?? null,
    });

    expect(
      await screen.findByText('Điểm 72 cho thấy xu hướng tốt.'),
    ).toBeTruthy();
    await waitFor(() =>
      expect(screen.queryByText('Trợ lý đang trả lời…')).toBeNull(),
    );
  });

  it('without a conversation the box is open and the first question starts one on the default coin', async () => {
    const user = userEvent.setup();
    const started: [string, string | null][] = [];
    const asked: [string, AiQuestion][] = [];
    const ai = aiService(
      PRO,
      { items: [] },
      {
        conversations: async () => ({
          items: [],
          page: 1,
          pageSize: 50,
          total: 0,
        }),
        start: async (topic, pairId) => {
          started.push([topic, pairId]);
          return {
            id: 'c9',
            title: null,
            topic,
            pairId,
            createdAt: AT,
            updatedAt: AT,
          };
        },
        ask: async (id, question) => {
          asked.push([id, question]);
          const pending = message('q1', 'USER', question.question, 'PENDING');
          return { question: pending, quota: PRO };
        },
      },
    );
    await openAssistant(ai);

    const box = (await screen.findByPlaceholderText(
      'Hỏi về BTCUSDT Spot khung 1h…',
    )) as HTMLTextAreaElement;
    await waitFor(() => expect(box.disabled).toBe(false));
    expect(
      screen.getByRole('heading', { level: 1, name: 'Phân tích thị trường' }),
    ).toBeTruthy();
    expect(screen.getByText('BTCUSDT · Spot · 1h')).toBeTruthy();
    await user.type(box, 'Xu hướng thế nào?');
    await user.click(screen.getByRole('button', { name: /Gửi/ }));

    await waitFor(() =>
      expect(asked).toEqual([
        [
          'c9',
          {
            question: 'Xu hướng thế nào?',
            pairId: 'p-btc',
            market: 'spot',
            timeframe: '1h',
          },
        ],
      ]),
    );
    expect(started).toEqual([['MARKET', 'p-btc']]);
  });

  it('points general questions to the floating chat', async () => {
    const user = userEvent.setup();
    let opened = 0;
    const onOpen = () => (opened += 1);
    window.addEventListener(OPEN_AI_BUBBLE_EVENT, onOpen);
    await openAssistant(aiService(PRO, { items: [] }));

    await user.click(
      await screen.findByRole('button', { name: 'Mở hỏi nhanh' }),
    );

    window.removeEventListener(OPEN_AI_BUBBLE_EVENT, onOpen);
    expect(opened).toBe(1);
  });

  it('lists a conversation not named yet (no question) as a new conversation', async () => {
    await openAssistant(
      aiService(
        PRO,
        { items: [] },
        {
          conversations: async () => ({
            items: [
              {
                id: 'c1',
                title: null,
                topic: 'MARKET',
                pairId: null,
                createdAt: AT,
                updatedAt: AT,
              },
            ],
            page: 1,
            pageSize: 50,
            total: 1,
          }),
        },
      ),
    );

    expect(
      await screen.findByRole('button', {
        name: /Đổi tên: Cuộc trò chuyện mới/,
      }),
    ).toBeTruthy();
  });

  it('market analysis sends the chosen market and pair only', async () => {
    const user = userEvent.setup();
    const asked: AiQuestion[] = [];
    await openAssistant(
      aiService(
        PRO,
        { items: [] },
        {
          ask: async (_id, question) => {
            asked.push(question);
            const pending = message('q1', 'USER', question.question, 'PENDING');
            return { question: pending, quota: PRO };
          },
        },
      ),
    );

    await user.click(
      within(
        await screen.findByRole('group', { name: 'Thị trường' }),
      ).getByRole('button', { name: 'Futures' }),
    );
    await waitFor(() =>
      expect(
        (screen.getByLabelText('Cặp coin') as HTMLSelectElement).value,
      ).toBe('p-btc'),
    );
    expect(screen.getByText('BTCUSDT · Futures · 1h')).toBeTruthy();
    // The coin cannot be dropped: a market question is always about one.
    expect(screen.queryByRole('button', { name: /^Bỏ BTCUSDT/ })).toBeNull();
    await user.type(
      screen.getByPlaceholderText('Hỏi về BTCUSDT Futures khung 1h…'),
      'Funding thế nào?',
    );
    await user.click(screen.getByRole('button', { name: /Gửi/ }));

    await waitFor(() =>
      expect(asked).toEqual([
        {
          question: 'Funding thế nào?',
          pairId: 'p-btc',
          market: 'futures',
          timeframe: '1h',
        },
      ]),
    );
  });

  it('"my plan & performance" needs a plan or the performance and sends only those', async () => {
    const user = userEvent.setup();
    const asked: AiQuestion[] = [];
    await openAssistant(
      aiService(
        { ...PRO, performanceContext: true },
        { items: [] },
        {
          ask: async (_id, question) => {
            asked.push(question);
            const pending = message('q1', 'USER', question.question, 'PENDING');
            return { question: pending, quota: PRO };
          },
        },
      ),
      '/ai/my-trading',
    );

    expect(
      await screen.findByText('Bạn chưa có plan nào để hỏi.'),
    ).toBeTruthy();
    expect(screen.queryByLabelText('Cặp coin')).toBeNull();
    // PREMIUM without a plan: the performance is ticked on open.
    const performance = screen.getByRole('checkbox', {
      name: /Hiệu suất giao dịch của tôi/,
    }) as HTMLInputElement;
    await waitFor(() => expect(performance.checked).toBe(true));
    expect(screen.getByText('Hiệu suất giao dịch')).toBeTruthy();
    const box = screen.getByPlaceholderText(
      'Hỏi về plan hoặc hiệu suất giao dịch của bạn…',
    );
    await user.type(box, 'Tôi cần cải thiện gì?');
    const send = screen.getByRole('button', {
      name: /Gửi/,
    }) as HTMLButtonElement;
    await user.click(send);

    await waitFor(() =>
      expect(asked).toEqual([
        { question: 'Tôi cần cải thiện gì?', includePerformance: true },
      ]),
    );
    // Dropped by the Trader, it stays dropped, and the reason shows by the box.
    await user.click(
      screen.getByRole('button', { name: 'Bỏ Hiệu suất giao dịch' }),
    );
    expect(performance.checked).toBe(false);
    expect(
      screen.getAllByText('Chọn một plan hoặc tick hiệu suất để hỏi.'),
    ).toHaveLength(2);
  });

  it('PRO without a plan: the box says why it cannot send and links to a new plan', async () => {
    const user = userEvent.setup();
    await openAssistant(aiService(PRO, { items: [] }), '/ai/my-trading');

    const create = await screen.findByRole('link', { name: 'Tạo plan' });
    expect(create.getAttribute('href')).toBe('/plans/new');
    await user.type(
      screen.getByPlaceholderText(
        'Hỏi về plan hoặc hiệu suất giao dịch của bạn…',
      ),
      'Plan này ổn không?',
    );
    expect(
      (screen.getByRole('button', { name: /Gửi/ }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    expect(
      screen.getAllByText(
        'Bạn chưa có plan nào. Tạo một plan để hỏi trợ lý về nó.',
      ).length,
    ).toBeGreaterThan(0);
  });

  it('keeps the two pages apart: each lists and starts only its own topic', async () => {
    const user = userEvent.setup();
    const listed: (string | null)[] = [];
    const started: [string, string | null][] = [];
    const ai = aiService(
      { ...PRO, performanceContext: true },
      { items: [] },
      {
        conversations: async (_page, _size, topic) => {
          listed.push(topic);
          return { items: [], page: 1, pageSize: 50, total: 0 };
        },
        start: async (topic, pairId) => {
          started.push([topic, pairId]);
          return {
            id: 'c5',
            title: null,
            topic,
            pairId,
            createdAt: AT,
            updatedAt: AT,
          };
        },
      },
    );
    const market = await openAssistant(ai, '/ai/market');

    expect(
      await screen.findByRole('complementary', { name: 'Hội thoại phân tích' }),
    ).toBeTruthy();
    expect(screen.queryByText('Bạn chưa có plan nào để hỏi.')).toBeNull();
    await waitFor(() => expect(listed).toContain('MARKET'));
    market.unmount();

    await openAssistant(ai, '/ai/my-trading');
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'Plan & hiệu suất của tôi',
      }),
    ).toBeTruthy();
    expect(
      screen.getByRole('complementary', {
        name: 'Hội thoại về plan & hiệu suất',
      }),
    ).toBeTruthy();
    expect(screen.queryByLabelText('Cặp coin')).toBeNull();
    // An example question of the other page is not offered here.
    expect(
      screen.queryByRole('button', { name: /BTC khung 4h đang thế nào/ }),
    ).toBeNull();
    await user.click(
      screen.getByRole('button', { name: /Cuộc trò chuyện mới/ }),
    );

    await waitFor(() => expect(started).toEqual([['MY_TRADING', null]]));
    expect(new Set(listed)).toEqual(new Set(['MARKET', 'MY_TRADING']));
  });

  it('a plan goes with the state of its own coin on its market and timeframe', async () => {
    const user = userEvent.setup();
    const asked: AiQuestion[] = [];
    const withPlan = {
      list: async ({ tab }: { tab: string }) => ({
        items:
          tab === 'ACTIVE'
            ? [
                {
                  id: 'plan-1',
                  pairId: 'p-btc',
                  market: 'spot',
                  direction: 'LONG',
                  entryPrice: '75000',
                  stopLoss: '73800',
                  takeProfit: '78600',
                  riskRewardRatio: '3.00',
                  status: 'ACTIVE',
                },
              ]
            : [],
        page: 1,
        pageSize: 50,
        total: tab === 'ACTIVE' ? 1 : 0,
      }),
      get: async () => ({ id: 'plan-1', analysisTimeframe: '4h' }),
    } as unknown as TradingPlanService;
    await openAssistant(
      aiService(
        PRO,
        { items: [] },
        {
          ask: async (_id, question) => {
            asked.push(question);
            const pending = message('q1', 'USER', question.question, 'PENDING');
            return { question: pending, quota: PRO };
          },
        },
      ),
      '/ai/my-trading',
      withPlan,
    );

    // The Trader's ACTIVE plan is chosen when the page opens.
    expect(await screen.findByText('Plan BTCUSDT LONG')).toBeTruthy();
    expect(
      (screen.getByLabelText('Một plan của tôi') as HTMLSelectElement).value,
    ).toBe('plan-1');
    expect(
      await screen.findByText('Tình hình BTCUSDT · Spot · 4h'),
    ).toBeTruthy();
    // The coin's state goes with the plan; only the plan can be dropped.
    expect(screen.queryByRole('button', { name: /^Bỏ Tình hình/ })).toBeNull();
    await user.type(
      screen.getByPlaceholderText(
        'Hỏi về plan hoặc hiệu suất giao dịch của bạn…',
      ),
      'Plan này có rủi ro gì?',
    );
    await user.click(screen.getByRole('button', { name: /Gửi/ }));

    await waitFor(() =>
      expect(asked).toEqual([
        { question: 'Plan này có rủi ro gì?', planId: 'plan-1' },
      ]),
    );
  });

  it('an example question fills the box and picks its kind of question', async () => {
    const user = userEvent.setup();
    await openAssistant(
      aiService(
        PRO,
        { items: [] },
        {
          conversations: async () => ({
            items: [],
            page: 1,
            pageSize: 50,
            total: 0,
          }),
        },
      ),
    );

    await user.click(
      await screen.findByRole('button', { name: /BTC khung 4h đang thế nào/ }),
    );

    await waitFor(() =>
      expect((screen.getByRole('textbox') as HTMLTextAreaElement).value).toBe(
        'BTC khung 4h đang thế nào?',
      ),
    );
    expect(await screen.findByText('BTCUSDT · Spot · 4h')).toBeTruthy();
  });

  it('T-139: the chosen plan shows its prices on one ladder', async () => {
    const user = userEvent.setup();
    const withPlan = {
      list: async ({ tab }: { tab: string }) => ({
        items:
          tab === 'ACTIVE'
            ? [
                {
                  id: 'plan-1',
                  pairId: 'p-btc',
                  market: 'spot',
                  direction: 'LONG',
                  entryPrice: '75000',
                  stopLoss: '73800',
                  takeProfit: '78600',
                  riskRewardRatio: '3.00',
                  status: 'ACTIVE',
                },
              ]
            : [],
        page: 1,
        pageSize: 50,
        total: tab === 'ACTIVE' ? 1 : 0,
      }),
      get: async () => ({ id: 'plan-1', analysisTimeframe: '4h' }),
    } as unknown as TradingPlanService;
    await openAssistant(
      aiService(PRO, { items: [] }),
      '/ai/my-trading',
      withPlan,
    );

    await screen.findByRole('option', { name: /BTCUSDT · LONG/ });
    await user.selectOptions(
      screen.getByLabelText('Một plan của tôi'),
      'plan-1',
    );

    expect(
      await screen.findByRole('img', {
        name: 'Cắt lỗ 73,800, giá vào 75,000, chốt lời 78,600',
      }),
    ).toBeTruthy();
  });

  it('T-139: an example in the side panel fills the box and asks nothing', async () => {
    const user = userEvent.setup();
    let asks = 0;
    await openAssistant(
      aiService(
        PRO,
        { items: [message('q1', 'USER', 'RSI 72 nghĩa là gì?')] },
        {
          ask: async () => {
            asks += 1;
            throw new Error('not used');
          },
        },
      ),
    );

    const panel = await screen.findByRole('region', { name: 'Gợi ý câu hỏi' });
    await user.click(
      within(panel).getByRole('button', { name: /Setup score hiện tại/ }),
    );

    await waitFor(() =>
      expect((screen.getByRole('textbox') as HTMLTextAreaElement).value).toBe(
        'Setup score hiện tại nói gì?',
      ),
    );
    expect(asks).toBe(0);
  });

  it('shows MSG31 under a question whose answer failed', async () => {
    await openAssistant(
      aiService(PRO, { items: [message('q1', 'USER', 'Câu hỏi', 'FAILED')] }),
    );

    expect((await screen.findByRole('alert')).textContent).toContain(
      'tạm thời không khả dụng',
    );
  });

  it('BR-52: on FREE the conversation stays readable with the upgrade prompt', async () => {
    await openAssistant(
      aiService(
        { ...PRO, limit: 0, remaining: 0, used: 0, canAsk: false },
        { items: [message('q1', 'USER', 'Câu hỏi cũ')] },
      ),
    );

    expect(await screen.findByText('Câu hỏi cũ')).toBeTruthy();
    expect(
      screen.getByText('Trợ lý Crypto có ở gói PRO và PREMIUM'),
    ).toBeTruthy();
    expect(
      screen.getByRole('link', { name: 'Xem các gói' }).getAttribute('href'),
    ).toBe('/subscription');
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(
      (
        screen.getByRole('button', {
          name: /Cuộc trò chuyện mới/,
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
  });

  it('BR-50: a used-up quota shows MSG30 and cannot send', async () => {
    await openAssistant(
      aiService(
        { ...PRO, used: 30, remaining: 0, canAsk: false },
        { items: [] },
      ),
    );

    expect(
      await screen.findByText(/Bạn đã dùng hết 30 câu hỏi hôm nay/),
    ).toBeTruthy();
    expect(
      (screen.getByRole('button', { name: /Gửi/ }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
  });
});

describe('floating chat for general questions', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  function openBubble(ai: AiService) {
    return renderRoutes([page('/x', <AiChatBubble />)], '/x', trader, {
      ai,
      market,
      tradingPlan,
    });
  }

  it('asks a general question with no data, starts one conversation and keeps it', async () => {
    const user = userEvent.setup();
    const started: string[] = [];
    const asked: [string, AiQuestion][] = [];
    await openBubble(
      aiService(
        PRO,
        { items: [] },
        {
          start: async (topic, pairId) => {
            started.push(topic);
            return {
              id: 'c7',
              title: null,
              topic,
              pairId,
              createdAt: AT,
              updatedAt: AT,
            };
          },
          ask: async (id, question) => {
            asked.push([id, question]);
            const pending = message('q1', 'USER', question.question, 'PENDING');
            return { question: pending, quota: PRO };
          },
        },
      ),
    );

    await user.click(
      await screen.findByRole('button', { name: 'Hỏi nhanh trợ lý Crypto' }),
    );
    expect(
      screen.getByRole('dialog', { name: 'Hỏi nhanh CryptoPilot AI' }),
    ).toBeTruthy();
    await user.click(await screen.findByRole('button', { name: /DCA là gì/ }));
    await user.click(screen.getByRole('button', { name: /Gửi/ }));

    await waitFor(() =>
      expect(asked).toEqual([['c7', { question: 'DCA là gì?' }]]),
    );
    expect(started).toEqual(['GENERAL']);
    expect(
      window.localStorage.getItem('cryptopilot.aiBubble.conversation'),
    ).toBe('c7');
  });

  it('opens when SCR-29 asks for it and closes with Escape', async () => {
    const user = userEvent.setup();
    await openBubble(aiService(PRO, { items: [] }));
    await screen.findByRole('button', { name: 'Hỏi nhanh trợ lý Crypto' });

    act(() => {
      window.dispatchEvent(new Event(OPEN_AI_BUBBLE_EVENT));
    });
    expect(
      await screen.findByRole('dialog', { name: 'Hỏi nhanh CryptoPilot AI' }),
    ).toBeTruthy();

    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('BR-52: on FREE it shows the upgrade prompt', async () => {
    const user = userEvent.setup();
    await openBubble(
      aiService(
        { ...PRO, limit: 0, remaining: 0, used: 0, canAsk: false },
        { items: [] },
      ),
    );

    await user.click(
      await screen.findByRole('button', { name: 'Hỏi nhanh trợ lý Crypto' }),
    );

    expect(
      await screen.findByText('Trợ lý Crypto có ở gói PRO và PREMIUM'),
    ).toBeTruthy();
    expect(screen.queryByRole('textbox')).toBeNull();
  });
});

const ACTIVE: AiConfiguration = {
  id: 'v1',
  modelName: 'gemini-3.5-flash-lite',
  systemPrompt: 'Explain, never advise.',
  temperature: '0.30',
  maxOutputTokens: 1024,
  disclaimer: 'Chỉ để tham khảo.',
  active: true,
  createdAt: AT,
  updatedAt: AT,
  updatedBy: null,
};
const OLD: AiConfiguration = {
  ...ACTIVE,
  id: 'v0',
  modelName: 'claude-haiku-5.5',
  active: false,
};
const CLOSED: AiConfiguration = {
  ...OLD,
  id: 'v-closed',
  modelName: 'gemini-old',
};

describe('AI configuration console (SCR-42, UC-50)', () => {
  function adminService(
    overrides: Partial<AiAdminService> = {},
  ): AiAdminService {
    return {
      list: async () => [ACTIVE, OLD],
      create: async (draft) => ({
        ...ACTIVE,
        ...draft,
        id: 'v2',
        active: false,
      }),
      activate: async (id) => ({ ...OLD, id, active: true }),
      ...overrides,
    };
  }

  async function openConsole(aiAdmin: AiAdminService) {
    return renderRoutes(
      [page('/admin/ai-config', <AdminAiConfigPage />)],
      '/admin/ai-config',
      fakeAuth({ restoreSession: async () => admin }),
      { aiAdmin },
    );
  }

  it('starts a new version from the active one, checks the ranges, then saves it', async () => {
    const user = userEvent.setup();
    const created: AiConfigurationDraft[] = [];
    await openConsole(
      adminService({
        create: async (draft) => {
          created.push(draft);
          return { ...ACTIVE, ...draft, id: 'v2', active: false };
        },
      }),
    );

    await user.click(
      await screen.findByRole('button', { name: /New version/ }),
    );
    const model = screen.getByLabelText('Model') as HTMLSelectElement;
    expect(model.value).toBe('gemini-3.5-flash-lite');
    expect([...model.options].map((option) => option.text)).toEqual([
      'Gemini 3.5 Flash-Lite',
      'Claude Haiku 5.5',
    ]);
    await user.selectOptions(model, 'Claude Haiku 5.5');
    const temperature = screen.getByLabelText('Temperature (0-1)');
    await user.clear(temperature);
    await user.type(temperature, '1.5');
    await user.click(screen.getByRole('button', { name: 'Save version' }));
    expect(screen.getByText('Out of range.')).toBeTruthy();
    expect(created).toEqual([]);

    await user.clear(temperature);
    await user.type(temperature, '0.5');
    await user.click(screen.getByRole('button', { name: 'Save version' }));

    await waitFor(() => expect(created).toHaveLength(1));
    expect(created[0]).toMatchObject({
      modelName: 'claude-haiku-5.5',
      temperature: '0.5',
    });
  });

  it('shows the order the models are tried in, the free one always last', async () => {
    const user = userEvent.setup();
    await openConsole(adminService());
    const steps = (region: HTMLElement) =>
      within(region)
        .getAllByRole('listitem')
        .map((item) => item.textContent);

    expect(
      steps(
        await screen.findByRole('region', {
          name: 'Order the models are tried in',
        }),
      ),
    ).toEqual([
      '1.Gemini 3.5 Flash-LitePaidAnswers every question',
      '2.Claude Haiku 5.5PaidWhen the first one fails',
      '3.Gemini 3.5 Flash-LiteFreeWhen both paid models fail, automatic',
    ]);

    await user.click(screen.getByRole('button', { name: /New version/ }));
    const dialog = screen.getByRole('dialog');
    await user.selectOptions(
      within(dialog).getByLabelText('Model'),
      'Claude Haiku 5.5',
    );
    expect(steps(within(dialog).getByRole('region'))).toEqual([
      '1.Claude Haiku 5.5PaidAnswers every question',
      '2.Gemini 3.5 Flash-LitePaidWhen the first one fails',
      '3.Gemini 3.5 Flash-LiteFreeWhen both paid models fail, automatic',
    ]);
  });

  it('keeps a version with a closed model as history, and starts a new one from an offered model', async () => {
    const user = userEvent.setup();
    await openConsole(
      adminService({ list: async () => [{ ...CLOSED, active: true }, CLOSED] }),
    );

    expect(await screen.findByText('Model no longer offered')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Activate/ })).toBeNull();
    await user.click(screen.getByRole('button', { name: /New version/ }));
    expect((screen.getByLabelText('Model') as HTMLSelectElement).value).toBe(
      'gemini-3.5-flash-lite',
    );
  });

  it('activates an older version after a confirmation', async () => {
    const user = userEvent.setup();
    const activated: string[] = [];
    await openConsole(
      adminService({
        activate: async (id) => {
          activated.push(id);
          return { ...OLD, active: true };
        },
      }),
    );

    await user.click(
      await screen.findByRole('button', { name: 'Activate Claude Haiku 5.5' }),
    );
    expect(activated).toEqual([]);
    await user.click(screen.getByRole('button', { name: 'Activate' }));

    await waitFor(() => expect(activated).toEqual(['v0']));
    expect(
      screen.queryByRole('button', { name: 'Activate Gemini 3.5 Flash-Lite' }),
    ).toBeNull();
  });
});
