import type {
  AuthorStanding,
  CoinDiscussion,
  CoinSentiment,
  CommentPage,
  Engagement,
  Influencer,
  MemberComment,
  MemberCommentPage,
  MemberProfile,
  OfficialCategory,
  PostAuthor,
  PostComment,
  PostDetail,
  PostDraft,
  PostMedia,
  PostMediaKind,
  PostPage,
  PostSentiment,
  PostStatus,
  PostSummary,
  PostType,
  PostVotes,
  SharedPlan,
  SharedPlanOutcome,
  SharedPlanState,
  SharedPlanRecord,
  SharedWhen,
  TokenMention,
} from '../../types/domain';
import {
  decimal,
  flag,
  instant,
  integer,
  list,
  nullableDecimal,
  nullableInstant,
  nullableText,
  oneOf,
  record,
  text,
} from './decode';
import { marketOf } from './market-dto';

/**
 * Decoders for `/posts/**`, `/comments/**`, `/media/upload-signature` and
 * `/community/members/*` (SRS 3.7, D-98, D-99), checked against the
 * backend community branch @ d43b90c: `PostSummaryResponse`,
 * `PostDetailResponse`, `MediaResponse`, `CommentResponse`,
 * `EngagementResponse`, `UploadSignatureResponse`,
 * `CoinDiscussionResponse`, `MemberProfileResponse`, `PostRequest`.
 */
const STATUSES: readonly PostStatus[] = ['PUBLISHED', 'HIDDEN', 'DELETED'];
const TYPES: readonly PostType[] = ['TEXT', 'VIDEO'];
const KINDS: readonly PostMediaKind[] = ['IMAGE', 'VIDEO'];
const SENTIMENTS: readonly PostSentiment[] = ['BULLISH', 'BEARISH'];
const CATEGORIES: readonly OfficialCategory[] = [
  'ANNOUNCEMENT',
  'PLATFORM_UPDATE',
  'EDUCATION',
];

function sentimentOf(value: unknown, name: string): PostSentiment | null {
  return value === null || value === undefined
    ? null
    : oneOf(SENTIMENTS, value, name);
}
function score(value: unknown, name: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0)
    throw new Error(name + ' must be a score');
  return value;
}

function decodeStanding(body: unknown): AuthorStanding {
  // A backend before D-99 sends none; the card then shows no score.
  if (body === null || body === undefined)
    return { influenceScore: 0, followers: 0, followedByMe: false };
  const value = record(body, 'authorStanding');
  return {
    influenceScore: score(value.influenceScore, 'influenceScore'),
    followers: count(value.followers, 'followers'),
    followedByMe: flag(value.followedByMe, 'followedByMe'),
  };
}

function nullableInteger(value: unknown, name: string): number | null {
  return value === null || value === undefined ? null : integer(value, name);
}
function count(value: unknown, name: string): number {
  const n = integer(value, name);
  if (n < 0) throw new Error(name + ' must not be negative');
  return n;
}
/** Text the backend may send empty (an excerpt of a post with no text). */
function anyText(value: unknown, name: string): string {
  if (typeof value !== 'string') throw new Error(name + ' must be a string');
  return value;
}

export function decodeAuthor(body: unknown): PostAuthor {
  const value = record(body, 'author');
  return {
    userId: text(value.userId, 'author.userId'),
    displayName: nullableText(value.displayName, 'author.displayName'),
    avatarUrl: nullableText(value.avatarUrl, 'author.avatarUrl'),
  };
}

export function decodeMedia(body: unknown): PostMedia {
  const value = record(body, 'media');
  return {
    publicId: text(value.publicId, 'publicId'),
    kind: oneOf(KINDS, value.mediaType, 'mediaType'),
    url: text(value.url, 'url'),
    thumbnailUrl: nullableText(value.thumbnailUrl, 'thumbnailUrl'),
    width: nullableInteger(value.width, 'width'),
    height: nullableInteger(value.height, 'height'),
    durationSeconds: nullableInteger(value.durationSeconds, 'durationSeconds'),
  };
}

