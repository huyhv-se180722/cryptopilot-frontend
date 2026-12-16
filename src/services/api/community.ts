import type { CommunityService, ReactionTarget } from './contracts';
import { ServiceError, integrationPending } from './errors';
import type { HttpClient } from './http-client';
import type {
  PostAuthor,
  PostMediaKind,
  PostMediaRef,
} from '../../types/domain';
import { list, nullableText, record, text } from './decode';
import {
  decodeCoinDiscussion,
  decodeComment,
  decodeCommentPage,
  decodeEngagement,
  decodeInfluencers,
  decodeMember,
  decodeMemberCommentPage,
  decodePostDetail,
  decodePostPage,
  decodeSharedPlanRecord,
  decodeTokenMentions,
  decodeTrendingCoins,
  decodeCoinSentiment,
  decodeUploadForm,
  decodeVotes,
  encodePostDraft,
  type UploadForm,
} from './community-dto';

function decodeAuthors(body: unknown): PostAuthor[] {
  return list(body, 'members').map((item) => {
    const value = record(item, 'member');
    return {
      userId: text(value.userId, 'userId'),
      displayName: nullableText(value.displayName, 'displayName'),
      avatarUrl: nullableText(value.avatarUrl, 'avatarUrl'),
    };
  });
}

/** Used while no API base URL is configured. */
export function createPendingCommunityService(): CommunityService {
  return {
    feed: async () => integrationPending(),
    pinned: async () => integrationPending(),
    coinDiscussion: async () => integrationPending(),
    post: async () => integrationPending(),
    create: async () => integrationPending(),
    update: async () => integrationPending(),
    remove: async () => integrationPending(),
    react: async () => integrationPending(),
    comments: async () => integrationPending(),
    comment: async () => integrationPending(),
    editComment: async () => integrationPending(),
    removeComment: async () => integrationPending(),
    report: async () => integrationPending(),
    reportComment: async () => integrationPending(),
    member: async () => integrationPending(),
    planRecord: async () => integrationPending(),
    tokenMentions: async () => integrationPending(),
    memberComments: async () => integrationPending(),
    memberReactions: async () => integrationPending(),
    vote: async () => integrationPending(),
    follow: async () => integrationPending(),
    block: async () => integrationPending(),
    influencers: async () => integrationPending(),
    trendingCoins: async () => integrationPending(),
    coinSentiment: async () => integrationPending(),
    searchMembers: async () => integrationPending(),
    upload: async () => integrationPending(),
  };
}

const id = (value: string) => encodeURIComponent(value);
const noContent = () => undefined;
const withSignal = (signal?: AbortSignal) => (signal ? { signal } : {});

function query(values: Record<string, string | number | undefined>) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(values))
    if (value !== undefined && value !== '') params.set(key, String(value));
  const text = params.toString();
  return text ? '?' + text : '';
}

function reactionPath(target: ReactionTarget) {
  return target.kind === 'post'
    ? 'posts/' + id(target.id) + '/' + target.action
    : 'comments/' + id(target.id) + '/like';
}

/** "5 MB", as the backend names the limit in MSG32. */
export function sizeLimit(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  return (Number.isInteger(mb) ? String(mb) : mb.toFixed(1)) + ' MB';
}

/**
 * The same answer the backend gives for a file outside BR-44 (MSG32): the
 * limit it broke, its size ("100 MB") or, for a video too long, its length
 * ("300 seconds", as the backend's MediaRules names it; R1-07).
 */
export function mediaError(
  form: Pick<UploadForm, 'maxBytes'>,
  limit: string = sizeLimit(form.maxBytes),
): ServiceError {
  return new ServiceError(
    'The file is outside the limits.',
    'HTTP_ERROR',
    400,
    {
      status: 400,
      code: 'MEDIA_INVALID',
      messageCode: 'MSG32',
      messageArgs: [limit],
      fieldErrors: {},
    },
  );
}
function mediaRejected(
  form: Pick<UploadForm, 'maxBytes'>,
  limit?: string,
): never {
  throw mediaError(form, limit);
}

/** A video's length limit as MSG32 names it: "300 seconds". */
export function durationLimit(seconds: number): string {
  return seconds + ' seconds';
}

const ALIASES: Readonly<Record<string, string>> = { jpeg: 'jpg' };

/** The file's format as the storage names it, from its type or name. */
export function fileFormat(file: Pick<File, 'name' | 'type'>): string {
  const fromType = file.type.split('/')[1];
  const fromName = file.name.includes('.')
    ? file.name.slice(file.name.lastIndexOf('.') + 1)
    : '';
  const raw = (fromType || fromName).toLowerCase();
  return ALIASES[raw] ?? raw;
}

