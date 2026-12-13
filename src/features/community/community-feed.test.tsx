// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import { useLocation } from 'react-router-dom';
import userEvent from '@testing-library/user-event';
import { CommunityPage } from '../../pages/trader/CommunityPage';
import { PostEditorPage } from '../../pages/trader/PostEditorPage';
import type { CommunityService } from '../../services/api/contracts';
import { createPendingCommunityService } from '../../services/api/community';
import { createPendingMarketService } from '../../services/api/market';
import type {
  FeedQuery,
  Session,
  MarketPair,
  PostDraft,
  PostSummary,
} from '../../types/domain';
import { fakeAuth, page, renderRoutes, testTrader } from '../../test/render';

beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.removeAttribute('open');
  };
});

const trader = () => fakeAuth({ restoreSession: async () => testTrader });

const POST: PostSummary = {
  id: 'p1',
  author: { userId: 'u-zarrar', displayName: 'Zarrar X', avatarUrl: null },
  authorStanding: { influenceScore: 105.73, followers: 4, followedByMe: false },
  title: 'ORDER breakout',
  excerpt: '$ORDER is showing a massive breakout.',
  postType: 'TEXT',
  market: null,
  official: false,
  officialCategory: null,
  status: 'PUBLISHED',
  sentiment: 'BULLISH',
  coins: [],
  cover: null,
  likeCount: 8,
  commentCount: 0,
  viewCount: 5300,
  bullishCount: 1,
  bearishCount: 2,
  myVote: null,
  likedByMe: false,
  savedByMe: false,
  createdAt: '2026-10-25T08:00:00Z',
  updatedAt: '2026-10-25T08:00:00Z',
  editedAt: null,
  plan: null,
};

function community(overrides: Partial<CommunityService>): CommunityService {
  const empty = { items: [], page: 1, pageSize: 20, total: 0 };
  return {
    ...createPendingCommunityService(),
    feed: async () => ({ ...empty, items: [POST], total: 1 }),
    pinned: async () => empty,
    influencers: async () => [
      {
        userId: 'u-cz',
        displayName: 'CZ',
        avatarUrl: null,
        influenceScore: 794.1,
        depthScore: 10,
        followers: 40,
        bullishPosts: 0,
        bearishPosts: 0,
        followedByMe: false,
        me: false,
      },
    ],
    trendingCoins: async () => [],
    ...overrides,
  };
}