const PLAN_STATES: readonly SharedPlanState[] = [
  'WAITING',
  'OPEN',
  'CLOSED',
  'CANCELLED',
  'EXPIRED',
  'INVALIDATED',
];
const SHARED_WHEN: readonly SharedWhen[] = [
  'BEFORE_FILL',
  'WHILE_OPEN',
  'AFTER_CLOSE',
];

function decodeOutcome(body: unknown): SharedPlanOutcome {
  const value = record(body, 'plan.outcome');
  const reason = value.closeReason;
  return {
    state: oneOf(PLAN_STATES, value.state, 'outcome.state'),
    closeReason:
      reason === null || reason === undefined
        ? null
        : oneOf(
            ['TAKE_PROFIT', 'STOP_LOSS', 'MANUAL', 'LIQUIDATION'] as const,
            reason,
            'outcome.closeReason',
          ),
    realizedR: nullableDecimal(value.realizedR, 'outcome.realizedR'),
    stopWidened: flag(value.stopWidened, 'outcome.stopWidened'),
    levelsChanged: flag(value.levelsChanged, 'outcome.levelsChanged'),
    sharedWhen: oneOf(SHARED_WHEN, value.sharedWhen, 'outcome.sharedWhen'),
    filledAt: nullableInstant(value.filledAt ?? null, 'outcome.filledAt'),
    closedAt: nullableInstant(value.closedAt ?? null, 'outcome.closedAt'),
  };
}

/** `SharedPlanResponse` of a post (D-165); null when it shares none. */
export function decodeSharedPlan(body: unknown): SharedPlan | null {
  if (body === null || body === undefined) return null;
  const value = record(body, 'plan');
  const leverage = value.leverage;
  return {
    planId: text(value.planId, 'plan.planId'),
    symbol: text(value.symbol, 'plan.symbol'),
    market: marketOf(value.market, 'plan.market'),
    direction: oneOf(['LONG', 'SHORT'] as const, value.direction, 'direction'),
    entryType: oneOf(
      ['LIMIT', 'MARKET', 'STOP'] as const,
      value.entryType,
      'entryType',
    ),
    entryPrice: decimal(value.entryPrice, 'plan.entryPrice'),
    stopLoss: decimal(value.stopLoss, 'plan.stopLoss'),
    takeProfit: decimal(value.takeProfit, 'plan.takeProfit'),
    invalidationPrice: nullableDecimal(
      value.invalidationPrice,
      'plan.invalidationPrice',
    ),
    riskPercent: nullableDecimal(value.riskPercent, 'plan.riskPercent'),
    leverage:
      leverage === null || leverage === undefined
        ? null
        : integer(leverage, 'plan.leverage'),
    analysisTimeframe: nullableText(
      value.analysisTimeframe,
      'plan.analysisTimeframe',
    ),
    setupScoreAtPlan: nullableDecimal(
      value.setupScoreAtPlan,
      'plan.setupScoreAtPlan',
    ),
    setupScorePreset: nullableText(
      value.setupScorePreset,
      'plan.setupScorePreset',
    ),
    riskRewardRatio: decimal(value.riskRewardRatio, 'plan.riskRewardRatio'),
    netRiskReward: nullableDecimal(value.netRiskReward, 'plan.netRiskReward'),
    statusAtShare: oneOf(
      [
        'DRAFT',
        'ACTIVE',
        'EXECUTED',
        'CANCELLED',
        'EXPIRED',
        'INVALIDATED',
      ] as const,
      value.statusAtShare,
      'plan.statusAtShare',
    ),
    activatedAt: nullableInstant(value.activatedAt ?? null, 'activatedAt'),
    sharedAt: instant(value.sharedAt, 'plan.sharedAt'),
    outcome: decodeOutcome(value.outcome),
  };
}