/** Checks a file against its signed form before uploading it (BR-44). */
export function checkFile(
  file: Pick<File, 'name' | 'type' | 'size'>,
  form: UploadForm,
  durationSeconds: number | null,
): void {
  if (!form.allowedFormats.includes(fileFormat(file))) mediaRejected(form);
  if (file.size === 0 || file.size > form.maxBytes) mediaRejected(form);
  if (
    form.maxDurationSeconds !== null &&
    durationSeconds !== null &&
    durationSeconds > form.maxDurationSeconds
  )
    mediaRejected(form, durationLimit(form.maxDurationSeconds));
}

/** A video's length read from its metadata, or null when it cannot be read. */
function videoDuration(file: File): Promise<number | null> {
  if (typeof URL.createObjectURL !== 'function') return Promise.resolve(null);
  return new Promise((resolve) => {
    const video = document.createElement('video');
    const url = URL.createObjectURL(file);
    const done = (value: number | null) => {
      clearTimeout(timer);
      URL.revokeObjectURL(url);
      resolve(value);
    };
    const timer = setTimeout(() => done(null), 5_000);
    video.preload = 'metadata';
    video.onloadedmetadata = () =>
      done(Number.isFinite(video.duration) ? video.duration : null);
    video.onerror = () => done(null);
    video.src = url;
  });
}

/**
 * Posts the file to the storage with the signed fields (D-98). Any failure
 * of the storage is the file's (MSG32); the backend reads the stored file
 * back before it attaches it. The member page's images use it too (D-99).
 */
export function send(
  file: File,
  form: UploadForm,
  onProgress?: (share: number) => void,
  signal?: AbortSignal,
): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason);
      return;
    }
    const body = new FormData();
    body.append('file', file);
    body.append('api_key', form.apiKey);
    body.append('timestamp', String(form.timestamp));
    body.append('signature', form.signature);
    body.append('public_id', form.publicId);
    body.append('allowed_formats', form.allowedFormats.join(','));
    body.append('overwrite', String(form.overwrite));
    const request = new XMLHttpRequest();
    const abort = () => request.abort();
    signal?.addEventListener('abort', abort, { once: true });
    const finish = () => signal?.removeEventListener('abort', abort);
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress?.(event.loaded / event.total);
    };
    request.onload = () => {
      finish();
      if (request.status >= 200 && request.status < 300) {
        onProgress?.(1);
        resolve();
        return;
      }
      reject(mediaError(form));
    };
    request.onerror = () => {
      finish();
      reject(mediaError(form));
    };
    request.onabort = () => {
      finish();
      reject(signal?.reason ?? new DOMException('Aborted', 'AbortError'));
    };
    request.open('POST', form.uploadUrl);
    request.send(body);
  });
}

