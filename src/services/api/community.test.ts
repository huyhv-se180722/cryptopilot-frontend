import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  checkFile,
  createHttpCommunityService,
  createPendingCommunityService,
  fileFormat,
  sizeLimit,
} from './community';
import {
  decodeComment,
  decodeInfluencers,
  decodePostDetail,
  decodePostPage,
  decodeSharedPlan,
  decodeUploadForm,
  encodePostDraft,
} from './community-dto';
import { ServiceError } from './errors';
import { createHttpClient } from './http-client';
import { messageText } from '../../i18n/messages';
import { resolveCopy } from '../../i18n/copy';

/** Shapes of the backend community branch @ d43b90c. */
const AUTHOR = {
  userId: '0199b000-0000-7000-8000-000000000001',
  displayName: 'Lan Pham',
  avatarUrl: null,
};
const IMAGE = {
  publicId: 'cryptopilot/posts/u1/a1',
  mediaType: 'IMAGE',
  url: 'https://res.example.test/a1.jpg',
  thumbnailUrl: null,
  width: 1200,
  height: 800,
  durationSeconds: null,
};
const SUMMARY = {
  id: '0199b100-0000-7000-8000-000000000001',
  author: AUTHOR,
  title: 'BTC holds the weekly support',
  excerpt: 'Price came back to the level twice…',
  postType: 'TEXT',
  marketType: 'SPOT',
  official: false,
  officialCategory: null,
  status: 'PUBLISHED',
  coins: ['BTC'],
  cover: IMAGE,
  likeCount: 4,
  commentCount: 2,
  likedByMe: false,
  savedByMe: true,
  createdAt: '2026-10-21T08:00:00Z',
  updatedAt: '2026-10-21T08:00:00Z',
};
const BASE = Object.fromEntries(
  Object.entries(SUMMARY).filter(
    ([key]) => key !== 'excerpt' && key !== 'cover',
  ),
);
const DETAIL = {
  ...BASE,
  content: 'Price came back to the level twice this week.',
  media: [IMAGE],
  mine: true,
};
const REPLY = {
  id: '0199b200-0000-7000-8000-000000000002',
  postId: SUMMARY.id,
  parentCommentId: '0199b200-0000-7000-8000-000000000001',
  author: AUTHOR,
  content: 'Agreed.',
  deleted: false,
  likeCount: 0,
  likedByMe: false,
  mine: false,
  createdAt: '2026-10-21T09:00:00Z',
  updatedAt: '2026-10-21T09:00:00Z',
  replies: [],
};
const DELETED = {
  ...REPLY,
  id: '0199b200-0000-7000-8000-000000000001',
  parentCommentId: null,
  author: null,
  content: null,
  deleted: true,
  replies: [REPLY],
};
const FORM = {
  uploadUrl: 'https://upload.example.test/v1_1/demo/image/upload',
  apiKey: 'key-1',
  timestamp: 1_761_000_000,
  signature: 'sig-1',
  publicId: 'cryptopilot/posts/u1/new',
  allowedFormats: ['jpg', 'png', 'webp'],
  overwrite: false,
  mediaType: 'IMAGE',
  maxBytes: 5 * 1024 * 1024,
  maxDurationSeconds: null,
};

