import { RefreshCw } from 'lucide-react';
import { ErrorState } from '../../../components/feedback/States';
import { Badge, type Tone } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Skeleton } from '../../../components/ui/Skeleton';
import { Switch } from '../../../components/ui/Switch';
import { Table, type Column } from '../../../components/ui/Table';
import { useCopy } from '../../../hooks/use-copy';
import { useToast } from '../../../hooks/use-toast';
import { formatCopy } from '../../../i18n/copy';
import { errorText } from '../../../i18n/messages';
import type {
  AiKeyOverview,
  AiKeyState,
  AiKeyStatus,
  AiModelUsage,
  AiNewsBackup,
  AiOpenRouterStatus,
  AiUsage,
} from '../../../types/domain';
import { formatInstantLocal } from '../../../utils/instant-format';
import { modelName } from '../chat-models';
import { useAiKeys, useSetNewsBackup } from '../hooks/use-ai-admin';
import { compactCount, creditLeft, fullCount, usd } from '../key-figures';

type Copy = ReturnType<typeof useCopy>['aiAdmin'];

const STATE_TONE: Record<AiKeyState, Tone> = {
  UNUSED: 'neutral',
  IN_USE: 'success',
  OK: 'info',
  RATE_LIMITED: 'warning',
  REFUSED: 'danger',
  UNKNOWN: 'neutral',
};

/**
 * The AI Service's keys on SCR-42 (UC-50): the paid OpenRouter key with its
 * credit and what each model spent, the free backup key of the chat, the
 * free news keys, and the news summaries' paid backup with its switch.
 * Every figure shows today, with every day counted under it. A key is only
 * ever named by its last four characters.
 */