function decodeBase(value: Record<string, unknown>) {
  const market = value.marketType;
  const category = value.officialCategory;
  return {
    id: text(value.id, 'id'),
    author: decodeAuthor(value.author),
    authorStanding: decodeStanding(value.authorStanding),
    title: text(value.title, 'title'),
    postType: oneOf(TYPES, value.postType, 'postType'),
    market: market === null || market === undefined ? null : marketOf(market),
    official: flag(value.official, 'official'),
    officialCategory:
      category === null || category === undefined
        ? null
        : oneOf(CATEGORIES, category, 'officialCategory'),
    status: oneOf(STATUSES, value.status, 'status'),
    sentiment: sentimentOf(value.sentiment, 'sentiment'),
    coins: list(value.coins, 'coins').map((coin) => text(coin, 'coin')),
    likeCount: count(value.likeCount, 'likeCount'),
    commentCount: count(value.commentCount, 'commentCount'),
    viewCount: count(value.viewCount ?? 0, 'viewCount'),
    bullishCount: count(value.bullishCount ?? 0, 'bullishCount'),
    bearishCount: count(value.bearishCount ?? 0, 'bearishCount'),
    myVote: sentimentOf(value.myVote, 'myVote'),
    likedByMe: flag(value.likedByMe, 'likedByMe'),
    savedByMe: flag(value.savedByMe, 'savedByMe'),
    createdAt: instant(value.createdAt, 'createdAt'),
    updatedAt: instant(value.updatedAt, 'updatedAt'),
    editedAt: nullableInstant(value.editedAt ?? null, 'editedAt'),
    plan: decodeSharedPlan(value.plan),
  };
}

export function decodePostSummary(body: unknown): PostSummary {
  const value = record(body, 'post');
  return {
    ...decodeBase(value),
    excerpt: anyText(value.excerpt, 'excerpt'),
    cover:
      value.cover === null || value.cover === undefined
        ? null
        : decodeMedia(value.cover),
  };
}

export function decodePostDetail(body: unknown): PostDetail {
  const value = record(body, 'post');
  return {
    ...decodeBase(value),
    content: text(value.content, 'content'),
    media: list(value.media, 'media').map(decodeMedia),
    mine: flag(value.mine, 'mine'),
  };
}

function page<T>(body: unknown, item: (value: unknown) => T) {
  const value = record(body);
  return {
    items: list(value.items, 'items').map(item),
    page: integer(value.page, 'page'),
    pageSize: integer(value.pageSize, 'pageSize'),
    total: count(value.total, 'total'),
  };
}

export function decodePostPage(body: unknown): PostPage {
  return page(body, decodePostSummary);
}

export function decodeComment(body: unknown): PostComment {
  const value = record(body, 'comment');
  const deleted = flag(value.deleted, 'deleted');
  return {
    id: text(value.id, 'id'),
    postId: text(value.postId, 'postId'),
    parentCommentId: nullableText(value.parentCommentId, 'parentCommentId'),
    author:
      value.author === null || value.author === undefined
        ? null
        : decodeAuthor(value.author),
    content: deleted ? null : nullableText(value.content, 'content'),
    deleted,
    likeCount: count(value.likeCount, 'likeCount'),
    likedByMe: flag(value.likedByMe, 'likedByMe'),
    mine: flag(value.mine, 'mine'),
    createdAt: instant(value.createdAt, 'createdAt'),
    updatedAt: instant(value.updatedAt, 'updatedAt'),
    editedAt: nullableInstant(value.editedAt ?? null, 'editedAt'),
    replies: list(value.replies ?? [], 'replies').map(decodeComment),
  };
}

export function decodeCommentPage(body: unknown): CommentPage {
  return page(body, decodeComment);
}

export function decodeEngagement(body: unknown): Engagement {
  const value = record(body);
  return {
    active: flag(value.active, 'active'),
    count: count(value.count, 'count'),
  };
}