/** `/posts/**`, `/comments/**`, `/media/**`, `/community/**` (D-98, D-99). */
export function createHttpCommunityService(http: HttpClient): CommunityService {
  return {
    feed: (q, signal) =>
      http.request({
        path:
          'posts' +
          query({
            tab: q.tab,
            coin: q.coin,
            market: q.market?.toUpperCase(),
            author: q.author,
            q: q.q,
            withPlan: q.withPlan ? 'true' : undefined,
            planId: q.planId,
            page: q.page,
            pageSize: q.pageSize,
          }),
        decode: decodePostPage,
        ...withSignal(signal),
      }),
    pinned: (q, signal) =>
      http.request({
        path:
          'posts/pinned' +
          query({ category: q.category, page: q.page, pageSize: q.pageSize }),
        decode: decodePostPage,
        ...withSignal(signal),
      }),
    coinDiscussion: (symbol, signal) =>
      http.request({
        path: 'posts/coins/' + id(symbol) + '/discussion',
        decode: decodeCoinDiscussion,
        ...withSignal(signal),
      }),
    post: (postId, signal) =>
      http.request({
        path: 'posts/' + id(postId),
        decode: decodePostDetail,
        ...withSignal(signal),
      }),
    create: (draft) =>
      http.request({
        path: 'posts',
        method: 'POST',
        body: encodePostDraft(draft),
        decode: decodePostDetail,
      }),
    update: (postId, draft) =>
      http.request({
        path: 'posts/' + id(postId),
        method: 'PUT',
        body: encodePostDraft(draft),
        decode: decodePostDetail,
      }),
    remove: (postId) =>
      http.request({
        path: 'posts/' + id(postId),
        method: 'DELETE',
        decode: noContent,
      }),
    react: (target, active) =>
      http.request({
        path: reactionPath(target),
        method: active ? 'POST' : 'DELETE',
        decode: decodeEngagement,
      }),
    comments: (postId, page, pageSize, signal) =>
      http.request({
        path: 'posts/' + id(postId) + '/comments' + query({ page, pageSize }),
        decode: decodeCommentPage,
        ...withSignal(signal),
      }),
    comment: (postId, content, parentCommentId) =>
      http.request({
        path: 'posts/' + id(postId) + '/comments',
        method: 'POST',
        body: { content, parentCommentId },
        decode: decodeComment,
      }),
    editComment: (commentId, content) =>
      http.request({
        path: 'comments/' + id(commentId),
        method: 'PUT',
        body: { content },
        decode: decodeComment,
      }),
    removeComment: (commentId) =>
      http.request({
        path: 'comments/' + id(commentId),
        method: 'DELETE',
        decode: noContent,
      }),
    report: async (postId, report) => {
      await http.request({
        path: 'posts/' + id(postId) + '/reports',
        method: 'POST',
        body: { reason: report.reason, description: report.description },
        decode: noContent,
      });
    },
    reportComment: async (commentId, report) => {
      await http.request({
        path: 'comments/' + id(commentId) + '/reports',
        method: 'POST',
        body: { reason: report.reason, description: report.description },
        decode: noContent,
      });
    },
    member: (memberId, signal) =>
      http.request({
        path: 'community/members/' + id(memberId),
        decode: decodeMember,
        ...withSignal(signal),
      }),
    planRecord: (memberId, signal) =>
      http.request({
        path: 'community/members/' + id(memberId) + '/plan-record',
        decode: decodeSharedPlanRecord,
        ...withSignal(signal),
      }),
    tokenMentions: (memberId, limit, signal) =>
      http.request({
        path:
          'community/members/' +
          id(memberId) +
          '/token-mentions' +
          query({ limit }),
        decode: decodeTokenMentions,
        ...withSignal(signal),
      }),
    memberComments: (memberId, page, pageSize, signal) =>
      http.request({
        path:
          'community/members/' +
          id(memberId) +
          '/comments' +
          query({ page, pageSize }),
        decode: decodeMemberCommentPage,
        ...withSignal(signal),
      }),
    memberReactions: (memberId, page, pageSize, signal) =>
      http.request({
        path:
          'community/members/' +
          id(memberId) +
          '/reactions' +
          query({ page, pageSize }),
        decode: decodePostPage,
        ...withSignal(signal),
      }),
    vote: (postId, sentiment) =>
      http.request({
        path: 'posts/' + id(postId) + '/vote',
        method: sentiment ? 'PUT' : 'DELETE',
        ...(sentiment ? { body: { sentiment } } : {}),
        decode: decodeVotes,
      }),
    follow: (memberId, active) =>
      http.request({
        path: 'community/members/' + id(memberId) + '/follow',
        method: active ? 'POST' : 'DELETE',
        decode: decodeEngagement,
      }),
    block: (memberId, active) =>
      http.request({
        path: 'community/members/' + id(memberId) + '/block',
        method: active ? 'POST' : 'DELETE',
        decode: decodeEngagement,
      }),
    influencers: (rank, limit, signal) =>
      http.request({
        path: 'community/influencers' + query({ rank, limit }),
        decode: decodeInfluencers,
        ...withSignal(signal),
      }),
    trendingCoins: (limit, signal) =>
      http.request({
        path: 'posts/trending-coins' + query({ limit }),
        decode: decodeTrendingCoins,
        ...withSignal(signal),
      }),
    coinSentiment: (signal) =>
      http.request({
        path: 'posts/coin-sentiment',
        decode: decodeCoinSentiment,
        ...withSignal(signal),
      }),
    searchMembers: (q, signal) =>
      http.request({
        path: 'community/members' + query({ q }),
        decode: decodeAuthors,
        ...withSignal(signal),
      }),
    upload: async (
      file: File,
      kind: PostMediaKind,
      onProgress?: (share: number) => void,
      signal?: AbortSignal,
    ): Promise<PostMediaRef> => {
      const form = await http.request({
        path: 'media/upload-signature',
        method: 'POST',
        body: { mediaType: kind },
        decode: decodeUploadForm,
        ...withSignal(signal),
      });
      if (form.kind !== kind) mediaRejected(form);
      checkFile(
        file,
        form,
        kind === 'VIDEO' && form.maxDurationSeconds !== null
          ? await videoDuration(file)
          : null,
      );
      await send(file, form, onProgress, signal);
      return { publicId: form.publicId, kind };
    },
  };
}