export function AiKeyStatusCard() {
  const copy = useCopy();
  const t = copy.aiAdmin;
  const keys = useAiKeys();
  let body;
  if (keys.isPending) {
    body = (
      <div className="grid gap-2 p-5">
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  } else if (keys.isError) {
    body = (
      <div className="p-5">
        <ErrorState
          title={t.keysLoadError}
          message={errorText(copy, keys.error)}
          onRetry={() => void keys.refetch()}
          variant="inline"
        />
      </div>
    );
  } else {
    body = <Overview overview={keys.data} copy={copy} />;
  }
  return (
    <section
      aria-labelledby="ai-keys-title"
      className="overflow-hidden rounded-xl border border-line bg-surface"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
        <div className="grid gap-0.5">
          <h2 id="ai-keys-title" className="m-0 text-base font-semibold">
            {t.keysTitle}
          </h2>
          {keys.data && (
            <p className="m-0 text-xs text-muted">
              {formatCopy(t.keysUpdated, {
                time: formatInstantLocal(keys.data.checkedAt),
              })}
            </p>
          )}
        </div>
        <Button
          variant="secondary"
          size="sm"
          disabled={keys.isFetching}
          onClick={() => void keys.refetch()}
        >
          <RefreshCw size={14} aria-hidden="true" />
          {t.keysRefresh}
        </Button>
      </div>
      {body}
    </section>
  );
}

function Overview({
  overview,
  copy,
}: {
  overview: AiKeyOverview;
  copy: ReturnType<typeof useCopy>;
}) {
  const t = copy.aiAdmin;
  const backup = overview.keys.filter((key) => key.group === 'CHAT');
  const news = overview.keys.filter((key) => key.group === 'NEWS');
  return (
    <>
      {!overview.serviceReachable && (
        <p
          role="status"
          className="m-0 border-b border-line bg-warning-soft px-5 py-2.5 text-sm text-fg"
        >
          {t.keysUnreachable}
        </p>
      )}
      {overview.openRouter && (
        <OpenRouter openRouter={overview.openRouter} t={t} />
      )}
      <KeyGroup title={t.backupTitle} role={t.backupRole} keys={backup} t={t} />
      <KeyGroup title={t.newsTitle} role={t.newsRole} keys={news} t={t} />
      {overview.newsBackup && (
        <NewsBackup
          backup={overview.newsBackup}
          newsKeys={news.length}
          serviceReachable={overview.serviceReachable}
          copy={copy}
        />
      )}
      <p className="m-0 border-t border-line bg-page-alt px-5 py-3 text-xs text-muted">
        {t.keysFootnote}
      </p>
    </>
  );
}

function OpenRouter({
  openRouter,
  t,
}: {
  openRouter: AiOpenRouterStatus;
  t: Copy;
}) {
  const credit = creditLeft(openRouter.totalCredits, openRouter.totalUsage);
  const columns: Column<AiModelUsage>[] = [
    {
      id: 'model',
      header: t.keysColModelUsage,
      render: (row) => (
        <span className="font-medium text-fg">
          {modelName(row.model.slice(row.model.indexOf('/') + 1))}
        </span>
      ),
    },
    ...figureColumns<AiModelUsage>(t, true),
  ];
  return (
    <div className="grid gap-4 px-5 py-5">
      <div className="grid gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold">OpenRouter</span>
          <span className="text-xs text-muted">{t.openRouterRole}</span>
          <StateBadge state={openRouter.key.state} t={t} />
        </div>
        {credit && openRouter.totalCredits && openRouter.totalUsage ? (
          <>
            <p className="m-0 flex flex-wrap items-baseline gap-2">
              <span className="text-2xl font-bold">{usd(credit.left)}</span>
              <span className="text-sm text-muted">
                {t.openRouterLeft} ·{' '}
                {formatCopy(t.openRouterSpent, {
                  spent: usd(openRouter.totalUsage),
                  credits: usd(openRouter.totalCredits),
                })}
              </span>
            </p>
            <div
              role="img"
              aria-label={formatCopy(t.openRouterUsedShare, {
                percent: Math.round(credit.usedPercent) + '%',
              })}
              className="h-2 max-w-xl overflow-hidden rounded-full bg-page-alt"
            >
              <div
                className="h-full rounded-full bg-primary"
                style={{ width: credit.usedPercent + '%' }}
              />
            </div>
          </>
        ) : (
          <p className="m-0 text-sm text-muted">{t.openRouterNoCredit}</p>
        )}
        <OpenRouterKeyLine openRouter={openRouter} t={t} />
      </div>
      {openRouter.models.length > 0 && (
        <Table
          caption={t.keysColModelUsage}
          columns={columns}
          rows={openRouter.models}
          rowKey={(row) => row.model}
          dense
          cards
        />
      )}
    </div>
  );
}

/** The key's own limit and expiry, when it has them. */
function OpenRouterKeyLine({
  openRouter,
  t,
}: {
  openRouter: AiOpenRouterStatus;
  t: Copy;
}) {
  const parts: string[] = [];
  if (openRouter.keyLimit !== null && openRouter.keyLimitRemaining !== null) {
    parts.push(
      formatCopy(t.openRouterKeyLimit, {
        remaining: usd(openRouter.keyLimitRemaining),
        limit: usd(openRouter.keyLimit),
      }),
    );
  }
  if (openRouter.keyExpiresAt !== null) {
    parts.push(
      formatCopy(t.openRouterExpires, {
        date: formatInstantLocal(openRouter.keyExpiresAt).slice(0, 10),
      }),
    );
  }
  if (parts.length === 0) return null;
  return <p className="m-0 text-xs text-muted">{parts.join(' · ')}</p>;
}

/**
 * The news summaries' paid backup: what it is, the administrator's switch,
 * today's use against the daily limit, and its key. It answers only when
 * every free news key fails; off, the news uses the free keys only.
 */
function NewsBackup({
  backup,
  newsKeys,
  serviceReachable,
  copy,
}: {
  backup: AiNewsBackup;
  newsKeys: number;
  serviceReachable: boolean;
  copy: ReturnType<typeof useCopy>;
}) {
  const t = copy.aiAdmin;
  const { show } = useToast();
  const toggle = useSetNewsBackup();
  const pending = toggle.state.status === 'pending';
  const missing = serviceReachable && backup.model === null;
  const model = backup.model
    ? modelName(backup.model.slice(backup.model.indexOf('/') + 1))
    : null;
  const spent = backup.usedToday >= backup.dailyLimit;
  return (
    <div className="grid gap-2 border-t border-line px-5 pt-4 pb-5">
      <div className="flex flex-wrap items-baseline gap-2">
        <h3 className="m-0 text-sm font-semibold">{t.newsBackupTitle}</h3>
        <span className="text-xs text-muted">
          {formatCopy(t.newsBackupRole, {
            model: model ?? t.newsBackupModelUnknown,
            count: String(newsKeys),
          })}
        </span>
      </div>
      <Switch
        label={t.newsBackupSwitch}
        description={t.newsBackupSwitchHint}
        // A paid switch: a click beside it must not turn it on.
        labelClickable={false}
        checked={backup.enabled}
        // Turning it off always works; on needs an OpenRouter key.
        disabled={pending || (!backup.enabled && missing)}
        onChange={(event) => {
          const enabled = event.target.checked;
          void toggle.run(enabled).then((outcome) => {
            if (outcome.status === 'success') {
              show({
                tone: 'success',
                message: enabled ? t.newsBackupOn : t.newsBackupOff,
              });
            } else if (outcome.status === 'error') {
              show({ tone: 'error', message: errorText(copy, outcome.error) });
            }
          });
        }}
      />
      {missing && (
        <p className="m-0 text-sm text-muted">{t.newsBackupMissing}</p>
      )}
      <p className="m-0 text-sm" role="status">
        {formatCopy(t.newsBackupToday, {
          used: fullCount(backup.usedToday),
          limit: fullCount(backup.dailyLimit),
        })}
        {backup.enabled && spent && (
          <span className="text-muted"> · {t.newsBackupSpent}</span>
        )}
      </p>
      {backup.key && (
        <Table
          caption={t.newsBackupTitle}
          columns={keyColumns(t, true)}
          rows={[backup.key]}
          rowKey={(key) => key.id}
          dense
          cards
        />
      )}
    </div>
  );
}

function KeyGroup({
  title,
  role,
  keys,
  t,
}: {
  title: string;
  role: string;
  keys: readonly AiKeyStatus[];
  t: Copy;
}) {
  return (
    <div className="grid gap-2 border-t border-line px-5 pt-4 pb-5">
      <div className="flex flex-wrap items-baseline gap-2">
        <h3 className="m-0 text-sm font-semibold">{title}</h3>
        <span className="text-xs text-muted">{role}</span>
      </div>
      <Table
        caption={title}
        columns={keyColumns(t, false)}
        rows={keys}
        rowKey={(key) => key.id}
        emptyMessage={t.noKeys}
        dense
        cards
      />
    </div>
  );
}

/** A key's columns: its last characters, state, figures and last error. */
function keyColumns(t: Copy, withCost: boolean): Column<AiKeyStatus>[] {
  return [
    {
      id: 'key',
      header: t.keysColKey,
      render: (key) => (
        <span className="font-mono text-sm text-fg">…{key.last4}</span>
      ),
    },
    {
      id: 'state',
      header: t.keysColState,
      render: (key) => <StateBadge state={key.state} t={t} withHint />,
    },
    ...figureColumns<AiKeyStatus>(t, withCost),
    {
      id: 'lastError',
      header: t.keysColLastError,
      render: (key) =>
        key.lastError && key.lastErrorAt ? (
          <span className="text-sm">
            {formatInstantLocal(key.lastErrorAt).slice(11)} · {key.lastError}
          </span>
        ) : (
          <span className="text-muted-dim">—</span>
        ),
    },
  ];
}

function StateBadge({
  state,
  t,
  withHint = false,
}: {
  state: AiKeyState;
  t: Copy;
  withHint?: boolean;
}) {
  const hint =
    state === 'IN_USE'
      ? t.hintIN_USE
      : state === 'OK'
        ? t.hintOK
        : state === 'RATE_LIMITED'
          ? t.hintRATE_LIMITED
          : state === 'REFUSED'
            ? t.hintREFUSED
            : null;
  return (
    <span className="inline-grid justify-items-start gap-0.5">
      <Badge tone={STATE_TONE[state]} withDot>
        {t[`state${state}`]}
      </Badge>
      {withHint && hint && <span className="text-xs text-muted">{hint}</span>}
    </span>
  );
}

/** Calls, tokens and, for OpenRouter, cost: today, every day under it. */
function figureColumns<T extends { today: AiUsage; total: AiUsage }>(
  t: Copy,
  withCost: boolean,
): Column<T>[] {
  const columns: Column<T>[] = [
    {
      id: 'calls',
      header: t.keysColCalls,
      numeric: true,
      render: (row) => (
        <Figure
          today={fullCount(row.today.calls)}
          total={fullCount(row.total.calls)}
          t={t}
        />
      ),
    },
    {
      id: 'tokens',
      header: t.keysColTokens,
      numeric: true,
      render: (row) => (
        <Figure
          today={compactCount(row.today.inputTokens + row.today.outputTokens)}
          total={compactCount(row.total.inputTokens + row.total.outputTokens)}
          t={t}
        />
      ),
    },
  ];
  if (withCost) {
    columns.push({
      id: 'cost',
      header: t.keysColCost,
      numeric: true,
      render: (row) => (
        <Figure today={usd(row.today.cost)} total={usd(row.total.cost)} t={t} />
      ),
    });
  }
  return columns;
}

function Figure({
  today,
  total,
  t,
}: {
  today: string;
  total: string;
  t: Copy;
}) {
  return (
    <span className="inline-grid justify-items-end gap-0.5">
      <span className="font-semibold text-fg">{today}</span>
      <span className="text-xs text-muted">
        {formatCopy(t.totalLine, { value: total })}
      </span>
    </span>
  );
}
