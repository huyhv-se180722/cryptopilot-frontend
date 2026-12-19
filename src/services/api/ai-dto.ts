import type {
  AiAnswerPush,
  AiAskResult,
  AiConfiguration,
  AiConversation,
  AiKeyGroup,
  AiKeyOverview,
  AiKeyState,
  AiKeyStatus,
  AiModelUsage,
  AiNewsBackup,
  AiOpenRouterStatus,
  AiUsage,
  AiConversationTopic,
  AiConversationPage,
  AiMessage,
  AiMessagePage,
  AiMessageSource,
  AiMessageStatus,
  AiQuota,
  AiSenderRole,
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

/**
 * Decoders for `/ai/**` and `/admin/ai-configurations` (UC-35, UC-36,
 * UC-50, BR-50), checked against backend `feature/UC-50`
 * (`ConversationResponse`, `MessageResponse`, `AskResponse`,
 * `QuotaResponse`, `AiAnswerPush`, `AiConfigurationResponse`).
 */
const ROLES: readonly AiSenderRole[] = ['USER', 'ASSISTANT'];
const STATUSES: readonly AiMessageStatus[] = ['PENDING', 'COMPLETED', 'FAILED'];

function count(value: unknown, name: string): number {
  const n = integer(value, name);
  if (n < 0) throw new Error(name + ' must not be negative');
  return n;
}

function nullableCount(value: unknown, name: string): number | null {
  return value === null || value === undefined ? null : count(value, name);
}

const AI_TOPICS: readonly AiConversationTopic[] = [
  'GENERAL',
  'MARKET',
  'MY_TRADING',
];

export function decodeAiConversation(body: unknown): AiConversation {
  const value = record(body, 'conversation');
  return {
    id: text(value.id, 'id'),
    title: nullableText(value.title, 'title'),
    topic: oneOf(AI_TOPICS, value.topic, 'topic'),
    pairId: nullableText(value.pairId, 'pairId'),
    createdAt: instant(value.createdAt, 'createdAt'),
    updatedAt: instant(value.updatedAt, 'updatedAt'),
  };
}

export function decodeAiConversationPage(body: unknown): AiConversationPage {
  const value = record(body);
  return {
    items: list(value.items, 'items').map(decodeAiConversation),
    page: count(value.page, 'page'),
    pageSize: count(value.pageSize, 'pageSize'),
    total: count(value.total, 'total'),
  };
}

export function decodeAiMessage(body: unknown): AiMessage {
  const value = record(body, 'message');
  return {
    id: text(value.id, 'id'),
    conversationId: text(value.conversationId, 'conversationId'),
    role: oneOf(ROLES, value.role, 'role'),
    // A failed answer has no text.
    content: typeof value.content === 'string' ? value.content : '',
    status: oneOf(STATUSES, value.status, 'status'),
    createdAt: instant(value.createdAt, 'createdAt'),
    sources: decodeAiMessageSources(value.sources),
  };
}

function optionalText(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value : null;
}

/**
 * The articles an answer cites (T-074). Lenient on purpose: a source that
 * is not an http(s) link, or not an object, is dropped rather than failing
 * the whole conversation, so no other scheme ever reaches an `href`.
 */
export function decodeAiMessageSources(
  value: unknown,
): readonly AiMessageSource[] {
  if (!Array.isArray(value)) return [];
  const sources: AiMessageSource[] = [];
  for (const item of value as unknown[]) {
    if (item === null || typeof item !== 'object') continue;
    const source = item as Record<string, unknown>;
    const url = optionalText(source.url);
    const ref = source.ref;
    if (url === null || !/^https?:\/\//i.test(url)) continue;
    if (typeof ref !== 'number' || !Number.isInteger(ref) || ref < 1) continue;
    const publishedAt = optionalText(source.publishedAt);
    sources.push({
      ref,
      origin: optionalText(source.origin) ?? 'SYSTEM',
      headline: optionalText(source.headline),
      outlet: optionalText(source.outlet),
      publishedAt:
        publishedAt !== null && !Number.isNaN(Date.parse(publishedAt))
          ? publishedAt
          : null,
      url,
    });
  }
  return sources;
}

export function decodeAiMessagePage(body: unknown): AiMessagePage {
  const value = record(body);
  return {
    items: list(value.items, 'items').map(decodeAiMessage),
    page: count(value.page, 'page'),
    pageSize: count(value.pageSize, 'pageSize'),
    total: count(value.total, 'total'),
  };
}

export function decodeAiQuota(body: unknown): AiQuota {
  const value = record(body, 'quota');
  return {
    limit: nullableCount(value.limit, 'limit'),
    used: count(value.used, 'used'),
    remaining: nullableCount(value.remaining, 'remaining'),
    resetsAt: instant(value.resetsAt, 'resetsAt'),
    canAsk: flag(value.canAsk, 'canAsk'),
    performanceContext: flag(value.performanceContext, 'performanceContext'),
  };
}

export function decodeAiAskResult(body: unknown): AiAskResult {
  const value = record(body);
  return {
    question: decodeAiMessage(value.question),
    quota: decodeAiQuota(value.quota),
  };
}

export function decodeAiAnswerPush(body: unknown): AiAnswerPush {
  const value = record(body, 'push');
  return {
    conversationId: text(value.conversationId, 'conversationId'),
    questionId: text(value.questionId, 'questionId'),
    status: oneOf(STATUSES, value.status, 'status'),
    answer:
      value.answer === null || value.answer === undefined
        ? null
        : decodeAiMessage(value.answer),
  };
}

export function decodeAiConfiguration(body: unknown): AiConfiguration {
  const value = record(body, 'configuration');
  return {
    id: text(value.id, 'id'),
    modelName: text(value.modelName, 'modelName'),
    systemPrompt: text(value.systemPrompt, 'systemPrompt'),
    temperature: decimal(value.temperature, 'temperature'),
    maxOutputTokens: count(value.maxOutputTokens, 'maxOutputTokens'),
    disclaimer: text(value.disclaimer, 'disclaimer'),
    active: flag(value.active, 'active'),
    createdAt: instant(value.createdAt, 'createdAt'),
    updatedAt: instant(value.updatedAt, 'updatedAt'),
    updatedBy: nullableText(value.updatedBy, 'updatedBy'),
  };
}

export function decodeAiConfigurations(
  body: unknown,
): readonly AiConfiguration[] {
  return list(body, 'configurations').map(decodeAiConfiguration);
}

const KEY_GROUPS: readonly AiKeyGroup[] = [
  'NEWS',
  'CHAT',
  'OPENROUTER',
  'NEWS_BACKUP',
];
const KEY_STATES: readonly AiKeyState[] = [
  'UNUSED',
  'IN_USE',
  'OK',
  'RATE_LIMITED',
  'REFUSED',
  'UNKNOWN',
];

function decodeAiUsage(body: unknown, name: string): AiUsage {
  const value = record(body, name);
  return {
    calls: count(value.calls, name + '.calls'),
    inputTokens: count(value.inputTokens, name + '.inputTokens'),
    outputTokens: count(value.outputTokens, name + '.outputTokens'),
    cost: decimal(value.cost, name + '.cost'),
  };
}

function decodeAiKeyStatus(body: unknown): AiKeyStatus {
  const value = record(body, 'key');
  return {
    id: text(value.id, 'id'),
    group: oneOf(KEY_GROUPS, value.group, 'group'),
    last4: text(value.last4, 'last4'),
    state: oneOf(KEY_STATES, value.state, 'state'),
    lastUsedAt: nullableInstant(value.lastUsedAt, 'lastUsedAt'),
    lastErrorAt: nullableInstant(value.lastErrorAt, 'lastErrorAt'),
    lastError: nullableText(value.lastError, 'lastError'),
    today: decodeAiUsage(value.today, 'today'),
    total: decodeAiUsage(value.total, 'total'),
  };
}

function decodeAiModelUsage(body: unknown): AiModelUsage {
  const value = record(body, 'model');
  return {
    model: text(value.model, 'model'),
    today: decodeAiUsage(value.today, 'today'),
    total: decodeAiUsage(value.total, 'total'),
  };
}

function decodeAiOpenRouter(body: unknown): AiOpenRouterStatus | null {
  if (body === null || body === undefined) return null;
  const value = record(body, 'openRouter');
  return {
    key: decodeAiKeyStatus(value.key),
    totalCredits: nullableDecimal(value.totalCredits, 'totalCredits'),
    totalUsage: nullableDecimal(value.totalUsage, 'totalUsage'),
    keyLimit: nullableDecimal(value.keyLimit, 'keyLimit'),
    keyLimitRemaining: nullableDecimal(
      value.keyLimitRemaining,
      'keyLimitRemaining',
    ),
    keyLimitReset: nullableText(value.keyLimitReset, 'keyLimitReset'),
    keyUsageDaily: nullableDecimal(value.keyUsageDaily, 'keyUsageDaily'),
    keyUsageMonthly: nullableDecimal(value.keyUsageMonthly, 'keyUsageMonthly'),
    keyExpiresAt: nullableInstant(value.keyExpiresAt, 'keyExpiresAt'),
    models: list(value.models, 'models').map(decodeAiModelUsage),
  };
}

function decodeAiNewsBackup(body: unknown): AiNewsBackup | null {
  if (body === null || body === undefined) return null;
  const value = record(body, 'newsBackup');
  return {
    enabled: flag(value.enabled, 'enabled'),
    dailyLimit: integer(value.dailyLimit, 'dailyLimit'),
    usedToday: integer(value.usedToday, 'usedToday'),
    model: nullableText(value.model, 'model'),
    key:
      value.key === null || value.key === undefined
        ? null
        : decodeAiKeyStatus(value.key),
  };
}

/** `AiKeyOverviewResponse` of `GET /admin/ai-keys` (UC-50). */
export function decodeAiKeyOverview(body: unknown): AiKeyOverview {
  const value = record(body, 'keys');
  return {
    checkedAt: instant(value.checkedAt, 'checkedAt'),
    serviceReachable: flag(value.serviceReachable, 'serviceReachable'),
    openRouter: decodeAiOpenRouter(value.openRouter),
    keys: list(value.keys, 'keys').map(decodeAiKeyStatus),
    newsBackup: decodeAiNewsBackup(value.newsBackup),
  };
}