describe('community feed as on CoinMarketCap (D-99)', () => {
  it('opens on Latest with the card, its score, votes, views and Top Influencers', async () => {
    const feed = vi.fn(community({}).feed);
    await renderRoutes(
      [page('/community', <CommunityPage />)],
      '/community',
      trader(),
      { community: community({ feed }) },
    );
    const card = await screen.findByRole('article', { name: 'ORDER breakout' });
    expect(feed.mock.calls[0]?.[0]).toMatchObject({
      tab: 'LATEST',
      page: 1,
      pageSize: 10,
    });
    expect(screen.getByRole('heading', { name: 'Latest Posts' })).toBeTruthy();
    expect(within(card).getByText('105.73 Influence Score')).toBeTruthy();
    expect(within(card).getByText('Bullish')).toBeTruthy();
    expect(within(card).getByText('5.3K')).toBeTruthy();
    // The cashtag links to its coin's feed.
    expect(
      within(card).getByRole('link', { name: '$ORDER' }).getAttribute('href'),
    ).toBe('/community?coin=ORDER');
    expect(await screen.findByText('794.10 Influence Score')).toBeTruthy();
    expect(screen.getByText('Neutral')).toBeTruthy();
  });

  it('follows the author and votes with the server answer', async () => {
    const user = userEvent.setup();
    const follow = vi.fn(async () => ({ active: true, count: 5 }));
    const vote = vi.fn(async () => ({
      myVote: 'BEARISH' as const,
      bullishCount: 1,
      bearishCount: 3,
    }));
    await renderRoutes(
      [page('/community', <CommunityPage />)],
      '/community',
      trader(),
      { community: community({ follow, vote }) },
    );
    const card = await screen.findByRole('article', { name: 'ORDER breakout' });
    await user.click(
      within(card).getByRole('button', { name: 'Follow Zarrar X' }),
    );
    expect(follow).toHaveBeenCalledWith('u-zarrar', true);
    expect(
      await within(card).findByRole('button', { name: 'Unfollow Zarrar X' }),
    ).toBeTruthy();
    await user.click(
      within(card).getByRole('button', { name: 'Vote bearish' }),
    );
    expect(vote).toHaveBeenCalledWith('p1', 'BEARISH');
    expect(
      await within(card).findByRole('button', { name: 'Take back your vote' }),
    ).toBeTruthy();
  });

  it('publishes from the Post dialog with the typed title, the stance and the cashtags', async () => {
    const user = userEvent.setup();
    const create = vi.fn(async (draft: PostDraft) => ({
      ...POST,
      title: draft.title,
      content: draft.content,
      media: [],
      mine: true,
    }));
    await renderRoutes(
      [page('/community', <CommunityPage />)],
      '/community',
      trader(),
      { community: community({ create }) },
    );
    await user.click(await screen.findByRole('button', { name: 'New post' }));
    const dialog = screen.getByRole('dialog', { name: 'Post' });
    await user.click(within(dialog).getByRole('button', { name: 'Post' }));
    expect(within(dialog).getByRole('alert').textContent).toBe(
      'The title has 5 to 150 characters.',
    );
    await user.type(within(dialog).getByLabelText('Title'), 'BTC weekly view');
    await user.type(
      within(dialog).getByLabelText('Content'),
      'Watching $btc and $ETH this week',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Bullish' }));
    expect(within(dialog).getByText('Coins: $BTC $ETH')).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: 'Post' }));
    expect(create).toHaveBeenCalledWith({
      title: 'BTC weekly view',
      content: 'Watching $btc and $ETH this week',
      market: null,
      coins: ['BTC', 'ETH'],
      media: [],
      sentiment: 'BULLISH',
    });
    expect(await screen.findByText('Post published.')).toBeTruthy();
  });

  it('offers the listed coins while a $ tag is typed and inserts the chosen one', async () => {
    const user = userEvent.setup();
    const pair = (base: string, name: string): MarketPair => ({
      pairId: 'pair-' + base,
      symbol: base + 'USDT',
      market: 'spot',
      baseAsset: base,
      quoteAsset: 'USDT',
      baseAssetName: name,
      logoUrl: null,
      tickSize: '0.01',
      stepSize: '0.001',
      minNotional: '5',
      displayOrder: 1,
    });
    await renderRoutes(
      [page('/community', <CommunityPage />)],
      '/community',
      trader(),
      {
        community: community({}),
        market: {
          ...createPendingMarketService(),
          listPairs: async () => [
            pair('BTC', 'Bitcoin'),
            pair('BNB', 'BNB'),
            pair('ETH', 'Ethereum'),
          ],
        },
      },
    );
    await user.click(await screen.findByRole('button', { name: 'New post' }));
    const dialog = screen.getByRole('dialog', { name: 'Post' });
    const content = within(dialog).getByLabelText('Content');
    await user.type(content, 'Watching $b');
    const list = within(dialog).getByRole('listbox', { name: 'Coins to tag' });
    expect(
      within(list)
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual([
      expect.stringContaining('$BTC'),
      expect.stringContaining('$BNB'),
    ]);
    await user.keyboard('{ArrowDown}{Enter}');
    expect((content as HTMLTextAreaElement).value).toBe('Watching $BNB ');
    expect(within(dialog).queryByRole('listbox')).toBeNull();
    // Typing by name finds the coin too.
    await user.type(content, 'and $ether');
    await user.click(within(dialog).getByRole('option', { name: /\$ETH/ }));
    expect((content as HTMLTextAreaElement).value).toBe(
      'Watching $BNB and $ETH ',
    );
  });

  it('lists every listed coin on the rail, not only the first fifteen', async () => {
    const coins = Array.from(
      { length: 20 },
      (_, i) => 'C' + String(i).padStart(2, '0'),
    );
    await renderRoutes(
      [page('/community', <CommunityPage />)],
      '/community',
      trader(),
      {
        community: community({}),
        market: {
          ...createPendingMarketService(),
          listPairs: async () =>
            coins.map((base, i): MarketPair => ({
              pairId: 'pair-' + base,
              symbol: base + 'USDT',
              market: 'spot',
              baseAsset: base,
              quoteAsset: 'USDT',
              baseAssetName: base,
              logoUrl: null,
              tickSize: '0.01',
              stepSize: '0.001',
              minNotional: '5',
              displayOrder: i,
            })),
        },
      },
    );
    const rail = await screen.findByRole('region', {
      name: 'Coins to filter the feed by',
    });
    await within(rail).findByRole('button', { name: /C19/ });
    expect(
      within(rail)
        .getAllByRole('button', { pressed: false })
        .filter((row) => /^\d/.test(row.textContent ?? '')),
    ).toHaveLength(20);
  });

  it('pages the feed with numbered pages, starting again on page 1 for another tab', async () => {
    const user = userEvent.setup();
    const feed = vi.fn(async (query: FeedQuery) => ({
      items: [POST],
      page: query.page,
      pageSize: 10,
      total: 25,
    }));
    await renderRoutes(
      [page('/community', <CommunityPage />)],
      '/community',
      trader(),
      { community: community({ feed }) },
    );
    const pages = await screen.findByRole('navigation', { name: 'Pages' });
    expect(within(pages).getByText('Page 1 of 3')).toBeTruthy();
    expect(
      within(pages)
        .getByRole('button', { name: 'Page 1' })
        .getAttribute('aria-current'),
    ).toBe('page');
    await user.click(within(pages).getByRole('button', { name: 'Page 3' }));
    expect(feed.mock.calls.at(-1)?.[0]).toMatchObject({ page: 3 });
    expect(await within(pages).findByText('Page 3 of 3')).toBeTruthy();
    expect(
      within(pages)
        .getByRole('button', { name: 'Next page' })
        .hasAttribute('disabled'),
    ).toBe(true);
    await user.click(screen.getByRole('button', { name: 'Choose the feed' }));
    await user.click(screen.getByRole('menuitem', { name: 'For You' }));
    expect(feed.mock.calls.at(-1)?.[0]).toMatchObject({
      tab: 'TRENDING',
      page: 1,
    });
  });
});