describe('community decoders', () => {
  it('decodes a feed page with its cover and market', () => {
    const page = decodePostPage({
      items: [SUMMARY],
      page: 1,
      pageSize: 20,
      total: 1,
    });
    expect(page.items[0]).toMatchObject({
      market: 'spot',
      cover: { kind: 'IMAGE', publicId: IMAGE.publicId },
      savedByMe: true,
    });
  });

  it('decodes the stance, votes, views and author standing (D-99)', () => {
    const post = decodePostDetail({
      ...DETAIL,
      sentiment: 'BULLISH',
      viewCount: 1200,
      bullishCount: 3,
      bearishCount: 1,
      myVote: 'BEARISH',
      authorStanding: {
        influenceScore: 105.73,
        followers: 12,
        followedByMe: true,
      },
    });
    expect(post).toMatchObject({
      sentiment: 'BULLISH',
      viewCount: 1200,
      bullishCount: 3,
      bearishCount: 1,
      myVote: 'BEARISH',
      authorStanding: { influenceScore: 105.73, followedByMe: true },
    });
    // A backend before D-99 sends none of them.
    expect(decodePostDetail(DETAIL)).toMatchObject({
      sentiment: null,
      viewCount: 0,
      myVote: null,
      authorStanding: { influenceScore: 0, followedByMe: false },
    });
    expect(() =>
      decodePostDetail({ ...DETAIL, sentiment: 'SIDEWAYS' }),
    ).toThrow();
  });

  it('decodes Top Influencers', () => {
    const [first] = decodeInfluencers([
      {
        userId: 'u1',
        displayName: 'CZ',
        avatarUrl: null,
        influenceScore: 794.1,
        depthScore: 12.5,
        followers: 40,
        bullishPosts: 2,
        bearishPosts: 0,
        followedByMe: false,
        me: false,
      },
    ]);
    expect(first).toMatchObject({ displayName: 'CZ', influenceScore: 794.1 });
    expect(() =>
      decodeInfluencers([{ userId: 'u1', influenceScore: -1 }]),
    ).toThrow();
  });

  it('decodes a post with its media and ownership', () => {
    const post = decodePostDetail(DETAIL);
    expect(post.mine).toBe(true);
    expect(post.media).toHaveLength(1);
    expect(() => decodePostDetail({ ...DETAIL, status: 'GONE' })).toThrow();
  });

  it('keeps a deleted comment without text or author while it has replies', () => {
    const comment = decodeComment(DELETED);
    expect(comment).toMatchObject({
      deleted: true,
      author: null,
      content: null,
    });
    expect(comment.replies[0]?.content).toBe('Agreed.');
  });

  it('refuses an upload form that is not https', () => {
    expect(decodeUploadForm(FORM).allowedFormats).toEqual([
      'jpg',
      'png',
      'webp',
    ]);
    expect(() =>
      decodeUploadForm({ ...FORM, uploadUrl: 'http://upload.example.test/x' }),
    ).toThrow();
  });

  it('refuses an upload form without its signed overwrite field', () => {
    expect(decodeUploadForm(FORM).overwrite).toBe(false);
    expect(() => decodeUploadForm({ ...FORM, overwrite: undefined })).toThrow();
  });

  it('encodes a draft as PostRequest', () => {
    expect(
      encodePostDraft({
        title: 'Title here',
        content: 'Body',
        market: 'futures',
        coins: ['BTC', 'ETH'],
        media: [{ publicId: 'k1', kind: 'IMAGE' }],
      }),
    ).toEqual({
      title: 'Title here',
      content: 'Body',
      marketType: 'FUTURES',
      coins: ['BTC', 'ETH'],
      media: [{ publicId: 'k1', mediaType: 'IMAGE' }],
      sentiment: null,
    });
    expect(
      encodePostDraft({
        title: 'Title here',
        content: 'Body',
        market: null,
        coins: [],
        media: [],
        sentiment: 'BEARISH',
      }).sentiment,
    ).toBe('BEARISH');
  });

  it('D-165 sends planId only when a plan is shared', () => {
    const draft = {
      title: 'Title here',
      content: 'Body',
      market: null,
      coins: [],
      media: [],
    };
    expect(encodePostDraft(draft)).not.toHaveProperty('planId');
    expect(encodePostDraft({ ...draft, planId: 'p-1' }).planId).toBe('p-1');
  });

  it('D-165 decodes a shared plan and its outcome, and no plan as null', () => {
    const plan = {
      planId: '0199a2c4-0000-7000-8000-00000000a1b2',
      symbol: 'BTCUSDT',
      market: 'FUTURES',
      direction: 'SHORT',
      entryType: 'LIMIT',
      entryPrice: '62000.000000000000',
      stopLoss: '63000.000000000000',
      takeProfit: '59000.000000000000',
      invalidationPrice: null,
      riskPercent: '1.000000',
      leverage: 5,
      marginMode: 'ISOLATED',
      analysisTimeframe: '4h',
      setupScoreAtPlan: '72.00',
      setupScorePreset: 'SWING v1',
      riskRewardRatio: '3.00000000',
      netRiskReward: '2.71000000',
      statusAtShare: 'ACTIVE',
      activatedAt: '2026-12-01T03:00:00Z',
      sharedAt: '2026-12-01T04:00:00Z',
      outcome: {
        state: 'CLOSED',
        closeReason: 'TAKE_PROFIT',
        realizedR: '1.90',
        stopWidened: false,
        levelsChanged: true,
        sharedWhen: 'WHILE_OPEN',
        filledAt: '2026-12-01T05:00:00Z',
        closedAt: '2026-12-02T05:00:00Z',
      },
    };
    expect(decodeSharedPlan(plan)).toMatchObject({
      market: 'futures',
      leverage: 5,
      netRiskReward: '2.71000000',
      outcome: { state: 'CLOSED', realizedR: '1.90', levelsChanged: true },
    });
    expect(decodeSharedPlan(null)).toBeNull();
    expect(
      decodePostPage({ items: [SUMMARY], page: 1, pageSize: 20, total: 1 })
        .items[0]?.plan,
    ).toBeNull();
    expect(() =>
      decodeSharedPlan({ ...plan, outcome: { ...plan.outcome, state: 'WON' } }),
    ).toThrow();
  });
});