export function decodeCoinDiscussion(body: unknown): CoinDiscussion {
  const value = record(body);
  return {
    symbol: text(value.symbol, 'symbol'),
    name: text(value.name, 'name'),
    postsLastDay: count(value.postsLastDay, 'postsLastDay'),
    postsLastWeek: count(value.postsLastWeek, 'postsLastWeek'),
    totalPosts: count(value.totalPosts, 'totalPosts'),
    lastPostAt: nullableInstant(value.lastPostAt, 'lastPostAt'),
  };
}

export function decodeMember(body: unknown): MemberProfile {
  const value = record(body);
  return {
    userId: text(value.userId, 'userId'),
    displayName: text(value.displayName, 'displayName'),
    avatarUrl: nullableText(value.avatarUrl, 'avatarUrl'),
    joinedAt: instant(value.joinedAt, 'joinedAt'),
    posts: count(value.posts, 'posts'),
    likesReceived: count(value.likesReceived, 'likesReceived'),
    followers: count(value.followers ?? 0, 'followers'),
    following: count(value.following ?? 0, 'following'),
    followedByMe: flag(value.followedByMe ?? false, 'followedByMe'),
    blockedByMe: flag(value.blockedByMe ?? false, 'blockedByMe'),
    me: flag(value.me, 'me'),
    // A backend before TC_MEM_010 sends no flag: the backend still refuses.
    administrator: flag(value.administrator ?? false, 'administrator'),
    bio: nullableText(value.bio, 'bio'),
    websiteUrl: safeLink(value.websiteUrl),
    bannerUrl: nullableText(value.bannerUrl, 'bannerUrl'),
    // A backend before the member page sends no scores; the card shows 0.
    influenceScore: score(value.influenceScore ?? 0, 'influenceScore'),
    depthScore: score(value.depthScore ?? 0, 'depthScore'),
  };
}

/** A member's link is shown as a link only when it is https (D-99). */
function safeLink(value: unknown): string | null {
  const link = nullableText(value, 'websiteUrl');
  if (link === null) return null;
  try {
    return new URL(link).protocol === 'https:' ? link : null;
  } catch {
    return null;
  }
}

export function decodeTokenMentions(body: unknown): TokenMention[] {
  return list(body, 'tokenMentions').map((item) => {
    const value = record(item, 'tokenMention');
    return {
      symbol: text(value.symbol, 'symbol'),
      name: text(value.name, 'name'),
      posts: count(value.posts, 'posts'),
      sharePercent: score(value.sharePercent, 'sharePercent'),
      bullishPosts: count(value.bullishPosts, 'bullishPosts'),
      bearishPosts: count(value.bearishPosts, 'bearishPosts'),
      lastPostAt: instant(value.lastPostAt, 'lastPostAt'),
    };
  });
}

function decodeMemberComment(body: unknown): MemberComment {
  const value = record(body, 'memberComment');
  return {
    commentId: text(value.commentId, 'commentId'),
    postId: text(value.postId, 'postId'),
    reply: flag(value.reply, 'reply'),
    content: text(value.content, 'content'),
    likes: count(value.likes, 'likes'),
    createdAt: instant(value.createdAt, 'createdAt'),
    postTitle: text(value.postTitle, 'postTitle'),
    postExcerpt: text(value.postExcerpt, 'postExcerpt'),
  };
}

export function decodeMemberCommentPage(body: unknown): MemberCommentPage {
  return page(body, decodeMemberComment);
}

export function decodeVotes(body: unknown): PostVotes {
  const value = record(body);
  return {
    myVote: sentimentOf(value.myVote, 'myVote'),
    bullishCount: count(value.bullishCount, 'bullishCount'),
    bearishCount: count(value.bearishCount, 'bearishCount'),
  };
}

