import type { AcademyAdminService } from './contracts';
import { integrationPending } from './errors';
import type { HttpClient } from './http-client';
import type {
  AcademyArticleDraft,
  AcademyArticleStatus,
  AcademyLevel,
  AdminAcademyArticle,
  AdminAcademyArticlePage,
  AdminAcademyArticleSummary,
  AdminAcademyTopic,
} from '../../types/domain';
import {
  instant,
  integer,
  list,
  nullableInstant,
  nullableText,
  oneOf,
  record,
  text,
} from './decode';

/**
 * `/admin/academy/**` (T-114, UC-36 content side), checked against
 * `AcademyAdminController`: `AdminArticleSummaryResponse` pages,
 * `AdminArticleResponse`, `ArticleRequest` and `AdminTopicResponse` lists.
 * Admin only; every change is audited by the backend (BR-57).
 */
const LEVELS: readonly AcademyLevel[] = [
  'BEGINNER',
  'INTERMEDIATE',
  'ADVANCED',
];
const STATUSES: readonly AcademyArticleStatus[] = [
  'DRAFT',
  'PUBLISHED',
  'HIDDEN',
];

function nullableInteger(value: unknown, name: string): number | null {
  return value === null || value === undefined ? null : integer(value, name);
}

function decodeSummary(body: unknown): AdminAcademyArticleSummary {
  const v = record(body, 'article');
  return {
    id: text(v.id, 'id'),
    slug: text(v.slug, 'slug'),
    title: text(v.title, 'title'),
    topicSlug: text(v.topicSlug, 'topicSlug'),
    topicName: text(v.topicName, 'topicName'),
    level: oneOf(LEVELS, v.level, 'level'),
    status: oneOf(STATUSES, v.status, 'status'),
    sortOrder: integer(v.sortOrder, 'sortOrder'),
    pathOrder: nullableInteger(v.pathOrder, 'pathOrder'),
    publishedAt: nullableInstant(v.publishedAt, 'publishedAt'),
    updatedAt: instant(v.updatedAt, 'updatedAt'),
  };
}

export function decodeAdminAcademyPage(body: unknown): AdminAcademyArticlePage {
  const v = record(body);
  return {
    items: list(v.items, 'items').map(decodeSummary),
    page: integer(v.page, 'page'),
    pageSize: integer(v.pageSize, 'pageSize'),
    total: integer(v.total, 'total'),
  };
}

export function decodeAdminAcademyArticle(body: unknown): AdminAcademyArticle {
  const v = record(body);
  return {
    id: text(v.id, 'id'),
    topic: text(v.topic, 'topic'),
    slug: text(v.slug, 'slug'),
    title: text(v.title, 'title'),
    summary: text(v.summary, 'summary'),
    body: text(v.body, 'body'),
    level: oneOf(LEVELS, v.level, 'level'),
    readingMinutes: integer(v.readingMinutes, 'readingMinutes'),
    sortOrder: integer(v.sortOrder, 'sortOrder'),
    pathOrder: nullableInteger(v.pathOrder, 'pathOrder'),
    appLink: nullableText(v.appLink, 'appLink'),
    coverImageUrl: nullableText(v.coverImageUrl, 'coverImageUrl'),
    coverCredit: nullableText(v.coverCredit, 'coverCredit'),
    status: oneOf(STATUSES, v.status, 'status'),
    publishedAt: nullableInstant(v.publishedAt, 'publishedAt'),
    createdAt: instant(v.createdAt, 'createdAt'),
    updatedAt: instant(v.updatedAt, 'updatedAt'),
    version: integer(v.version, 'version'),
  };
}

export function decodeAdminAcademyTopics(
  body: unknown,
): readonly AdminAcademyTopic[] {
  return list(body, 'topics').map((item) => {
    const v = record(item, 'topic');
    return {
      id: text(v.id, 'id'),
      slug: text(v.slug, 'slug'),
      name: text(v.name, 'name'),
      description: text(v.description, 'description'),
      sortOrder: integer(v.sortOrder, 'sortOrder'),
      articles: integer(v.articles, 'articles'),
      version: integer(v.version, 'version'),
    };
  });
}

/** The cover formats the backend signs for (`CloudinaryCoverStorage`). */
export const COVER_FORMATS = ['jpg', 'jpeg', 'png', 'webp'] as const;
/** The storage's limit for one image. */
export const COVER_MAX_BYTES = 10 * 1024 * 1024;

/** Why a cover photo was not uploaded. */
export class CoverUploadError extends Error {
  constructor(public readonly reason: 'format' | 'size' | 'storage') {
    super('cover upload: ' + reason);
    this.name = 'CoverUploadError';
  }
}

interface CoverForm {
  uploadUrl: string;
  apiKey: string;
  timestamp: number;
  signature: string;
  publicId: string;
  allowedFormats: readonly string[];
}

export function decodeCoverForm(body: unknown): CoverForm {
  const v = record(body);
  const uploadUrl = text(v.uploadUrl, 'uploadUrl');
  if (new URL(uploadUrl).protocol !== 'https:')
    throw new Error('uploadUrl must be https');
  return {
    uploadUrl,
    apiKey: text(v.apiKey, 'apiKey'),
    timestamp: integer(v.timestamp, 'timestamp'),
    signature: text(v.signature, 'signature'),
    publicId: text(v.publicId, 'publicId'),
    allowedFormats: list(v.allowedFormats, 'allowedFormats').map((f) =>
      text(f, 'allowedFormat').toLowerCase(),
    ),
  };
}