describe('media checks before an upload (BR-44)', () => {
  const form = decodeUploadForm(FORM);

  it('names formats as the storage does', () => {
    expect(fileFormat({ name: 'a.JPEG', type: '' })).toBe('jpg');
    expect(fileFormat({ name: 'a.bin', type: 'image/png' })).toBe('png');
    expect(sizeLimit(5 * 1024 * 1024)).toBe('5 MB');
    expect(sizeLimit(1536 * 1024)).toBe('1.5 MB');
  });

  it('refuses a wrong format, an empty or a too large file with MSG32', () => {
    const refusal = (file: { name: string; type: string; size: number }) => {
      try {
        checkFile(file, form, null);
      } catch (error) {
        return error instanceof ServiceError ? error.problem : undefined;
      }
      return null;
    };
    expect(
      refusal({ name: 'a.gif', type: 'image/gif', size: 10 }),
    ).toMatchObject({
      code: 'MEDIA_INVALID',
      messageCode: 'MSG32',
      messageArgs: ['5 MB'],
    });
    expect(refusal({ name: 'a.png', type: 'image/png', size: 0 })).toBeTruthy();
    expect(
      refusal({ name: 'a.png', type: 'image/png', size: form.maxBytes + 1 }),
    ).toBeTruthy();
    expect(refusal({ name: 'a.png', type: 'image/png', size: 10 })).toBeNull();
  });

  it('refuses a video longer than its form allows', () => {
    const video = decodeUploadForm({
      ...FORM,
      mediaType: 'VIDEO',
      allowedFormats: ['mp4', 'webm'],
      maxDurationSeconds: 300,
    });
    const file = { name: 'v.mp4', type: 'video/mp4', size: 10 };
    expect(() => checkFile(file, video, 301)).toThrow(ServiceError);
    expect(() => checkFile(file, video, 300)).not.toThrow();
    expect(() => checkFile(file, video, null)).not.toThrow();
  });

  // R1-07 (TC_PST_018): MSG32 names the limit the file broke. Matrix:
  // {too large, too long, both} × video form of 100 MB and 300 s.
  it('names the size or the length a video broke in MSG32', () => {
    const video = decodeUploadForm({
      ...FORM,
      mediaType: 'VIDEO',
      allowedFormats: ['mp4', 'webm'],
      maxBytes: 100 * 1024 * 1024,
      maxDurationSeconds: 300,
    });
    const argsOf = (size: number, seconds: number) => {
      try {
        checkFile({ name: 'v.mp4', type: 'video/mp4', size }, video, seconds);
        return null;
      } catch (error) {
        return (error as ServiceError).problem?.messageArgs ?? null;
      }
    };
    expect(argsOf(video.maxBytes + 1, 10)).toEqual(['100 MB']);
    expect(argsOf(10, 310)).toEqual(['300 seconds']);
    // Both broken: the size is checked first, as the backend does.
    expect(argsOf(video.maxBytes + 1, 310)).toEqual(['100 MB']);
    expect(argsOf(10, 300)).toBeNull();
    expect(messageText(resolveCopy('en'), 'MSG32', ['300 seconds'])).toBe(
      'File type or size is not supported (maximum 300 seconds).',
    );
  });
});

function setup(reply: unknown, status = 200) {
  const calls: { url: URL; method: string; body: unknown }[] = [];
  const http = createHttpClient({
    baseUrl: 'https://api.example.test/api/v1',
    fetcher: vi.fn<typeof fetch>(async (input, init = {}) => {
      calls.push({
        url: new URL(String(input)),
        method: init.method ?? 'GET',
        body: init.body ? JSON.parse(String(init.body)) : undefined,
      });
      return status === 204
        ? new Response(null, { status })
        : new Response(JSON.stringify(reply), { status });
    }),
    session: { accessToken: () => null, refresh: async () => 'ended' },
  });
  return { community: createHttpCommunityService(http), calls };
}