export function decodeInfluencers(body: unknown): Influencer[] {
  return list(body, 'influencers').map((item) => {
    const value = record(item, 'influencer');
    return {
      userId: text(value.userId, 'userId'),
      displayName: nullableText(value.displayName, 'displayName'),
      avatarUrl: nullableText(value.avatarUrl, 'avatarUrl'),
      influenceScore: score(value.influenceScore, 'influenceScore'),
      depthScore: score(value.depthScore, 'depthScore'),
      followers: count(value.followers, 'followers'),
      bullishPosts: count(value.bullishPosts, 'bullishPosts'),
      bearishPosts: count(value.bearishPosts, 'bearishPosts'),
      followedByMe: flag(value.followedByMe, 'followedByMe'),
      me: flag(value.me, 'me'),
    };
  });
}

export function decodeTrendingCoins(body: unknown): CoinDiscussion[] {
  return list(body, 'coins').map(decodeCoinDiscussion);
}

/** The signed form of one file (D-98); the fields go to the storage as is. */
export interface UploadForm {
  uploadUrl: string;
  apiKey: string;
  timestamp: number;
  signature: string;
  publicId: string;
  allowedFormats: readonly string[];
  /** Sent as `overwrite`; the storage refuses the signature without it. */
  overwrite: boolean;
  kind: PostMediaKind;
  maxBytes: number;
  maxDurationSeconds: number | null;
}

export function decodeUploadForm(body: unknown): UploadForm {
  const value = record(body);
  const uploadUrl = text(value.uploadUrl, 'uploadUrl');
  if (new URL(uploadUrl).protocol !== 'https:')
    throw new Error('uploadUrl must be https');
  return {
    uploadUrl,
    apiKey: text(value.apiKey, 'apiKey'),
    timestamp: integer(value.timestamp, 'timestamp'),
    signature: text(value.signature, 'signature'),
    publicId: text(value.publicId, 'publicId'),
    allowedFormats: list(value.allowedFormats, 'allowedFormats').map((f) =>
      text(f, 'allowedFormat').toLowerCase(),
    ),
    overwrite: flag(value.overwrite, 'overwrite'),
    kind: oneOf(KINDS, value.mediaType, 'mediaType'),
    maxBytes: count(value.maxBytes, 'maxBytes'),
    maxDurationSeconds: nullableInteger(
      value.maxDurationSeconds,
      'maxDurationSeconds',
    ),
  };
}

/** The body of `POST /posts` and `PUT /posts/{id}` (`PostRequest`). */
export function encodePostDraft(draft: PostDraft) {
  return {
    title: draft.title,
    content: draft.content,
    marketType: draft.market ? draft.market.toUpperCase() : null,
    coins: draft.coins,
    media: draft.media.map((item) => ({
      publicId: item.publicId,
      mediaType: item.kind,
    })),
    sentiment: draft.sentiment ?? null,
    ...(draft.planId ? { planId: draft.planId } : {}),
    ...(draft.officialCategory
      ? { officialCategory: draft.officialCategory }
      : {}),
  };
}

/** `GET /posts/coin-sentiment`. */
export function decodeCoinSentiment(body: unknown): CoinSentiment[] {
  return list(body, 'coinSentiment').map((item) => {
    const value = record(item, 'coinSentiment');
    return {
      symbol: text(value.symbol, 'symbol'),
      bullish: integer(value.bullish, 'bullish'),
      bearish: integer(value.bearish, 'bearish'),
    };
  });
}

/** `GET /community/members/{id}/plan-record` (T-156, D-171). */
export function decodeSharedPlanRecord(body: unknown): SharedPlanRecord {
  const value = record(body, 'planRecord');
  const count = (field: string) => {
    const n = integer(value[field], field);
    if (n < 0) throw new Error(field + ' must not be negative');
    return n;
  };
  return {
    shared: count('shared'),
    waiting: count('waiting'),
    open: count('open'),
    closed: count('closed'),
    takeProfit: count('takeProfit'),
    stopLoss: count('stopLoss'),
    otherCloses: count('otherCloses'),
    notFilled: count('notFilled'),
    closedWithR: count('closedWithR'),
    averageRealizedR: nullableDecimal(
      value.averageRealizedR,
      'averageRealizedR',
    ),
    sharedAfterClose: count('sharedAfterClose'),
  };
}
