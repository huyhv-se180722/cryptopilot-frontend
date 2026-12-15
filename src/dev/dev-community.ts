import type {
  AnnouncementService,
  CommunityService,
  ModerationService,
} from '../services/api/contracts';
import { checkFile } from '../services/api/community';
import type { UploadForm } from '../services/api/community-dto';
import { ServiceError } from '../services/api/errors';
import type {
  CommentPage,
  FeedQuery,
  MarketType,
  OfficialCategory,
  PostAuthor,
  PostComment,
  PostDetail,
  PostDraft,
  PostMedia,
  PostMediaKind,
  PostSentiment,
  PostSummary,
  ReportReason,
  ReportStatus,
  Session,
} from '../types/domain';
import { devPairs } from './fixtures/market';
import {
  DEV_ADMIN_AUTHOR,
  devFollowSeeds,
  devCommentSeeds,
  devMembers,
  devPostSeeds,
  devReportSeeds,
} from './fixtures/community';

/**
 * DEVELOPMENT ONLY. In-memory community with the backend's answers: the
 * feed tabs (official posts only in the pinned list, MOST_LIKED over 7
 * days, SAVED and MINE a Trader's own, MSG44 for a Guest), search of 2–100
 * characters (MSG15), the PostRequest checks (MSG01 per field, coins a
 * listed pair trades), BR-44 media (MSG32), `VIDEO_POST` (MSG29), one like
 * and one save per Trader (BR-45), one report per post and none on an own
 * post (BR-46: POST_ALREADY_REPORTED, POST_REPORT_OWN_POST), deleted
 * comments kept while they have replies, and MSG41 for what the caller may
 * not see. Uploads stay in the browser (object URLs). A reload restores
 * the fixture.
 */
function refuse(
  status: number,
  code: string,
  messageCode: string,
  fieldErrors: Readonly<Record<string, string>> = {},
  messageArgs: readonly string[] = [],
): never {
  throw new ServiceError(
    'Development community refusal.',
    'HTTP_ERROR',
    status,
    {
      status,
      code,
      messageCode,
      messageArgs,
      fieldErrors,
    },
  );
}
const notFound = () => refuse(404, 'RESOURCE_NOT_FOUND', 'MSG41');
const signInRequired = () => refuse(401, 'AUTHENTICATION_REQUIRED', 'MSG44');

const pause = (signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const timer = setTimeout(resolve, 200);
    signal?.addEventListener('abort', () => {
      clearTimeout(timer);
      reject(signal.reason);
    });
  });

const MINUTE = 60_000;
const ME = 'me';
const GUEST_SELF: PostAuthor = {
  userId: 'dev-member-me',
  displayName: 'Dev Trader (fixture)',
  avatarUrl: null,
};

interface StoredPost {
  id: string;
  authorId: string;
  title: string;
  content: string;
  market: MarketType | null;
  coins: string[];
  official: OfficialCategory | null;
  status: 'PUBLISHED' | 'HIDDEN' | 'DELETED';
  media: PostMedia[];
  createdAt: number;
  updatedAt: number;
  /** Set by the author's edits only; moderation moves updatedAt (OBS-5). */
  editedAt?: number;
  likes: Set<string>;
  saves: Set<string>;
  sentiment: PostSentiment | null;
  votes: Map<string, PostSentiment>;
  views: number;
}
interface StoredComment {
  id: string;
  postId: string;
  parentId: string | null;
  authorId: string;
  content: string;
  deleted: boolean;
  createdAt: number;
  updatedAt: number;
  editedAt?: number;
  likes: Set<string>;
  /** Hidden or removed by a moderator (D-125): gone for every reader. */
  moderated?: 'HIDDEN' | 'DELETED';
}

const IMAGE_FORM: UploadForm = {
  uploadUrl: 'https://upload.invalid/dev',
  apiKey: 'dev',
  timestamp: 0,
  signature: 'dev',
  publicId: '',
  allowedFormats: ['jpg', 'png', 'webp'],
  overwrite: false,
  kind: 'IMAGE',
  maxBytes: 5 * 1024 * 1024,
  maxDurationSeconds: null,
};
const VIDEO_FORM: UploadForm = {
  ...IMAGE_FORM,
  allowedFormats: ['mp4', 'webm'],
  kind: 'VIDEO',
  maxBytes: 100 * 1024 * 1024,
  maxDurationSeconds: 300,
};
const MAX_IMAGES = 4;