describe('HTTP community adapter', () => {
  it('reads a feed tab with its filters, leaving out the empty ones', async () => {
    const { community, calls } = setup({
      items: [],
      page: 2,
      pageSize: 20,
      total: 0,
    });
    await community.feed({
      tab: 'MOST_LIKED',
      coin: 'BTC',
      market: 'spot',
      q: '',
      page: 2,
      pageSize: 20,
    });
    expect(calls[0]?.url.pathname).toBe('/api/v1/posts');
    expect(Object.fromEntries(calls[0]?.url.searchParams ?? [])).toEqual({
      tab: 'MOST_LIKED',
      coin: 'BTC',
      market: 'SPOT',
      page: '2',
      pageSize: '20',
    });
  });

  it('D-165: asks only the posts sharing a plan for a member Plans tab', async () => {
    const { community, calls } = setup({
      items: [],
      page: 1,
      pageSize: 10,
      total: 0,
    });
    await community.feed({
      tab: 'LATEST',
      author: 'm1',
      withPlan: true,
      page: 1,
      pageSize: 10,
    });
    expect(calls[0]?.url.searchParams.get('withPlan')).toBe('true');
    expect(calls[0]?.url.searchParams.get('author')).toBe('m1');
  });

  it('T-166: asks the own post sharing one plan with tab MINE and planId', async () => {
    const { community, calls } = setup({
      items: [],
      page: 1,
      pageSize: 1,
      total: 0,
    });
    await community.feed({ tab: 'MINE', planId: 'p-1', page: 1, pageSize: 1 });
    expect(Object.fromEntries(calls[0]?.url.searchParams ?? [])).toEqual({
      tab: 'MINE',
      planId: 'p-1',
      page: '1',
      pageSize: '1',
    });
  });

  it('D-171: reads a member record of shared plans', async () => {
    const { community, calls } = setup({
      shared: 3,
      waiting: 0,
      open: 1,
      closed: 2,
      takeProfit: 1,
      stopLoss: 1,
      otherCloses: 0,
      notFilled: 0,
      closedWithR: 2,
      averageRealizedR: '0.50',
      sharedAfterClose: 1,
    });
    expect(await community.planRecord('m1')).toMatchObject({
      shared: 3,
      averageRealizedR: '0.50',
      sharedAfterClose: 1,
    });
    expect(calls[0]?.url.pathname).toBe(
      '/api/v1/community/members/m1/plan-record',
    );
  });

  it('D-171: refuses a record with a negative count', async () => {
    const { community } = setup({
      shared: -1,
      waiting: 0,
      open: 0,
      closed: 0,
      takeProfit: 0,
      stopLoss: 0,
      otherCloses: 0,
      notFilled: 0,
      closedWithR: 0,
      averageRealizedR: null,
      sharedAfterClose: 0,
    });
    await expect(community.planRecord('m1')).rejects.toThrow();
  });

  it('likes and saves posts and likes comments as toggles (BR-45)', async () => {
    const { community, calls } = setup({ active: true, count: 5 });
    await community.react({ kind: 'post', id: 'p1', action: 'save' }, true);
    await community.react({ kind: 'comment', id: 'c1', action: 'like' }, false);
    expect(calls.map((c) => c.method + ' ' + c.url.pathname)).toEqual([
      'POST /api/v1/posts/p1/save',
      'DELETE /api/v1/comments/c1/like',
    ]);
  });

  it('votes, follows, blocks and reads the rankings with the D-99 paths', async () => {
    const votes = setup({
      myVote: 'BULLISH',
      bullishCount: 2,
      bearishCount: 0,
    });
    expect(await votes.community.vote('p1', 'BULLISH')).toEqual({
      myVote: 'BULLISH',
      bullishCount: 2,
      bearishCount: 0,
    });
    await votes.community.vote('p1', null);
    expect(votes.calls[0]).toMatchObject({
      method: 'PUT',
      body: { sentiment: 'BULLISH' },
    });
    expect(votes.calls[1]?.method).toBe('DELETE');
    expect(votes.calls[1]?.url.pathname).toBe('/api/v1/posts/p1/vote');

    const relations = setup({ active: true, count: 3 });
    await relations.community.follow('u1', true);
    await relations.community.block('u1', false);
    expect(relations.calls.map((c) => c.method + ' ' + c.url.pathname)).toEqual(
      [
        'POST /api/v1/community/members/u1/follow',
        'DELETE /api/v1/community/members/u1/block',
      ],
    );

    const ranks = setup([]);
    await ranks.community.influencers('DEPTH', 8);
    await ranks.community.trendingCoins(20);
    expect(ranks.calls[0]?.url.pathname).toBe('/api/v1/community/influencers');
    expect(Object.fromEntries(ranks.calls[0]?.url.searchParams ?? [])).toEqual({
      rank: 'DEPTH',
      limit: '8',
    });
    expect(ranks.calls[1]?.url.pathname).toBe('/api/v1/posts/trending-coins');
  });

  it('comments, replies and reports with the backend bodies', async () => {
    const { community, calls } = setup(REPLY, 201);
    await community.comment('p1', 'Agreed.', 'c1');
    expect(calls[0]).toMatchObject({
      method: 'POST',
      body: { content: 'Agreed.', parentCommentId: 'c1' },
    });
    await community.report('p1', { reason: 'OTHER', description: 'Fake' });
    expect(calls[1]?.url.pathname).toBe('/api/v1/posts/p1/reports');
    expect(calls[1]?.body).toEqual({ reason: 'OTHER', description: 'Fake' });
  });

  it('keeps the code of a repeated report (Q-66)', async () => {
    const { community } = setup(
      {
        status: 409,
        code: 'POST_ALREADY_REPORTED',
        messageCode: 'MSG34',
        messageArgs: [],
      },
      409,
    );
    const error = await community
      .report('p1', { reason: 'SPAM', description: null })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ServiceError);
    expect((error as ServiceError).problem?.code).toBe('POST_ALREADY_REPORTED');
  });

  it('reads a member page and a coin discussion', async () => {
    const member = setup({
      userId: AUTHOR.userId,
      displayName: 'Lan Pham',
      avatarUrl: null,
      joinedAt: '2026-09-01T00:00:00Z',
      posts: 3,
      likesReceived: 10,
      me: false,
    });
    await member.community.member(AUTHOR.userId);
    expect(member.calls[0]?.url.pathname).toBe(
      '/api/v1/community/members/' + AUTHOR.userId,
    );
    const coin = setup({
      symbol: 'BTC',
      name: 'Bitcoin',
      postsLastDay: 1,
      postsLastWeek: 4,
      totalPosts: 9,
      lastPostAt: null,
    });
    expect((await coin.community.coinDiscussion('BTC')).postsLastWeek).toBe(4);
    expect(coin.calls[0]?.url.pathname).toBe(
      '/api/v1/posts/coins/BTC/discussion',
    );
  });

  it('reads what a member page shows besides the posts (D-99)', async () => {
    const member = setup({
      userId: AUTHOR.userId,
      displayName: 'Lan Pham',
      avatarUrl: null,
      joinedAt: '2026-09-01T00:00:00Z',
      posts: 3,
      likesReceived: 10,
      me: false,
      bio: 'Swing trader',
      websiteUrl: 'javascript:alert(1)',
      bannerUrl: 'https://img.example/b.png',
      influenceScore: 146.67,
      depthScore: 0,
    });
    expect(await member.community.member(AUTHOR.userId)).toMatchObject({
      bio: 'Swing trader',
      // A link that is not https is never shown as a link.
      websiteUrl: null,
      bannerUrl: 'https://img.example/b.png',
      influenceScore: 146.67,
      depthScore: 0,
    });

    const mentions = setup([
      {
        symbol: 'BTC',
        name: 'Bitcoin',
        posts: 3,
        sharePercent: 75,
        bullishPosts: 1,
        bearishPosts: 1,
        lastPostAt: '2026-11-01T00:00:00Z',
      },
    ]);
    expect(await mentions.community.tokenMentions(AUTHOR.userId, 10)).toEqual([
      expect.objectContaining({ symbol: 'BTC', sharePercent: 75 }),
    ]);
    expect(mentions.calls[0]?.url.pathname).toBe(
      '/api/v1/community/members/' + AUTHOR.userId + '/token-mentions',
    );
    expect(mentions.calls[0]?.url.search).toBe('?limit=10');

    const comments = setup({
      items: [
        {
          commentId: 'c1',
          postId: 'p1',
          reply: true,
          content: 'Agreed',
          likes: 2,
          createdAt: '2026-11-01T00:00:00Z',
          postTitle: 'BTC breakout',
          postExcerpt: 'Watching the range',
        },
      ],
      page: 2,
      pageSize: 10,
      total: 11,
    });
    const page = await comments.community.memberComments(AUTHOR.userId, 2, 10);
    expect(page.items[0]).toMatchObject({
      reply: true,
      postTitle: 'BTC breakout',
    });
    expect(comments.calls[0]?.url.pathname).toBe(
      '/api/v1/community/members/' + AUTHOR.userId + '/comments',
    );
    expect(comments.calls[0]?.url.search).toBe('?page=2&pageSize=10');

    const reactions = setup({ items: [], page: 1, pageSize: 10, total: 0 });
    await reactions.community.memberReactions(AUTHOR.userId, 1, 10);
    expect(reactions.calls[0]?.url.pathname).toBe(
      '/api/v1/community/members/' + AUTHOR.userId + '/reactions',
    );
  });

  it('refuses member page answers outside the contract', async () => {
    const mentions = setup([{ symbol: 'BTC', name: 'Bitcoin', posts: -1 }]);
    await expect(
      mentions.community.tokenMentions(AUTHOR.userId, 10),
    ).rejects.toBeDefined();
  });
});