// R1-06 (TC_FED_009): coin and market on the feed's own bar, the same
// ?coin=&market= as the rail; the chips stay and an empty answer says so.
describe('coin and market filters of the feed', () => {
  function Where() {
    return <output aria-label="search">{useLocation().search}</output>;
  }

  it('filters by a typed coin and a chosen market, in the address too', async () => {
    const user = userEvent.setup();
    const feed = vi.fn(async (query: FeedQuery) => ({
      items: query.coin ? [] : [POST],
      page: query.page,
      pageSize: 10,
      total: query.coin ? 0 : 1,
    }));
    await renderRoutes(
      [
        page(
          '/community',
          <>
            <CommunityPage />
            <Where />
          </>,
        ),
      ],
      '/community',
      trader(),
      { community: community({ feed }) },
    );
    const bar = await screen.findByRole('search', { name: 'Filter posts' });
    await user.type(within(bar).getByLabelText('Coin'), '$eth{Enter}');
    await waitFor(() =>
      expect(feed.mock.calls.at(-1)?.[0]).toMatchObject({ coin: 'ETH' }),
    );
    await user.selectOptions(within(bar).getByLabelText('Market'), 'futures');
    await waitFor(() =>
      expect(feed.mock.calls.at(-1)?.[0]).toMatchObject({
        coin: 'ETH',
        market: 'futures',
        page: 1,
      }),
    );
    expect(screen.getByRole('status', { name: 'search' }).textContent).toBe(
      '?coin=ETH&market=futures',
    );
    expect(screen.getByRole('button', { name: /\$ETH/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Futures/ })).toBeTruthy();
    expect(
      await screen.findByText('No posts match these filters.'),
    ).toBeTruthy();

    // Removing the coin chip empties the field too.
    await user.click(screen.getByRole('button', { name: /\$ETH/ }));
    await waitFor(() =>
      expect(
        (within(bar).getByLabelText('Coin') as HTMLInputElement).value,
      ).toBe(''),
    );
    expect(feed.mock.calls.at(-1)?.[0]).not.toHaveProperty('coin');
  });

  it('shows the coin and market of the address in the fields', async () => {
    await renderRoutes(
      [page('/community', <CommunityPage />)],
      '/community?coin=btc&market=spot',
      trader(),
      { community: community({}) },
    );
    const bar = await screen.findByRole('search', { name: 'Filter posts' });
    expect((within(bar).getByLabelText('Coin') as HTMLInputElement).value).toBe(
      'BTC',
    );
    expect(
      (within(bar).getByLabelText('Market') as HTMLSelectElement).value,
    ).toBe('spot');
  });
});