function formatOf(file: Pick<File, 'name'>): string {
  const dot = file.name.lastIndexOf('.');
  return dot < 0 ? '' : file.name.slice(dot + 1).toLowerCase();
}

/** Refuses, before any request, a file the storage would refuse. */
export function checkCover(file: Pick<File, 'name' | 'size'>): void {
  if (!(COVER_FORMATS as readonly string[]).includes(formatOf(file)))
    throw new CoverUploadError('format');
  if (file.size === 0 || file.size > COVER_MAX_BYTES)
    throw new CoverUploadError('size');
}

/**
 * Posts the photo with the signed fields; the storage answers with the
 * stored photo's https address (`secure_url`), which the backend checks
 * belongs to its folder before it keeps it.
 */
function sendCover(
  file: File,
  form: CoverForm,
  onProgress?: (share: number) => void,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const body = new FormData();
    body.append('file', file);
    body.append('api_key', form.apiKey);
    body.append('timestamp', String(form.timestamp));
    body.append('signature', form.signature);
    body.append('public_id', form.publicId);
    body.append('allowed_formats', form.allowedFormats.join(','));
    body.append('overwrite', 'false');
    const request = new XMLHttpRequest();
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress?.(event.loaded / event.total);
    };
    request.onload = () => {
      if (request.status >= 200 && request.status < 300) {
        try {
          const address = text(
            record(JSON.parse(request.responseText)).secure_url,
            'secure_url',
          );
          onProgress?.(1);
          resolve(address);
          return;
        } catch {
          // An answer without the address is the storage's failure.
        }
      }
      reject(new CoverUploadError('storage'));
    };
    request.onerror = () => reject(new CoverUploadError('storage'));
    request.open('POST', form.uploadUrl);
    request.send(body);
  });
}

/** Used while no API base URL is configured. */
export function createPendingAcademyAdminService(): AcademyAdminService {
  return {
    articles: async () => integrationPending(),
    article: async () => integrationPending(),
    create: async () => integrationPending(),
    update: async () => integrationPending(),
    publish: async () => integrationPending(),
    hide: async () => integrationPending(),
    remove: async () => integrationPending(),
    topics: async () => integrationPending(),
    removeTopic: async () => integrationPending(),
    uploadCover: async () => integrationPending(),
  };
}

const id = (value: string) => encodeURIComponent(value);
const withSignal = (signal?: AbortSignal) => (signal ? { signal } : {});
const noContent = () => undefined;

function payload(draft: AcademyArticleDraft, version?: number) {
  return { ...draft, ...(version === undefined ? {} : { version }) };
}

/** The Admin's Academy calls with the bearer token. */
export function createHttpAcademyAdminService(
  http: HttpClient,
): AcademyAdminService {
  return {
    articles: (q, signal) => {
      const params = new URLSearchParams({
        page: String(q.page),
        pageSize: String(q.pageSize),
      });
      if (q.status) params.set('status', q.status);
      if (q.topic) params.set('topic', q.topic);
      return http.request({
        path: 'admin/academy/articles?' + params.toString(),
        decode: decodeAdminAcademyPage,
        ...withSignal(signal),
      });
    },
    article: (articleId, signal) =>
      http.request({
        path: 'admin/academy/articles/' + id(articleId),
        decode: decodeAdminAcademyArticle,
        ...withSignal(signal),
      }),
    create: (draft) =>
      http.request({
        path: 'admin/academy/articles',
        method: 'POST',
        body: payload(draft),
        decode: decodeAdminAcademyArticle,
      }),
    update: (articleId, draft, version) =>
      http.request({
        path: 'admin/academy/articles/' + id(articleId),
        method: 'PUT',
        body: payload(draft, version),
        decode: decodeAdminAcademyArticle,
      }),
    publish: (articleId) =>
      http.request({
        path: 'admin/academy/articles/' + id(articleId) + '/publish',
        method: 'POST',
        decode: decodeAdminAcademyArticle,
      }),
    hide: (articleId) =>
      http.request({
        path: 'admin/academy/articles/' + id(articleId) + '/hide',
        method: 'POST',
        decode: decodeAdminAcademyArticle,
      }),
    remove: (articleId) =>
      http.request({
        path: 'admin/academy/articles/' + id(articleId),
        method: 'DELETE',
        decode: noContent,
      }),
    topics: (signal) =>
      http.request({
        path: 'admin/academy/topics',
        decode: decodeAdminAcademyTopics,
        ...withSignal(signal),
      }),
    removeTopic: (topicId) =>
      http.request({
        path: 'admin/academy/topics/' + id(topicId),
        method: 'DELETE',
        decode: noContent,
      }),
    uploadCover: async (file, onProgress) => {
      checkCover(file);
      const form = await http.request({
        path: 'admin/academy/covers/upload-signature',
        method: 'POST',
        decode: decodeCoverForm,
      });
      if (!form.allowedFormats.includes(formatOf(file)))
        throw new CoverUploadError('format');
      return sendCover(file, form, onProgress);
    },
  };
}