describe('upload to the media storage (D-98)', () => {
  afterEach(() => vi.unstubAllGlobals());

  function stubStorage(status: number) {
    const sent: { url: string; fields: Record<string, string> }[] = [];
    class FakeRequest {
      upload: { onprogress: ((e: ProgressEvent) => void) | null } = {
        onprogress: null,
      };
      status = 0;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      onabort: (() => void) | null = null;
      private url = '';
      open(_method: string, url: string) {
        this.url = url;
      }
      abort() {
        this.onabort?.();
      }
      send(body: FormData) {
        const fields: Record<string, string> = {};
        body.forEach((value, key) => {
          if (typeof value === 'string') fields[key] = value;
        });
        sent.push({ url: this.url, fields });
        this.upload.onprogress?.({
          lengthComputable: true,
          loaded: 1,
          total: 2,
        } as ProgressEvent);
        this.status = status;
        this.onload?.();
      }
    }
    vi.stubGlobal('XMLHttpRequest', FakeRequest);
    return sent;
  }

  it('signs, sends the signed fields and returns the key', async () => {
    const sent = stubStorage(200);
    const { community, calls } = setup(FORM);
    const progress: number[] = [];
    const file = new File(['x'], 'chart.png', { type: 'image/png' });
    const ref = await community.upload(file, 'IMAGE', (p) => progress.push(p));
    expect(calls[0]).toMatchObject({
      method: 'POST',
      body: { mediaType: 'IMAGE' },
    });
    expect(sent[0]).toEqual({
      url: FORM.uploadUrl,
      fields: {
        api_key: 'key-1',
        timestamp: String(FORM.timestamp),
        signature: 'sig-1',
        public_id: FORM.publicId,
        allowed_formats: 'jpg,png,webp',
        overwrite: 'false',
      },
    });
    expect(progress).toEqual([0.5, 1]);
    expect(ref).toEqual({ publicId: FORM.publicId, kind: 'IMAGE' });
  });

  it('turns a storage refusal into MSG32 and never uploads a bad file', async () => {
    const sent = stubStorage(400);
    const { community } = setup(FORM);
    const ok = new File(['x'], 'chart.png', { type: 'image/png' });
    await expect(community.upload(ok, 'IMAGE')).rejects.toMatchObject({
      problem: { messageCode: 'MSG32' },
    });
    const gif = new File(['x'], 'a.gif', { type: 'image/gif' });
    await expect(community.upload(gif, 'IMAGE')).rejects.toBeInstanceOf(
      ServiceError,
    );
    expect(sent).toHaveLength(1);
  });
});

describe('pending community adapter', () => {
  it('answers NOT_CONFIGURED while no API is configured', async () => {
    await expect(
      createPendingCommunityService().feed({
        tab: 'LATEST',
        page: 1,
        pageSize: 20,
      }),
    ).rejects.toMatchObject({ code: 'NOT_CONFIGURED' });
  });
});