describe('expanding the Post dialog keeps the draft', () => {
  beforeAll(() => {
    URL.createObjectURL ??= () => 'blob:preview';
    URL.revokeObjectURL ??= () => undefined;
  });

  async function openDialog(over: Partial<CommunityService>) {
    const user = userEvent.setup();
    const create = vi.fn(async (draft: PostDraft) => ({
      ...POST,
      title: draft.title,
      content: draft.content,
      media: [],
      mine: true,
    }));
    const view = await renderRoutes(
      [
        page('/community', <CommunityPage />),
        page('/community/new', <PostEditorPage />),
        page('/community/:postId', <p>Post page</p>),
      ],
      '/community',
      trader(),
      { community: community({ create, ...over }) },
    );
    await user.click(await screen.findByRole('button', { name: 'New post' }));
    const dialog = screen.getByRole('dialog', { name: 'Post' });
    await user.type(within(dialog).getByLabelText('Title'), 'BTC weekly view');
    await user.type(
      within(dialog).getByLabelText('Content'),
      'Watching $btc and $ETH this week',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Bearish' }));
    return { user, create, dialog, view };
  }

  it('hands the title, text, stance, coins and uploaded images to the full editor', async () => {
    const { user, create, dialog, view } = await openDialog({
      upload: async () => ({ publicId: 'posts/chart-1', kind: 'IMAGE' }),
    });
    const input = view.container.ownerDocument.querySelector<HTMLInputElement>(
      'dialog input[type=file]',
    );
    if (!input) throw new Error('no file input');
    await user.upload(
      input,
      new File(['x'], 'chart.png', { type: 'image/png' }),
    );
    await user.click(
      within(dialog).getByRole('button', { name: 'Open the full editor' }),
    );
    expect(
      await screen.findByRole('heading', { name: 'New post' }),
    ).toBeTruthy();
    expect(screen.queryByRole('dialog', { name: 'Post' })).toBeNull();
    expect((screen.getByLabelText(/^Title/) as HTMLInputElement).value).toBe(
      'BTC weekly view',
    );
    expect(screen.getByRole('button', { name: 'Remove BTC' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Remove ETH' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Publish' }));
    expect(create).toHaveBeenCalledWith({
      title: 'BTC weekly view',
      content: 'Watching $btc and $ETH this week',
      market: null,
      coins: ['BTC', 'ETH'],
      media: [{ publicId: 'posts/chart-1', kind: 'IMAGE' }],
      sentiment: 'BEARISH',
    });
    expect(await screen.findByText('Post page')).toBeTruthy();
  });

  it('warns once before dropping an image still uploading', async () => {
    const { user, dialog, view } = await openDialog({
      upload: () => new Promise(() => undefined),
    });
    const input = view.container.ownerDocument.querySelector<HTMLInputElement>(
      'dialog input[type=file]',
    );
    if (!input) throw new Error('no file input');
    await user.upload(
      input,
      new File(['x'], 'chart.png', { type: 'image/png' }),
    );
    const expand = within(dialog).getByRole('button', {
      name: 'Open the full editor',
    });
    await user.click(expand);
    expect(within(dialog).getByRole('alert').textContent).toMatch(
      /will not move to the full editor/,
    );
    expect(screen.queryByRole('heading', { name: 'New post' })).toBeNull();
    await user.click(expand);
    expect(
      await screen.findByRole('heading', { name: 'New post' }),
    ).toBeTruthy();
  });
});

describe('video in the Post dialog', () => {
  beforeAll(() => {
    URL.createObjectURL ??= () => 'blob:preview';
    URL.revokeObjectURL ??= () => undefined;
  });
  const withPlan = (session: Session) =>
    fakeAuth({ restoreSession: async () => session });
  const free: Session = {
    ...testTrader,
    entitlements: { tier: 'FREE', features: [], limits: {} },
  };
  const pro: Session = {
    ...testTrader,
    entitlements: { tier: 'PRO', features: ['VIDEO_POST'], limits: {} },
  };

  async function open(session: Session, over: Partial<CommunityService>) {
    const user = userEvent.setup();
    const view = await renderRoutes(
      [page('/community', <CommunityPage />)],
      '/community',
      withPlan(session),
      { community: community(over) },
    );
    await user.click(await screen.findByRole('button', { name: 'New post' }));
    return { user, view, dialog: screen.getByRole('dialog', { name: 'Post' }) };
  }

  it('is locked on the Free plan', async () => {
    const upload = vi.fn();
    const { user, dialog } = await open(free, { upload });
    const locked = within(dialog).getByRole('button', {
      name: 'Add video — Video posts need a paid plan.',
    });
    expect(locked.getAttribute('aria-disabled')).toBe('true');
    await user.click(locked);
    expect(within(dialog).getByRole('alert').textContent).toBe(
      'Video posts need a paid plan.',
    );
    expect(upload).not.toHaveBeenCalled();
  });

  it('uploads one video on PRO and publishes it, with images then barred', async () => {
    const upload = vi.fn(async () => ({
      publicId: 'posts/clip-1',
      kind: 'VIDEO' as const,
    }));
    const create = vi.fn(async (draft: PostDraft) => ({
      ...POST,
      title: draft.title,
      content: draft.content,
      media: [],
      mine: true,
    }));
    const { user, view, dialog } = await open(pro, { upload, create });
    const input = view.container.ownerDocument.querySelector<HTMLInputElement>(
      'dialog input[accept^="video"]',
    );
    if (!input) throw new Error('no video input');
    await user.click(within(dialog).getByRole('button', { name: 'Add video' }));
    await user.upload(
      input,
      new File(['v'], 'clip.mp4', { type: 'video/mp4' }),
    );
    expect(upload).toHaveBeenCalledWith(
      expect.any(File),
      'VIDEO',
      expect.any(Function),
      expect.any(AbortSignal),
    );
    expect(
      (
        within(dialog).getByRole('button', {
          name: 'Add images',
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
    await user.type(within(dialog).getByLabelText('Title'), 'ETH clip view');
    await user.type(within(dialog).getByLabelText('Content'), 'Watch this');
    await user.click(within(dialog).getByRole('button', { name: 'Post' }));
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        media: [{ publicId: 'posts/clip-1', kind: 'VIDEO' }],
      }),
    );
  });
});