export function createDevelopmentCommunity(
  session: () => Promise<Session | null>,
): {
  community: CommunityService;
  moderation: ModerationService;
  announcements: AnnouncementService;
} {
  const built = Date.now();
  const posts = new Map<string, StoredPost>(
    devPostSeeds.map((seed) => [
      seed.id,
      {
        id: seed.id,
        authorId: seed.authorId,
        title: seed.title,
        content: seed.content,
        market: seed.market,
        coins: [...seed.coins],
        official: seed.official ?? null,
        status: seed.hidden ? 'HIDDEN' : 'PUBLISHED',
        media: (seed.media ?? []).map((m, i) => ({
          ...m,
          publicId: seed.id + '/media-' + String(i),
        })),
        createdAt: built - seed.minutesAgo * MINUTE,
        updatedAt: built - seed.minutesAgo * MINUTE,
        likes: new Set(seed.likedBy),
        saves: new Set(seed.savedByMe ? [ME] : []),
        sentiment: seed.sentiment ?? null,
        votes: new Map(
          (seed.votes ?? []).map(
            (vote, i) => ['dev-voter-' + String(i), vote] as const,
          ),
        ),
        views: seed.views ?? seed.likedBy.length * 9,
      },
    ]),
  );
  /** "source>target" pairs: who follows and who blocks whom (D-99). */
  const follows = new Set<string>(devFollowSeeds);
  const blocks = new Set<string>();
  const relation = (source: string, target: string) => source + '>' + target;
  const comments = new Map<string, StoredComment>(
    devCommentSeeds.map((seed) => [
      seed.id,
      {
        id: seed.id,
        postId: seed.postId,
        parentId: seed.parentId,
        authorId: seed.authorId,
        content: seed.content,
        deleted: seed.deleted ?? false,
        createdAt: built - seed.minutesAgo * MINUTE,
        updatedAt: built - seed.minutesAgo * MINUTE,
        likes: new Set(seed.likedBy),
      },
    ]),
  );
  interface StoredReport {
    id: string;
    postId: string;
    reporterId: string;
    reason: ReportReason;
    description: string | null;
    status: ReportStatus;
    createdAt: number;
  }
  let reports: StoredReport[] = devReportSeeds.map((seed, index) => ({
    id: 'dev-report-' + String(index + 1),
    postId: seed.postId,
    reporterId: seed.reporterId,
    reason: seed.reason,
    description: seed.description ?? null,
    status: 'OPEN',
    createdAt: built - seed.hoursAgo * 60 * MINUTE,
  }));
  interface StoredCommentReport {
    id: string;
    commentId: string;
    reporterId: string;
    reason: ReportReason;
    description: string | null;
    reportedContent: string;
    status: ReportStatus;
    createdAt: number;
  }
  let commentReports: StoredCommentReport[] = [];
  const banned = new Set<string>();
  const uploads = new Map<string, PostMedia>();
  let sequence = 0;
  const nextId = (prefix: string) => `${prefix}-${String(++sequence)}`;

  /** 'me' when a Trader is signed in, null for a Guest. */
  async function caller(): Promise<{ key: string; session: Session } | null> {
    const current = await session();
    return current && current.user.role === 'Trader'
      ? { key: ME, session: current }
      : null;
  }
  async function trader() {
    return (await caller()) ?? signInRequired();
  }

  function authorOf(id: string, me: Session | null): PostAuthor {
    if (id === ME)
      return me
        ? {
            userId: me.user.id,
            displayName: me.user.displayName,
            avatarUrl: null,
          }
        : GUEST_SELF;
    if (id === DEV_ADMIN_AUTHOR.userId) return DEV_ADMIN_AUTHOR;
    const member = devMembers.find((m) => m.userId === id);
    return member
      ? {
          userId: member.userId,
          displayName: member.displayName,
          avatarUrl: member.avatarUrl,
        }
      : { userId: id, displayName: null, avatarUrl: null };
  }
  /** The stored author key of a member id as the client names it. */
  function authorKey(id: string, me: Session | null) {
    if (me && id === me.user.id) return ME;
    if (id === GUEST_SELF.userId) return ME;
    return id;
  }

  const visible = (post: StoredPost, key: string | null) =>
    post.status === 'PUBLISHED' ||
    (post.status === 'HIDDEN' && key !== null && post.authorId === key);
  const publishedComments = (postId: string) =>
    [...comments.values()].filter((c) => c.postId === postId && !c.deleted)
      .length;

  /** Influence of a member, the backend's formula over the fixture (D-99). */
  function standing(authorId: string, key: string | null) {
    const theirs = [...posts.values()].filter(
      (p) => p.authorId === authorId && p.status === 'PUBLISHED' && !p.official,
    );
    const followers = [...follows].filter((f) =>
      f.endsWith('>' + authorId),
    ).length;
    const likes = theirs.reduce((sum, p) => sum + p.likes.size, 0);
    const replies = [...comments.values()].filter(
      (c) =>
        !c.deleted &&
        c.authorId !== authorId &&
        theirs.some((p) => p.id === c.postId),
    ).length;
    const deep = theirs.filter(
      (p) => p.media.length > 0 || p.content.length >= 600,
    ).length;
    const round = (n: number) => Math.round(n * 100) / 100;
    const since = Date.now() - 30 * 1440 * MINUTE;
    return {
      followers,
      influenceScore: round(
        40 * Math.log1p(followers) +
          25 * Math.log1p(likes) +
          15 * Math.log1p(replies) +
          10 * Math.log1p(theirs.length),
      ),
      depthScore: round(
        50 * Math.log1p(deep) +
          20 * Math.log1p(likes) +
          10 * Math.log1p(replies),
      ),
      posts: theirs.length,
      bullishPosts: theirs.filter(
        (p) => p.sentiment === 'BULLISH' && p.createdAt >= since,
      ).length,
      bearishPosts: theirs.filter(
        (p) => p.sentiment === 'BEARISH' && p.createdAt >= since,
      ).length,
      followedByMe: key !== null && follows.has(relation(key, authorId)),
    };
  }
  const votesOf = (post: StoredPost, vote: PostSentiment) =>
    [...post.votes.values()].filter((v) => v === vote).length;
  const blockedEitherWay = (key: string | null, other: string) =>
    key !== null &&
    (blocks.has(relation(key, other)) || blocks.has(relation(other, key)));

  function base(post: StoredPost, key: string | null, me: Session | null) {
    const author = standing(post.authorId, key);
    return {
      id: post.id,
      author: authorOf(post.authorId, me),
      authorStanding: {
        influenceScore: author.influenceScore,
        followers: author.followers,
        followedByMe: author.followedByMe,
      },
      sentiment: post.sentiment,
      viewCount: post.views,
      bullishCount: votesOf(post, 'BULLISH'),
      bearishCount: votesOf(post, 'BEARISH'),
      myVote: key === null ? null : (post.votes.get(key) ?? null),
      title: post.title,
      postType: post.media.some((m) => m.kind === 'VIDEO')
        ? ('VIDEO' as const)
        : ('TEXT' as const),
      market: post.market,
      official: post.official !== null,
      officialCategory: post.official,
      status: post.status,
      coins: [...post.coins].sort(),
      likeCount: post.likes.size,
      commentCount: publishedComments(post.id),
      likedByMe: key !== null && post.likes.has(key),
      savedByMe: key !== null && post.saves.has(key),
      createdAt: new Date(post.createdAt).toISOString(),
      updatedAt: new Date(post.updatedAt).toISOString(),
      editedAt:
        post.editedAt === undefined
          ? null
          : new Date(post.editedAt).toISOString(),
      plan: null,
    };
  }
  function summary(
    post: StoredPost,
    key: string | null,
    me: Session | null,
  ): PostSummary {
    return {
      ...base(post, key, me),
      excerpt: post.content.slice(0, 300),
      cover: post.media[0] ?? null,
    };
  }
  function detail(
    post: StoredPost,
    key: string | null,
    me: Session | null,
  ): PostDetail {
    return {
      ...base(post, key, me),
      content: post.content,
      media: [...post.media],
      mine: key !== null && post.authorId === key,
    };
  }
  function page<T>(all: readonly T[], pageNo: number, pageSize: number) {
    if (pageNo < 1)
      refuse(400, 'VALIDATION_FAILED', 'MSG01', { page: 'MSG15' });
    if (pageSize < 1 || pageSize > 100)
      refuse(400, 'VALIDATION_FAILED', 'MSG01', { pageSize: 'MSG15' });
    const start = (pageNo - 1) * pageSize;
    return {
      items: all.slice(start, start + pageSize),
      page: pageNo,
      pageSize,
      total: all.length,
    };
  }

  function feedPosts(q: FeedQuery, key: string | null, me: Session | null) {
    const now = Date.now();
    let found = [...posts.values()];
    switch (q.tab) {
      case 'TRENDING': {
        const hot = (p: StoredPost) =>
          (p.likes.size * 3 +
            p.votes.size * 3 +
            publishedComments(p.id) * 4 +
            p.views * 0.5 +
            1) /
          Math.pow((now - p.createdAt) / (60 * MINUTE) + 2, 1.5);
        found = found.filter(
          (p) =>
            p.status === 'PUBLISHED' &&
            !p.official &&
            p.createdAt >= now - 7 * 24 * 60 * MINUTE,
        );
        found.sort((a, b) => hot(b) - hot(a) || b.createdAt - a.createdAt);
        break;
      }
      case 'FOLLOWING':
        found = found.filter(
          (p) =>
            p.status === 'PUBLISHED' &&
            !p.official &&
            key !== null &&
            follows.has(relation(key, p.authorId)),
        );
        found.sort((a, b) => b.createdAt - a.createdAt);
        break;
      case 'LATEST':
        found = found.filter((p) => p.status === 'PUBLISHED' && !p.official);
        found.sort((a, b) => b.createdAt - a.createdAt);
        break;
      case 'MOST_LIKED':
        found = found.filter(
          (p) =>
            p.status === 'PUBLISHED' &&
            !p.official &&
            p.createdAt >= now - 7 * 24 * 60 * MINUTE,
        );
        found.sort(
          (a, b) => b.likes.size - a.likes.size || b.createdAt - a.createdAt,
        );
        break;
      case 'SAVED':
        found = found.filter((p) => key && p.saves.has(key) && visible(p, key));
        break;
      case 'MINE':
        found = found.filter((p) => p.authorId === key && visible(p, key));
        found.sort((a, b) => b.createdAt - a.createdAt);
        break;
    }
    if (q.tab !== 'MINE')
      found = found.filter((p) => !blockedEitherWay(key, p.authorId));
    const coin = q.coin?.toUpperCase();
    if (coin) found = found.filter((p) => p.coins.includes(coin));
    if (q.market) found = found.filter((p) => p.market === q.market);
    if (q.author) {
      const author = authorKey(q.author, me);
      found = found.filter((p) => p.authorId === author);
    }
    if (q.q) {
      const text = q.q.toLowerCase();
      found = found.filter(
        (p) =>
          p.title.toLowerCase().includes(text) ||
          p.content.toLowerCase().includes(text),
      );
    }
    return found;
  }

  function listedCoins() {
    const coins = new Set<string>();
    for (const market of ['spot', 'futures'] as const)
      for (const pair of devPairs(market)) {
        if (pair.baseAsset) coins.add(pair.baseAsset);
        if (pair.quoteAsset) coins.add(pair.quoteAsset);
      }
    return coins;
  }

  function checkDraft(draft: PostDraft, me: Session, keep: PostMedia[]) {
    const errors: Record<string, string> = {};
    const title = draft.title.trim();
    const content = draft.content.trim();
    if (title.length < 5 || title.length > 150) errors.title = 'MSG01';
    if (content.length < 1 || content.length > 10_000) errors.content = 'MSG01';
    const coins = [...new Set(draft.coins.map((c) => c.trim().toUpperCase()))];
    const listed = listedCoins();
    if (coins.length > 5 || coins.some((c) => !listed.has(c)))
      errors.coins = 'MSG01';
    if (Object.keys(errors).length > 0)
      refuse(400, 'VALIDATION_FAILED', 'MSG01', errors);
    const media = draft.media.map(
      (ref) =>
        uploads.get(ref.publicId) ??
        keep.find((m) => m.publicId === ref.publicId) ??
        refuse(400, 'MEDIA_INVALID', 'MSG32', {}, ['5 MB']),
    );
    const videos = media.filter((m) => m.kind === 'VIDEO').length;
    if (
      (videos > 0 && media.length > 1) ||
      media.length > MAX_IMAGES ||
      media.some((m, i) => m.kind !== draft.media[i]?.kind)
    )
      refuse(400, 'MEDIA_INVALID', 'MSG32', {}, ['5 MB']);
    const newVideo = media.some(
      (m) => m.kind === 'VIDEO' && !keep.some((k) => k.publicId === m.publicId),
    );
    if (newVideo && !canPostVideo(me))
      refuse(403, 'PLAN_FEATURE_NOT_INCLUDED', 'MSG29', {}, ['PRO']);
    return { title, content, coins, media };
  }
  const canPostVideo = (me: Session) =>
    me.entitlements !== 'unknown' &&
    me.entitlements.features.includes('VIDEO_POST');

  function ownPost(id: string, key: string) {
    const post = posts.get(id);
    if (!post || post.status === 'DELETED' || post.authorId !== key)
      return notFound();
    return post;
  }
  function seenPost(id: string, key: string | null) {
    const post = posts.get(id);
    if (!post || !visible(post, key)) return notFound();
    return post;
  }

  function commentOf(
    c: StoredComment,
    key: string | null,
    me: Session | null,
  ): PostComment {
    const replies =
      c.parentId === null
        ? [...comments.values()]
            .filter((r) => r.parentId === c.id && !r.deleted && !r.moderated)
            .sort((a, b) => a.createdAt - b.createdAt)
            .map((r) => commentOf(r, key, me))
        : [];
    return {
      id: c.id,
      postId: c.postId,
      parentCommentId: c.parentId,
      author: c.deleted ? null : authorOf(c.authorId, me),
      content: c.deleted ? null : c.content,
      deleted: c.deleted,
      likeCount: c.likes.size,
      likedByMe: key !== null && c.likes.has(key),
      mine: key !== null && c.authorId === key && !c.deleted,
      createdAt: new Date(c.createdAt).toISOString(),
      updatedAt: new Date(c.updatedAt).toISOString(),
      editedAt:
        c.editedAt === undefined ? null : new Date(c.editedAt).toISOString(),
      replies,
    };
  }
  function checkComment(content: string) {
    const text = content.trim();
    if (text.length < 1 || text.length > 2_000)
      refuse(400, 'VALIDATION_FAILED', 'MSG01', { content: 'MSG01' });
    return text;
  }

  /** A member the caller may see, by stored key; MSG41 otherwise (D-125). */
  function memberKey(
    id: string,
    who: { key: string; session: Session } | null,
  ): string {
    const key = authorKey(id, who?.session ?? null);
    const known =
      key === ME ||
      key === DEV_ADMIN_AUTHOR.userId ||
      devMembers.some((m) => m.userId === key);
    if (!known || (who !== null && blocks.has(relation(key, who.key))))
      return notFound();
    return key;
  }
  /** A rough stand-in for the backend's log-scaled scores (D-125). */
  function devScore(weighted: number, theirs: readonly StoredPost[]) {
    const likes = theirs.reduce((sum, p) => sum + p.likes.size, 0);
    return (
      Math.round((50 * Math.log1p(weighted) + 25 * Math.log1p(likes)) * 100) /
      100
    );
  }

  const community: CommunityService = {
    async feed(q, signal) {
      await pause(signal);
      const who = await caller();
      if (
        !who &&
        (q.tab === 'SAVED' || q.tab === 'MINE' || q.tab === 'FOLLOWING')
      )
        signInRequired();
      const text = q.q?.trim();
      if (
        text !== undefined &&
        text !== '' &&
        (text.length < 2 || text.length > 100)
      )
        refuse(400, 'VALIDATION_FAILED', 'MSG01', { q: 'MSG15' });
      const me = who?.session ?? null;
      const key = who?.key ?? null;
      // The development posts share no plan (D-165).
      const found =
        q.withPlan || q.planId
          ? []
          : feedPosts({ ...q, ...(text ? { q: text } : {}) }, key, me);
      const result = page(found, q.page, q.pageSize);
      return { ...result, items: result.items.map((p) => summary(p, key, me)) };
    },
    async pinned(q, signal) {
      await pause(signal);
      const who = await caller();
      const found = [...posts.values()]
        .filter(
          (p) =>
            p.official !== null &&
            p.status === 'PUBLISHED' &&
            (!q.category || p.official === q.category),
        )
        .sort((a, b) => b.createdAt - a.createdAt);
      const result = page(found, q.page, q.pageSize);
      return {
        ...result,
        items: result.items.map((p) =>
          summary(p, who?.key ?? null, who?.session ?? null),
        ),
      };
    },
    async coinDiscussion(symbol, signal) {
      await pause(signal);
      const coin = symbol.toUpperCase();
      const pair = devPairs('spot').find((p) => p.baseAsset === coin);
      if (!pair) return notFound();
      const now = Date.now();
      const tagged = [...posts.values()].filter(
        (p) => p.status === 'PUBLISHED' && p.coins.includes(coin),
      );
      const last = Math.max(...tagged.map((p) => p.createdAt));
      return {
        symbol: coin,
        name: pair.baseAssetName ?? coin,
        postsLastDay: tagged.filter((p) => p.createdAt >= now - 1440 * MINUTE)
          .length,
        postsLastWeek: tagged.filter(
          (p) => p.createdAt >= now - 7 * 1440 * MINUTE,
        ).length,
        totalPosts: tagged.length,
        lastPostAt: tagged.length ? new Date(last).toISOString() : null,
      };
    },
    async post(id, signal) {
      await pause(signal);
      const who = await caller();
      const key = who?.key ?? null;
      return detail(seenPost(id, key), key, who?.session ?? null);
    },
    async create(draft) {
      await pause();
      const who = await trader();
      const checked = checkDraft(draft, who.session, []);
      const now = Date.now();
      const post: StoredPost = {
        id: nextId('dev-post-new'),
        authorId: ME,
        title: checked.title,
        content: checked.content,
        market: draft.market,
        coins: checked.coins,
        official: null,
        status: 'PUBLISHED',
        media: checked.media,
        createdAt: now,
        updatedAt: now,
        likes: new Set(),
        saves: new Set(),
        sentiment: draft.sentiment ?? null,
        votes: new Map(),
        views: 0,
      };
      posts.set(post.id, post);
      for (const m of checked.media) uploads.delete(m.publicId);
      return detail(post, ME, who.session);
    },
    async update(id, draft) {
      await pause();
      const who = await trader();
      const post = ownPost(id, ME);
      const checked = checkDraft(draft, who.session, post.media);
      Object.assign(post, {
        title: checked.title,
        content: checked.content,
        market: draft.market,
        coins: checked.coins,
        media: checked.media,
        sentiment: draft.sentiment ?? null,
        updatedAt: Date.now(),
        editedAt: Date.now(),
      });
      for (const m of checked.media) uploads.delete(m.publicId);
      return detail(post, ME, who.session);
    },
    async remove(id) {
      await pause();
      await trader();
      ownPost(id, ME).status = 'DELETED';
    },
    async react(target, active) {
      await pause();
      const who = await trader();
      if (target.kind === 'post') {
        const post = seenPost(target.id, who.key);
        const set = target.action === 'like' ? post.likes : post.saves;
        if (active) set.add(who.key);
        else set.delete(who.key);
        return { active, count: set.size };
      }
      const comment = comments.get(target.id);
      if (!comment || comment.deleted) return notFound();
      seenPost(comment.postId, who.key);
      if (active) comment.likes.add(who.key);
      else comment.likes.delete(who.key);
      return { active, count: comment.likes.size };
    },
    async comments(postId, pageNo, pageSize, signal): Promise<CommentPage> {
      await pause(signal);
      const who = await caller();
      const key = who?.key ?? null;
      seenPost(postId, key);
      const all = [...comments.values()];
      const threads = all
        .filter(
          (c) =>
            c.postId === postId &&
            c.parentId === null &&
            !c.moderated &&
            (!c.deleted || all.some((r) => r.parentId === c.id && !r.deleted)),
        )
        .sort((a, b) => a.createdAt - b.createdAt);
      const result = page(threads, pageNo, pageSize);
      return {
        ...result,
        items: result.items.map((c) => commentOf(c, key, who?.session ?? null)),
      };
    },
    async comment(postId, content, parentCommentId) {
      await pause();
      const who = await trader();
      seenPost(postId, who.key);
      const text = checkComment(content);
      let parentId: string | null = null;
      if (parentCommentId) {
        const parent = comments.get(parentCommentId);
        if (!parent || parent.deleted || parent.postId !== postId)
          return notFound();
        // One level only: a reply to a reply joins the thread (D-98).
        parentId = parent.parentId ?? parent.id;
      }
      const now = Date.now();
      const stored: StoredComment = {
        id: nextId('dev-comment-new'),
        postId,
        parentId,
        authorId: who.key,
        content: text,
        deleted: false,
        createdAt: now,
        updatedAt: now,
        likes: new Set(),
      };
      comments.set(stored.id, stored);
      return commentOf(stored, who.key, who.session);
    },
    async editComment(id, content) {
      await pause();
      const who = await trader();
      const stored = comments.get(id);
      if (!stored || stored.deleted || stored.authorId !== who.key)
        return notFound();
      stored.content = checkComment(content);
      stored.updatedAt = Date.now();
      stored.editedAt = stored.updatedAt;
      return commentOf(stored, who.key, who.session);
    },
    async removeComment(id) {
      await pause();
      const who = await trader();
      const stored = comments.get(id);
      if (!stored || stored.deleted || stored.authorId !== who.key)
        return notFound();
      stored.deleted = true;
    },
    async report(postId, report) {
      await pause();
      const who = await trader();
      const post = seenPost(postId, who.key);
      const description = report.description?.trim() ?? '';
      if (report.reason === 'OTHER' && description === '')
        refuse(400, 'VALIDATION_FAILED', 'MSG01', { description: 'MSG01' });
      if (description.length > 500)
        refuse(400, 'VALIDATION_FAILED', 'MSG01', { description: 'MSG01' });
      if (post.authorId === who.key)
        refuse(409, 'POST_REPORT_OWN_POST', 'MSG43');
      if (reports.some((r) => r.postId === postId && r.reporterId === who.key))
        refuse(409, 'POST_ALREADY_REPORTED', 'MSG34');
      reports.push({
        id: nextId('dev-report-new'),
        postId,
        reporterId: who.key,
        reason: report.reason,
        description: description === '' ? null : description,
        status: 'OPEN',
        createdAt: Date.now(),
      });
    },
    async reportComment(commentId, report) {
      await pause();
      const who = await trader();
      const comment = comments.get(commentId);
      if (!comment || comment.deleted || comment.moderated) return notFound();
      seenPost(comment.postId, who.key);
      const description = report.description?.trim() ?? '';
      if (report.reason === 'OTHER' && description === '')
        refuse(400, 'VALIDATION_FAILED', 'MSG01', { description: 'MSG01' });
      if (description.length > 500)
        refuse(400, 'VALIDATION_FAILED', 'MSG01', { description: 'MSG01' });
      if (comment.authorId === who.key)
        refuse(409, 'COMMENT_REPORT_OWN_COMMENT', 'MSG43');
      if (
        commentReports.some(
          (r) => r.commentId === commentId && r.reporterId === who.key,
        )
      )
        refuse(409, 'COMMENT_ALREADY_REPORTED', 'MSG34');
      commentReports.push({
        id: nextId('dev-comment-report'),
        commentId,
        reporterId: who.key,
        reason: report.reason,
        description: description === '' ? null : description,
        reportedContent: comment.content,
        status: 'OPEN',
        createdAt: Date.now(),
      });
    },
    async member(id, signal) {
      await pause(signal);
      const who = await caller();
      const me = who?.session ?? null;
      const key = authorKey(id, me);
      const known =
        key === ME ||
        key === DEV_ADMIN_AUTHOR.userId ||
        devMembers.some((m) => m.userId === key);
      if (!known) return notFound();
      const author = authorOf(key, me);
      const theirs = [...posts.values()].filter(
        (p) => p.authorId === key && p.status === 'PUBLISHED',
      );
      const joinedDaysAgo =
        devMembers.find((m) => m.userId === key)?.joinedDaysAgo ??
        (key === DEV_ADMIN_AUTHOR.userId ? DEV_ADMIN_AUTHOR.joinedDaysAgo : 30);
      return {
        userId: author.userId,
        displayName: author.displayName ?? author.userId,
        avatarUrl: author.avatarUrl,
        joinedAt: new Date(built - joinedDaysAgo * 1440 * MINUTE).toISOString(),
        posts: theirs.length,
        likesReceived: theirs.reduce((sum, p) => sum + p.likes.size, 0),
        followers: [...follows].filter((f) => f.endsWith('>' + key)).length,
        following: [...follows].filter((f) => f.startsWith(key + '>')).length,
        followedByMe: who !== null && follows.has(relation(who.key, key)),
        blockedByMe: who !== null && blocks.has(relation(who.key, key)),
        me: key === ME && me !== null,
        administrator: key === DEV_ADMIN_AUTHOR.userId,
        bio: null,
        websiteUrl: null,
        bannerUrl: null,
        influenceScore: devScore(theirs.length, theirs),
        depthScore: devScore(
          theirs.filter((p) => p.media.length > 0 || p.content.length >= 600)
            .length,
          theirs,
        ),
      };
    },
    async planRecord(_memberId, signal) {
      await pause(signal);
      return {
        shared: 0,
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
      };
    },
    async tokenMentions(memberId, limit, signal) {
      await pause(signal);
      const who = await caller();
      const key = memberKey(memberId, who);
      const theirs = [...posts.values()].filter(
        (p) =>
          p.authorId === key && p.status === 'PUBLISHED' && p.official === null,
      );
      const all = theirs.reduce((sum, p) => sum + p.coins.length, 0);
      const byCoin = new Map<string, StoredPost[]>();
      for (const post of theirs)
        for (const coin of post.coins)
          byCoin.set(coin, [...(byCoin.get(coin) ?? []), post]);
      return [...byCoin.entries()]
        .map(([symbol, tagged]) => ({
          symbol,
          name: symbol,
          posts: tagged.length,
          sharePercent: Math.round((tagged.length * 10_000) / all) / 100,
          bullishPosts: tagged.filter((p) => p.sentiment === 'BULLISH').length,
          bearishPosts: tagged.filter((p) => p.sentiment === 'BEARISH').length,
          lastPostAt: new Date(
            Math.max(...tagged.map((p) => p.createdAt)),
          ).toISOString(),
        }))
        .sort(
          (a, b) =>
            b.posts - a.posts || b.lastPostAt.localeCompare(a.lastPostAt),
        )
        .slice(0, Math.min(Math.max(limit, 1), 20));
    },
    async memberComments(memberId, pageNo, pageSize, signal) {
      await pause(signal);
      const who = await caller();
      const key = memberKey(memberId, who);
      const theirs = [...comments.values()]
        .filter((c) => {
          const post = posts.get(c.postId);
          return (
            c.authorId === key &&
            !c.deleted &&
            post !== undefined &&
            post.status === 'PUBLISHED' &&
            !blockedEitherWay(who?.key ?? null, post.authorId)
          );
        })
        .sort((a, b) => b.createdAt - a.createdAt);
      const result = page(theirs, pageNo, pageSize);
      return {
        ...result,
        items: result.items.map((c) => {
          const post = anyPost(c.postId);
          return {
            commentId: c.id,
            postId: c.postId,
            reply: c.parentId !== null,
            content: c.content,
            likes: c.likes.size,
            createdAt: new Date(c.createdAt).toISOString(),
            postTitle: post.title,
            postExcerpt: post.content.slice(0, 160),
          };
        }),
      };
    },
    async memberReactions(memberId, pageNo, pageSize, signal) {
      await pause(signal);
      const who = await caller();
      const key = memberKey(memberId, who);
      const reacted = [...posts.values()]
        .filter(
          (p) =>
            p.status === 'PUBLISHED' &&
            (p.likes.has(key) || p.votes.has(key)) &&
            !blockedEitherWay(who?.key ?? null, p.authorId),
        )
        .sort((a, b) => b.updatedAt - a.updatedAt);
      const result = page(reacted, pageNo, pageSize);
      return {
        ...result,
        items: result.items.map((p) =>
          summary(p, who?.key ?? null, who?.session ?? null),
        ),
      };
    },
    async vote(postId, sentiment) {
      await pause();
      const who = await trader();
      const post = seenPost(postId, who.key);
      if (sentiment) post.votes.set(who.key, sentiment);
      else post.votes.delete(who.key);
      return {
        myVote: sentiment,
        bullishCount: votesOf(post, 'BULLISH'),
        bearishCount: votesOf(post, 'BEARISH'),
      };
    },
    async follow(memberId, active) {
      await pause();
      const who = await trader();
      const key = authorKey(memberId, who.session);
      if (key === who.key) refuse(409, 'FOLLOW_SELF', 'MSG43');
      if (key === DEV_ADMIN_AUTHOR.userId)
        refuse(409, 'RELATION_NOT_ALLOWED', 'MSG43');
      if (active) follows.add(relation(who.key, key));
      else follows.delete(relation(who.key, key));
      return {
        active,
        count: [...follows].filter((f) => f.endsWith('>' + key)).length,
      };
    },
    async block(memberId, active) {
      await pause();
      const who = await trader();
      const key = authorKey(memberId, who.session);
      if (key === who.key) refuse(409, 'BLOCK_SELF', 'MSG43');
      if (active) {
        blocks.add(relation(who.key, key));
        follows.delete(relation(who.key, key));
        follows.delete(relation(key, who.key));
      } else blocks.delete(relation(who.key, key));
      return {
        active,
        count: [...blocks].filter((b) => b.startsWith(who.key + '>')).length,
      };
    },
    async influencers(rank, limit, signal) {
      await pause(signal);
      const who = await caller();
      const key = who?.key ?? null;
      const ids = new Set(
        [...posts.values()]
          .filter((p) => p.status === 'PUBLISHED' && !p.official)
          .map((p) => p.authorId),
      );
      return [...ids]
        .filter((id) => !blockedEitherWay(key, id))
        .map((id) => {
          const author = authorOf(id, who?.session ?? null);
          const counted = standing(id, key);
          return {
            userId: author.userId,
            displayName: author.displayName,
            avatarUrl: author.avatarUrl,
            influenceScore: counted.influenceScore,
            depthScore: counted.depthScore,
            followers: counted.followers,
            bullishPosts: counted.bullishPosts,
            bearishPosts: counted.bearishPosts,
            followedByMe: counted.followedByMe,
            me: key !== null && id === key,
          };
        })
        .sort((a, b) =>
          rank === 'DEPTH'
            ? b.depthScore - a.depthScore
            : b.influenceScore - a.influenceScore,
        )
        .slice(0, limit);
    },
    async coinSentiment(signal) {
      await pause(signal);
      const since = Date.now() - 30 * 1440 * MINUTE;
      const tally = new Map<string, { bullish: number; bearish: number }>();
      for (const post of posts.values()) {
        if (post.status !== 'PUBLISHED' || post.createdAt < since) continue;
        const bullish =
          (post.sentiment === 'BULLISH' ? 1 : 0) + votesOf(post, 'BULLISH');
        const bearish =
          (post.sentiment === 'BEARISH' ? 1 : 0) + votesOf(post, 'BEARISH');
        if (bullish + bearish === 0) continue;
        for (const coin of post.coins) {
          const known = tally.get(coin) ?? { bullish: 0, bearish: 0 };
          tally.set(coin, {
            bullish: known.bullish + bullish,
            bearish: known.bearish + bearish,
          });
        }
      }
      return [...tally.entries()]
        .map(([symbol, votes]) => ({ symbol, ...votes }))
        .sort((a, b) => a.symbol.localeCompare(b.symbol));
    },
    async trendingCoins(limit, signal) {
      await pause(signal);
      const now = Date.now();
      const week = [...posts.values()].filter(
        (p) =>
          p.status === 'PUBLISHED' && p.createdAt >= now - 7 * 1440 * MINUTE,
      );
      const names = new Map(
        devPairs('spot').map((p) => [p.baseAsset, p.baseAssetName] as const),
      );
      const symbols = [...new Set(week.flatMap((p) => p.coins))];
      return symbols
        .map((symbol) => {
          const tagged = week.filter((p) => p.coins.includes(symbol));
          return {
            symbol,
            name: names.get(symbol) ?? symbol,
            postsLastDay: tagged.filter(
              (p) => p.createdAt >= now - 1440 * MINUTE,
            ).length,
            postsLastWeek: tagged.length,
            totalPosts: tagged.length,
            lastPostAt: new Date(
              Math.max(...tagged.map((p) => p.createdAt)),
            ).toISOString(),
          };
        })
        .sort(
          (a, b) =>
            b.postsLastDay - a.postsLastDay ||
            b.postsLastWeek - a.postsLastWeek,
        )
        .slice(0, limit);
    },
    async searchMembers(text, signal) {
      await pause(signal);
      const who = await trader();
      const prefix = text.trim().toLowerCase();
      if (prefix.length < 1 || prefix.length > 50)
        refuse(400, 'VALIDATION_FAILED', 'MSG01', { q: 'MSG15' });
      return devMembers
        .filter(
          (m) =>
            m.displayName.toLowerCase().startsWith(prefix) &&
            !blockedEitherWay(who.key, m.userId),
        )
        .slice(0, 10)
        .map((m) => ({
          userId: m.userId,
          displayName: m.displayName,
          avatarUrl: m.avatarUrl,
        }));
    },
    async upload(file, kind: PostMediaKind, onProgress, signal) {
      const who = await trader();
      if (kind === 'VIDEO' && !canPostVideo(who.session))
        refuse(403, 'PLAN_FEATURE_NOT_INCLUDED', 'MSG29', {}, ['PRO']);
      const form = kind === 'VIDEO' ? VIDEO_FORM : IMAGE_FORM;
      checkFile(file, form, null);
      for (const share of [0.25, 0.5, 0.75]) {
        await pause(signal);
        onProgress?.(share);
      }
      onProgress?.(1);
      const publicId = nextId('dev-upload');
      const url = URL.createObjectURL(file);
      uploads.set(publicId, {
        publicId,
        kind,
        url,
        thumbnailUrl: null,
        width: null,
        height: null,
        durationSeconds: null,
      });
      return { publicId, kind };
    },
  };
  async function admin() {
    const current = await session();
    if (!current) return signInRequired();
    if (current.user.role !== 'Admin')
      return refuse(403, 'ACCESS_DENIED', 'MSG43');
    return current;
  }
  const openReports = (postId: string) =>
    reports.filter(
      (r) =>
        r.postId === postId &&
        (r.status === 'OPEN' || r.status === 'REVIEWING'),
    );
  const anyPost = (id: string) => posts.get(id) ?? notFound();
  const openCommentReports = (commentId: string) =>
    commentReports.filter(
      (r) =>
        r.commentId === commentId &&
        (r.status === 'OPEN' || r.status === 'REVIEWING'),
    );
  const anyComment = (id: string) => comments.get(id) ?? notFound();
  function moderated(c: StoredComment) {
    return {
      id: c.id,
      postId: c.postId,
      postTitle: posts.get(c.postId)?.title ?? '',
      author: authorOf(c.authorId, null),
      content: c.content,
      status: c.moderated ?? (c.deleted ? 'DELETED' : 'PUBLISHED'),
      createdAt: new Date(c.createdAt).toISOString(),
      updatedAt: new Date(c.updatedAt).toISOString(),
    } as const;
  }

  /**
   * SCR-36 over the same posts: deciding hides, removes or keeps them for
   * the community too. A ban of an administrator's post answers MSG62
   * (BR-58), as the backend does.
   */
  const moderation: ModerationService = {
    async queue(pageNo, pageSize, signal) {
      await pause(signal);
      await admin();
      const ids = [
        ...new Set(
          reports.filter((r) => r.status !== 'RESOLVED').map((r) => r.postId),
        ),
      ];
      const rows = ids
        .map((postId) => {
          const open = openReports(postId);
          const times = open.map((r) => r.createdAt);
          return {
            post: summary(anyPost(postId), null, null),
            reportCount: open.length,
            reasons: [...new Set(open.map((r) => r.reason))],
            firstReportedAt: new Date(Math.min(...times)).toISOString(),
            lastReportedAt: new Date(Math.max(...times)).toISOString(),
          };
        })
        .sort(
          (a, b) =>
            Date.parse(a.firstReportedAt) - Date.parse(b.firstReportedAt),
        );
      return page(rows, pageNo, pageSize);
    },
    async open(postId, signal) {
      await pause(signal);
      await admin();
      const post = anyPost(postId);
      const open = openReports(postId);
      if (open.length === 0) return notFound();
      for (const r of open) r.status = 'REVIEWING';
      return {
        post: detail(post, null, null),
        reports: open
          .sort((a, b) => a.createdAt - b.createdAt)
          .map((r) => ({
            id: r.id,
            reporter: authorOf(r.reporterId, null),
            reason: r.reason,
            description: r.description,
            status: r.status,
            createdAt: new Date(r.createdAt).toISOString(),
          })),
      };
    },
    async decide(postId, action, note) {
      await pause();
      await admin();
      const post = anyPost(postId);
      const open = openReports(postId);
      if (open.length === 0) return notFound();
      if (note !== null && note.length > 500)
        refuse(400, 'VALIDATION_FAILED', 'MSG01', { note: 'MSG01' });
      let authorBanned = false;
      if (action === 'BAN_USER') {
        if (post.authorId === DEV_ADMIN_AUTHOR.userId)
          refuse(409, 'MODERATION_BAN_ADMIN_REFUSED', 'MSG62');
        authorBanned = !banned.has(post.authorId);
        banned.add(post.authorId);
      }
      if (action === 'HIDE_POST' || action === 'BAN_USER')
        post.status = 'HIDDEN';
      if (action === 'REMOVE_POST') post.status = 'DELETED';
      if (post.status !== 'PUBLISHED') post.updatedAt = Date.now();
      const ids = new Set(open.map((r) => r.id));
      reports = reports.map((r) =>
        ids.has(r.id) ? { ...r, status: 'RESOLVED' } : r,
      );
      return {
        postId,
        action,
        postStatus: post.status,
        resolvedReports: open.length,
        authorBanned,
      };
    },
    async post(id, signal) {
      await pause(signal);
      await admin();
      return detail(anyPost(id), null, null);
    },
    async hidden(pageNo, pageSize, signal) {
      await pause(signal);
      await admin();
      const rows = [...posts.values()]
        .filter((post) => post.status === 'HIDDEN')
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .map((post) => summary(post, null, null));
      return page(rows, pageNo, pageSize);
    },
    async restore(id) {
      await pause();
      await admin();
      const post = anyPost(id);
      if (post.status !== 'HIDDEN') refuse(409, 'POST_NOT_HIDDEN', 'MSG43');
      post.status = 'PUBLISHED';
      post.updatedAt = Date.now();
      return detail(post, null, null);
    },
    async commentQueue(pageNo, pageSize, signal) {
      await pause(signal);
      await admin();
      const ids = [
        ...new Set(
          commentReports
            .filter((r) => r.status !== 'RESOLVED')
            .map((r) => r.commentId),
        ),
      ];
      const rows = ids
        .map((commentId) => {
          const open = openCommentReports(commentId);
          const times = open.map((r) => r.createdAt);
          return {
            comment: moderated(anyComment(commentId)),
            reportCount: open.length,
            reasons: [...new Set(open.map((r) => r.reason))],
            firstReportedAt: new Date(Math.min(...times)).toISOString(),
            lastReportedAt: new Date(Math.max(...times)).toISOString(),
          };
        })
        .sort(
          (a, b) =>
            Date.parse(a.firstReportedAt) - Date.parse(b.firstReportedAt),
        );
      return page(rows, pageNo, pageSize);
    },
    async openComment(commentId) {
      await pause();
      await admin();
      const comment = anyComment(commentId);
      const open = openCommentReports(commentId);
      if (open.length === 0) return notFound();
      for (const r of open) r.status = 'REVIEWING';
      return {
        comment: moderated(comment),
        reports: open
          .sort((a, b) => a.createdAt - b.createdAt)
          .map((r) => ({
            id: r.id,
            reporter: authorOf(r.reporterId, null),
            reason: r.reason,
            description: r.description,
            reportedContent: r.reportedContent,
            status: r.status,
            createdAt: new Date(r.createdAt).toISOString(),
          })),
      };
    },
    async decideComment(commentId, action, note) {
      await pause();
      await admin();
      const comment = anyComment(commentId);
      const open = openCommentReports(commentId);
      if (open.length === 0) return notFound();
      if (note !== null && note.length > 500)
        refuse(400, 'VALIDATION_FAILED', 'MSG01', { note: 'MSG01' });
      let authorBanned = false;
      if (action === 'BAN_USER') {
        if (comment.authorId === DEV_ADMIN_AUTHOR.userId)
          refuse(409, 'MODERATION_BAN_ADMIN_REFUSED', 'MSG62');
        authorBanned = !banned.has(comment.authorId);
        banned.add(comment.authorId);
      }
      if (action === 'HIDE_COMMENT' || action === 'BAN_USER')
        comment.moderated = 'HIDDEN';
      if (action === 'REMOVE_COMMENT') comment.moderated = 'DELETED';
      if (comment.moderated) comment.updatedAt = Date.now();
      const ids = new Set(open.map((r) => r.id));
      commentReports = commentReports.map((r) =>
        ids.has(r.id) ? { ...r, status: 'RESOLVED' } : r,
      );
      return {
        commentId,
        action,
        commentStatus: moderated(comment).status,
        resolvedReports: open.length,
        authorBanned,
      };
    },
    async restoreComment(commentId) {
      await pause();
      await admin();
      const comment = anyComment(commentId);
      if (comment.moderated !== 'HIDDEN')
        refuse(409, 'COMMENT_NOT_HIDDEN', 'MSG43');
      if (banned.has(comment.authorId)) refuse(409, 'AUTHOR_BANNED', 'MSG43');
      delete comment.moderated;
      comment.updatedAt = Date.now();
      return moderated(comment);
    },
  };

  /**
   * UC-44 over the same posts, so a new announcement is pinned in the feed
   * at once. A hidden one can be deleted but not edited (MSG41), as the
   * backend answers.
   */
  const official = (id: string, editing: boolean) => {
    const post = posts.get(id);
    if (
      !post ||
      post.official === null ||
      post.status === 'DELETED' ||
      (editing && post.status === 'HIDDEN')
    )
      return notFound();
    return post;
  };
  const announcements: AnnouncementService = {
    async list(q, signal) {
      await pause(signal);
      await admin();
      const found = [...posts.values()]
        .filter(
          (p) =>
            p.official !== null &&
            p.status !== 'DELETED' &&
            (!q.category || p.official === q.category),
        )
        .sort((a, b) => b.createdAt - a.createdAt);
      const result = page(found, q.page, q.pageSize);
      return {
        ...result,
        items: result.items.map((p) => summary(p, null, null)),
      };
    },
    async get(id, signal) {
      await pause(signal);
      await admin();
      return detail(anyPost(id), null, null);
    },
    async create(draft) {
      await pause();
      const me = await admin();
      const checked = checkDraft(draft, me, []);
      const now = Date.now();
      const post: StoredPost = {
        id: nextId('dev-announcement'),
        authorId: DEV_ADMIN_AUTHOR.userId,
        title: checked.title,
        content: checked.content,
        market: draft.market,
        coins: checked.coins,
        official: draft.officialCategory,
        status: 'PUBLISHED',
        media: checked.media,
        createdAt: now,
        updatedAt: now,
        likes: new Set(),
        saves: new Set(),
        sentiment: null,
        votes: new Map(),
        views: 0,
      };
      posts.set(post.id, post);
      return detail(post, null, null);
    },
    async update(id, draft) {
      await pause();
      const me = await admin();
      const post = official(id, true);
      const checked = checkDraft(draft, me, post.media);
      Object.assign(post, {
        title: checked.title,
        content: checked.content,
        market: draft.market,
        coins: checked.coins,
        official: draft.officialCategory,
        media: checked.media,
        updatedAt: Date.now(),
      });
      return detail(post, null, null);
    },
    async remove(id) {
      await pause();
      await admin();
      official(id, false).status = 'DELETED';
    },
  };

  return { community, moderation, announcements };
}
